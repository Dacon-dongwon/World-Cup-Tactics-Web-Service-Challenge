import Link from 'next/link';

import { defaults } from '@/lib/data';
import { matchChoices } from '@/lib/tactics/match-select';
import type { MatchId } from '@/types/data';

interface MatchChipsProps {
  /** 지금 보고 있는 경기 — `page.tsx`가 `?s=` · `?m=` · 기본값 순으로 정한 결과 */
  current: MatchId;
}

/**
 * 상대 경기 선택 칩 (F20)
 *
 * **Server Component입니다.** 상태가 없습니다 — 확정된 3경기를 링크로 그리는 것이 전부라
 * 클라이언트 JS 없이 완성되고, JS가 죽어도 칩이 그대로 작동합니다 (F20-R4 · F08-R5).
 *
 * ## 왜 `.segmented`를 재사용하는가
 *
 * globals.css의 세그먼트 컨트롤은 주석에서 이미 "자리에 따라 `<label>`이기도 하고
 * `<button>`이기도 하다 — 실제 선택 상태는 각각 `:checked`·`aria-pressed`가 들고
 * `[data-active]`는 표현 전용"이라는 규약을 정해 뒀습니다. 여기는 세 번째 마크업(`<a>`)이고
 * 선택 상태는 `aria-current="page"`가 듭니다. 새 값을 복제하지 않습니다.
 *
 * 목록(`<ul>`)으로 감싸지 않는 이유: `.segmented`가 flex라 `<li>`에 `display: contents`를
 * 줘야 하는데, 그러면 브라우저에 따라 목록 시맨틱이 접근성 트리에서 사라집니다. `<nav>`의
 * 이름과 `aria-current` 하나로 "3개 중 어느 것"이 전달되므로 목록이 더 필요하지 않습니다.
 *
 * ## 칩에 스코어를 적지 않는 이유
 *
 * "체코 2-1"은 `/replay`의 `MatchCard`가 맡는 정보입니다. S1 상단에 결과를 미리 적으면
 * 이 화면이 리플레이인지 자유 전술인지 흐려집니다. 선택의 결과(승률)는 고른 직후 아래
 * 예측 도크가 실제 값으로 보여 줍니다.
 */
export function MatchChips({ current }: MatchChipsProps) {
  return (
    <nav aria-label="상대 경기 선택" className="mb-4">
      <div className="segmented segmented--wrap">
        {matchChoices.map((choice) => {
          const active = choice.id === current;
          return (
            <Link
              key={choice.id}
              className="segment"
              data-active={active}
              aria-current={active ? 'page' : undefined}
              // 기본 상대는 파라미터 없는 `/`가 정본이다 — 같은 화면을 가리키는 주소가
              // 둘(`/`와 `/?m=cze`)이 되면 공유된 링크마다 모양이 달라진다
              href={choice.id === defaults.opponentMatchId ? '/' : `/?m=${choice.id}`}
              // 같은 화면 안의 이동이라 맨 위로 튀지 않게 한다
              scroll={false}
            >
              {choice.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
