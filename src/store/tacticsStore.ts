/**
 * 전술 스토어 — 사용자가 만지는 것 (구현규약 §3 tacticsSlice)
 *
 * 예측 결과(`predictionStore`)와 **분리된 스토어**입니다. 전술이 변해도 확률은
 * 새 결과가 도착할 때까지 그대로여야 하고(F05-R2 "추론 중에는 직전 값을 유지"),
 * 한 스토어에 섞으면 "조작했는데 확률이 잠깐 비는" 상태가 코드상 가능해집니다.
 *
 * 파생값(`z = (s-50)/50` 등)은 여기 두지 않습니다 — `lib/tactics/adjust.ts`가
 * 계산합니다. 스토어에 두면 두 곳이 어긋날 수 있습니다.
 *
 * ## 이력을 여기 두는 이유 (F19)
 *
 * 되돌리기는 **조작 직전 상태**를 알아야 성립하고, 그 상태를 아는 곳은 조작을 실제로 수행하는
 * 이 스토어뿐입니다. 컴포넌트가 자기 조작을 각자 기록하면 "포메이션을 바꾸면 11명이 재배정
 * 된다" 같은 스토어 내부 규칙이 이력에서 빠집니다.
 */

import { create } from 'zustand';
import { defaults, getFormation, getPlayer } from '@/lib/data';
import { defaultLineup } from '@/lib/share/lineup';
import { assignSquad } from '@/lib/tactics/geometry';
import {
  MAX_SUBSTITUTIONS,
  appendEntry,
  nextEventId,
  snapshotOf,
  type HistoryEntry,
  type TacticsSnapshot,
} from '@/lib/tactics/history';
import type { FormationId, Player, Position, SliderKey, Sliders } from '@/types/data';

interface TacticsState {
  formationId: FormationId;
  /** 길이 11, 정규화 좌표. 인덱스가 곧 슬롯 번호 */
  positions: Position[];
  sliders: Sliders;
  /** 길이 11, `Player.id`. 인덱스가 곧 슬롯 번호 (F17) */
  lineup: string[];
  /** F03 클릭-클릭 1단계에서 선택된 토큰. 드래그 대안 경로의 상태 */
  selectedTokenIndex: number | null;
  /**
   * 이 화면이 시작한 전술 — 초기화가 돌아갈 지점 (F19)
   *
   * 링크로 들어왔으면 **링크가 준 전술**입니다. 받은 사람에게 "처음 상태"는 기본 전술이 아니라
   * 자기가 열었을 때 본 화면이고, 초기화가 남의 전술을 지워 버리면 링크의 요점이 깨집니다.
   */
  baseline: TacticsSnapshot;
  /** 최근 조작부터 되돌릴 수 있는 이력 (F19) */
  history: HistoryEntry[];
  /**
   * 교체되어 나간 선수 id (F19)
   *
   * 이력에서 파생하지 않고 따로 듭니다 — 이력에는 보관 상한이 있고 **규칙에는 없습니다.**
   * 슬라이더를 오래 만져 교체 기록이 상한 밖으로 밀려나도 "나간 선수는 돌아오지 않는다"는
   * 사실은 그대로여야 합니다. 밀려난 그 한 건의 되돌리기만 불가능해지고, 그것은 실제 경기의
   * 의미와도 맞습니다.
   */
  outgoing: string[];
  setFormation: (id: FormationId) => void;
  movePlayer: (index: number, position: Position) => void;
  setSlider: (key: SliderKey, value: number) => void;
  selectToken: (index: number | null) => void;
  /** 벤치 선수를 슬롯에 투입한다 (F17 · 규칙은 F19) */
  substitute: (slotIndex: number, playerId: string) => void;
  /** 마지막 조작 한 건을 되돌린다 (F19) */
  undo: () => void;
  /** 이 화면이 시작한 전술로 되돌린다 (F19) */
  resetTactics: () => void;
  /** 공유 링크에서 받은 전술로 갈아 끼운다 (F08-R6 · F13-R2) */
  hydrate: (snapshot: {
    formationId: FormationId;
    positions: Position[];
    sliders: Sliders;
    /** 생략하면 기본 배정 — v1 링크가 이 경로로 들어온다 */
    lineup?: string[];
  }) => void;
  reset: () => void;
}

function positionsOf(formationId: FormationId): Position[] {
  return getFormation(formationId).slots.map((slot) => ({ x: slot.x, y: slot.y }));
}

/**
 * 선발 id 배열 — 주어진 11명을 **유지한 채** 새 포메이션의 역할에 맞춰 다시 세운다
 *
 * 포메이션을 바꾸면 슬롯 역할 구성이 달라집니다(4-3-3의 FW 3 → 3-5-2의 FW 2). 인덱스를
 * 그대로 두면 공격수가 수비 슬롯에 남아 사용자가 하지 않은 선택이 값에 반영됩니다.
 * `assignSquad`로 다시 세우되, **역할이 모자라 어긋난 자리는 숨기지 않습니다** — 그 비용은
 * §4.4 페널티가 값으로 드러냅니다 (`geometry.assignSquad` 주석과 같은 원칙).
 */
function lineupOf(formationId: FormationId, currentIds?: readonly string[]): string[] {
  const slots = getFormation(formationId).slots;
  if (!currentIds) return defaultLineup(slots).map((player) => player.id);

  const players: Player[] = [];
  for (const id of currentIds) {
    const player = getPlayer(id);
    // 알 수 없는 id가 하나라도 있으면 통째로 기본 배정 — 절반만 살리면 누구의 전술도 아닌
    // 라인업이 된다 (`share/lineup.resolveLineup`과 같은 판단)
    if (!player) return defaultLineup(slots).map((entry) => entry.id);
    players.push(player);
  }
  if (players.length !== slots.length) return defaultLineup(slots).map((entry) => entry.id);

  return assignSquad(slots, players).map((player) => player.id);
}

/**
 * 공유 링크가 준 선발을 **순서 그대로** 받아들인다 (F17 · F13-R2)
 *
 * `lineupOf`와 달리 `assignSquad`를 돌리지 않습니다. 링크에 실린 것은 "누가 어느 자리에
 * 섰는가"이고, 그것을 다시 배정하면 보낸 사람과 받은 사람의 화면이 달라집니다 — 공유의
 * 요점이 깨집니다. 대신 실재 여부와 중복만 검사하고, 어긋나면 통째로 기본 배정입니다.
 */
function sanitizeLineup(formationId: FormationId, ids?: readonly string[]): string[] {
  const slots = getFormation(formationId).slots;
  const fallback = () => defaultLineup(slots).map((player) => player.id);
  if (!ids || ids.length !== slots.length) return fallback();

  const seen = new Set<string>();
  for (const id of ids) {
    if (!getPlayer(id) || seen.has(id)) return fallback();
    seen.add(id);
  }
  return [...ids];
}

/** 되돌리기가 나간 선수 한 명을 벤치로 되돌릴 때 — 같은 id가 두 번 들어갈 일은 없다 */
function withoutOnce(ids: readonly string[], id: string): string[] {
  const at = ids.lastIndexOf(id);
  if (at === -1) return [...ids];
  return [...ids.slice(0, at), ...ids.slice(at + 1)];
}

function defaultSnapshot(): TacticsSnapshot {
  const formationId = defaults.formationId;
  return {
    formationId,
    positions: positionsOf(formationId),
    sliders: { ...defaults.sliders },
    lineup: lineupOf(formationId),
  };
}

const initialState = {
  formationId: defaults.formationId,
  positions: positionsOf(defaults.formationId),
  sliders: defaults.sliders,
  lineup: lineupOf(defaults.formationId),
  selectedTokenIndex: null,
  baseline: defaultSnapshot(),
  history: [],
  outgoing: [],
} satisfies Pick<
  TacticsState,
  | 'formationId'
  | 'positions'
  | 'sliders'
  | 'lineup'
  | 'selectedTokenIndex'
  | 'baseline'
  | 'history'
  | 'outgoing'
>;

export const useTacticsStore = create<TacticsState>()((set) => ({
  ...initialState,

  setFormation: (id) =>
    set((state) => {
      // 같은 프리셋을 다시 고르면 아무 일도 하지 않는다 — 좌표를 되돌려 놓는 부작용이 생기고,
      // 이력에는 "4-3-3 → 4-3-3"이라는 읽을 가치 없는 줄이 남는다
      if (id === state.formationId) return state;

      const before = snapshotOf(state);
      return {
        formationId: id,
        positions: positionsOf(id),
        // 고른 11명은 유지한다 — 포메이션을 바꿨다고 선수 선택이 사라지면 조작이 지워진다
        lineup: lineupOf(id, state.lineup),
        selectedTokenIndex: null,
        history: appendEntry(state.history, {
          event: {
            id: nextEventId(state.history),
            kind: 'formation',
            from: state.formationId,
            to: id,
          },
          before,
        }),
      };
    }),

  movePlayer: (index, position) =>
    set((state) => {
      if (index < 0 || index >= state.positions.length) {
        return state;
      }
      const from = state.positions[index];
      if (!from) return state;

      // 피치 밖으로 나가는 좌표는 저장 단계에서 잘라 낸다 — 좌표가 오염되면
      // 조정 계층의 배치 파생 지표까지 함께 오염된다 (구현규약 §5-2)
      const to = {
        x: Math.min(1, Math.max(0, position.x)),
        y: Math.min(1, Math.max(0, position.y)),
      };
      // 제자리 드롭은 조작이 아니다 — 기록하면 되돌려도 화면이 그대로인 줄이 쌓인다
      if (to.x === from.x && to.y === from.y) return state;

      const before = snapshotOf(state);
      const positions = [...state.positions];
      positions[index] = to;
      return {
        positions,
        history: appendEntry(state.history, {
          event: { id: nextEventId(state.history), kind: 'move', slotIndex: index, from, to },
          before,
        }),
      };
    }),

  setSlider: (key, value) =>
    set((state) => {
      const to = Math.min(100, Math.max(0, Math.round(value)));
      const from = state.sliders[key];
      // 같은 값이 다시 오는 것은 드래그 중 흔하다. 기록하면 이력이 잡음으로 덮인다
      if (to === from) return state;

      const before = snapshotOf(state);
      return {
        sliders: { ...state.sliders, [key]: to },
        history: appendEntry(state.history, {
          event: { id: nextEventId(state.history), kind: 'slider', key, from, to },
          before,
        }),
      };
    }),

  selectToken: (index) => set({ selectedTokenIndex: index }),

  /**
   * 교체 (F17 · 규칙은 F19)
   *
   * 이미 선발인 선수를 다시 넣으면 **아무 일도 하지 않습니다.** 같은 선수가 두 자리에 서는
   * 상태는 축구에 없고, 그 배열로 계산한 능력 합은 실재하지 않는 팀의 값이 됩니다.
   * 자리 맞바꿈이 필요하면 벤치를 거치는 두 번의 교체로 표현됩니다.
   *
   * **한 번 나간 선수는 돌아오지 않습니다** (IFAB Law 3 — return substitution은 유소년·
   * 베테랑·장애인·그래스루트 축구에만 허용). 화면은 그 선수를 지우지 않고 **이유를 붙여**
   * 남겨 둡니다 — 목록에서 사라지면 "왜 없지"가 되고, 이유 없이 눌리지 않으면 고장으로
   * 읽힙니다. 되돌리기·초기화가 탈출 경로입니다.
   */
  substitute: (slotIndex, playerId) =>
    set((state) => {
      if (slotIndex < 0 || slotIndex >= state.lineup.length) return state;
      const outId = state.lineup[slotIndex];
      if (!outId || outId === playerId) return state;
      if (state.lineup.includes(playerId)) return state;
      if (!getPlayer(playerId)) return state;
      // F19-R2 — 재입장 금지
      if (state.outgoing.includes(playerId)) return state;
      // F19-R3 — 교체 인원 상한
      if (state.outgoing.length >= MAX_SUBSTITUTIONS) return state;

      const before = snapshotOf(state);
      const lineup = [...state.lineup];
      lineup[slotIndex] = playerId;
      return {
        lineup,
        outgoing: [...state.outgoing, outId],
        history: appendEntry(state.history, {
          event: {
            id: nextEventId(state.history),
            kind: 'substitute',
            slotIndex,
            outId,
            inId: playerId,
          },
          before,
        }),
      };
    }),

  /**
   * 되돌리기 (F19)
   *
   * 스냅샷을 통째로 되돌려 놓습니다. 되돌린 것이 교체였다면 그 선수는 **다시 벤치로**
   * 돌아옵니다 — 되돌리기는 "그 교체를 하지 않은 것으로 한다"이지 "나간 선수를 다시
   * 넣는다"가 아니므로, 경기 규칙과 충돌하지 않습니다.
   */
  undo: () =>
    set((state) => {
      const last = state.history[state.history.length - 1];
      if (!last) return state;

      return {
        ...snapshotOf(last.before),
        history: state.history.slice(0, -1),
        outgoing:
          last.event.kind === 'substitute'
            ? withoutOnce(state.outgoing, last.event.outId)
            : state.outgoing,
        // 포메이션이 함께 되돌아가면 옛 인덱스가 다른 자리를 가리킨다
        selectedTokenIndex: null,
      };
    }),

  resetTactics: () =>
    set((state) => ({
      ...snapshotOf(state.baseline),
      history: [],
      outgoing: [],
      selectedTokenIndex: null,
    })),

  /**
   * 공유 링크 상태 이어받기 (F08-R6)
   *
   * 좌표를 여기서 한 번 더 자르는 이유: `decodeShareState`가 이미 클램프하지만(F13-R5),
   * 이 액션은 코덱 말고 다른 곳에서도 불릴 수 있고 **스토어의 불변식은 스토어가 지키는
   * 것**이 `movePlayer`와 같은 규칙이기 때문입니다. 슬롯 수가 모자란 입력은 프리셋 좌표로
   * 채워 11명이 깨지지 않게 합니다.
   *
   * **이력은 링크에 실리지 않습니다** (F19-R6). F13 v2는 고정 40바이트이고 "길이가 곧
   * 스키마"라는 것이 그 검증 근거라, 가변 길이 이력을 실으면 근거가 통째로 무너집니다.
   * 받은 사람은 **빈 이력으로 시작**하고, 그의 초기화 지점은 링크가 준 이 전술입니다.
   */
  hydrate: ({ formationId, positions, sliders, lineup }) => {
    const preset = positionsOf(formationId);
    const next: TacticsSnapshot = {
      formationId,
      lineup: sanitizeLineup(formationId, lineup),
      positions: preset.map((fallback, index) => {
        const given = positions[index];
        if (!given) return fallback;
        return {
          x: Math.min(1, Math.max(0, given.x)),
          y: Math.min(1, Math.max(0, given.y)),
        };
      }),
      sliders: {
        lineHeight: Math.min(100, Math.max(0, Math.round(sliders.lineHeight))),
        pressing: Math.min(100, Math.max(0, Math.round(sliders.pressing))),
        width: Math.min(100, Math.max(0, Math.round(sliders.width))),
        tempo: Math.min(100, Math.max(0, Math.round(sliders.tempo))),
      },
    };

    set({
      ...snapshotOf(next),
      baseline: snapshotOf(next),
      history: [],
      outgoing: [],
      selectedTokenIndex: null,
    });
  },

  reset: () =>
    set({
      ...initialState,
      positions: positionsOf(defaults.formationId),
      lineup: lineupOf(defaults.formationId),
      baseline: defaultSnapshot(),
      history: [],
      outgoing: [],
    }),
}));
