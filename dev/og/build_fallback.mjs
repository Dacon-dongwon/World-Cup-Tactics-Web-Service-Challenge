/**
 * 정적 폴백 OG 이미지 생성기 (F14-R4) — `public/og-fallback.png`
 *
 * 왜 커밋된 PNG가 필요한가
 *     R4는 "이미지 생성이 실패하면 정적 기본 OG 이미지로 폴백한다"입니다. 그 폴백이 다시
 *     렌더링(satori·폰트 읽기)을 거치면 같은 이유로 또 실패할 수 있어 폴백이 아닙니다.
 *     그래서 **한 번 그려서 파일로 굳혀** 저장소에 넣습니다.
 *
 * 왜 dev/ 아래의 순수 JS인가
 *     빌드 파이프라인에 넣지 않습니다 — 산출물이 커밋돼 있으므로 매 빌드에서 다시 그릴
 *     이유가 없고, 서버 렌더가 죽는 환경에서 빌드가 이 스크립트에 의존하면 같은 함정에
 *     빠집니다. JSX가 없는 것은 Node가 JSX를 변환하지 않기 때문입니다(타입 스트리핑만 함).
 *
 * 이 카드가 `OgBrandCard`(src/lib/share/og-card.tsx)와 픽셀 단위로 같을 필요는 없습니다.
 * 마지막 수단의 그림이고, 요건은 "브랜드가 읽히는 이미지가 나간다"입니다.
 *
 * 실행
 *     node dev/og/build_fallback.mjs
 */

import { readFile, writeFile } from 'node:fs/promises';
import { createElement as h } from 'react';
import { ImageResponse } from 'next/og.js';

const ROOT = new URL('../../', import.meta.url);
const OUT = new URL('public/og-fallback.png', ROOT);

// globals.css 다크 테마 동결 팔레트 (og-card.tsx OG_COLORS와 같은 값)
const COLORS = { bg: '#10161f', text: '#ffffff', text2: '#8e9cad', text4: '#55636f', accent: '#7fb3e0' };

const fonts = await Promise.all(
  [
    ['RFSans-og-400.otf', 400],
    ['RFSans-og-700.otf', 700],
  ].map(async ([file, weight]) => ({
    name: 'RF Sans',
    data: await readFile(new URL(`public/fonts/${file}`, ROOT)),
    weight,
    style: 'normal',
  })),
);

const card = h(
  'div',
  {
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      width: '100%',
      height: '100%',
      padding: 72,
      backgroundColor: COLORS.bg,
      color: COLORS.text,
      fontFamily: 'RF Sans',
    },
  },
  h('div', { style: { display: 'flex', fontSize: 44, fontWeight: 700, letterSpacing: 1 } }, [
    h('div', { key: 're', style: { color: COLORS.text } }, 'RE:'),
    h('div', { key: 'formation', style: { color: COLORS.accent } }, 'FORMATION'),
  ]),
  h('div', { style: { display: 'flex', fontSize: 76, fontWeight: 700, marginTop: 24 } }, '같은 경기, 다른 전술'),
  h('div', { style: { display: 'flex', fontSize: 30, color: COLORS.text2, marginTop: 20 } }, '브라우저 안에서 계산하는 전술 시뮬레이터'),
  h('div', { style: { display: 'flex', fontSize: 20, color: COLORS.text4, marginTop: 40 } }, '비공식 팬 프로젝트 · 선수명은 전부 가공명'),
);

const response = new ImageResponse(card, { width: 1200, height: 630, fonts });
const bytes = Buffer.from(await response.arrayBuffer());
await writeFile(OUT, bytes);

console.log(`public/og-fallback.png  ${(bytes.length / 1024).toFixed(1)} KB`);
