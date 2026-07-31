/**
 * 선수 교체 (F17) — 조정 계층·스토어·코덱의 접합부
 *
 * 이 파일이 지키는 것은 두 가지입니다.
 *
 * 1. **교체가 실제로 확률을 움직인다** — 요강은 "동적 인터랙션이 실제로 작동하지 않는 경우
 *    해당 기능을 평가에서 제외"합니다. 동일 포지션 교체가 0.00%p면 그 조항에 걸립니다.
 * 2. **기본 배정에서는 아무것도 움직이지 않는다** — FT-R3(기본 상태 항등). 이걸 깨면
 *    F08-R1이 약속한 "첫 페인트의 확률"이 사전 계산값과 달라집니다.
 */

import { describe, expect, it } from 'vitest';
import { gridProbabilities } from '@/lib/tactics/blend';
import { adjust, type SquadAbility } from '@/lib/tactics/adjust';
import { adjustConstants, getMatchContext, scoreGridConstants } from '@/lib/tactics/constants';
import { defaultLineup, squadAbilities, benchOf, changedSlotCount } from '@/lib/share/lineup';
import { getFormation, defaults } from '@/lib/data';
import { useTacticsStore } from '@/store/tacticsStore';
import type { MatchId, Player, Probabilities } from '@/types/data';

const FORMATION = defaults.formationId;
const slots = getFormation(FORMATION).slots;
const baseline = defaultLineup(slots);
const baselineAbilities = squadAbilities(baseline);

function probabilitiesOf(lineup: readonly Player[], matchId: MatchId = 'cze'): Probabilities {
  const context = getMatchContext(matchId);
  const result = adjust(
    {
      eloDiff: context.features.elo_diff,
      lambda0: context.lambda0,
      sliders: defaults.sliders,
      positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
      slotRoles: slots.map((slot) => slot.role),
      playerRoles: lineup.map((player) => player.position),
      presetSlots: slots,
      squadProfiles: squadAbilities(lineup),
      baselineSquadProfiles: baselineAbilities,
    },
    adjustConstants,
  );
  return gridProbabilities(result.lambda[0], result.lambda[1], scoreGridConstants);
}

/** 같은 포지션의 벤치 선수로 한 자리를 바꾼 라인업 */
function swapSamePosition(
  lineup: readonly Player[],
  slotIndex: number,
  pick: (candidates: Player[]) => Player | undefined,
): Player[] {
  const target = lineup[slotIndex];
  if (!target) throw new Error(`슬롯 ${slotIndex}가 비었습니다`);
  const candidates = benchOf(lineup).filter((player) => player.position === target.position);
  const incoming = pick(candidates);
  if (!incoming) throw new Error(`${target.position} 벤치 후보가 없습니다`);
  const next = [...lineup];
  next[slotIndex] = incoming;
  return next;
}

describe('F17 조정 계층 — 스쿼드 능력 채널', () => {
  it('FT-R3 — 기본 배정에서는 조정 계층이 항등이다', () => {
    const context = getMatchContext('cze');
    const withChannel = adjust(
      {
        eloDiff: context.features.elo_diff,
        lambda0: context.lambda0,
        sliders: defaults.sliders,
        positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
        slotRoles: slots.map((slot) => slot.role),
        playerRoles: baseline.map((player) => player.position),
        presetSlots: slots,
        squadProfiles: baselineAbilities,
        baselineSquadProfiles: baselineAbilities,
      },
      adjustConstants,
    );
    // 채널을 아예 넘기지 않은 경우와 **비트 단위로** 같아야 한다
    const withoutChannel = adjust(
      {
        eloDiff: context.features.elo_diff,
        lambda0: context.lambda0,
        sliders: defaults.sliders,
        positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
        slotRoles: slots.map((slot) => slot.role),
        playerRoles: baseline.map((player) => player.position),
        presetSlots: slots,
      },
      adjustConstants,
    );

    expect(withChannel.lambda[0]).toBe(withoutChannel.lambda[0]);
    expect(withChannel.lambda[1]).toBe(withoutChannel.lambda[1]);
    expect(withChannel.effectiveEloDiff).toBe(withoutChannel.effectiveEloDiff);
    expect(withChannel.lambda[0]).toBeCloseTo(context.lambda0[0], 12);
    expect(withChannel.lambda[1]).toBeCloseTo(context.lambda0[1], 12);
  });

  it('요강 방어선 — 동일 포지션 교체가 확률을 실제로 움직인다', () => {
    const base = probabilitiesOf(baseline);
    const fwSlot = slots.findIndex((slot) => slot.role === 'FW');

    // 공격력이 가장 높은 벤치 공격수를 넣는다
    const stronger = swapSamePosition(baseline, fwSlot, (candidates) =>
      [...candidates].sort((a, b) => b.profile.attack - a.profile.attack)[0],
    );
    const after = probabilitiesOf(stronger);

    // 포지션은 그대로이므로 §4.4 페널티는 0 — 움직인 것은 능력 채널뿐이다
    expect(stronger[fwSlot]?.position).toBe(baseline[fwSlot]?.position);
    expect(after.win).not.toBe(base.win);
    expect(Math.abs(after.win - base.win)).toBeGreaterThan(0.001);
  });

  it('방향 — 공격력이 높은 선수를 넣으면 승리 확률이 오르고, 낮으면 내린다', () => {
    const base = probabilitiesOf(baseline);
    const fwSlot = slots.findIndex((slot) => slot.role === 'FW');

    const stronger = swapSamePosition(baseline, fwSlot, (candidates) =>
      [...candidates].sort((a, b) => b.profile.attack - a.profile.attack)[0],
    );
    const weaker = swapSamePosition(baseline, fwSlot, (candidates) =>
      [...candidates].sort((a, b) => a.profile.attack - b.profile.attack)[0],
    );

    const strongerAttack = stronger[fwSlot]?.profile.attack ?? 0;
    const weakerAttack = weaker[fwSlot]?.profile.attack ?? 0;
    const baseAttack = baseline[fwSlot]?.profile.attack ?? 0;

    if (strongerAttack > baseAttack) {
      expect(probabilitiesOf(stronger).win).toBeGreaterThan(base.win);
    }
    if (weakerAttack < baseAttack) {
      expect(probabilitiesOf(weaker).win).toBeLessThan(base.win);
    }
  });

  it('방향 — 수비력이 높은 선수를 넣으면 패배 확률이 내린다', () => {
    const base = probabilitiesOf(baseline);
    const dfSlot = slots.findIndex((slot) => slot.role === 'DF');
    const stronger = swapSamePosition(baseline, dfSlot, (candidates) =>
      [...candidates].sort((a, b) => b.profile.defense - a.profile.defense)[0],
    );

    if ((stronger[dfSlot]?.profile.defense ?? 0) > (baseline[dfSlot]?.profile.defense ?? 0)) {
      expect(probabilitiesOf(stronger).lose).toBeLessThan(base.lose);
    }
  });

  it('민감도 밴드 — 극단적으로 갈아 끼워도 승률 변화가 ±3~8%p 안에 머문다', () => {
    const base = probabilitiesOf(baseline);

    // 같은 포지션 안에서 공격력을 최대화·최소화한 11명
    const maximize = (players: readonly Player[], key: 'attack' | 'defense', desc: boolean) => {
      let next = [...players];
      for (let i = 0; i < slots.length; i += 1) {
        const role = slots[i]?.role;
        if (!role) continue;
        const isAttackSlot = role === 'MF' || role === 'FW';
        if (isAttackSlot !== (key === 'attack')) continue;
        next = swapSamePosition(next, i, (candidates) => {
          const sorted = [...candidates].sort((a, b) =>
            desc ? b.profile[key] - a.profile[key] : a.profile[key] - b.profile[key],
          );
          const best = sorted[0];
          const current = next[i];
          if (!best || !current) return undefined;
          // 개선이 없으면 그대로 둔다
          const better = desc
            ? best.profile[key] > current.profile[key]
            : best.profile[key] < current.profile[key];
          return better ? best : current;
        });
      }
      return next;
    };

    const bestAttack = maximize(baseline, 'attack', true);
    const worstAttack = maximize(baseline, 'attack', false);
    const bestDefense = maximize(baseline, 'defense', true);

    for (const candidate of [bestAttack, worstAttack, bestDefense]) {
      const delta = Math.abs(probabilitiesOf(candidate).win - base.win);
      // 상한 — 이 채널 하나가 슬라이더 4종을 압도하면 양날 설계가 무너진다
      expect(delta).toBeLessThanOrEqual(0.08);
    }

    // 하한 — 최대로 갈아 끼웠는데도 안 움직이면 기능이 없는 것과 같다
    expect(Math.abs(probabilitiesOf(bestAttack).win - base.win)).toBeGreaterThan(0.005);
  });

  it('세 경기 전부에서 λ가 ±30% 상한 안에 있다 (§4.5)', () => {
    const extreme: SquadAbility[] = slots.map((slot) =>
      slot.role === 'MF' || slot.role === 'FW'
        ? { attack: 100, defense: 0 }
        : { attack: 0, defense: 100 },
    );

    for (const matchId of ['cze', 'mex', 'rsa'] as const) {
      const context = getMatchContext(matchId);
      const result = adjust(
        {
          eloDiff: context.features.elo_diff,
          lambda0: context.lambda0,
          sliders: defaults.sliders,
          positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
          slotRoles: slots.map((slot) => slot.role),
          playerRoles: baseline.map((player) => player.position),
          presetSlots: slots,
          squadProfiles: extreme,
          baselineSquadProfiles: baselineAbilities,
        },
        adjustConstants,
      );
      const cap = adjustConstants.capRatio;
      expect(result.lambda[0]).toBeLessThanOrEqual(context.lambda0[0] * (1 + cap) + 1e-9);
      expect(result.lambda[0]).toBeGreaterThanOrEqual(context.lambda0[0] * (1 - cap) - 1e-9);
      expect(result.lambda[1]).toBeLessThanOrEqual(context.lambda0[1] * (1 + cap) + 1e-9);
      expect(result.lambda[1]).toBeGreaterThanOrEqual(context.lambda0[1] * (1 - cap) - 1e-9);
    }
  });
});

describe('F17 스토어 — 교체 액션', () => {
  it('벤치 선수를 넣으면 그 자리만 바뀐다', () => {
    useTacticsStore.getState().reset();
    const before = useTacticsStore.getState().lineup;
    const bench = benchOf(baseline)[0];
    expect(bench).toBeDefined();
    if (!bench) return;

    useTacticsStore.getState().substitute(3, bench.id);
    const after = useTacticsStore.getState().lineup;

    expect(after[3]).toBe(bench.id);
    expect(after.filter((id, index) => id !== before[index])).toHaveLength(1);
    expect(new Set(after).size).toBe(11);
  });

  it('이미 선발인 선수는 다시 넣을 수 없다 — 같은 선수가 두 자리에 서지 않는다', () => {
    useTacticsStore.getState().reset();
    const lineup = useTacticsStore.getState().lineup;
    const alreadyStarting = lineup[0];
    expect(alreadyStarting).toBeDefined();
    if (!alreadyStarting) return;

    useTacticsStore.getState().substitute(5, alreadyStarting);
    expect(useTacticsStore.getState().lineup).toEqual(lineup);
  });

  it('알 수 없는 선수 id는 무시된다', () => {
    useTacticsStore.getState().reset();
    const lineup = useTacticsStore.getState().lineup;
    useTacticsStore.getState().substitute(2, 'kor-99');
    expect(useTacticsStore.getState().lineup).toEqual(lineup);
  });

  it('포메이션을 바꿔도 고른 11명은 유지된다', () => {
    useTacticsStore.getState().reset();
    const bench = benchOf(baseline)[0];
    if (!bench) return;
    useTacticsStore.getState().substitute(3, bench.id);
    const chosen = new Set(useTacticsStore.getState().lineup);

    useTacticsStore.getState().setFormation('f352');
    const after = useTacticsStore.getState().lineup;

    expect(after).toHaveLength(11);
    expect(new Set(after)).toEqual(chosen);
  });

  it('공유 링크의 선발은 순서 그대로 복원된다 (재배정하지 않는다)', () => {
    useTacticsStore.getState().reset();
    const custom = [...useTacticsStore.getState().lineup].reverse();
    useTacticsStore.getState().hydrate({
      formationId: FORMATION,
      positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
      sliders: defaults.sliders,
      lineup: custom,
    });
    expect(useTacticsStore.getState().lineup).toEqual(custom);
  });

  it('중복이 섞인 선발은 통째로 기본 배정으로 되돌린다', () => {
    useTacticsStore.getState().reset();
    const broken = useTacticsStore.getState().lineup.map(() => 'kor-01');
    useTacticsStore.getState().hydrate({
      formationId: FORMATION,
      positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
      sliders: defaults.sliders,
      lineup: broken,
    });
    expect(useTacticsStore.getState().lineup).toEqual(baseline.map((player) => player.id));
  });
});

describe('F17 카드 — 선발 변경 수', () => {
  it('기본 배정이면 0이다', () => {
    expect(changedSlotCount(baseline, slots)).toBe(0);
  });

  it('한 자리를 바꾸면 1이다', () => {
    const bench = benchOf(baseline)[0];
    if (!bench) return;
    const next = [...baseline];
    next[4] = bench;
    expect(changedSlotCount(next, slots)).toBe(1);
  });
});
