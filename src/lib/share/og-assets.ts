/**
 * OG 렌더가 디스크에서 읽는 것들 (F14)
 *
 * **서버 전용입니다.** `node:fs`를 쓰므로 클라이언트 컴포넌트에서 import하면 번들이
 * 깨집니다 — 이 파일을 부르는 곳은 `opengraph-image.tsx` 둘뿐입니다.
 *
 * ## 왜 폰트를 따로 만들었는가
 *
 * satori는 **WOFF2를 읽지 못합니다.** 화면용 `RFSans-*.subset.woff2`를 그대로 넘기면
 * 파싱이 실패해 모든 카드가 폴백으로 떨어집니다. `dev/fonts/subset_og.py`가 같은 원본
 * (Pretendard, OFL 1.1)에서 **OG 문자열에 필요한 글자만** OTF로 뽑아 둡니다(24KB).
 *
 * ## 실패를 삼키는 함수와 던지는 함수를 나눈 이유
 *
 * 국기(`flagDataUri`)는 없어도 카드가 성립합니다 — 국가 코드 텍스트가 그 자리에 남습니다
 * (F09-R5와 같은 처리). 폰트는 없으면 한글이 전부 두부(□)가 되므로 삼키지 않고 던져서
 * F14-R4의 폴백 경로로 보냅니다. **반쯤 깨진 카드를 내보내지 않는 것**이 기준입니다.
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** satori에 넘기는 폰트 묶음. 타입은 `ImageResponse` 옵션과 맞춘다 */
export interface OgFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: 'normal';
}

function fromPublic(...segments: string[]): string {
  return join(process.cwd(), 'public', ...segments);
}

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  // Buffer는 큰 풀을 공유하므로 `buffer.buffer`를 그대로 넘기면 남의 바이트까지 딸려간다
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

export async function ogFonts(): Promise<OgFont[]> {
  const [regular, bold] = await Promise.all([
    readFile(fromPublic('fonts', 'RFSans-og-400.otf')),
    readFile(fromPublic('fonts', 'RFSans-og-700.otf')),
  ]);
  return [
    { name: 'RF Sans', data: toArrayBuffer(regular), weight: 400, style: 'normal' },
    { name: 'RF Sans', data: toArrayBuffer(bold), weight: 700, style: 'normal' },
  ];
}

/**
 * 국기 SVG → data URI
 *
 * 원본 무수정 복사본을 그대로 싣습니다 — 색·비율·문양을 바꾸지 않는 규약
 * (`public/flags/NOTICE.md` · 국기법 제11조 제2항)이 서버 렌더에도 그대로 적용됩니다.
 */
export async function flagDataUri(flagCode: string): Promise<string | null> {
  // 경로 조작 방지 — 코드는 데이터에서 오지만 파일 경로를 만드는 값이므로 좁힌다
  if (!/^[a-z]{2}$/.test(flagCode)) return null;
  try {
    const svg = await readFile(fromPublic('flags', `${flagCode}.svg`));
    return `data:image/svg+xml;base64,${svg.toString('base64')}`;
  } catch {
    return null;
  }
}

/**
 * F14-R4 — 정적 기본 OG 이미지
 *
 * 동적 렌더가 죽었을 때 마지막으로 내보내는 실물 파일입니다. 생성 절차는
 * `dev/og/build_fallback.mjs`이고 산출물은 저장소에 커밋돼 있습니다 — 폴백이 다시
 * 렌더링을 필요로 하면 폴백이 아니기 때문입니다.
 */
export async function staticFallbackResponse(): Promise<Response> {
  const png = await readFile(fromPublic('og-fallback.png'));
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      // 스크랩 캐시는 카카오 기준 1시간(P17 Q1). 폴백이 오래 굳지 않게 짧게 잡는다
      'Cache-Control': 'public, max-age=60',
    },
  });
}
