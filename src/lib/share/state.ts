/**
 * 전술 상태 URL 인코딩 (F13)
 *
 * 명세: [F13](../../../docs/planning/features/version1.0/F13_전술상태_URL_인코딩.md) ·
 * 근거: [P8](../../../docs/research/findings/P8-공유결과화면.md) ·
 * [P17](../../../docs/research/findings/P17-공유기술실측.md)
 *
 * ## 이 파일이 유일한 스키마다
 *
 * F14(OG 이미지)는 서버에서, F15(공유 실행)는 브라우저에서 같은 문자열을 다룹니다.
 * 파서가 둘이면 한쪽만 고쳐진 채로 배포되는 날이 옵니다 — **인코딩·디코딩 모두 여기서만**
 * 합니다. 그래서 이 파일은 `@/lib/data`(JSON)를 import하지 않습니다. Node·브라우저·
 * 이미지 렌더 어디서 불러도 같은 결과가 나와야 하기 때문입니다.
 *
 * ## 왜 JSON이 아니라 고정 바이트 배치인가
 *
 * P17이 URL 길이를 실측해 "2,000자 안전선, 우리 설계는 그 1/13"이라고 확정했으므로 길이는
 * 제약이 아닙니다. 그런데도 바이트 배치를 쓰는 이유는 **길이가 아니라 검증**입니다.
 * JSON은 임의의 키·중첩·타입을 실을 수 있어 파서가 화이트리스트 검사를 따로 해야 하지만,
 * 고정 29바이트는 **길이가 곧 스키마**라 "필드가 하나 더 있는 입력"이 존재할 수 없습니다
 * (F13 §8 보안 경계 — 화이트리스트 스키마 검증만).
 *
 * ```
 * v2.<base64url 54자>
 *  byte 0      포메이션 코드      FORMATION_CODES 인덱스
 *  byte 1..22  좌표 11쌍(x,y)     각 0~100 정수 (정규화 0~1의 양자화)
 *  byte 23..26 슬라이더 4값       SLIDER_CODES 순서, 0~100
 *  byte 27     상대 경기 코드      0 = 미지정, 1~3 = MATCH_CODES
 *  byte 28     개입 분            0~90 = 리플레이 개입, 255 = 자유 전술
 *  byte 29..39 선발 11명 코드     0~25 = 한국 스쿼드 일련번호, 255 = 기본 배정 (F17)
 * ```
 *
 * ## v1(29바이트)을 계속 읽는다
 *
 * F17이 선발 11명을 실으면서 길이가 29 → 40으로 늘었습니다. 여기서 v1을 버리면 **이미
 * 배포돼 유통 중인 링크와 그 OG 미리보기가 통째로 죽습니다.** 버전이 곧 길이이므로 분기는
 * 한 줄이고, v1은 "선발을 말하지 않은 링크"(`lineup: null`)로 읽습니다 — 호출자가 기본
 * 배정으로 채웁니다. 새 링크는 전부 v2로 발행됩니다.
 *
 * ## 관용의 원칙 — 못 읽으면 기본값, 읽히면 최대한 살린다
 *
 * F13-R3~R6은 전부 "크래시 금지"의 변주입니다. 버전이 다르거나 형식이 깨지면 통째로
 * 포기하고(`ok: false`), **값만 범위를 벗어난 경우는 잘라서 복원**합니다(`repairs`).
 * 어느 쪽이었는지를 호출자가 알아야 안내 문구를 고를 수 있으므로 결과 타입으로 구분합니다.
 */

import type { FormationId, MatchId, Position, SliderKey, Sliders } from '@/types/data';

/* ---------------------------------------------------------------------------
 * 스키마 상수 — **순서가 곧 프로토콜이다**
 * ------------------------------------------------------------------------- */

/**
 * 포메이션 코드표.
 *
 * `formations.json`의 배열 순서를 쓰지 않습니다. 데이터 파일의 정렬이 바뀌면 이미 발행된
 * 링크가 전부 다른 포메이션으로 복원되기 때문입니다. 코드값은 데이터가 아니라 프로토콜이라
 * 여기 박아 두고, 새 포메이션은 **뒤에만** 추가합니다.
 */
export const FORMATION_CODES: readonly FormationId[] = ['f433', 'f442', 'f343', 'f352'];

/** 경기 코드표 — 0은 "미지정"이므로 인덱스에 1을 더해 싣는다 */
export const MATCH_CODES: readonly MatchId[] = ['cze', 'mex', 'rsa'];

/** 슬라이더 직렬화 순서 — `SLIDER_KEYS`(화면 순서)와 별개로 고정한다 */
export const SLIDER_CODES: readonly SliderKey[] = ['lineHeight', 'pressing', 'width', 'tempo'];

/** 새 링크를 발행할 때 쓰는 버전. 디코드는 `PAYLOAD_BYTES`의 키를 전부 받는다 */
export const SHARE_VERSION = 'v2';

/** 좌표·슬라이더 양자화 상한 (0~100 정수) */
const QUANT_MAX = 100;

/** 개입 분 상한 — 종료 휘슬 이후를 링크로 밀어 넣지 못하게 한다 */
const MAX_MINUTE = 90;

/** "개입 없음" 센티넬. 0분은 유효한 값이라 0을 쓸 수 없다 */
const NO_MINUTE = 255;

const SLOT_COUNT = 11;

/** 상대 경기 코드가 앉는 자리 — v1·v2 공통 */
const MATCH_BYTE = 1 + SLOT_COUNT * 2 + SLIDER_CODES.length;
/** 개입 분 */
const MINUTE_BYTE = MATCH_BYTE + 1;
/** 선발 11명이 시작하는 자리 (v2 전용) */
const LINEUP_OFFSET = MINUTE_BYTE + 1;

/**
 * 버전별 길이표 — **길이가 곧 스키마다**
 *
 * 이 표에 없는 버전이면 F13-R4(안전 폴백)로 갑니다. 새 버전을 추가할 때는 여기에 한 줄만
 * 넣으면 되고, 그것이 이 코덱에 버전 분기가 흩어지지 않게 하는 장치입니다.
 */
const PAYLOAD_BYTES: Readonly<Record<string, number>> = {
  v1: LINEUP_OFFSET,
  v2: LINEUP_OFFSET + SLOT_COUNT,
};

/** 한국 스쿼드 인원 — 선발 코드의 상한 (0~25) */
const SQUAD_SIZE = 26;

/** "선발을 말하지 않음" 센티넬. 0은 유효한 선수 코드라 0을 쓸 수 없다 */
const NO_PLAYER = 255;

/* ---------------------------------------------------------------------------
 * 타입
 * ------------------------------------------------------------------------- */

export interface ShareState {
  formationId: FormationId;
  /** 길이 11, 정규화 좌표 (`tacticsStore.positions`와 같은 좌표계) */
  positions: Position[];
  sliders: Sliders;
  /**
   * 확률이 어느 상대를 기준으로 계산됐는가.
   *
   * `null`은 "링크가 상대를 말하지 않았다"는 뜻이고, 기본 상대를 채우는 것은 호출자 몫입니다
   * — 기본값은 `defaults.json`에 있고 이 파일은 JSON을 읽지 않기 때문입니다.
   */
  opponentMatchId: MatchId | null;
  /** 리플레이 개입 분. `null`이면 자유 전술(S1) */
  interventionMinute: number | null;
  /**
   * 선발 11명의 한국 스쿼드 코드(0~25), 슬롯 순서 (F17).
   *
   * `null`은 "링크가 선발을 말하지 않았다"는 뜻이고 — v1 링크가 전부 그렇습니다 — 기본
   * 배정으로 채우는 것은 호출자 몫입니다. `opponentMatchId`가 `null`일 때와 같은 규약으로,
   * 이 파일이 `players.json`을 읽지 않기 때문입니다.
   */
  lineup: number[] | null;
}

/** 값을 살리려고 잘라 낸 흔적 — 화면이 "일부만 복원됐다"고 말할 근거 */
export type ShareRepair =
  | 'coordinate-clamped'
  | 'slider-clamped'
  | 'minute-clamped'
  | 'replay-dropped'
  /** 선발 코드가 범위 밖이거나 같은 선수가 두 번 — 전체를 기본 배정으로 되돌렸다 (F17) */
  | 'lineup-dropped';

export type ShareDecodeResult =
  | { ok: true; state: ShareState; repairs: readonly ShareRepair[] }
  /** `version` = 미지원 버전(F13-R4) · `format` = 손상·변조(F13-R3) */
  | { ok: false; reason: 'version' | 'format' };

/* ---------------------------------------------------------------------------
 * base64url — 의존성 없이 직접 만든다
 * ------------------------------------------------------------------------- */

/**
 * `Buffer`(Node)도 `btoa`(브라우저)도 쓰지 않습니다. 이 코덱은 Node·브라우저·이미지 렌더
 * 세 곳에서 도는데, `btoa`는 바이너리 문자열을 요구하고 `Buffer`는 브라우저에 없습니다.
 * 두 경로를 분기하면 한쪽만 테스트되는 코드가 생깁니다 — 39자짜리 변환에 그럴 이유가 없습니다.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const REVERSE = new Map<string, number>(
  ALPHABET.split('').map((character, index) => [character, index]),
);

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += ALPHABET[b0 >> 2];
    out += ALPHABET[((b0 & 0b11) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 === undefined) break;
    out += ALPHABET[((b1 & 0b1111) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 === undefined) break;
    out += ALPHABET[b2 & 0b111111];
  }
  return out;
}

/** 알파벳 밖 문자가 하나라도 있으면 `null` — 조용히 무시하면 변조가 통과한다 */
function fromBase64Url(text: string): Uint8Array | null {
  // 길이 %4 === 1 은 base64로 만들어질 수 없는 길이다
  if (text.length % 4 === 1) return null;

  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bitBuffer = 0;
  let bitCount = 0;
  let written = 0;

  for (const character of text) {
    const value = REVERSE.get(character);
    if (value === undefined) return null;
    bitBuffer = (bitBuffer << 6) | value;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      bytes[written] = (bitBuffer >> bitCount) & 0xff;
      written += 1;
    }
  }

  return bytes.subarray(0, written);
}

/* ---------------------------------------------------------------------------
 * 인코딩
 * ------------------------------------------------------------------------- */

function quantize(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(QUANT_MAX, Math.max(0, Math.round(value * QUANT_MAX)));
}

function quantizeSlider(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(QUANT_MAX, Math.max(0, Math.round(value)));
}

/** `v2.<base64url>` — URL 경로 세그먼트에 그대로 들어가는 문자열 */
export function encodeShareState(state: ShareState): string {
  const bytes = new Uint8Array(LINEUP_OFFSET + SLOT_COUNT);

  const formationIndex = FORMATION_CODES.indexOf(state.formationId);
  // 알 수 없는 포메이션은 코드표의 첫 값으로 적는다. 링크를 못 만드는 것보다 낫고,
  // 타입상 도달 불가능한 분기다 (FormationId는 코드표와 같은 4종)
  bytes[0] = formationIndex >= 0 ? formationIndex : 0;

  for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
    const position = state.positions[slot];
    bytes[1 + slot * 2] = quantize(position?.x ?? 0.5);
    bytes[2 + slot * 2] = quantize(position?.y ?? 0.5);
  }

  SLIDER_CODES.forEach((key, index) => {
    bytes[1 + SLOT_COUNT * 2 + index] = quantizeSlider(state.sliders[key]);
  });

  const matchIndex = state.opponentMatchId ? MATCH_CODES.indexOf(state.opponentMatchId) : -1;
  bytes[MATCH_BYTE] = matchIndex >= 0 ? matchIndex + 1 : 0;

  const minute = state.interventionMinute;
  bytes[MINUTE_BYTE] =
    minute === null || !Number.isFinite(minute)
      ? NO_MINUTE
      : Math.min(MAX_MINUTE, Math.max(0, Math.round(minute)));

  // F17 — 선발을 말하지 않는 상태는 11칸 전부 센티넬. 링크는 여전히 v2 길이를 유지하므로
  // "길이가 곧 스키마"가 깨지지 않는다
  for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
    const code = state.lineup?.[slot];
    bytes[LINEUP_OFFSET + slot] =
      code === undefined || !Number.isFinite(code) || code < 0 || code >= SQUAD_SIZE
        ? NO_PLAYER
        : Math.round(code);
  }

  return `${SHARE_VERSION}.${toBase64Url(bytes)}`;
}

/** 공유 URL 경로 — 도메인은 붙이지 않는다(수신 환경마다 오리진이 다르다) */
export function shareStatePath(state: ShareState): string {
  return `/t/${encodeShareState(state)}`;
}

/* ---------------------------------------------------------------------------
 * 디코딩
 * ------------------------------------------------------------------------- */

/**
 * F13-R3·R4·R5·R6의 구현체.
 *
 * 예외를 던지지 않습니다 — 이 함수의 호출자는 전부 화면이고, 화면이 던져야 할 것은
 * 오류가 아니라 기본 상태이기 때문입니다.
 */
export function decodeShareState(raw: string): ShareDecodeResult {
  const separator = raw.indexOf('.');
  if (separator <= 0) return { ok: false, reason: 'format' };

  const version = raw.slice(0, separator);
  // F13-R4 — 길이표에 없는 버전(미래 버전·오타)은 크래시하지 않고 안내로 끝난다
  const expectedBytes = PAYLOAD_BYTES[version];
  if (expectedBytes === undefined) return { ok: false, reason: 'version' };

  const bytes = fromBase64Url(raw.slice(separator + 1));
  // 길이가 곧 스키마다. 한 바이트라도 모자라거나 남으면 그 버전의 문자열이 아니다
  if (!bytes || bytes.length !== expectedBytes) return { ok: false, reason: 'format' };

  const repairs = new Set<ShareRepair>();

  const formationId = FORMATION_CODES[bytes[0] ?? 0];
  // 코드표 밖의 포메이션은 좌표 11개의 의미 자체가 달라지므로 클램프로 살릴 수 없다
  if (!formationId) return { ok: false, reason: 'format' };

  const positions: Position[] = [];
  for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
    const rawX = bytes[1 + slot * 2] ?? 0;
    const rawY = bytes[2 + slot * 2] ?? 0;
    if (rawX > QUANT_MAX || rawY > QUANT_MAX) repairs.add('coordinate-clamped');
    positions.push({
      x: Math.min(QUANT_MAX, rawX) / QUANT_MAX,
      y: Math.min(QUANT_MAX, rawY) / QUANT_MAX,
    });
  }

  const sliders = { lineHeight: 50, pressing: 50, width: 50, tempo: 50 } satisfies Sliders;
  SLIDER_CODES.forEach((key, index) => {
    const value = bytes[1 + SLOT_COUNT * 2 + index] ?? 50;
    if (value > QUANT_MAX) repairs.add('slider-clamped');
    sliders[key] = Math.min(QUANT_MAX, value);
  });

  const matchCode = bytes[MATCH_BYTE] ?? 0;
  const opponentMatchId = matchCode >= 1 ? (MATCH_CODES[matchCode - 1] ?? null) : null;

  const rawMinute = bytes[MINUTE_BYTE] ?? NO_MINUTE;
  let interventionMinute: number | null = null;
  if (rawMinute !== NO_MINUTE) {
    if (opponentMatchId === null) {
      // F13-R6 — 어느 경기인지 모르는 개입은 복원할 대상이 없다. 전술만 살린다
      repairs.add('replay-dropped');
    } else {
      if (rawMinute > MAX_MINUTE) repairs.add('minute-clamped');
      interventionMinute = Math.min(MAX_MINUTE, rawMinute);
    }
  }

  /*
    F17 선발 — v1 링크에는 이 구간이 없으므로 `null`(기본 배정)로 남는다.

    한 칸이라도 어긋나면 **11명 전체를 버립니다.** 어긋난 자리만 기본 배정으로 메우면
    "링크가 지정한 선발"과 "우리가 채운 선발"이 한 배열에 섞여, 그 배열로 계산한 확률이
    누구의 전술도 아닌 값이 됩니다. 전부 살리거나 전부 기본으로 돌리거나 둘 중 하나입니다.
  */
  let lineup: number[] | null = null;
  if (bytes.length >= LINEUP_OFFSET + SLOT_COUNT) {
    const codes: number[] = [];
    for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
      codes.push(bytes[LINEUP_OFFSET + slot] ?? NO_PLAYER);
    }
    // 센티넬은 "선발을 말하지 않는 링크"라 정상 입력이다 — repair가 아니다
    if (!codes.includes(NO_PLAYER)) {
      const unique = new Set(codes);
      if (codes.every((code) => code < SQUAD_SIZE) && unique.size === SLOT_COUNT) {
        lineup = codes;
      } else {
        // 범위 밖이거나 같은 선수가 두 자리에 선 상태 — 존재할 수 없는 스쿼드
        repairs.add('lineup-dropped');
      }
    }
  }

  return {
    ok: true,
    state: { formationId, positions, sliders, opponentMatchId, interventionMinute, lineup },
    repairs: [...repairs],
  };
}
