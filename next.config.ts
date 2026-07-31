import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 외부 요청 0건 원칙(C1) — 이미지 최적화 원격 패턴을 두지 않는다.
  // 모든 시각 요소는 자체 SVG이므로 원격 이미지 소스가 존재하지 않는다.
  images: {
    remotePatterns: [],
  },
  eslint: {
    dirs: ['src', 'scripts'],
  },
  /**
   * OG 렌더가 읽는 `public/` 자산을 서버리스 함수 번들에 포함시킨다 (F14).
   *
   * `og-assets.ts`는 `join(process.cwd(), 'public', …)`으로 경로를 **런타임에 조립**하므로
   * Next의 파일 추적기가 정적으로 찾아내지 못합니다. 실제로 추적 결과(`route.js.nft.json`)에
   * 폰트·폴백·국기가 한 개도 없었고, 그래서 배포된 람다에서 `readFile`이 ENOENT로 죽었습니다.
   *
   * 로컬에서는 `public/`이 디스크에 그대로 있어 **절대 재현되지 않습니다.** 루트 OG는
   * 빌드 타임에 프리렌더돼 CDN 정적 파일로 나가므로 멀쩡했고, 요청 시 실행되는
   * `/t/[state]/opengraph-image`만 500이었습니다 — 프로덕션에서만 드러나는 종류의 결함입니다.
   *
   * 폴백(`og-fallback.png`)까지 넣는 이유: 폰트 읽기가 실패하면 F14-R4가 폴백을 내보내는데,
   * 폴백도 같은 `public/`에서 읽습니다. 하나만 넣으면 catch 안에서 다시 던져 **500이 그대로**입니다.
   */
  outputFileTracingIncludes: {
    '/t/[state]/opengraph-image': [
      './public/fonts/RFSans-og-400.otf',
      './public/fonts/RFSans-og-700.otf',
      './public/og-fallback.png',
      './public/flags/*.svg',
    ],
    '/opengraph-image': [
      './public/fonts/RFSans-og-400.otf',
      './public/fonts/RFSans-og-700.otf',
      './public/og-fallback.png',
    ],
  },
};

export default nextConfig;
