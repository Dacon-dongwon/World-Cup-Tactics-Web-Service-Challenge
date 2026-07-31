/**
 * 내 전술 카드 — **단일 사양** (F16)
 *
 * 명세: [F16](../../../docs/planning/features/version1.0/F16_내_전술_카드.md) ·
 * 근거: [P8](../../../docs/research/findings/P8-공유결과화면.md)
 *
 * ## 왜 컴포넌트가 아니라 여기서 시작하는가
 *
 * F16 §4가 "화면 카드와 OG 카드는 동일 레이아웃 사양 공유 — 이중 구현이되 단일 디자인
 * 명세"로 정합니다. 화면은 React DOM으로, OG는 satori로 그리므로 **컴포넌트를 공유할 수는
 * 없지만 값은 공유할 수 있습니다.** 두 그림이 같은 모델을 받으면 "같은 경기의 두 카드를
 * 나란히 비교"(F16 GWT)가 구조적으로 성립합니다. 문구·수치가 갈라지는 경로를 없앱니다.
 *
 * ## 경기 식별자와 모드 배지를 **둘 다** 두는 이유
 *
 * F16-R2는 "경기 식별자를 항상 포함", F16-R4는 "자유 전술이면 식별자 자리에 배지"입니다.
 * 그런데 S1의 자유 전술도 **확률은 특정 상대 기준으로 계산됩니다**(`defaults.opponentMatchId`).
 * 식별자를 배지로 갈아 끼우면 그 카드는 "무엇을 상대로 62%인지" 말하지 않게 되고, R2가
 * 지키려던 비교 가능성("같은 멕시코전, 다른 전술")이 자유 전술 카드에서만 사라집니다.
 *
 * → 식별자 줄은 항상 두고(R2), 모드는 **별도 배지**로 적습니다(R4의 "빈 영역 금지"를 충족).
 * 자유 전술 카드는 "체코전 · 자유 전술", 개입 카드는 "체코전 · 63′ 개입"이 됩니다.
 */

import { defaults, getFormation, getMatch, playersFile } from '@/lib/data';
import { changedSlotCount, resolveLineup } from '@/lib/share/lineup';
import { SLIDER_LABEL, qualitativeLabel } from '@/lib/tactics/preview';
import { SLIDER_CODES, type ShareState } from '@/lib/share/state';
import type { MatchId, Player, Position, PositionRole, SliderKey } from '@/types/data';

export interface CardSliderRow {
  key: SliderKey;
  /** 감독 용어 라벨 (ADR-002) */
  label: string;
  value: number;
  /** "높음" 등 — 수치 없이도 읽히게 하는 질적 표기 */
  qualitative: string;
}

export interface TacticsCardModel {
  /** "4-3-3" */
  formationLabel: string;
  /** 미니맵 토큰 좌표 (정규화) */
  positions: Position[];
  /** 슬롯 역할 — 미니맵 토큰의 포지션 4색 */
  slotRoles: PositionRole[];
  /** "체코" — 국가명 표기는 허용 (P7) */
  opponentName: string;
  /** flag-icons 코드 (MIT) */
  opponentFlagCode: string;
  /** "조별리그 1차전" */
  roundLabel: string;
  /** "자유 전술" 또는 "63′ 개입" — 빈 문자열이 되지 않는다 (F16-R4) */
  modeBadge: string;
  sliders: CardSliderRow[];
  /**
   * 기본 배정 대비 바뀐 자리 수 (F17)
   *
   * 0이면 카드에 줄이 생기지 않습니다 — "선발 변경 0명"은 정보가 아니라 잡음이고,
   * 교체를 하지 않은 카드가 기존 카드와 같은 모양이어야 비교 축이 흔들리지 않습니다.
   */
  substitutionCount: number;
  /** 선발 11명 — 슬롯 순서. 화면 카드가 이름을 적을 때 쓴다 */
  lineup: Player[];
}

/** 라운드 표기 — 우리 데이터는 조별리그 3경기뿐이라 여기서 끝난다 */
function roundLabelOf(round: 1 | 2 | 3): string {
  return `조별리그 ${round}차전`;
}

/**
 * 공유 상태 → 카드 모델
 *
 * ## 확률이 인자가 아닌 이유
 *
 * 카드의 **서술 요소는 URL만으로 전부 결정됩니다** — 배치·포메이션·지시·상대·모드. 확률만
 * 재추론을 기다립니다(F13-R2). 확률을 이 모델에 넣으면 "확률이 없으면 카드도 없다"가 되어
 * S3가 1초 동안 빈 화면이 됩니다(화면흐름 — 빈 상태는 설계상 부재). 분리해 두면 카드는
 * 즉시 그려지고 밴드 자리만 "곧 표시됩니다"로 남습니다.
 *
 * 상대가 비어 있는 링크(F13-R6로 리플레이가 떨어져 나간 경우 등)는 기본 상대로 채웁니다.
 * 코덱이 JSON을 읽지 않으므로 그 기본값을 넣는 곳이 여기입니다.
 */
export function buildCardModel(state: ShareState): TacticsCardModel {
  const matchId: MatchId = state.opponentMatchId ?? defaults.opponentMatchId;
  const match = getMatch(matchId);
  const opponent = playersFile.teams.find((team) => team.id === match.opponentId);
  const formation = getFormation(state.formationId);
  // F17 — 링크가 선발을 말하지 않으면(v1) 기본 배정. 화면·OG가 같은 함수를 쓴다
  const lineup = resolveLineup(state.lineup, formation.slots);

  return {
    formationLabel: formation.label,
    lineup,
    substitutionCount: changedSlotCount(lineup, formation.slots),
    positions: state.positions,
    slotRoles: formation.slots.map((slot) => slot.role),
    opponentName: opponent?.nameKo ?? '상대',
    opponentFlagCode: opponent?.flagCode ?? '',
    roundLabel: roundLabelOf(match.round),
    modeBadge:
      state.interventionMinute === null ? '자유 전술' : `${state.interventionMinute}′ 개입`,
    sliders: SLIDER_CODES.map((key) => ({
      key,
      label: SLIDER_LABEL[key],
      value: state.sliders[key],
      qualitative: qualitativeLabel(state.sliders[key]),
    })),
  };
}

/** "체코전 · 조별리그 1차전" — 카드·이모지 그리드·OG가 공유하는 한 줄 */
export function matchLine(model: TacticsCardModel): string {
  return `${model.opponentName}전 · ${model.roundLabel}`;
}

/** "라인 높이 높음 · 압박 강도 보통 · …" — 수치 없이 성향만 */
export function sliderLine(model: TacticsCardModel): string {
  return model.sliders.map((row) => `${row.label} ${row.qualitative}`).join(' · ');
}
