import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ThemeToggle } from '@/components/ThemeToggle';
import { ShareLanding } from '@/components/share/ShareLanding';
import { buildCardModel, matchLine } from '@/lib/share/card';
import { decodeShareState } from '@/lib/share/state';

interface SharePageProps {
  params: Promise<{ state: string }>;
}

/**
 * 경로 세그먼트를 안전하게 되돌린다.
 *
 * base64url 문자(A~Z a~z 0~9 - _)와 `.`은 전부 URL에 그대로 실리므로 정상 링크에는
 * 퍼센트 인코딩이 없습니다. 그런데 손으로 고친 URL에는 `%zz` 같은 것이 들어올 수 있고,
 * `decodeURIComponent`는 그때 던집니다 — 링크 하나가 500을 만들면 안 됩니다.
 */
function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * 카톡·SNS 미리보기 문구 (F14 카드와 짝)
 *
 * 이미지는 같은 폴더의 `opengraph-image.tsx`가 만듭니다 — 파일 컨벤션이라 여기서 URL을
 * 적지 않습니다. 읽을 수 없는 링크라도 **제목은 반드시 나옵니다**(깨진 미리보기 금지).
 */
export async function generateMetadata({ params }: SharePageProps): Promise<Metadata> {
  const { state } = await params;
  const decoded = decodeShareState(safeDecode(state));

  if (!decoded.ok) {
    return {
      title: 'RE:FORMATION — 같은 경기, 다른 전술',
      description: '2026 월드컵 한국 대표팀의 세 경기를 전술로 다시 짜 보는 비공식 팬 프로젝트.',
    };
  }

  const model = buildCardModel(decoded.state);
  return {
    title: `${matchLine(model)} — ${model.formationLabel} · ${model.modeBadge}`,
    description: `${model.formationLabel} 배치와 네 가지 지시로 다시 계산한 확률. 링크를 열면 이 브라우저에서 다시 계산됩니다.`,
  };
}

/**
 * S3 공유 수신 랜딩 (F13)
 *
 * ## 못 읽는 링크는 이 화면에 남지 않는다 (F13-R3·R4)
 *
 * R3은 "오류 화면 없이 기본 상태의 S1으로 안내"입니다. 여기서 기본 전술을 그리면 주소창에는
 * 깨진 링크가 남은 채 남의 전술도 내 전술도 아닌 화면이 됩니다. **S1으로 보내면** 주소가
 * 정상 경로로 바뀌고, 안내 문구는 S1이 배너로 답니다. 버전 불일치(R4)도 같은 처리입니다 —
 * 구버전 링크가 크래시 대신 시작 화면으로 착지합니다.
 */
export default async function SharedTacticsPage({ params }: SharePageProps) {
  const { state } = await params;
  const decoded = decodeShareState(safeDecode(state));

  if (!decoded.ok) {
    redirect('/?link=unreadable');
  }

  const model = buildCardModel(decoded.state);
  // 받은 전술을 그대로 이어받아 조작 화면으로 넘긴다 (U3-4 "상태 이어받기")
  const continueHref = `/?s=${encodeURIComponent(safeDecode(state))}`;

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 py-4">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-bold tracking-wide">
            <span className="text-text">RE:</span>
            <span className="text-accent">FORMATION</span>
          </p>
          <h1 className="truncate text-[22px] font-bold">받은 전술</h1>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <Link className="text-[14px] font-semibold text-accent hover:underline" href="/replay">
            리플레이
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <p className="mb-4 text-[15px] text-text-2">
        {matchLine(model)} — {model.formationLabel} · {model.modeBadge}
      </p>

      <ShareLanding state={decoded.state} repaired={decoded.repairs.length > 0} />

      {/* 바이럴 루프의 착지점 — 수신자가 1탭으로 조작 경험에 진입한다 (P8 공통 퍼즐) */}
      <Link className="landing-cta" href={continueHref}>
        내 전술로 바꿔보기
      </Link>

      <footer className="mt-6 text-[12px] text-text-4">
        선수명은 전부 가공명입니다 · 비공식 팬 프로젝트
      </footer>
    </main>
  );
}
