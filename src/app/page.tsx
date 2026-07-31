import Link from 'next/link';

import { ThemeToggle } from '@/components/ThemeToggle';
import { MatchChips } from '@/components/tactics/MatchChips';
import { TacticsBoard } from '@/components/tactics/TacticsBoard';
import { defaults, getMatch, playersFile } from '@/lib/data';
import { decodeShareState, type ShareState } from '@/lib/share/state';
import { resolveMatchParam } from '@/lib/tactics/match-select';

/**
 * S1 전술보드 (F01·F02·F03·F04·F08)
 *
 * **Server Component입니다** (구현규약 §2 — `page.tsx`는 전부 Server).
 * 헤더·고지문·`<noscript>`는 서버가 그리므로 클라이언트 예외가 이것들을 지울 수 없습니다.
 *
 * 조작 영역만 `TacticsBoard`(Client)로 내리되, Next.js가 그것도 첫 요청에서 서버 렌더하므로
 * **초기 HTML에 피치·토큰·슬라이더·확률이 전부 들어 있습니다** — F08-R1(첫 페인트에 확률)과
 * F08-R5(JS 실패 시 정적 화면)를 같은 구조로 만족시킵니다.
 *
 * ## F08-R6 — 공유 URL 상태가 기본값보다 우선한다
 *
 * `?s=<state>`는 S3의 "내 전술로 바꿔보기"가 넘겨 주는 값입니다. **서버가 디코드해서**
 * 초기 전술로 내려보내므로 첫 페인트부터 공유된 배치가 보입니다 — 기본 전술이 한 번
 * 그려졌다가 바뀌지 않습니다. 경로(`/t/...`)가 아니라 쿼리인 이유는, 이 화면이 조작하는
 * 화면이라 사용자가 전술을 바꾸는 순간 URL의 상태가 낡기 때문입니다. 낡은 상태를 경로에
 * 박아 두면 주소창이 화면과 어긋난 채로 남습니다.
 *
 * ## 읽을 수 없는 링크 안내가 토스트가 아니라 배너인 이유 (F13-R3)
 *
 * R3의 문구는 "토스트"지만, 토스트는 JS로 띄웁니다. 링크가 깨졌다는 사실을 알려야 할
 * 상황에서 JS까지 죽어 있으면 안내가 통째로 사라집니다. 서버가 그리는 `role="status"`
 * 배너는 같은 문구를 같은 시점에 전달하면서 JS에 의존하지 않습니다.
 *
 * ## F20 — 상대 경기는 `?m=`이 정한다
 *
 * 우선순위는 **`?s=` > `?m=` > 기본값**입니다. 공유 링크가 상대를 말하면 그것이 정본이고
 * (F08-R6은 "URL 복원 상태를 우선"이라고만 말하므로 `?m=`이 그것을 덮으면 규칙이 뒤집힙니다)
 * 상태 없는 진입에서만 `?m=`이 작동합니다. 모르는 값은 오류가 아니라 기본 상대로 흡수합니다
 * — 주소창에서 손으로 고칠 수 있는 파라미터에 오류 화면을 물릴 이유가 없습니다 (F20-R2).
 *
 * ## 헤더를 한 줄로 줄인 이유 (디자인 재설계 블록)
 *
 * 헤더가 106px(예산 52px의 2배)이었고, 그만큼 피치와 확률이 아래로 밀렸습니다. 설명문
 * ("선수를 옮기고 슬라이더를 움직여 보세요")은 피치 아래 조작 안내와 내용이 겹치므로
 * 헤더에서 뺍니다 — 같은 말을 두 번 하면서 세로를 쓸 이유가 없습니다.
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawState = typeof params.s === 'string' ? params.s : null;
  const decoded = rawState ? decodeShareState(rawState) : null;

  const initialTactics: ShareState | null = decoded?.ok ? decoded.state : null;
  // `/t/[state]`가 읽지 못한 링크를 여기로 넘길 때 다는 표식
  const unreadable = params.link === 'unreadable' || (decoded !== null && !decoded.ok);

  const matchId =
    initialTactics?.opponentMatchId ?? resolveMatchParam(params.m) ?? defaults.opponentMatchId;
  const match = getMatch(matchId);
  const opponent = playersFile.teams.find((team) => team.id === match.opponentId);
  const opponentName = opponent?.nameKo ?? '상대';

  return (
    /* 폭 상한을 1024px → 1280px로 넓혔습니다. 전 값은 1280px 화면에서 좌우 121px씩을
       버리면서 정작 피치는 269px이라, 좁게 잡은 폭이 쏠림을 키우고 있었습니다. */
    <main className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 py-4">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          {/* f00 표지의 2색 워드마크 — "RE:"는 본문색, "FORMATION"은 강조색.
              동결 그림에 이미 있는 형태라 새로 만든 것이 아닙니다.
              `brand-lit`을 직접 쓰지 않는 이유: 라이트 배경에서 1.97:1이라 읽히지 않습니다.
              다크에서는 `--color-accent`가 곧 `brand-lit`이라 f00과 같은 색으로 나옵니다. */}
          <p className="text-[13px] font-bold tracking-wide">
            <span className="text-text">RE:</span>
            <span className="text-accent">FORMATION</span>
          </p>
          <h1 className="truncate text-[22px] font-bold">같은 {opponentName}전, 다른 전술</h1>
        </div>
        {/* 리플레이 진입 (F09 전제 조건) — 헤더 예산 52px을 지키려고 탭이 아니라 링크입니다.
            모드 탭은 헤더를 2줄로 만들고, 그만큼 피치와 확률이 다시 아래로 밀립니다
            (D-1이 106px → 52px로 깎은 것이 조작과 피드백을 한 화면에 넣은 근거였습니다). */}
        <div className="flex shrink-0 items-center gap-3">
          <Link className="text-[14px] font-semibold text-accent hover:underline" href="/replay">
            리플레이
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {/* F20 — 헤더 바로 아래. "무슨 경기를 해볼지"가 피치보다 먼저 눈에 들어와야 하고,
          이 자리라야 `h1`("같은 {상대}전, 다른 전술")이 바로 위에서 답을 확인해 줍니다.
          빈 화면을 만들지 않으므로 F08-R1·R2는 그대로입니다 — 기본 상대가 이미 선택된
          상태로 첫 페인트가 나옵니다. */}
      <MatchChips current={matchId} />

      {unreadable ? (
        <p className="link-notice" role="status">
          링크를 읽을 수 없어 기본 전술로 시작합니다.
        </p>
      ) : null}

      <noscript>
        <p className="mb-4 rounded-lg border border-warn/50 bg-surface p-3 text-[15px] text-text-2">
          이 브라우저에서 JavaScript가 꺼져 있어 전술을 바꿀 수 없습니다. 화면의 배치와
          확률은 기본 전술 기준으로 계산된 값입니다.
        </p>
      </noscript>

      <TacticsBoard
        opponentMatchId={matchId}
        opponentName={opponentName}
        initialTactics={initialTactics}
      />

      <footer className="mt-6 text-[12px] text-text-4">
        선수명은 전부 가공명입니다 · 비공식 팬 프로젝트
      </footer>
    </main>
  );
}
