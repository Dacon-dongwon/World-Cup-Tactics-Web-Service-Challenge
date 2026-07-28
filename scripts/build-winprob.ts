/**
 * `npm run build:winprob` — `matches.json`의 `winProbTimeline` 사전 계산 (F12)
 *
 * 근거: [findings/P21-분단위사후확률.md](../docs/research/findings/P21-분단위사후확률.md)
 *
 * ## 런타임이 아니라 빌드 타임인 이유
 *
 * F12-R1이 "실제 라인 = 빌드 타임 사전 계산"으로 정합니다. 리플레이 3경기는 **사실이
 * 이미 끝난 경기**라 값이 바뀔 일이 없고, 브라우저에서 91점 × 3경기를 다시 계산하면
 * 온디바이스 예산(F05·F06이 이미 Worker를 쓰고 있습니다)을 리플레이 화면이 또 먹습니다.
 *
 * ## 산출물이 결정적이어야 하는 이유
 *
 * 이 스크립트를 두 번 돌리면 같은 JSON이 나와야 합니다 — 그래야 `git diff`가 비고,
 * 산출물이 커밋된 채로 검증할 수 있습니다. 난수·시각·부동소수 누적 순서 의존이 없습니다.
 *
 * 모델을 교체하면(06장 GBDT) `score-params.json`의 baseline이 바뀌므로 **이 스크립트를
 * 다시 돌려야 합니다.** 안 돌리면 S1 패널과 S2b 차트의 킥오프 값이 갈립니다.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { matchesFileSchema } from '../src/lib/schema.ts';
import {
  FULL_TIME_MINUTES,
  anchorLambda,
  buildWinProbTimeline,
  outcomeFromRemaining,
  remainingIntensityRatio,
  type TimelineGoal,
} from '../src/lib/winprob.ts';
import type { Probabilities } from '../src/types/data.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MATCHES_PATH = join(ROOT, 'src/data/matches.json');
const PARAMS_PATH = join(ROOT, 'public/model/score-params.json');

interface ScoreParams {
  contexts: Record<string, { lambda0: [number, number]; baseline: Probabilities }>;
}

function totalVariation(a: Probabilities, b: Probabilities): number {
  return 0.5 * (Math.abs(a.win - b.win) + Math.abs(a.draw - b.draw) + Math.abs(a.lose - b.lose));
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

const params = JSON.parse(readFileSync(PARAMS_PATH, 'utf8')) as ScoreParams;
const raw = JSON.parse(readFileSync(MATCHES_PATH, 'utf8')) as unknown;

// 스키마를 통과하지 못하는 입력에 값을 얹지 않는다 — 게이트와 같은 스키마를 쓴다.
// (winProbTimeline이 비어 있는 것은 스키마상 합법이므로 첫 실행도 통과한다)
const parsed = matchesFileSchema.safeParse(raw);
if (!parsed.success) {
  console.error('✗ matches.json이 스키마를 통과하지 못했습니다. 사전 계산을 중단합니다.');
  console.error(JSON.stringify(parsed.error.issues, null, 2));
  process.exit(1);
}

const matches = parsed.data;
console.log('분 단위 사후 확률 사전 계산 (P21 · F12)\n');

for (const match of matches) {
  const context = params.contexts[match.id];
  if (!context) {
    console.error(`✗ score-params.json에 '${match.id}' 컨텍스트가 없습니다.`);
    process.exit(1);
  }

  const goals: TimelineGoal[] = match.events
    .filter((event) => event.type === 'goal')
    .map((event) => ({ minute: event.minute, team: event.team }));

  match.winProbTimeline = buildWinProbTimeline(goals, context.baseline);

  // --- 보고 ---------------------------------------------------------------
  const lambda = anchorLambda(context.baseline);
  const scoreHead = outcomeFromRemaining(context.lambda0[0], context.lambda0[1], 0);
  const kickoff = match.winProbTimeline[0];
  const fullTime = match.winProbTimeline[FULL_TIME_MINUTES];

  console.log(`[${match.id}] ${match.scoreline}`);
  console.log(
    `  앵커 λ*=(${lambda.kor.toFixed(4)}, ${lambda.opp.toFixed(4)}) 총 ${(lambda.kor + lambda.opp).toFixed(3)}` +
      `   score 헤드 λ0 총 ${(context.lambda0[0] + context.lambda0[1]).toFixed(3)}` +
      `   두 헤드 TV ${totalVariation(scoreHead, context.baseline).toFixed(4)}`,
  );
  console.log(
    `  킥오프 ${pct(kickoff?.win ?? 0)}/${pct(kickoff?.draw ?? 0)}/${pct(kickoff?.lose ?? 0)}` +
      `   (동결 baseline ${pct(context.baseline.win)}/${pct(context.baseline.draw)}/${pct(context.baseline.lose)})`,
  );
  console.log(
    `  종료   ${pct(fullTime?.win ?? 0)}/${pct(fullTime?.draw ?? 0)}/${pct(fullTime?.lose ?? 0)}`,
  );

  // 균일 가정과의 차이를 매 실행 보고한다 — 실측 강도를 쓰는 근거가 수치로 남는다
  for (const goal of goals) {
    const minute = goal.minute;
    const diffAfter =
      goals.filter((g) => g.minute <= minute && g.team === 'kor').length -
      goals.filter((g) => g.minute <= minute && g.team === 'opp').length;
    const emp = outcomeFromRemaining(
      lambda.kor * remainingIntensityRatio(minute),
      lambda.opp * remainingIntensityRatio(minute),
      diffAfter,
    );
    const uniformRatio = (FULL_TIME_MINUTES - minute) / FULL_TIME_MINUTES;
    const uni = outcomeFromRemaining(lambda.kor * uniformRatio, lambda.opp * uniformRatio, diffAfter);
    console.log(
      `  ${String(minute).padStart(2)}' 직후 승 ${pct(emp.win)} (균일가정 ${pct(uni.win)} · 차 ${((emp.win - uni.win) * 100).toFixed(1)}%p)`,
    );
  }
  console.log('');
}

const recheck = matchesFileSchema.safeParse(matches);
if (!recheck.success) {
  console.error('✗ 산출물이 스키마를 통과하지 못했습니다. 파일을 쓰지 않습니다.');
  console.error(JSON.stringify(recheck.error.issues, null, 2));
  process.exit(1);
}

writeFileSync(MATCHES_PATH, `${JSON.stringify(matches, null, 2)}\n`, 'utf8');
console.log(
  `✓ ${MATCHES_PATH} 갱신 — 경기당 ${FULL_TIME_MINUTES + 1}점 × 3결과 (0'~90')`,
);
