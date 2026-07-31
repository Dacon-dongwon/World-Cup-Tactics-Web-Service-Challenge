/**
 * 공유 계층 테스트 (F13·F15·F16)
 *
 * 여기서 지키려는 것은 세 가지입니다.
 *
 * ① **손상된 링크가 화면을 죽이지 않는다** — F13-R3~R6은 전부 "크래시 금지"의 변주입니다.
 *    브라우저에서 재현하려면 URL을 손으로 고쳐 가며 눌러 봐야 하는 경로라, 여기서 바이트를
 *    직접 만들어 밟습니다.
 * ② **폴백 3계층이 실제로 갈라진다** — Firefox 데스크톱(시트 미지원)·클립보드 권한 거부는
 *    개발 기기에서 만들 수 없는 상태입니다. 능력 객체를 주입해 세 경로를 전부 통과시킵니다.
 * ③ **이모지 그리드에 스코어가 새지 않는다** — F15-R2의 스포일러 프리는 문자열 검사로만
 *    구조적으로 보장됩니다.
 *
 * ## base64url을 Node `Buffer`로 만드는 이유
 *
 * `state.ts`는 브라우저·Node 양쪽에서 도느라 base64url을 직접 구현합니다. 테스트가 그
 * 구현을 다시 쓰면 같은 실수를 두 번 해도 통과합니다. Node의 `Buffer`는 **독립 구현**이라
 * 인코더·디코더를 서로 대조하는 역할을 겸합니다.
 */

import { describe, expect, it } from 'vitest';
import {
  FORMATION_CODES,
  MATCH_CODES,
  SLIDER_CODES,
  decodeShareState,
  encodeShareState,
  shareStatePath,
  type ShareState,
} from '@/lib/share/state';
import { buildCardModel, matchLine, sliderLine } from '@/lib/share/card';
import { allocate100 } from '@/lib/prediction/allocate';
import { emojiGrid, shareText } from '@/lib/share/emoji';
import { copyShareText, shareFeedback, shareLink, type ShareCapabilities } from '@/lib/share/execute';
import { defaults, getFormation, matches } from '@/lib/data';
import type { Probabilities } from '@/types/data';

/** 좌표 양자화 단위(1/100)의 절반 — 왕복 오차 허용치 */
const QUANT_TOLERANCE = 0.005;

/** 기본 배정과 다른 선발 11명 — 왕복이 선발까지 보존하는지 보려면 기본값이면 안 된다 */
const sampleLineup = [2, 3, 5, 7, 9, 12, 14, 16, 21, 23, 25];

const sampleState: ShareState = {
  formationId: 'f352',
  positions: getFormation('f352').slots.map((slot) => ({ x: slot.x, y: slot.y })),
  sliders: { lineHeight: 72, pressing: 34, width: 50, tempo: 91 },
  opponentMatchId: 'mex',
  interventionMinute: 63,
  lineup: sampleLineup,
};

/**
 * **v1** 페이로드(29바이트)를 손으로 조립한다 — 정상 인코더로는 만들 수 없는 값을 넣기 위해.
 *
 * F17이 v2(40바이트)를 도입한 뒤에도 이 헬퍼는 v1로 남습니다. 아래 테스트들이 그대로
 * 통과한다는 사실 자체가 **이미 발행된 v1 링크가 계속 읽힌다**는 증거이기 때문입니다.
 */
function craft(bytes: number[]): string {
  return `v1.${Buffer.from(Uint8Array.from(bytes)).toString('base64url')}`;
}

/** v2 페이로드(40바이트)를 손으로 조립한다 */
function craftV2(bytes: number[]): string {
  return `v2.${Buffer.from(Uint8Array.from(bytes)).toString('base64url')}`;
}

/** 유효한 기본 v1 페이로드 (좌표·슬라이더 전부 50, 상대 cze, 개입 없음) */
function basePayload(): number[] {
  return [0, ...Array.from({ length: 22 }, () => 50), 50, 50, 50, 50, 1, 255];
}

/** 유효한 기본 v2 페이로드 = v1 + 선발 11칸 */
function basePayloadV2(lineup: number[] = sampleLineup): number[] {
  return [...basePayload(), ...lineup];
}

describe('F13 전술 상태 URL 인코딩', () => {
  it('R1·R2 — 왕복하면 포메이션·좌표·슬라이더·리플레이 컨텍스트가 보존된다', () => {
    const encoded = encodeShareState(sampleState);
    const result = decodeShareState(encoded);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.formationId).toBe('f352');
    expect(result.state.opponentMatchId).toBe('mex');
    expect(result.state.interventionMinute).toBe(63);
    expect(result.state.sliders).toEqual(sampleState.sliders);
    expect(result.repairs).toEqual([]);

    result.state.positions.forEach((position, index) => {
      const origin = sampleState.positions[index];
      expect(origin).toBeDefined();
      expect(Math.abs(position.x - (origin?.x ?? 0))).toBeLessThanOrEqual(QUANT_TOLERANCE);
      expect(Math.abs(position.y - (origin?.y ?? 0))).toBeLessThanOrEqual(QUANT_TOLERANCE);
    });
  });

  it('버전 프리픽스를 달고, P17 안전선(2,000자)의 한참 아래에 머문다', () => {
    const encoded = encodeShareState(sampleState);
    expect(encoded.startsWith('v2.')).toBe(true);
    expect(shareStatePath(sampleState)).toBe(`/t/${encoded}`);
    // 도메인(약 60자)을 더해도 안전선의 1/10 미만이어야 한다
    expect(encoded.length).toBeLessThan(64);
  });

  it('직접 조립한 base64url(Node Buffer)도 같은 스키마로 읽힌다', () => {
    const result = decodeShareState(craft(basePayload()));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.formationId).toBe(FORMATION_CODES[0]);
    expect(result.state.opponentMatchId).toBe(MATCH_CODES[0]);
    expect(result.state.interventionMinute).toBeNull();
  });

  it('R3 — 손상·변조된 문자열은 오류가 아니라 "읽을 수 없음"으로 끝난다', () => {
    for (const broken of ['', 'v1', 'v1.', 'v1.@@@@', 'v1.AAAA', '.AAAA', 'nonsense']) {
      const result = decodeShareState(broken);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.reason).toBe('format');
    }
  });

  it('R3 — 길이가 스키마와 다르면(바이트 과부족) 통과하지 못한다', () => {
    expect(decodeShareState(craft(basePayload().slice(0, 28))).ok).toBe(false);
    expect(decodeShareState(craft([...basePayload(), 0])).ok).toBe(false);
  });

  it('R4 — 길이표에 없는 버전은 크래시 없이 version으로 구분된다', () => {
    for (const prefix of ['v3.', 'v0.', 'x1.']) {
      const result = decodeShareState(craft(basePayload()).replace('v1.', prefix));
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.reason).toBe('version');
    }
  });

  it('F17 — v1 링크는 계속 읽히고, 선발만 "말하지 않음"으로 남는다', () => {
    // 이미 발행돼 유통 중인 링크가 죽지 않는다는 것이 이 테스트의 내용이다
    const result = decodeShareState(craft(basePayload()));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.lineup).toBeNull();
    expect(result.state.formationId).toBe(FORMATION_CODES[0]);
    expect(result.repairs).toEqual([]);
  });

  it('F17 — v2는 선발 11명을 그대로 왕복시킨다', () => {
    const result = decodeShareState(encodeShareState(sampleState));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.lineup).toEqual(sampleLineup);
  });

  it('F17 — 선발 칸이 센티넬이면 "기본 배정"이지 손상이 아니다', () => {
    const result = decodeShareState(craftV2(basePayloadV2(Array.from({ length: 11 }, () => 255))));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.lineup).toBeNull();
    expect(result.repairs).toEqual([]);
  });

  it('F17 — 스쿼드 밖 번호나 중복 선발은 11명을 통째로 버린다', () => {
    // 26명 밖(코드 30)
    const outOfRange = decodeShareState(craftV2(basePayloadV2([30, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])));
    expect(outOfRange.ok).toBe(true);
    if (outOfRange.ok) {
      expect(outOfRange.state.lineup).toBeNull();
      expect(outOfRange.repairs).toContain('lineup-dropped');
    }

    // 같은 선수가 두 자리에 — 축구에 없는 상태
    const duplicated = decodeShareState(craftV2(basePayloadV2([1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])));
    expect(duplicated.ok).toBe(true);
    if (duplicated.ok) {
      expect(duplicated.state.lineup).toBeNull();
      expect(duplicated.repairs).toContain('lineup-dropped');
    }
  });

  it('F17 — v2 길이가 어긋나면 통과하지 못한다', () => {
    expect(decodeShareState(craftV2(basePayloadV2().slice(0, 39))).ok).toBe(false);
    expect(decodeShareState(craftV2([...basePayloadV2(), 0])).ok).toBe(false);
    // v1 길이를 v2 프리픽스로 보내는 것도 스키마 위반이다
    expect(decodeShareState(craftV2(basePayload())).ok).toBe(false);
  });

  it('R5 — 범위를 벗어난 좌표·슬라이더는 경계값으로 클램프해 복원한다', () => {
    const bytes = basePayload();
    bytes[1] = 240; // 첫 슬롯 x
    bytes[23] = 200; // 첫 슬라이더
    const result = decodeShareState(craft(bytes));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.positions[0]?.x).toBe(1);
    expect(result.state.sliders[SLIDER_CODES[0] ?? 'lineHeight']).toBe(100);
    expect(result.repairs).toContain('coordinate-clamped');
    expect(result.repairs).toContain('slider-clamped');
  });

  it('R5 — 종료 휘슬을 넘는 개입 분은 90분으로 잘린다', () => {
    const bytes = basePayload();
    bytes[28] = 200;
    const result = decodeShareState(craft(bytes));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.interventionMinute).toBe(90);
    expect(result.repairs).toContain('minute-clamped');
  });

  it('R6 — 존재하지 않는 경기 코드면 리플레이 컨텍스트만 버리고 전술은 살린다', () => {
    const bytes = basePayload();
    bytes[27] = 9; // 코드표 밖
    bytes[28] = 63;
    const result = decodeShareState(craft(bytes));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.opponentMatchId).toBeNull();
    expect(result.state.interventionMinute).toBeNull();
    expect(result.repairs).toContain('replay-dropped');
    // 전술은 그대로 남는다 — "전술만 S1으로 복원"
    expect(result.state.positions).toHaveLength(11);
    expect(result.state.formationId).toBe(FORMATION_CODES[0]);
  });

  it('코드표 밖 포메이션은 좌표의 의미가 달라지므로 살리지 않는다', () => {
    const bytes = basePayload();
    bytes[0] = 200;
    expect(decodeShareState(craft(bytes)).ok).toBe(false);
  });

  it('4종 포메이션 × 3경기 전 조합이 왕복한다', () => {
    for (const formationId of FORMATION_CODES) {
      for (const matchId of MATCH_CODES) {
        const state: ShareState = {
          formationId,
          positions: getFormation(formationId).slots.map((slot) => ({ x: slot.x, y: slot.y })),
          sliders: defaults.sliders,
          opponentMatchId: matchId,
          interventionMinute: null,
          lineup: null,
        };
        const result = decodeShareState(encodeShareState(state));
        expect(result.ok).toBe(true);
        if (!result.ok) continue;
        expect(result.state.formationId).toBe(formationId);
        expect(result.state.opponentMatchId).toBe(matchId);
      }
    }
  });
});

const probabilities: Probabilities = { win: 0.62, draw: 0.21, lose: 0.17 };

describe('F16 내 전술 카드 모델', () => {
  it('R2 — 경기 식별자(국기 코드·상대명·라운드)가 항상 들어간다', () => {
    const model = buildCardModel(sampleState);
    expect(model.opponentFlagCode).not.toBe('');
    expect(model.opponentName).not.toBe('');
    expect(matchLine(model)).toContain('조별리그');
  });

  it('R4 — 자유 전술도 배지가 비지 않는다', () => {
    const free = buildCardModel({ ...sampleState, interventionMinute: null });
    expect(free.modeBadge).toBe('자유 전술');

    const intervened = buildCardModel(sampleState);
    expect(intervened.modeBadge).toBe('63′ 개입');
  });

  it('상대가 비어 있는 링크는 기본 상대로 채워 카드가 빈 자리를 갖지 않는다', () => {
    const model = buildCardModel({ ...sampleState, opponentMatchId: null, interventionMinute: null });
    const fallback = matches.find((match) => match.id === defaults.opponentMatchId);
    expect(fallback).toBeDefined();
    expect(model.roundLabel).toBe(`조별리그 ${fallback?.round}차전`);
  });

  it('확률과 서술 요소는 분리돼 있다 — 카드는 재추론을 기다리지 않는다', () => {
    // 확률 인자 없이 만들어지는 것이 요점입니다(S3가 1초 동안 비지 않는 이유)
    const model = buildCardModel(sampleState);
    expect(model.formationLabel).toBe('3-5-2');
    expect(model.positions).toHaveLength(11);
    expect(model.slotRoles).toHaveLength(11);
  });

  it('슬라이더 줄은 수치가 아니라 질적 라벨로 읽힌다', () => {
    const model = buildCardModel(sampleState);
    expect(sliderLine(model)).toContain('라인 높이');
    expect(sliderLine(model)).not.toContain('72');
  });
});

describe('F15 공유 실행 3계층', () => {
  const payload = { title: 'RE:FORMATION', text: '텍스트', url: 'https://example.test/t/v1.AAA' };

  it('R1 — 시트가 있으면 시트로 끝난다', async () => {
    const shared: string[] = [];
    const capabilities: ShareCapabilities = {
      share: async (data) => {
        shared.push(data.url ?? '');
      },
      writeText: async () => {
        throw new Error('클립보드로 내려가면 안 된다');
      },
    };

    const outcome = await shareLink(payload, capabilities);
    expect(outcome).toEqual({ tier: 'web-share', cancelled: false, fallbackFrom: null });
    expect(shared).toEqual([payload.url]);
    expect(shareFeedback(outcome)).toBe('공유했습니다.');
  });

  it('R4 — 시트가 없으면(Firefox 데스크톱) URL 클립보드로 폴백하고 그 사실을 알린다', async () => {
    let copied: string | null = null;
    const outcome = await shareLink(payload, {
      writeText: async (text) => {
        copied = text;
      },
    });

    expect(outcome.tier).toBe('clipboard');
    expect(outcome.fallbackFrom).toBe('unsupported');
    expect(copied).toBe(payload.url);
    expect(shareFeedback(outcome)).toContain('지원하지 않아');
  });

  it('R4 — 시트 호출이 거부되면 클립보드로 내려간다', async () => {
    const outcome = await shareLink(payload, {
      share: async () => {
        throw new Error('NotAllowedError');
      },
      writeText: async () => {},
    });
    expect(outcome.tier).toBe('clipboard');
    expect(outcome.fallbackFrom).toBe('rejected');
  });

  it('R5 — 사용자가 시트를 닫으면 폴백하지 않고 조용히 끝난다', async () => {
    let copyCalled = false;
    const abort = Object.assign(new Error('취소'), { name: 'AbortError' });

    const outcome = await shareLink(payload, {
      share: async () => {
        throw abort;
      },
      writeText: async () => {
        copyCalled = true;
      },
    });

    expect(outcome.cancelled).toBe(true);
    expect(copyCalled).toBe(false);
    expect(shareFeedback(outcome)).toBeNull();
  });

  it('R6 — 클립보드가 막히면 수동 복사 계층으로 내려간다', async () => {
    const outcome = await shareLink(payload, {
      writeText: async () => {
        throw new Error('NotAllowedError');
      },
    });
    expect(outcome.tier).toBe('manual');
    expect(shareFeedback(outcome)).toContain('직접 복사');
  });

  it('R6 — 클립보드 API 자체가 없어도 수동 복사로 끝난다', async () => {
    const outcome = await shareLink(payload, {});
    expect(outcome.tier).toBe('manual');
  });

  it('보조 경로(텍스트로 복사)는 시트를 거치지 않는다', async () => {
    let shareCalled = false;
    const outcome = await copyShareText('그리드', {
      share: async () => {
        shareCalled = true;
      },
      writeText: async () => {},
    });
    expect(shareCalled).toBe(false);
    expect(outcome.tier).toBe('clipboard');
    expect(shareFeedback(outcome)).toBe('복사했습니다.');
  });
});

describe('F15-R2 이모지 그리드', () => {
  const model = buildCardModel(sampleState);
  const counts = allocate100(probabilities);

  it('화면 배열과 같은 100칸을 10줄로 옮긴다', () => {
    const grid = emojiGrid(counts);
    const rows = grid.split('\n');
    expect(rows).toHaveLength(10);
    expect([...grid.replaceAll('\n', '')]).toHaveLength(100);
  });

  it('세 결과의 칸 합은 항상 100이다', () => {
    expect(counts.win + counts.draw + counts.lose).toBe(100);
  });

  it('칸 수가 확률 정수와 정확히 일치한다', () => {
    const grid = emojiGrid(counts).replaceAll('\n', '');
    const count = (emoji: string) => [...grid].filter((cell) => cell === emoji).length;
    expect(count('🟩')).toBe(counts.win);
    expect(count('🟨')).toBe(counts.draw);
    expect(count('🟥')).toBe(counts.lose);
  });

  it('스포일러 프리 — 세 경기 어느 스코어도 문자열에 없다', () => {
    const text = shareText(model, counts, 'https://example.test/t/v1.AAA');
    // 포메이션 라벨("4-3-3")과 스코어("2-1")는 형태가 비슷하므로 정규식이 아니라
    // 실제 확정 스코어 목록으로 대조한다 — 형태가 아니라 사실을 막는 것이 목적이다
    for (const candidate of matches) {
      expect(text).not.toContain(candidate.scoreline);
    }
  });

  it('경기 식별 텍스트와 링크는 남는다', () => {
    const url = 'https://example.test/t/v1.AAA';
    const text = shareText(model, counts, url);
    expect(text).toContain('멕시코전');
    expect(text).toContain(url);
    expect(text).toContain('RE:FORMATION');
  });
});
