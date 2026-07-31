/**
 * OG 팔레트 정합 (F14)
 *
 * ## 이 테스트가 없으면 놓치는 실패
 *
 * satori는 스타일시트를 읽지 못해 `og-card.tsx`가 동결 팔레트를 **상수로 복사**해
 * 갖고 있습니다. 복사본은 조용히 낡습니다 — 누가 `globals.css`의 토큰을 고쳐도 OG는
 * 옛 색으로 계속 그려지고, 그 차이는 카카오 미리보기를 열어 보기 전에는 보이지 않습니다.
 *
 * 그래서 CSS 원본을 읽어 대조합니다. 이 파일이 깨지면 둘 중 하나가 밀린 것입니다.
 * (팔레트 자체를 바꾸는 것은 별개 문제입니다 — 동결 팔레트는 제출한 기획서 PDF에서
 * 역추출한 값이라 값을 바꾸는 변경은 기획서와의 일관성을 먼저 따져야 합니다.)
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OG_COLORS } from '@/lib/share/og-theme';

/** `globals.css`의 `:root`(= 다크 기본) 블록에서 토큰을 읽는다 */
function darkTokens(): Map<string, string> {
  const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
  // 라이트 오버라이드 **블록이 열리는 지점** 앞까지가 다크 정의 구간이다.
  // 셀렉터 문자열만 찾으면 그것을 설명하는 주석에 먼저 걸려 구간이 통째로 비어 버린다
  const lightAt = css.indexOf(":root[data-theme='light'] {");
  const darkSection = lightAt > 0 ? css.slice(0, lightAt) : css;

  const tokens = new Map<string, string>();
  for (const match of darkSection.matchAll(/--(color-[\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    const [, name, value] = match;
    // 첫 정의만 취한다 — 뒤쪽 재정의는 하위 스코프용이다
    if (name && value && !tokens.has(name)) tokens.set(name, value.toLowerCase());
  }
  return tokens;
}

/** OG 상수 → CSS 토큰 이름 대응표 */
const MAPPING: Record<keyof typeof OG_COLORS, string> = {
  bg: 'color-bg',
  surface: 'color-surface',
  line: 'color-line',
  text: 'color-text',
  text2: 'color-text-2',
  text4: 'color-text-4',
  accent: 'color-accent',
  pitch: 'color-pitch',
  pitchLine: 'color-pitch-line',
  tokenBg: 'color-token-bg',
  posGk: 'color-pos-gk',
  posDf: 'color-pos-df',
  posMf: 'color-pos-mf',
  posFw: 'color-pos-fw',
};

describe('F14 OG 팔레트', () => {
  const tokens = darkTokens();

  it('CSS 다크 토큰을 실제로 읽어 온다', () => {
    expect(tokens.size).toBeGreaterThan(10);
  });

  it.each(Object.entries(MAPPING))('%s 는 --%s 와 같은 값이다', (key, token) => {
    const expected = tokens.get(token);
    expect(expected, `${token} 토큰을 globals.css에서 찾지 못했습니다`).toBeDefined();
    expect(OG_COLORS[key as keyof typeof OG_COLORS].toLowerCase()).toBe(expected);
  });
});
