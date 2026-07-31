/**
 * 전술 변경 이력 (F19)
 *
 * 명세: [F19](../../../docs/planning/features/version1.0/F19_전술_변경_이력.md) ·
 * 근거: [P23](../../../docs/research/RESEARCH-LOG.md)
 *
 * ## 왜 역연산이 아니라 스냅샷인가
 *
 * `setFormation`은 고른 11명을 새 역할에 **재배정**합니다(F17-R5 · `assignSquad`). 역연산으로
 * 되돌리려면 그 배정을 거꾸로 풀어야 하는데 배정은 단사가 아닙니다 — 4-3-3에서 3-5-2로 갔다가
 * 돌아온 배열이 원래 배열이라는 보장이 없습니다. 조작 **직전 상태를 통째로** 들고 있으면
 * 되돌리기가 정의상 정확하고, 비용은 좌표 11 + 슬라이더 4 + id 11 ≈ 300 B/건입니다.
 *
 * ## 이 파일이 한국어 문장을 만드는 이유
 *
 * 스토어는 무엇이 일어났는지만 알고, 그것을 사람이 읽는 말로 옮기는 일은 `players.json`·
 * `formations.json`을 아는 이 파일이 맡습니다 — `share/state.ts`가 숫자 코드까지만 다루고
 * `share/lineup.ts`가 선수를 아는 것과 같은 분업입니다.
 */

import { getFormation, getPlayer } from '@/lib/data';
import { SLIDER_LABEL } from '@/lib/tactics/preview';
import type { FormationId, Position, SliderKey, Sliders } from '@/types/data';

/**
 * 경기당 교체 인원 상한 — IFAB **Law 3**
 *
 * "The number of substitutes, up to a maximum of five, which may be used in any match played in
 * an official competition will be determined by FIFA".
 *
 * **"3회 교체 기회"는 구현하지 않습니다.** 기회(opportunity)는 경기 **정지(stoppage)** 를 세는
 * 개념인데 이 화면에는 경기 시계도 정지도 없습니다. 시계가 없는 곳에서는 모든 교체가 각자의
 * 정지가 되어 "5명 3회"가 사실상 "3명"으로 변질됩니다 — 없는 개념을 흉내 내는 것이라
 * P20(모멘텀 차트)·P21(근거 없는 곡선)이 기각한 것과 같은 잘못입니다.
 */
export const MAX_SUBSTITUTIONS = 5;

/**
 * 이력 보관 상한
 *
 * 넘치면 **오래된 것부터** 버립니다. 교체 규칙은 이 상한을 모릅니다 — 나간 선수 목록은
 * 이력과 별도로 유지되므로, 기록이 밀려나도 "돌아올 수 없다"는 사실은 그대로입니다.
 */
export const HISTORY_LIMIT = 50;

/** 되돌릴 수 있는 조작 한 건 */
export type TacticsEvent =
  | { id: number; kind: 'substitute'; slotIndex: number; outId: string; inId: string }
  | { id: number; kind: 'formation'; from: FormationId; to: FormationId }
  | { id: number; kind: 'slider'; key: SliderKey; from: number; to: number }
  | { id: number; kind: 'move'; slotIndex: number; from: Position; to: Position };

export type TacticsEventKind = TacticsEvent['kind'];

/** 되돌리기가 되돌려 놓을 전술 전량 */
export interface TacticsSnapshot {
  formationId: FormationId;
  positions: Position[];
  sliders: Sliders;
  lineup: string[];
}

export interface HistoryEntry {
  event: TacticsEvent;
  /** 이 조작 **직전**의 전술 */
  before: TacticsSnapshot;
}

/** 종류 라벨 — 로그 목록의 왼쪽 표지 */
export const EVENT_KIND_LABEL: Record<TacticsEventKind, string> = {
  substitute: '교체',
  formation: '포메이션',
  slider: '지시',
  move: '위치',
};

/**
 * 스냅샷 뜨기 — 배열은 반드시 복사한다
 *
 * 스토어의 배열을 그대로 참조하면 이후 조작이 **과거 스냅샷까지 바꿔** 되돌리기가 현재 상태로
 * 되돌아가는 무동작이 됩니다. `Position` 객체 자체는 어디서도 변형되지 않으므로 얕은 복사로
 * 충분합니다 (`movePlayer`가 새 객체를 만들어 넣습니다).
 */
export function snapshotOf(state: TacticsSnapshot): TacticsSnapshot {
  return {
    formationId: state.formationId,
    positions: [...state.positions],
    sliders: { ...state.sliders },
    lineup: [...state.lineup],
  };
}

/** 같은 대상을 연달아 만진 것인가 — 병합 판정 */
function isSameTarget(previous: TacticsEvent, next: TacticsEvent): boolean {
  if (previous.kind === 'slider' && next.kind === 'slider') return previous.key === next.key;
  if (previous.kind === 'move' && next.kind === 'move') {
    return previous.slotIndex === next.slotIndex;
  }
  // 교체·포메이션은 병합하지 않는다 — 각각이 독립된 결정이고, 되돌리기도 한 건씩이어야 한다
  return false;
}

/** 병합된 이벤트 — 시작점(`from`)은 먼저 것, 끝점(`to`)은 나중 것 */
function mergeEvent(previous: TacticsEvent, next: TacticsEvent): TacticsEvent {
  if (previous.kind === 'slider' && next.kind === 'slider') {
    return { ...previous, to: next.to };
  }
  if (previous.kind === 'move' && next.kind === 'move') {
    return { ...previous, to: next.to };
  }
  return next;
}

/**
 * 이력에 한 건 더하기 — 병합과 상한을 함께 처리한다
 *
 * 슬라이더를 한 번 끄는 동안 `setSlider`가 수십 번 불립니다. 그것이 로그 수십 줄이 되면 이력이
 * 잡음이 되고, 되돌리기 한 번이 1px만 움직여 **되돌리기가 쓸모없어집니다.** 같은 대상을 연달아
 * 만진 것은 한 건으로 묶어 되돌리기의 입자를 "사용자가 한 조작 하나"와 같게 맞춥니다.
 * `before`는 **먼저 것을 유지**합니다 — 되돌아갈 지점은 조작을 시작하기 전이기 때문입니다.
 */
export function appendEntry(
  history: readonly HistoryEntry[],
  entry: HistoryEntry,
): HistoryEntry[] {
  const last = history[history.length - 1];
  if (last && last.event.kind === entry.event.kind && isSameTarget(last.event, entry.event)) {
    const merged: HistoryEntry = {
      event: mergeEvent(last.event, entry.event),
      before: last.before,
    };
    return [...history.slice(0, -1), merged];
  }

  const next = [...history, entry];
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
}

/** 다음 이벤트 번호 — 목록 안에서만 유일하면 된다 (React key·정렬용) */
export function nextEventId(history: readonly HistoryEntry[]): number {
  const last = history[history.length - 1];
  return (last?.event.id ?? 0) + 1;
}

/** 이력에 남은 교체 건수 — 상한 판정은 이 값이 아니라 `outgoing`이 한다 */
export function substitutionCount(history: readonly HistoryEntry[]): number {
  return history.filter((entry) => entry.event.kind === 'substitute').length;
}

function playerName(id: string): string {
  return getPlayer(id)?.displayName ?? '선수';
}

/** 슬롯 약어 — 어느 자리인지 말할 때만 쓴다 */
function slotCode(formationId: FormationId, slotIndex: number): string {
  return getFormation(formationId).slots[slotIndex]?.code ?? '';
}

/**
 * 한 건을 사람이 읽는 문장으로
 *
 * 자리 약어는 **조작 직전 포메이션** 기준입니다(`entry.before.formationId`). 나중에 포메이션을
 * 바꿨다고 과거 기록의 자리 이름이 따라 바뀌면, 그때 화면에 있던 것과 다른 말이 됩니다.
 */
export function describeEntry(entry: HistoryEntry): string {
  const { event, before } = entry;

  switch (event.kind) {
    case 'substitute': {
      const code = slotCode(before.formationId, event.slotIndex);
      const where = code ? ` (${code})` : '';
      return `${playerName(event.outId)} → ${playerName(event.inId)}${where}`;
    }
    case 'formation':
      return `${getFormation(event.from).label} → ${getFormation(event.to).label}`;
    case 'slider':
      return `${SLIDER_LABEL[event.key]} ${event.from} → ${event.to}`;
    case 'move': {
      const code = slotCode(before.formationId, event.slotIndex);
      return code ? `${code} 자리 위치 조정` : '선수 위치 조정';
    }
  }
}
