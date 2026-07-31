/**
 * S1 상대 경기 선택 (F20)
 *
 * 이 파일이 지키는 것은 세 가지입니다.
 *
 * 1. **모르는 `?m=`이 화면을 깨지 않는다** — 주소창에서 손으로 고칠 수 있는 값이라
 *    오류가 아니라 기본 상대로 흡수돼야 합니다 (F20-R2).
 * 2. **공유 링크가 `?m=`을 이긴다** — F08-R6이 "URL 복원 상태 우선"이므로, 뒤에 붙은
 *    `?m=`이 그것을 덮으면 공유가 다른 전술을 가리킵니다 (F20-R3).
 * 3. **상대별 사전 계산값이 실재한다** — 없으면 전환 순간 옛 상대의 확률이 새 제목
 *    아래 남습니다 (F20-R5).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaults, matches } from '@/lib/data';
import { getMatchContext } from '@/lib/tactics/constants';
import { matchChoices, resolveMatchParam } from '@/lib/tactics/match-select';

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

describe('칩 목록 (F20-R1)', () => {
  it('데이터의 경기를 하나도 빠뜨리지 않는다', () => {
    expect(matchChoices).toHaveLength(matches.length);
    expect(matchChoices.map((choice) => choice.id).sort()).toEqual(
      matches.map((match) => match.id).sort(),
    );
  });

  it('라운드 순으로 놓인다 — 화면의 왼쪽이 1차전이다', () => {
    expect(matchChoices.map((choice) => choice.round)).toEqual([1, 2, 3]);
  });

  it('기본 상대가 목록 안에 있다', () => {
    expect(matchChoices.some((choice) => choice.id === defaults.opponentMatchId)).toBe(true);
  });

  /**
   * 축약명을 만들지 않는다는 규약의 검사 — 칩 문구가 `players.json`의 `nameKo`에서
   * 그대로 나와야 합니다. 여기서 잘라 쓰기 시작하면 `/replay`의 카드와 이름이 갈립니다.
   */
  it('문구가 팀 이름 + "전" 형태다', () => {
    for (const choice of matchChoices) {
      expect(choice.label.endsWith('전')).toBe(true);
      expect(choice.label.length).toBeGreaterThan(1);
    }
    expect(matchChoices.map((choice) => choice.label)).toContain('남아프리카공화국전');
  });
});

describe('`?m=` 해석 (F20-R2)', () => {
  it('아는 경기는 그대로 돌려준다', () => {
    for (const choice of matchChoices) {
      expect(resolveMatchParam(choice.id)).toBe(choice.id);
    }
  });

  it.each([
    ['모르는 값', 'zzz'],
    ['빈 문자열', ''],
    ['대문자', 'CZE'],
    ['공백 포함', ' cze'],
  ])('%s은 null이다 — 호출자가 기본 상대로 흡수한다', (_label, raw) => {
    expect(resolveMatchParam(raw)).toBeNull();
  });

  it('없거나 배열이면 null이다', () => {
    expect(resolveMatchParam(undefined)).toBeNull();
    expect(resolveMatchParam(['cze', 'mex'])).toBeNull();
  });
});

describe('상대별 사전 계산값 (F20-R5)', () => {
  it('세 경기 모두 baseline을 가진다', () => {
    for (const choice of matchChoices) {
      const { baseline } = getMatchContext(choice.id);
      expect(baseline.win + baseline.draw + baseline.lose).toBeCloseTo(1, 3);
    }
  });

  /**
   * 기본 상대의 baseline이 `defaults.precomputed`와 같아야, 씨앗을 놓는 코드가
   * 기본 경로의 첫 페인트를 바꾸지 않습니다.
   */
  it('기본 상대의 baseline은 defaults.precomputed와 같다', () => {
    expect(getMatchContext(defaults.opponentMatchId).baseline).toEqual(defaults.precomputed);
  });

  it('상대가 다르면 baseline도 다르다 — 선택이 화면을 바꾼다', () => {
    const wins = matchChoices.map((choice) => getMatchContext(choice.id).baseline.win);
    expect(new Set(wins).size).toBe(matchChoices.length);
  });
});

/**
 * 소스 대조 — vitest 4는 TSX를 import할 수 없습니다
 * (`og-palette.test.ts`·`guide.test.ts` 선례).
 */
describe('화면 계약', () => {
  it('공유 상태가 `?m=`보다 먼저 읽힌다 (F20-R3)', () => {
    const page = source('src/app/page.tsx');
    const line = page
      .split('\n')
      .find((text) => text.includes('resolveMatchParam(params.m)'));
    expect(line).toBeDefined();
    // `initialTactics?.opponentMatchId ?? resolveMatchParam(...) ?? 기본값` 순서
    expect(page).toContain('initialTactics?.opponentMatchId ??');
    expect(page.indexOf('initialTactics?.opponentMatchId ??')).toBeLessThan(
      page.indexOf('resolveMatchParam(params.m)'),
    );
  });

  it('칩이 앵커라서 JS 없이 작동한다 (F20-R4)', () => {
    const chips = source('src/components/tactics/MatchChips.tsx');
    expect(chips).toContain('<Link');
    // 클라이언트 컴포넌트가 아니어야 한다 — 상태가 없다
    expect(chips).not.toContain("'use client'");
    expect(chips).toContain('aria-current');
  });

  it('기본 상대 칩은 파라미터 없는 `/`를 가리킨다', () => {
    const chips = source('src/components/tactics/MatchChips.tsx');
    expect(chips).toContain("defaults.opponentMatchId ? '/'");
  });
});
