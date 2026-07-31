/**
 * 이모지 그리드 — F07 배열의 텍스트 번역 (F15-R2)
 *
 * 명세: [F15](../../../docs/planning/features/version1.0/F15_공유_실행_3계층.md) ·
 * 근거: [P8](../../../docs/research/findings/P8-공유결과화면.md) Q1 ①④
 *
 * ## 왜 이미지가 아니라 텍스트인가
 *
 * Wordle의 공유가 성립한 조건 중 두 개가 여기 걸려 있습니다 — ④ **플랫폼 독립**(이미지가
 * 아니라 텍스트라 어디든 붙는다, 생성 비용 0)과 ① **스포일러 프리**(결과의 구조만 노출).
 * 그래서 이 문자열에는 **실제 스코어가 들어가지 않습니다.** 들어가는 것은 확률 구조와
 * 경기 식별 텍스트뿐이고, 그것이 F15-R2의 문장 그대로입니다.
 *
 * ## 화면 배열과 같은 데이터를 쓴다
 *
 * 칸 수는 `allocate100`이 만든 정수 3개입니다 — 화면의 10×10 배열·퍼센트·밴드와 **같은
 * 숫자**라, 붙여넣은 그리드를 세어 보면 화면과 맞습니다. 이 파일이 따로 반올림하지 않는
 * 것이 그 보장의 전부입니다.
 *
 * ## 3색을 동시에 쓰는 것이 화면과 어긋나지 않는 이유
 *
 * 화면 배열(`DotGrid10x10`)은 한 번에 한 결과만 칠합니다 — 결과 3색과 포지션 4색이 값이
 * 같아 한 화면에 공존하면 충돌하기 때문입니다. 텍스트에는 포지션 색이 존재하지 않으므로
 * 그 제약이 없고, 오히려 세 결과를 한 번에 보여 주는 쪽이 "확률 구조"에 가깝습니다.
 */

import type { OutcomeCounts } from '@/lib/prediction/allocate';
import { matchLine, sliderLine, type TacticsCardModel } from '@/lib/share/card';

/** 승 = 초록 · 무 = 노랑 · 패 = 빨강 — 동결 팔레트의 의미(승/무/패)를 텍스트로 옮긴 것 */
const EMOJI = { win: '🟩', draw: '🟨', lose: '🟥' } as const;

const COLUMNS = 10;

/**
 * 10×10 그리드 — 승 → 무 → 패 순서로 채운다
 *
 * 무작위 배치나 중앙 시작을 쓰지 않는 것은 화면 배열과 같은 이유입니다(P12 — 둘 다 개수
 * 지각을 왜곡). 행 우선으로 채우면 첫 줄 개수만 세어도 승률의 자릿수가 읽힙니다.
 */
export function emojiGrid(counts: OutcomeCounts): string {
  const cells = [
    ...Array.from({ length: counts.win }, () => EMOJI.win),
    ...Array.from({ length: counts.draw }, () => EMOJI.draw),
    ...Array.from({ length: counts.lose }, () => EMOJI.lose),
  ];

  const rows: string[] = [];
  for (let start = 0; start < cells.length; start += COLUMNS) {
    rows.push(cells.slice(start, start + COLUMNS).join(''));
  }
  return rows.join('\n');
}

/**
 * 클립보드에 들어가는 전문 (F15-R2)
 *
 * 붙여넣는 곳이 카톡일 수도, 메모장일 수도 있으므로 서식 없이 줄바꿈만 씁니다.
 * 마지막 줄의 URL이 F13 링크이고, 그 링크의 미리보기가 F14 카드입니다.
 */
export function shareText(
  model: TacticsCardModel,
  counts: OutcomeCounts,
  url: string,
): string {
  return [
    `RE:FORMATION — ${matchLine(model)}`,
    `${model.formationLabel} · ${model.modeBadge}`,
    sliderLine(model),
    '',
    emojiGrid(counts),
    '',
    `${EMOJI.win} 승 ${counts.win} · ${EMOJI.draw} 무 ${counts.draw} · ${EMOJI.lose} 패 ${counts.lose} (100번 중)`,
    url,
  ].join('\n');
}
