/**
 * 선발 11명 ↔ 공유 코드 (F17)
 *
 * 명세: [F17](../../../docs/planning/features/version1.0/F17_선수_교체.md)
 *
 * ## 왜 `state.ts`가 아니라 여기인가
 *
 * `state.ts`는 **JSON을 읽지 않는다**는 규약이 있습니다 — Node·브라우저·이미지 렌더 어디서
 * 불러도 같은 결과를 내야 하기 때문입니다. 그래서 코덱은 숫자 코드까지만 다루고, 그 코드를
 * 실제 선수로 바꾸는 일은 `players.json`을 아는 이 파일이 맡습니다. `opponentMatchId`가
 * `null`일 때 기본 상대를 채우는 곳이 `card.ts`인 것과 같은 분업입니다.
 *
 * ## 코드는 배열 인덱스가 아니라 **id 정렬 순서**다
 *
 * `koreaSquad`의 배열 순서를 코드로 쓰면 `players.json`의 정렬이 한 번만 바뀌어도 이미
 * 발행된 링크가 전부 다른 선수로 복원됩니다 — `FORMATION_CODES`가 데이터 순서를 쓰지 않는
 * 것과 정확히 같은 이유입니다. id(`kor-01`~`kor-26`)는 zero-padded라 사전순이 곧 일련번호
 * 순이고, 정렬은 파일이 어떻게 늘어서 있든 같은 결과를 냅니다.
 */

import { koreaSquad } from '@/lib/data';
import type { SquadAbility } from '@/lib/tactics/adjust';
import { assignSquad } from '@/lib/tactics/geometry';
import type { Player, PositionSlot } from '@/types/data';

/** 코드 순서 정본 — 인덱스가 곧 공유 코드(0~25) */
const SQUAD_BY_CODE: readonly Player[] = [...koreaSquad].sort((a, b) => a.id.localeCompare(b.id));

const CODE_BY_ID = new Map(SQUAD_BY_CODE.map((player, code) => [player.id, code]));

/** 벤치를 포함한 전체 스쿼드 — 화면이 코드 순서 그대로 보여 준다 */
export const squadByCode: readonly Player[] = SQUAD_BY_CODE;

/** 선수 → 공유 코드. 스쿼드 밖 선수는 `null` (상대팀 선수 등) */
export function codeOfPlayer(player: Player): number | null {
  return CODE_BY_ID.get(player.id) ?? null;
}

/**
 * 기본 선발 — `assignSquad`의 자동 배정 그대로
 *
 * F17 이전의 화면이 보여 주던 11명이고, 스쿼드 능력 채널의 **기준선**이기도 합니다
 * (피처_정의서 §4.6 — 이 배정에서 z=0이라 조정 계층이 항등입니다).
 */
export function defaultLineup(slots: readonly PositionSlot[]): Player[] {
  return assignSquad(slots, koreaSquad);
}

/**
 * 공유 코드 → 선발 11명
 *
 * 코드가 `null`이거나(v1 링크) 하나라도 해석되지 않으면 **전체를 기본 배정으로** 돌립니다.
 * 절반만 살리면 링크가 지정한 선수와 우리가 채운 선수가 한 배열에 섞여, 그 배열로 계산한
 * 확률이 누구의 전술도 아닌 값이 됩니다 (`state.ts`의 `lineup-dropped`와 같은 판단).
 */
export function resolveLineup(
  codes: readonly number[] | null,
  slots: readonly PositionSlot[],
): Player[] {
  if (!codes || codes.length !== slots.length) return defaultLineup(slots);

  const resolved: Player[] = [];
  const seen = new Set<number>();
  for (const code of codes) {
    const player = SQUAD_BY_CODE[code];
    if (!player || seen.has(code)) return defaultLineup(slots);
    seen.add(code);
    resolved.push(player);
  }
  return resolved;
}

/** 선발 → 공유 코드 배열. 스쿼드 밖 선수가 섞이면 `null`(= 기본 배정으로 발행) */
export function lineupCodes(players: readonly Player[]): number[] | null {
  const codes: number[] = [];
  for (const player of players) {
    const code = codeOfPlayer(player);
    if (code === null) return null;
    codes.push(code);
  }
  return codes;
}

/** 조정 계층이 쓰는 2축만 뽑는다 — `profile` 전체를 넘기지 않는 것이 경계다 */
export function squadAbilities(players: readonly Player[]): SquadAbility[] {
  return players.map((player) => ({
    attack: player.profile.attack,
    defense: player.profile.defense,
  }));
}

/** 선발에 들지 못한 나머지 — 벤치 목록 (F17 화면) */
export function benchOf(lineup: readonly Player[]): Player[] {
  const starters = new Set(lineup.map((player) => player.id));
  return SQUAD_BY_CODE.filter((player) => !starters.has(player.id));
}

/**
 * 기본 배정 대비 바뀐 자리 수 — 카드·OG가 "선발 변경 N명"으로 적는 값 (F16)
 *
 * 자리별 비교입니다. 같은 11명이라도 다른 자리에 서 있으면 다른 전술이므로 세어야 합니다.
 */
export function changedSlotCount(
  lineup: readonly Player[],
  slots: readonly PositionSlot[],
): number {
  const base = defaultLineup(slots);
  let changed = 0;
  for (let i = 0; i < slots.length; i += 1) {
    if (lineup[i]?.id !== base[i]?.id) changed += 1;
  }
  return changed;
}
