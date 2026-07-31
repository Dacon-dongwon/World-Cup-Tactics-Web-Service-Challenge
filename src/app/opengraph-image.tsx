import { ImageResponse } from 'next/og';

import { ogFonts, staticFallbackResponse } from '@/lib/share/og-assets';
import { OgBrandCard } from '@/lib/share/og-card';
import { OG_SIZE } from '@/lib/share/og-theme';

export const size = { width: OG_SIZE.width, height: OG_SIZE.height };
export const contentType = 'image/png';
export const alt = 'RE:FORMATION — 같은 경기, 다른 전술';

/**
 * 루트 URL 소개 카드 (F14-R5)
 *
 * 상태 없는 링크(`/`·`/replay`)가 스크랩될 때 쓰입니다. App Router의 메타데이터 파일
 * 컨벤션상 루트에 둔 이 파일이 **하위 경로 전체의 기본값**이 되고, `/t/[state]`만 자기
 * 카드로 덮어씁니다.
 *
 * 실패해도 이미지로 끝내는 것은 상태 카드와 같습니다 (F14-R4).
 */
export default async function Image() {
  try {
    const fonts = await ogFonts();
    return new ImageResponse(<OgBrandCard />, { ...size, fonts });
  } catch {
    return staticFallbackResponse();
  }
}
