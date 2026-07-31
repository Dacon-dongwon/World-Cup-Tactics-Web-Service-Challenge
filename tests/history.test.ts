/**
 * 전술 변경 이력 + 교체 규칙 (F19)
 *
 * 이 파일이 지키는 것은 세 가지입니다.
 *
 * 1. **되돌리기가 정확히 되돌린다** — 포메이션 변경은 11명을 재배정하므로(F17-R5), 좌표만
 *    되돌리고 선발을 놓치면 사용자가 하지 않은 라인업이 남습니다.
 * 2. **나간 선수는 돌아오지 않는다** — IFAB 경기규칙 제3조. 요강의 「동적 인터랙션이 실제로
 *    작동」에 직결되는 규칙이라 스토어 단계에서 고정합니다.
 * 3. **기록 상한이 규칙을 무너뜨리지 않는다** — 이력에는 상한이 있고 규칙에는 없습니다.
 *    교체 기록이 상한 밖으로 밀려나도 그 선수는 여전히 투입 불가여야 합니다.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { defaults, getFormation, getPlayer } from '@/lib/data';
import { benchOf, defaultLineup } from '@/lib/share/lineup';
import { HISTORY_LIMIT, MAX_SUBSTITUTIONS, describeEntry } from '@/lib/tactics/history';
import { useTacticsStore } from '@/store/tacticsStore';
import type { Player } from '@/types/data';

const FORMATION = defaults.formationId;
const slots = getFormation(FORMATION).slots;

/** 현재 선발을 선수 객체로 — 벤치를 뽑으려면 필요하다 */
function currentLineup(): Player[] {
  return useTacticsStore.getState().lineup.map((id) => {
    const player = getPlayer(id);
    if (!player) throw new Error(`알 수 없는 선수 id: ${id}`);
    return player;
  });
}

/**
 * 지금 **투입 가능한** 벤치의 n번째 선수
 *
 * 나간 선수는 선발이 아니므로 `benchOf`에는 그대로 잡힙니다 — 화면이 그를 지우지 않고 이유를
 * 붙여 남겨 두기 때문입니다(F19). 테스트가 "다음 교체 대상"을 고를 때는 그 사람을 빼야
 * 규칙이 아니라 의도한 것을 검증하게 됩니다.
 */
function benchAt(index: number): Player {
  const { outgoing } = useTacticsStore.getState();
  const player = benchOf(currentLineup()).filter((entry) => !outgoing.includes(entry.id))[index];
  if (!player) throw new Error(`투입 가능한 벤치 ${index}번이 없습니다`);
  return player;
}

describe('F19 전술 변경 이력', () => {
  beforeEach(() => {
    useTacticsStore.getState().reset();
  });

  it('초기 상태에는 이력도 나간 선수도 없다', () => {
    const state = useTacticsStore.getState();
    expect(state.history).toEqual([]);
    expect(state.outgoing).toEqual([]);
    expect(state.baseline.formationId).toBe(FORMATION);
  });

  it('네 종류의 조작이 모두 기록된다', () => {
    const store = useTacticsStore.getState();
    store.setFormation('f352');
    store.setSlider('tempo', 70);
    store.movePlayer(5, { x: 0.4, y: 0.7 });
    store.substitute(5, benchAt(0).id);

    const kinds = useTacticsStore.getState().history.map((entry) => entry.event.kind);
    expect(kinds).toEqual(['formation', 'slider', 'move', 'substitute']);
  });

  it('아무것도 바꾸지 않는 조작은 기록하지 않는다', () => {
    const store = useTacticsStore.getState();
    // 같은 포메이션 · 같은 슬라이더 값 · 제자리 드롭
    store.setFormation(FORMATION);
    store.setSlider('tempo', defaults.sliders.tempo);
    const at = useTacticsStore.getState().positions[3];
    if (!at) throw new Error('슬롯 3이 비었습니다');
    store.movePlayer(3, { ...at });

    expect(useTacticsStore.getState().history).toEqual([]);
  });

  it('같은 슬라이더를 연달아 만지면 한 건으로 묶이고 시작값은 최초값이다', () => {
    const store = useTacticsStore.getState();
    store.setSlider('pressing', 60);
    store.setSlider('pressing', 70);
    store.setSlider('pressing', 80);

    const { history } = useTacticsStore.getState();
    expect(history).toHaveLength(1);
    const event = history[0]?.event;
    expect(event?.kind).toBe('slider');
    if (event?.kind !== 'slider') throw new Error('슬라이더 이벤트가 아닙니다');
    expect(event.from).toBe(defaults.sliders.pressing);
    expect(event.to).toBe(80);
  });

  it('다른 슬라이더가 끼면 병합되지 않는다', () => {
    const store = useTacticsStore.getState();
    store.setSlider('pressing', 60);
    store.setSlider('tempo', 60);
    store.setSlider('pressing', 70);

    expect(useTacticsStore.getState().history).toHaveLength(3);
  });

  it('병합된 슬라이더 조작은 한 번의 되돌리기로 시작값까지 간다', () => {
    const store = useTacticsStore.getState();
    store.setSlider('width', 20);
    store.setSlider('width', 90);
    useTacticsStore.getState().undo();

    expect(useTacticsStore.getState().sliders.width).toBe(defaults.sliders.width);
    expect(useTacticsStore.getState().history).toEqual([]);
  });

  it('같은 선수의 연속 이동은 한 건으로 묶인다', () => {
    const store = useTacticsStore.getState();
    store.movePlayer(7, { x: 0.3, y: 0.6 });
    store.movePlayer(7, { x: 0.35, y: 0.65 });
    store.movePlayer(8, { x: 0.7, y: 0.6 });

    const kinds = useTacticsStore.getState().history;
    expect(kinds).toHaveLength(2);
  });

  it('포메이션 되돌리기는 좌표와 선발을 함께 되돌린다', () => {
    const before = useTacticsStore.getState();
    const lineupBefore = [...before.lineup];
    const positionsBefore = before.positions.map((position) => ({ ...position }));

    useTacticsStore.getState().setFormation('f352');
    // 재배정이 실제로 일어났는지 먼저 확인 — 안 일어났으면 이 테스트가 아무것도 지키지 못한다
    expect(useTacticsStore.getState().formationId).toBe('f352');

    useTacticsStore.getState().undo();
    const after = useTacticsStore.getState();
    expect(after.formationId).toBe(FORMATION);
    expect(after.lineup).toEqual(lineupBefore);
    expect(after.positions).toEqual(positionsBefore);
  });

  it('되돌리기는 과거 스냅샷을 공유하지 않는다 (이후 조작이 과거를 오염시키지 않는다)', () => {
    const store = useTacticsStore.getState();
    store.setSlider('tempo', 70);
    store.movePlayer(4, { x: 0.9, y: 0.9 });
    // 첫 조작의 스냅샷이 스토어 배열을 그대로 참조했다면 이 시점에 이미 오염돼 있다
    useTacticsStore.getState().undo();
    useTacticsStore.getState().undo();

    const state = useTacticsStore.getState();
    expect(state.sliders).toEqual(defaults.sliders);
    expect(state.positions).toEqual(slots.map((slot) => ({ x: slot.x, y: slot.y })));
    expect(state.history).toEqual([]);
  });

  it('이력이 없을 때의 되돌리기는 아무 일도 하지 않는다', () => {
    const before = useTacticsStore.getState().positions;
    useTacticsStore.getState().undo();
    expect(useTacticsStore.getState().positions).toBe(before);
  });

  it('초기화는 시작 상태로 되돌리고 이력을 비운다', () => {
    const store = useTacticsStore.getState();
    store.setFormation('f442');
    store.setSlider('tempo', 90);
    store.substitute(9, benchAt(0).id);

    useTacticsStore.getState().resetTactics();
    const state = useTacticsStore.getState();
    expect(state.formationId).toBe(FORMATION);
    expect(state.sliders).toEqual(defaults.sliders);
    expect(state.lineup).toEqual(defaultLineup(slots).map((player) => player.id));
    expect(state.history).toEqual([]);
    expect(state.outgoing).toEqual([]);
  });

  it('이력 상한을 넘으면 오래된 것부터 버린다', () => {
    const store = useTacticsStore.getState();
    // 슬롯을 바꿔 가며 기록해야 병합되지 않는다
    for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) {
      store.movePlayer(i % 11, { x: 0.1 + (i % 8) * 0.1, y: 0.2 + (i % 7) * 0.1 });
    }
    expect(useTacticsStore.getState().history.length).toBeLessThanOrEqual(HISTORY_LIMIT);
  });
});

describe('F19 교체 규칙 (IFAB 경기규칙 제3조)', () => {
  beforeEach(() => {
    useTacticsStore.getState().reset();
  });

  it('교체하면 나간 선수가 기록된다', () => {
    const outId = useTacticsStore.getState().lineup[4];
    const incoming = benchAt(0);
    useTacticsStore.getState().substitute(4, incoming.id);

    const state = useTacticsStore.getState();
    expect(state.lineup[4]).toBe(incoming.id);
    expect(state.outgoing).toEqual([outId]);
  });

  it('교체되어 나간 선수는 다시 투입되지 않는다', () => {
    const outId = useTacticsStore.getState().lineup[4];
    if (!outId) throw new Error('슬롯 4가 비었습니다');
    useTacticsStore.getState().substitute(4, benchAt(0).id);

    const lineupBefore = [...useTacticsStore.getState().lineup];
    const historyBefore = useTacticsStore.getState().history.length;
    // 나간 선수를 다른 자리에 넣으려는 시도
    useTacticsStore.getState().substitute(6, outId);

    expect(useTacticsStore.getState().lineup).toEqual(lineupBefore);
    expect(useTacticsStore.getState().history).toHaveLength(historyBefore);
  });

  it('되돌리기로 취소한 교체의 선수는 다시 투입할 수 있다', () => {
    const outId = useTacticsStore.getState().lineup[4];
    if (!outId) throw new Error('슬롯 4가 비었습니다');
    useTacticsStore.getState().substitute(4, benchAt(0).id);
    useTacticsStore.getState().undo();

    expect(useTacticsStore.getState().outgoing).toEqual([]);
    expect(useTacticsStore.getState().lineup[4]).toBe(outId);
  });

  it(`교체는 ${MAX_SUBSTITUTIONS}명을 넘지 못한다`, () => {
    for (let i = 0; i < MAX_SUBSTITUTIONS; i += 1) {
      useTacticsStore.getState().substitute(i, benchAt(0).id);
    }
    expect(useTacticsStore.getState().outgoing).toHaveLength(MAX_SUBSTITUTIONS);

    const lineupBefore = [...useTacticsStore.getState().lineup];
    useTacticsStore.getState().substitute(MAX_SUBSTITUTIONS, benchAt(0).id);
    expect(useTacticsStore.getState().lineup).toEqual(lineupBefore);
  });

  it('투입됐던 선수를 다시 빼는 것은 허용된다 (그 선수가 이제 나간 쪽이 된다)', () => {
    const incoming = benchAt(0);
    useTacticsStore.getState().substitute(3, incoming.id);
    useTacticsStore.getState().substitute(3, benchAt(0).id);

    expect(useTacticsStore.getState().outgoing).toContain(incoming.id);
    expect(useTacticsStore.getState().lineup).not.toContain(incoming.id);
  });

  it('기록이 상한 밖으로 밀려나도 나간 선수는 그대로 투입 불가다', () => {
    const outId = useTacticsStore.getState().lineup[2];
    if (!outId) throw new Error('슬롯 2가 비었습니다');
    useTacticsStore.getState().substitute(2, benchAt(0).id);

    // 교체 기록을 이력 상한 밖으로 밀어낸다
    const store = useTacticsStore.getState();
    for (let i = 0; i < HISTORY_LIMIT + 2; i += 1) {
      store.movePlayer(i % 11, { x: 0.1 + (i % 8) * 0.1, y: 0.2 + (i % 7) * 0.1 });
    }
    const kinds = useTacticsStore.getState().history.map((entry) => entry.event.kind);
    expect(kinds).not.toContain('substitute');

    // 규칙은 이력의 상한을 모른다
    expect(useTacticsStore.getState().outgoing).toContain(outId);
    const lineupBefore = [...useTacticsStore.getState().lineup];
    useTacticsStore.getState().substitute(7, outId);
    expect(useTacticsStore.getState().lineup).toEqual(lineupBefore);
  });
});

describe('F19 공유 링크 진입 (F13 무변경)', () => {
  beforeEach(() => {
    useTacticsStore.getState().reset();
  });

  it('링크로 받은 전술이 초기화 지점이 되고 이력은 비어 있다', () => {
    const store = useTacticsStore.getState();
    store.setSlider('tempo', 90);
    expect(useTacticsStore.getState().history).toHaveLength(1);

    const linkPositions = slots.map((slot) => ({ x: slot.x, y: Math.min(1, slot.y + 0.05) }));
    const linkSliders = { lineHeight: 70, pressing: 30, width: 40, tempo: 60 };
    useTacticsStore.getState().hydrate({
      formationId: 'f442',
      positions: linkPositions,
      sliders: linkSliders,
    });

    const state = useTacticsStore.getState();
    expect(state.history).toEqual([]);
    expect(state.outgoing).toEqual([]);
    expect(state.baseline.formationId).toBe('f442');
    expect(state.baseline.sliders).toEqual(linkSliders);

    // 링크 상태에서 조작하고 초기화하면 기본 전술이 아니라 **링크 전술**로 돌아간다
    useTacticsStore.getState().setSlider('tempo', 10);
    useTacticsStore.getState().resetTactics();
    const after = useTacticsStore.getState();
    expect(after.formationId).toBe('f442');
    expect(after.sliders).toEqual(linkSliders);
  });
});

describe('F19 로그 문장', () => {
  beforeEach(() => {
    useTacticsStore.getState().reset();
  });

  it('교체는 나간 선수와 들어온 선수를 이름으로 적는다', () => {
    const outId = useTacticsStore.getState().lineup[4];
    if (!outId) throw new Error('슬롯 4가 비었습니다');
    const incoming = benchAt(0);
    useTacticsStore.getState().substitute(4, incoming.id);

    const entry = useTacticsStore.getState().history[0];
    if (!entry) throw new Error('이력이 비었습니다');
    const text = describeEntry(entry);
    expect(text).toContain(getPlayer(outId)?.displayName);
    expect(text).toContain(incoming.displayName);
    // 자리 약어는 **조작 직전** 포메이션 기준이다
    expect(text).toContain(slots[4]?.code);
  });

  it('포메이션은 표기 라벨로 적는다', () => {
    useTacticsStore.getState().setFormation('f352');
    const entry = useTacticsStore.getState().history[0];
    if (!entry) throw new Error('이력이 비었습니다');
    expect(describeEntry(entry)).toBe(
      `${getFormation(FORMATION).label} → ${getFormation('f352').label}`,
    );
  });

  it('포메이션을 바꾼 뒤에도 과거 교체 기록의 자리 이름은 바뀌지 않는다', () => {
    useTacticsStore.getState().substitute(4, benchAt(0).id);
    const entry = useTacticsStore.getState().history[0];
    if (!entry) throw new Error('이력이 비었습니다');
    const before = describeEntry(entry);

    useTacticsStore.getState().setFormation('f352');
    const same = useTacticsStore.getState().history[0];
    if (!same) throw new Error('이력이 비었습니다');
    expect(describeEntry(same)).toBe(before);
  });
});
