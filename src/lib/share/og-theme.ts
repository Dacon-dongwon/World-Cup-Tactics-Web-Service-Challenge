/**
 * OG 카드가 쓰는 규격과 색 (F14)
 *
 * ## 왜 `og-card.tsx`에서 떼어 냈는가
 *
 * satori는 스타일시트를 읽지 못해 카드가 동결 팔레트를 **상수로 복사**해 갖습니다. 복사본은
 * 조용히 낡으므로 `tests/og-palette.test.ts`가 `globals.css`와 대조하는데, 그 테스트가
 * JSX 파일을 import하면 vitest가 파싱하지 못합니다(tsconfig `jsx: preserve`). 값만 따로
 * 두면 테스트는 순수 TS를 읽고, 카드는 이 파일을 씁니다.
 *
 * **값을 새로 정한 파일이 아닙니다.** `globals.css` `:root`(다크 기본)의 값을 옮긴 것이고,
 * 어긋나면 위 테스트가 실패합니다.
 */

/** 카카오·트위터가 공통으로 받는 규격 (P8 Q2) */
export const OG_SIZE = { width: 1200, height: 630 } as const;

export const OG_COLORS = {
  bg: '#10161f',
  surface: '#1a2028',
  line: '#2a3442',
  text: '#ffffff',
  text2: '#8e9cad',
  text4: '#55636f',
  accent: '#7fb3e0',
  pitch: '#14202a',
  pitchLine: '#ffffff',
  tokenBg: '#232b35',
  posGk: '#c98a21',
  posDf: '#1f4e79',
  posMf: '#2e7d5b',
  posFw: '#b0413e',
} as const;
