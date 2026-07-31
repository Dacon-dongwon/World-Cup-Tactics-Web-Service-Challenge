import type { Metadata, Viewport } from 'next';
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar';
import './globals.css';

/**
 * OG 이미지 URL의 기준 오리진 (F14)
 *
 * `og:image`는 **절대 URL이어야** 스크래퍼가 가져갑니다. 기준이 없으면 Next가 개발
 * 서버에서 `localhost:3000`을 박아 넣고, 그 링크를 카톡에 붙이면 미리보기가 빕니다.
 *
 * 우선순위: 명시 환경변수 → Vercel이 주는 배포 호스트(프리뷰) → 프로덕션 도메인.
 * 프로덕션 도메인을 코드에 적어 두는 이유는 **제출한 URL이기 때문**입니다 — 환경변수가
 * 빠진 채 배포돼도 심사자가 여는 주소의 미리보기는 살아 있어야 합니다.
 */
const SITE_ORIGIN =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ??
  'https://world-cup-tactics-web-service-chall-sepia.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: 'RE:FORMATION — 같은 경기, 다른 전술',
  description:
    '2026 월드컵 한국 대표팀의 세 경기를 전술로 다시 짜 보는 비공식 팬 프로젝트. 예측은 브라우저 안에서만 계산됩니다.',
  // 비공식 팬 프로젝트임을 검색 결과에서도 오해하지 않게 명시
  applicationName: 'RE:FORMATION',
};

export const viewport: Viewport = {
  // 기본값이 다크이므로 주소창 색도 다크다. 라이트로 바꾼 사용자는 이 값과 어긋나지만,
  // 첫 진입(= 심사자가 보는 상태)의 정합을 우선한다.
  themeColor: '#10161f',
  // 400% 확대에서도 가로 스크롤이 생기지 않아야 하므로 확대를 막지 않는다 (DESIGN.md §6)
  initialScale: 1,
  width: 'device-width',
};

/**
 * 테마 부트 스크립트 — **첫 페인트 전에** 실행돼야 한다
 *
 * React가 마운트된 뒤에 테마를 적용하면 라이트 사용자가 다크 화면을 한 번 보고 번쩍입니다.
 * `<head>` 안의 동기 스크립트만 그 순서를 보장합니다.
 *
 * 저장값이 'light'일 때만 속성을 답니다 — 기본값(다크)은 CSS의 `:root`가 이미 갖고 있으므로
 * 아무것도 하지 않는 것이 곧 다크입니다. 저장소 접근이 막혀 예외가 나도 다크로 남습니다.
 *
 * 키 문자열은 `ThemeToggle`의 `THEME_STORAGE_KEY`와 같아야 합니다. 여기서 그 상수를
 * import하지 않는 이유는, 이 문자열이 번들이 아니라 **인라인 스크립트 본문**으로 들어가기
 * 때문입니다.
 */
const THEME_BOOT = `try{if(localStorage.getItem('rf-theme')==='light')document.documentElement.dataset.theme='light'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        {children}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
