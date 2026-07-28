/**
 * 분 단위 사후 확률 (F12) — P21 회수 결과의 코드화
 *
 * 근거: [findings/P21-분단위사후확률.md](../../docs/research/findings/P21-분단위사후확률.md)
 *
 * ## 이 파일이 푸는 문제
 *
 * B3이 동결한 모델은 **킥오프 시점의 승/무/패**만 냅니다. 그런데 F12가 그려야 하는 것은
 * "63분에 0-1로 지고 있는 상태의 확률"이고, 그건 다른 계산입니다. 근거 없이 그럴듯한
 * 곡선을 그리면 P20이 모멘텀 차트를 기각한 것과 같은 잘못(**없는 데이터를 그리는 것**)이
 * 되므로, 유도식을 세 층으로 나눠 각 층의 근거를 분리해 뒀습니다.
 *
 * 1. **잔여 득점강도** `remainingIntensityRatio` — 실측(월드컵 전수 골 시각)
 * 2. **조건부 결과 확률** `outcomeFromRemaining` — 해석해(포아송 차 = Skellam)
 * 3. **앵커링** `anchorLambda` — 동결 계약(outcome 헤드)과의 정합 강제
 *
 * ## 왜 앵커링이 필요한가
 *
 * 모델 파일에는 λ 쌍(score 헤드)과 승/무/패(outcome 헤드)가 **따로** 들어 있고, 둘은
 * 서로 다른 답을 냅니다(`score-params.json`의 `twoModelTv`가 이미 그 사실을 기록해
 * 뒀습니다 — 실측 per-context TV: 체코 0.047 · 멕시코 0.081 · 남아공 0.043). λ 쌍을
 * 그대로 쓰면 **멕시코전 킥오프 승률이 S1 패널 9%, S2b 차트 17%로 갈립니다.** 같은
 * 제품 안에서 같은 경기의 확률이 두 개가 되는 것이라, 차트 쪽을 outcome 헤드에 맞춥니다
 * — 화면이 이미 보여 주고 있는 쪽이 계약이기 때문입니다.
 *
 * 전부 순수 함수입니다. 빌드 스크립트(`scripts/build-winprob.ts`)와 `tests/winprob.test.ts`가
 * 같은 함수를 호출하므로, 화면에 실린 숫자와 테스트가 검증하는 숫자가 같은 경로에서 나옵니다.
 */

import type { Probabilities, WinProbPoint } from '@/types/data';

/** 정규시간. 추가시간은 모델에 넣지 않는다 — 이유는 §추가시간 주석 */
export const FULL_TIME_MINUTES = 90;

/**
 * 5분 구간 득점 수 — jfjelstul 월드컵 데이터셋 **남자 22개 대회 전수** 실측
 * (1930~2022 · 964경기 · 정규시간 2,538골 · 경기당 2.633골)
 *
 * ## 여자 월드컵을 뺀 이유
 *
 * 같은 데이터셋에 여자 월드컵 8개 대회(855골)가 함께 들어 있고, 시간 분포가 다릅니다
 * (후반/전반 비 남자 1.280 · 여자 1.170). 우리가 모델링하는 것은 2026 남자 월드컵이고,
 * 964경기는 `features_v1`의 학습 모집단과 같은 universe입니다 — 섞으면 모델과 차트가
 * 다른 모집단 위에 서게 됩니다.
 *
 * ## 추가시간 처리
 *
 * 하프 추가시간 득점은 `minute_regulation`이 45·90으로 기록돼 있어 각 하프의 마지막
 * 구간에 접힙니다. x축이 0~90인 화면과 같은 매핑이고, `matches.json`의 확정 이벤트가
 * 전부 80분 이내라 이번 3경기에서는 영향이 없습니다.
 */
export const WC_GOAL_BUCKETS_5MIN: readonly number[] = [
  101, 119, 129, 143, 124, 122, 121, 131, 123, 137, 158, 147, 148, 167, 168, 152, 186, 162,
];

const BUCKET_MINUTES = 5;
const BUCKET_TOTAL = WC_GOAL_BUCKETS_5MIN.reduce((sum, count) => sum + count, 0);

/** 누적 득점 수 — `CUMULATIVE[i]` = 앞의 i개 구간에서 나온 골 */
const CUMULATIVE: readonly number[] = WC_GOAL_BUCKETS_5MIN.reduce<number[]>(
  (acc, count) => [...acc, (acc[acc.length - 1] ?? 0) + count],
  [0],
);

/**
 * 잔여 득점강도 비율 R(t) — t분 이후에 남아 있는 득점 기대치의 비율 (1 → 0)
 *
 * ## 균일 가정을 쓰지 않는 이유
 *
 * in-play 확률 문헌의 표준 형태는 **상수 강도 + 잔여시간 비례**입니다(arXiv:1811.03931이
 * `S_t^i = N_t^i + λ_i(T−t)`로 명시). 그런데 월드컵 전수 실측에서 후반 득점이 전반의
 * **1.280배**였습니다. 균일 가정은 전반의 강도를 과대·후반을 과소평가하고, 그 편향이
 * 가장 큰 지점이 하프타임입니다 — **45분에 남은 득점의 실측 비율은 56.2%인데 균일
 * 가정은 50.0%로 봅니다.** 확률을 현재 스코어 쪽으로 6%p만큼 과신하게 만드는 값이라
 * 그대로 두지 않았습니다.
 *
 * Dixon & Robinson(1998)이 강도를 시간·스코어 의존으로 둔 것과 같은 방향이되, **스코어
 * 의존은 넣지 않았습니다** — 지고 있는 팀이 더 공격적으로 나온다는 효과는 우리 1차
 * 데이터셋으로 추정할 수 없고, 추정하지 않은 계수를 넣으면 그것이 곧 "없는 데이터"입니다.
 */
export function remainingIntensityRatio(minute: number): number {
  const t = Math.min(Math.max(minute, 0), FULL_TIME_MINUTES);
  const index = Math.min(Math.floor(t / BUCKET_MINUTES), WC_GOAL_BUCKETS_5MIN.length - 1);
  const within = (t - index * BUCKET_MINUTES) / BUCKET_MINUTES;
  const scored = (CUMULATIVE[index] ?? 0) + (WC_GOAL_BUCKETS_5MIN[index] ?? 0) * within;
  return 1 - scored / BUCKET_TOTAL;
}

/**
 * 포아송 격자 상한. λ ≤ 4.5(`score-params.json`의 `lambdaCap`)에서 꼬리 질량이 1e-11
 * 미만이라 절단 오차가 표시 정밀도(소수 4자리)보다 7자리 아래에 있습니다.
 */
const GRID = 30;

/** 재귀식 p(k) = p(k−1)·λ/k — 팩토리얼을 직접 만들지 않아 오버플로 경로가 없다 */
function poissonPmf(lambda: number): number[] {
  const pmf = new Array<number>(GRID);
  pmf[0] = Math.exp(-lambda);
  for (let k = 1; k < GRID; k += 1) {
    pmf[k] = ((pmf[k - 1] ?? 0) * lambda) / k;
  }
  return pmf;
}

/**
 * 잔여 λ 쌍과 현재 득실차에서 **최종** 승/무/패
 *
 * 최종 득실차 = d + (X − Y), X~Poi(λ_kor), Y~Poi(λ_opp) 독립.
 * 두 포아송의 차는 Skellam 분포이고, 여기서는 격자 합으로 직접 계산합니다 —
 * 베셀 함수를 쓰는 닫힌 형태보다 읽기 쉽고, 몬테카를로 대조에서 최대오차 2.9e-4
 * (200만 표본의 표본오차 수준)로 일치했습니다.
 *
 * **λ가 0이면 결과가 확정됩니다.** 90분 지점에서 이 함수는 실제 결과에 1을 줍니다 —
 * 차트가 실제 스코어로 수렴하는 것이 별도 처리가 아니라 식의 성질입니다.
 */
export function outcomeFromRemaining(
  lambdaKor: number,
  lambdaOpp: number,
  goalDiff: number,
): Probabilities {
  const px = poissonPmf(lambdaKor);
  const py = poissonPmf(lambdaOpp);

  let win = 0;
  let draw = 0;
  let lose = 0;

  for (let x = 0; x < GRID; x += 1) {
    const mass = px[x] ?? 0;
    if (mass === 0) continue;
    for (let y = 0; y < GRID; y += 1) {
      const joint = mass * (py[y] ?? 0);
      const diff = goalDiff + x - y;
      if (diff > 0) win += joint;
      else if (diff === 0) draw += joint;
      else lose += joint;
    }
  }

  // 격자 절단분을 되돌려 합을 1로 맞춘다 (막대·차트가 절단 오차를 증폭하지 않게)
  const total = win + draw + lose;
  return { win: win / total, draw: draw / total, lose: lose / total };
}

/** 앵커 해가 이 정밀도에 못 미치면 조용히 통과시키지 않는다 */
const ANCHOR_TOLERANCE = 1e-9;
const ANCHOR_ITERATIONS = 200;

/**
 * 동결 baseline을 정확히 재현하는 λ 쌍 역산 (2식 2미지수)
 *
 * ## 뉴턴이 아니라 이분법인 이유
 *
 * 두 방향 모두 단조라서 이분법이 성립합니다 — 합을 고정하면 승률은 λ_kor에 대해 증가하고,
 * 승률을 고정하면 무승부 확률은 총 λ에 대해 감소합니다. 뉴턴은 더 빠르지만 야코비안이
 * 특이해지는 구석에서 **조용히 엉뚱한 값**을 냅니다. 이 함수의 출력은 빌드 산출물로
 * 굳어 화면에 실리므로, 빠른 것보다 틀리면 던지는 쪽을 골랐습니다.
 */
export function anchorLambda(baseline: Probabilities): { kor: number; opp: number } {
  // 안쪽: 총 λ를 고정하고 승률을 맞추는 분할을 찾는다
  const splitFor = (sum: number): number => {
    let lo = 1e-6;
    let hi = sum - 1e-6;
    for (let i = 0; i < ANCHOR_ITERATIONS; i += 1) {
      const mid = (lo + hi) / 2;
      if (outcomeFromRemaining(mid, sum - mid, 0).win < baseline.win) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };

  // 바깥: 무승부 확률을 맞추는 총 λ를 찾는다
  let lo = 0.02;
  let hi = 9;
  for (let i = 0; i < ANCHOR_ITERATIONS; i += 1) {
    const mid = (lo + hi) / 2;
    // 총 λ가 커질수록 무승부는 줄어든다
    if (outcomeFromRemaining(splitFor(mid), mid - splitFor(mid), 0).draw > baseline.draw) lo = mid;
    else hi = mid;
  }

  const sum = (lo + hi) / 2;
  const kor = splitFor(sum);
  const opp = sum - kor;

  const check = outcomeFromRemaining(kor, opp, 0);
  const residual = Math.max(
    Math.abs(check.win - baseline.win),
    Math.abs(check.draw - baseline.draw),
    Math.abs(check.lose - baseline.lose),
  );
  if (!(residual < ANCHOR_TOLERANCE)) {
    throw new Error(
      `앵커 λ가 baseline을 재현하지 못했습니다 (잔차 ${residual.toExponential(2)}). ` +
        `baseline=${JSON.stringify(baseline)} — 모델 교체 시 이 경계를 다시 확인하세요.`,
    );
  }

  return { kor, opp };
}

export interface TimelineGoal {
  minute: number;
  team: 'kor' | 'opp';
}

/**
 * 분 단위 타임라인 (0'~90', 91점)
 *
 * ## 득점 분의 값이 "득점 이후"인 이유
 *
 * `minute`의 값은 **그 분까지 일어난 모든 득점을 반영한 뒤**의 확률입니다. 59분에 실점한
 * 경기라면 59' 지점이 이미 0-1의 확률이고, 58'→59' 구간이 급락으로 그려집니다. 한 분에
 * 두 값(득점 전·후)을 두면 x가 같은 점이 두 개가 되어 자료 구조가 화면 사정을 떠안게
 * 되므로, **선분의 기울기로 사건을 드러내는 쪽**을 택했습니다.
 */
export function buildWinProbTimeline(
  goals: readonly TimelineGoal[],
  baseline: Probabilities,
): WinProbPoint[] {
  const lambda = anchorLambda(baseline);
  const points: WinProbPoint[] = [];

  for (let minute = 0; minute <= FULL_TIME_MINUTES; minute += 1) {
    const scored = goals.filter((goal) => goal.minute <= minute);
    const goalDiff =
      scored.filter((goal) => goal.team === 'kor').length -
      scored.filter((goal) => goal.team === 'opp').length;

    const ratio = remainingIntensityRatio(minute);
    const probs = outcomeFromRemaining(lambda.kor * ratio, lambda.opp * ratio, goalDiff);
    points.push({ minute, ...roundToUnitSum(probs) });
  }

  return points;
}

/**
 * 개입 시나리오 타임라인 (F11) — 개입 분부터 90'까지
 *
 * ## 개입 이후의 득점을 반영하지 않는 것이 핵심이다
 *
 * 실제 라인은 63분 실점을 반영해 꺾입니다. 시나리오 라인은 **개입 분의 스코어에서 멈춘 채**
 * 남은 시간을 갑니다 — "그때 다르게 했다면 이후가 달라졌을 것"이라는 게 개입의 전제인데,
 * 실제로 일어난 이후 사건을 그대로 얹으면 그 전제가 무너집니다. 두 라인이 갈라지는 모양
 * 자체가 "무엇이 사실이고 무엇이 가정인지"를 말합니다.
 *
 * ## 실제 라인과 같은 함수를 쓴다
 *
 * 다른 것은 λ뿐입니다 — 실제는 동결 baseline, 시나리오는 조정된 전술의 예측 결과.
 * 산출 경로가 갈라지면 두 라인을 나란히 두는 것 자체가 근거를 잃습니다.
 */
export function buildScenarioTimeline(
  goals: readonly TimelineGoal[],
  scenarioBaseline: Probabilities,
  fromMinute: number,
): WinProbPoint[] {
  const start = Math.min(Math.max(Math.round(fromMinute), 0), FULL_TIME_MINUTES);
  const lambda = anchorLambda(scenarioBaseline);

  // 개입 시점의 득실차에서 얼어붙는다
  const scored = goals.filter((goal) => goal.minute <= start);
  const goalDiff =
    scored.filter((goal) => goal.team === 'kor').length -
    scored.filter((goal) => goal.team === 'opp').length;

  const points: WinProbPoint[] = [];
  for (let minute = start; minute <= FULL_TIME_MINUTES; minute += 1) {
    const ratio = remainingIntensityRatio(minute);
    const probs = outcomeFromRemaining(lambda.kor * ratio, lambda.opp * ratio, goalDiff);
    points.push({ minute, ...roundToUnitSum(probs) });
  }
  return points;
}

/**
 * 소수 4자리로 줄이되 합을 정확히 1로 유지한다
 *
 * 셋을 따로 반올림하면 합이 0.9999나 1.0001이 됩니다. 화면 쪽에서 정규화해도 되지만,
 * **JSON 자체가 스키마(합 1)를 만족하는 편**이 게이트가 데이터를 검사할 수 있게 합니다.
 * 잔차는 가장 큰 성분에 얹습니다 — 상대오차가 가장 작은 자리입니다.
 */
function roundToUnitSum(probs: Probabilities): Probabilities {
  const round4 = (value: number) => Math.round(value * 1e4) / 1e4;
  const rounded: Probabilities = {
    win: round4(probs.win),
    draw: round4(probs.draw),
    lose: round4(probs.lose),
  };

  const residual = round4(1 - (rounded.win + rounded.draw + rounded.lose));
  if (residual !== 0) {
    const largest = (Object.keys(rounded) as (keyof Probabilities)[]).reduce((best, key) =>
      rounded[key] > rounded[best] ? key : best,
    );
    rounded[largest] = round4(rounded[largest] + residual);
  }

  return rounded;
}
