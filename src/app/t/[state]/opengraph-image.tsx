import { ImageResponse } from 'next/og';

import { buildCardModel } from '@/lib/share/card';
import { flagDataUri, ogFonts, staticFallbackResponse } from '@/lib/share/og-assets';
import { OgBrandCard, OgCard } from '@/lib/share/og-card';
import { OG_SIZE } from '@/lib/share/og-theme';
import { decodeShareState } from '@/lib/share/state';

export const size = { width: OG_SIZE.width, height: OG_SIZE.height };
export const contentType = 'image/png';
export const alt = 'RE:FORMATION 전술 카드';

/**
 * 상태 URL의 동적 OG 이미지 (F14)
 *
 * 명세: [F14](../../../../docs/planning/features/version1.0/F14_동적_OG_이미지.md)
 *
 * ## 이 서비스의 유일한 서버 산출물이다
 *
 * 나머지는 전부 브라우저 안에서 끝납니다(ADR-001). OG만 서버 렌더인 이유는 스크래퍼가
 * JS를 실행하지 않기 때문이고, **그래도 심사자 키는 필요 없습니다** — 공개 URL을 긁는
 * 것이 전부라 앱 키·SDK가 없습니다(P8 Q3, 요강 "별도 키 없이 확인").
 *
 * ## 카드가 세 갈래로 갈린다
 *
 * | 입력 | 응답 | 근거 |
 * |---|---|---|
 * | 읽히는 state | 전술 카드 | F14-R1 |
 * | 손상·변조·구버전 state | 기본 브랜드 카드 | F14-R3 |
 * | 렌더 자체가 실패 | 커밋된 정적 PNG | F14-R4 |
 *
 * 어느 경우에도 **이미지가 아닌 응답은 없습니다.** 깨진 미리보기(빈 사각형)는 링크를
 * 받은 사람에게 "이 서비스는 고장 났다"로 읽히고, 그것이 R3·R4가 존재하는 이유입니다.
 *
 * ## 파서를 F13과 공유한다
 *
 * `decodeShareState`는 화면과 같은 함수입니다(단일 스키마 원칙). 미리보기에 뜬 전술과
 * 열었을 때의 전술이 갈라질 수 있는 경로 자체가 없습니다.
 */
export default async function Image({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params;

  let raw = state;
  try {
    raw = decodeURIComponent(state);
  } catch {
    // 퍼센트 인코딩이 깨진 링크 — 아래 디코드가 format 실패로 받아 브랜드 카드로 간다
  }

  try {
    const fonts = await ogFonts();
    const decoded = decodeShareState(raw);

    if (!decoded.ok) {
      // F14-R3 — 변조된 state로 스크랩돼도 깨진 미리보기를 만들지 않는다
      return new ImageResponse(<OgBrandCard />, { ...size, fonts });
    }

    const model = buildCardModel(decoded.state);
    const flag = await flagDataUri(model.opponentFlagCode);
    return new ImageResponse(<OgCard model={model} flagDataUri={flag} />, { ...size, fonts });
  } catch {
    // F14-R4 — 폰트 읽기·satori 렌더 어디서 죽든 이미지는 나간다
    return staticFallbackResponse();
  }
}
