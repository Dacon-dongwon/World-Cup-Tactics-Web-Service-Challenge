/**
 * S1 상대 경기 선택 (F20)
 *
 * S1은 오래 체코전 하나에 묶여 있었습니다. 상대별 컨텍스트는 `score-params.json`에 셋 다
 * 있는데(체코 승 49% · 멕시코 9% · 남아공 63%) 화면에서는 하나만 닿았습니다.
 *
 * ## 선택을 URL 쿼리로 두는 이유
 *
 * 상대를 클라이언트 상태로 올리면 `page.tsx`의 `h1`("같은 {상대}전, 다른 전술")까지
 * Client Component로 내려야 합니다. 그 파일 주석이 "헤더·고지문·`<noscript>`는 서버가
 * 그리므로 클라이언트 예외가 이것들을 지울 수 없다"고 못박은 구조가 깨집니다 (F08-R5).
 * 쿼리로 두면 칩이 앵커라서 **JS가 죽어도 경기 전환이 실제로 됩니다**.
 */

import { matches, playersFile } from '@/lib/data';
import type { MatchId } from '@/types/data';

/** 칩 하나가 나르는 것 — 화면은 이것만 알면 된다 */
export interface MatchChoice {
  id: MatchId;
  /** 칩 문구. `players.json`의 `nameKo`를 그대로 쓴다 */
  label: string;
  round: number;
}

/**
 * 칩 목록 — 라운드 순
 *
 * 축약명을 새로 만들지 않는 이유: `MatchCard`가 "데이터와 어긋날 수 있는 두 번째 사실을
 * 만들지 않는다"로 정한 규약을 여기서 깨면 `남아프리카공화국`이 화면마다 달라집니다.
 * 대신 칩이 내용만큼 넓어지게 둡니다(globals.css `.segmented--wrap`).
 */
export const matchChoices: MatchChoice[] = [...matches]
  .sort((a, b) => a.round - b.round)
  .map((match) => {
    const opponent = playersFile.teams.find((team) => team.id === match.opponentId);
    // 참조 무결성은 G2가 빌드 전에 보장한다. 여기 도달하면 게이트가 뚫린 것이므로
    // 조용히 넘어가지 않는다 (구현규약 §6 — 침묵 실패 금지).
    if (!opponent) throw new Error(`상대 팀을 찾을 수 없습니다: ${match.opponentId}`);
    return { id: match.id, label: `${opponent.nameKo}전`, round: match.round };
  });

/**
 * `?m=` 해석 (F20-R2)
 *
 * 모르는 값에 `throw`하지 않고 `null`을 돌려주는 이유: 이 파라미터는 주소창에서 손으로
 * 고칠 수 있고, 링크를 잘못 받은 사람에게 오류 화면을 보여 줄 이유가 없습니다. 호출자가
 * 기본 상대로 채웁니다 — `/replay/[matchId]`가 미지 ID를 목록으로 되돌리는 것과 같은 처리
 * 방향이되, 여기는 **되돌릴 목록 화면이 없으므로** 기본값으로 흡수합니다.
 *
 * 배열(`?m=a&m=b`)도 `null`입니다. 둘 중 하나를 고르는 규칙을 새로 만드는 것보다 "말이
 * 안 되는 입력"으로 취급하는 편이 규약이 하나 적습니다.
 */
export function resolveMatchParam(raw: string | string[] | undefined): MatchId | null {
  if (typeof raw !== 'string') return null;
  const found = matchChoices.find((choice) => choice.id === raw);
  return found ? found.id : null;
}
