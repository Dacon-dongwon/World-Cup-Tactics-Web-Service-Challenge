/**
 * 정적 데이터 타입 — 데이터 설계 v1.0 §2 이식본
 *
 * 이 파일은 `docs/planning/data/version1.0/데이터_설계_v1_0.md` §2의 TS 시그니처를
 * **그대로 옮긴 것**입니다. 임의로 필드를 늘리거나 이름을 바꾸지 않습니다.
 * 스펙을 바꿔야 한다면 문서를 먼저 고치는 것이 아니라 변경 노트에 적고
 * B8의 v1.1 일괄 버전업에서 반영합니다 (전역 §7.1 작업 중 버전업 금지).
 *
 * **실명 필드가 없는 것이 이 파일의 핵심 안전장치입니다.** `Player`에는
 * `displayName`(완전 가공명) 하나뿐이고 실명을 담을 자리가 없으므로,
 * 타입 수준에서 P7(퍼블리시티권) 위반 경로가 닫힙니다.
 *
 * 런타임 검증(Zod)은 `src/lib/schema.ts`에 있습니다 — 타입은 컴파일 타임에만
 * 존재하므로, JSON이라는 외부 경계는 스키마로 한 번 더 좁힙니다 (구현규약 §6).
 */

/* ---------------------------------------------------------------------------
 * §2.1 players.json
 * ------------------------------------------------------------------------- */

export type TeamId = 'kor' | 'cze' | 'mex' | 'rsa';

/** 포지션 역할 — 선수와 슬롯이 같은 열거값을 공유한다 (G2 정합 검사 대상) */
export type PositionRole = 'GK' | 'DF' | 'MF' | 'FW';

export interface Team {
  id: TeamId;
  /** "대한민국" 등 국가명 — 국가명 표기는 허용 (P7) */
  nameKo: string;
  /** flag-icons 코드 (MIT) */
  flagCode: string;
}

export interface Player {
  /** "kor-01" ~ — 등번호가 아닌 일련번호 (연상 차단, ADR-005) */
  id: string;
  teamId: TeamId;
  /** 완전 가공명 — 생성·검증 규칙은 가공명_체계_v1_0.md */
  displayName: string;
  position: PositionRole;
  profile: {
    /** 0~100 — 다출처 대조로 직접 구성한 프로파일 (단일 소스 복제 아님, P10) */
    attack: number;
    defense: number;
    stamina: number;
    speed: number;
  };
}

export interface PlayersFile {
  teams: Team[];
  /** 한국 26명 + 상대 3팀은 이벤트 관련 선수만 [설계 결정] */
  players: Player[];
}

/* ---------------------------------------------------------------------------
 * §2.2 formations.json
 * ------------------------------------------------------------------------- */

export type FormationId = 'f433' | 'f442' | 'f343' | 'f352';

/**
 * 세부 포지션 약어 — 화면 토큰에 그대로 찍히는 값
 *
 * ## 등번호가 아니라 포지션인 이유
 *
 * ADR-005 결정 3이 등번호를 금지합니다 — "등번호+포지션 조합(예: 7번 FW)은 특정 선수
 * 연상 리스크". 포지션 약어는 **선수가 아니라 슬롯에 붙으므로** 그 경로가 아예 없습니다.
 * 같은 선수가 다른 포메이션에서는 다른 약어를 답니다.
 *
 * ## 좌우 접두사가 있는 이유
 *
 * `CB`가 둘, `CM`이 둘이면 "같은 글자 두 개"라는 원래 문제(가공명 성 첫 글자 충돌)가
 * 형태만 바꿔 되살아납니다. Football Manager가 쓰는 `DCL`/`DCR` 방식으로 좌우를 갈라
 * **한 포메이션 안에서 11개 약어가 전부 고유**하게 만듭니다.
 *
 * 표기 체계는 [Wikipedia 축구 포지션](https://en.wikipedia.org/wiki/Association_football_positions)의
 * 공용 약어입니다 — 특정 게임사 표기(EA의 `CAM`/`CDM`, Konami의 `-MF` 접미사)를 쓰지
 * 않습니다.
 */
export type PositionCode =
  | 'GK'
  | 'LB'
  | 'LCB'
  | 'CB'
  | 'RCB'
  | 'RB'
  | 'LWB'
  | 'RWB'
  | 'DM'
  | 'LCM'
  | 'RCM'
  | 'LM'
  | 'RM'
  | 'LW'
  | 'RW'
  | 'LST'
  | 'ST'
  | 'RST';

export interface PositionSlot {
  /** 0(GK) ~ 10 */
  slotIndex: number;
  /** 0~1 정규화 (좌 → 우) */
  x: number;
  /** 0~1 정규화 (자기 진영 → 상대 진영) */
  y: number;
  role: PositionRole;
  /** 세부 포지션 약어 — 같은 포메이션 안에서 유일하다 */
  code: PositionCode;
}

export interface Formation {
  /** ADR-003 확정 4종 */
  id: FormationId;
  /** "4-3-3" */
  label: string;
  /** 항상 길이 11 */
  slots: PositionSlot[];
}

export type FormationsFile = Formation[];

/* ---------------------------------------------------------------------------
 * §2.3 matches.json
 * ------------------------------------------------------------------------- */

export type MatchId = 'cze' | 'mex' | 'rsa';

export interface MatchEvent {
  /** P11·P13 확정 분만. 확정 안 된 이벤트는 행이 없다 (F10-R3) */
  minute: number;
  /** 경고(card)는 P13 확정 전까지 타입 자체를 정의하지 않음 */
  type: 'goal' | 'sub';
  team: 'kor' | 'opp';
  /** Player.id (가공명 참조) — 교체는 in/out 2행 [설계 결정] */
  playerId: string;
}

/**
 * 분 단위 확률 1점 (F12) — 빌드 타임 사전 계산
 *
 * **[변경노트] 데이터 설계 §2.3의 `winProb: number` 단일 필드를 3결과로 넓혔습니다.**
 * P20이 "축구의 시간축 승률 차트는 승·무·패 3계열이 표준"이라는 것을 1차 출처 3갈래로
 * 확인했고(538식 1계열은 무승부가 없는 종목의 관행), 승률 한 값만 저장하면 화면이
 * 무승부를 그릴 수 없습니다. 산출식은 P21 — `src/lib/winprob.ts`.
 */
export interface WinProbPoint {
  minute: number;
  win: number;
  draw: number;
  lose: number;
}

export interface Match {
  id: MatchId;
  opponentId: TeamId;
  round: 1 | 2 | 3;
  /** P11 확정: Estadio Akron(cze·mex) / Estadio BBVA(rsa) */
  venue: string;
  /**
   * 개최 도시 — P11이 정정한 "전 경기 멕시코 개최"를 화면이 스스로 드러내게 하는 필드.
   *
   * 코드에 `matchId → 도시` 표를 두면 F09-R2("카드는 matches.json에서만 렌더")를 어기고
   * 사실이 두 곳에 존재하게 된다. 도시는 경기의 속성이므로 경기 데이터가 갖는다.
   */
  city: string;
  /** 현지 일자 — 체코전은 현지 6/11 · KST 6/12 병기 (P11·P13) */
  dateLocal: string;
  dateKst: string;
  /** "2-1" (한국 기준 앞) */
  scoreline: string;
  /** 출처 라벨 필수 — 모델마다 값이 다르다는 것이 P13에서 실측됐다 (P11·P13) */
  xg?: { kor: number; opp: number; source: 'Opta' };
  events: MatchEvent[];
  /** B6에서 빌드타임 사전계산으로 채운다. B2 시점에는 빈 배열 */
  winProbTimeline: WinProbPoint[];
}

export type MatchesFile = Match[];

/* ---------------------------------------------------------------------------
 * §2.4 defaults.json
 * ------------------------------------------------------------------------- */

export type SliderKey = 'lineHeight' | 'pressing' | 'width' | 'tempo';

/** 4종 슬라이더 0~100. 50이 중앙값이고 이때 조정 계층은 항등이다 (구현규약 §5) */
export type Sliders = Record<SliderKey, number>;

export interface Defaults {
  /** ADR-004 */
  formationId: 'f433';
  sliders: Sliders;
  /** 기본 상대 = 체코 (가공명_체계 §5.2에서 게이트 해소) */
  opponentMatchId: MatchId;
  /**
   * 빌드 타임 산출 (F08-R1) — 첫 페인트에 이미 확률이 있게 하는 값.
   * B3에서 기준선 모델 산출물로 채운다. B2 시점에는 null.
   */
  precomputed: { win: number; draw: number; lose: number } | null;
}

/* ---------------------------------------------------------------------------
 * 파생 타입 — 스토어·조정 계층이 공유한다 (구현규약 §3·§5)
 * ------------------------------------------------------------------------- */

/** 피치 위 정규화 좌표. PositionSlot의 x·y와 같은 좌표계 */
export interface Position {
  x: number;
  y: number;
}

export interface Probabilities {
  win: number;
  draw: number;
  lose: number;
}
