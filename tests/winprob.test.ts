/**
 * F12 분 단위 사후 확률 단위 테스트 (P21 유도식)
 *
 * 화면을 띄우지 않고 **식 자체**를 검증합니다. 여기서 검증하는 값은 빌드 스크립트가
 * `matches.json`에 굳히는 값과 같은 함수에서 나오므로, 이 파일이 통과하면 화면에 실린
 * 숫자가 그 성질을 갖습니다.
 *
 * 마지막 블록은 **커밋된 산출물 자체**를 검사합니다 — 스크립트를 안 돌리고 모델만 바꾸면
 * 킥오프 값이 S1 패널과 갈리는데, 그 상태가 테스트에서 잡혀야 합니다.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { matchesFileSchema } from '../src/lib/schema.ts';
import {
  FULL_TIME_MINUTES,
  WC_GOAL_BUCKETS_5MIN,
  anchorLambda,
  buildScenarioTimeline,
  buildWinProbTimeline,
  outcomeFromRemaining,
  remainingIntensityRatio,
} from '../src/lib/winprob.ts';
import type { Probabilities } from '../src/types/data.ts';

const ROOT = join(import.meta.dirname, '..');

interface ScoreParams {
  contexts: Record<string, { baseline: Probabilities }>;
}

const params = JSON.parse(
  readFileSync(join(ROOT, 'public/model/score-params.json'), 'utf8'),
) as ScoreParams;

const matches = matchesFileSchema.parse(
  JSON.parse(readFileSync(join(ROOT, 'src/data/matches.json'), 'utf8')),
);

describe('remainingIntensityRatio — 잔여 득점강도', () => {
  it('킥오프에 1, 종료에 0이고 그 사이 단조 감소한다', () => {
    expect(remainingIntensityRatio(0)).toBeCloseTo(1, 12);
    expect(remainingIntensityRatio(FULL_TIME_MINUTES)).toBeCloseTo(0, 12);

    let previous = Number.POSITIVE_INFINITY;
    for (let minute = 0; minute <= FULL_TIME_MINUTES; minute += 1) {
      const value = remainingIntensityRatio(minute);
      expect(value).toBeLessThanOrEqual(previous + 1e-12);
      previous = value;
    }
  });

  it('범위를 벗어난 분은 끝값으로 고정된다 (추가시간·음수 방어)', () => {
    expect(remainingIntensityRatio(-5)).toBeCloseTo(1, 12);
    expect(remainingIntensityRatio(120)).toBeCloseTo(0, 12);
  });

  it('실측 후반 강도가 전반보다 높다 — 균일 가정을 쓰지 않는 근거', () => {
    const first = WC_GOAL_BUCKETS_5MIN.slice(0, 9).reduce((a, b) => a + b, 0);
    const second = WC_GOAL_BUCKETS_5MIN.slice(9).reduce((a, b) => a + b, 0);
    expect(second / first).toBeGreaterThan(1.2);

    // 하프타임에서 균일 가정과 가장 크게 갈린다 (실측 0.5615 vs 균일 0.5)
    expect(remainingIntensityRatio(45)).toBeGreaterThan(0.5);
    expect(remainingIntensityRatio(45) - 0.5).toBeGreaterThan(0.05);
  });
});

describe('outcomeFromRemaining — 조건부 결과 확률', () => {
  it('세 확률의 합은 항상 1이다', () => {
    for (const [lk, lo, d] of [
      [1.41, 0.97, 0],
      [0.35, 0.74, -1],
      [0.62, 0.27, 2],
      [4.5, 4.5, -3],
    ] as const) {
      const p = outcomeFromRemaining(lk, lo, d);
      expect(p.win + p.draw + p.lose).toBeCloseTo(1, 12);
    }
  });

  it('잔여 λ가 0이면 현재 득실차가 그대로 결과가 된다 (종료 지점)', () => {
    expect(outcomeFromRemaining(0, 0, 1)).toEqual({ win: 1, draw: 0, lose: 0 });
    expect(outcomeFromRemaining(0, 0, 0)).toEqual({ win: 0, draw: 1, lose: 0 });
    expect(outcomeFromRemaining(0, 0, -1)).toEqual({ win: 0, draw: 0, lose: 1 });
  });

  it('득실차가 커질수록 승 확률이 단조 증가한다', () => {
    let previous = -1;
    for (let d = -3; d <= 3; d += 1) {
      const win = outcomeFromRemaining(1.2, 0.8, d).win;
      expect(win).toBeGreaterThan(previous);
      previous = win;
    }
  });

  it('대칭 λ·동점에서 승과 패가 같다', () => {
    const p = outcomeFromRemaining(1.1, 1.1, 0);
    expect(p.win).toBeCloseTo(p.lose, 12);
  });
});

describe('anchorLambda — 동결 outcome 헤드와의 정합', () => {
  it('3경기 컨텍스트 전부에서 baseline을 재현한다', () => {
    for (const [id, context] of Object.entries(params.contexts)) {
      const lambda = anchorLambda(context.baseline);
      const check = outcomeFromRemaining(lambda.kor, lambda.opp, 0);
      expect(check.win, id).toBeCloseTo(context.baseline.win, 9);
      expect(check.draw, id).toBeCloseTo(context.baseline.draw, 9);
      expect(check.lose, id).toBeCloseTo(context.baseline.lose, 9);
      expect(lambda.kor, id).toBeGreaterThan(0);
      expect(lambda.opp, id).toBeGreaterThan(0);
    }
  });

  it('재현할 수 없는 목표에는 값을 내지 않고 던진다', () => {
    // 무승부 0은 어떤 λ 쌍으로도 만들 수 없다 — 조용히 근사값을 굳히면 안 되는 자리
    expect(() => anchorLambda({ win: 0.5, draw: 0, lose: 0.5 })).toThrow(/앵커/);
  });
});

describe('buildWinProbTimeline — 타임라인 성질', () => {
  const baseline: Probabilities = { win: 0.489686, draw: 0.299343, lose: 0.210971 };

  it("0'~90' 91점을 낸다", () => {
    const timeline = buildWinProbTimeline([], baseline);
    expect(timeline).toHaveLength(FULL_TIME_MINUTES + 1);
    expect(timeline[0]?.minute).toBe(0);
    expect(timeline[FULL_TIME_MINUTES]?.minute).toBe(FULL_TIME_MINUTES);
  });

  it('킥오프 값이 동결 baseline과 일치한다 (S1 패널과 같은 숫자)', () => {
    const kickoff = buildWinProbTimeline([{ minute: 30, team: 'kor' }], baseline)[0];
    expect(kickoff?.win).toBeCloseTo(baseline.win, 4);
    expect(kickoff?.draw).toBeCloseTo(baseline.draw, 4);
    expect(kickoff?.lose).toBeCloseTo(baseline.lose, 4);
  });

  it('득점 분에 값이 뛰고, 그 방향이 득점한 팀을 따른다', () => {
    const timeline = buildWinProbTimeline([{ minute: 60, team: 'kor' }], baseline);
    const before = timeline[59];
    const after = timeline[60];
    expect((after?.win ?? 0) - (before?.win ?? 0)).toBeGreaterThan(0.2);

    const conceded = buildWinProbTimeline([{ minute: 60, team: 'opp' }], baseline);
    expect((conceded[60]?.win ?? 1) - (conceded[59]?.win ?? 0)).toBeLessThan(-0.2);
  });
});

describe('buildScenarioTimeline — F11 개입 시나리오', () => {
  const baseline: Probabilities = { win: 0.489686, draw: 0.299343, lose: 0.210971 };
  const goals = [
    { minute: 59, team: 'opp' },
    { minute: 67, team: 'kor' },
    { minute: 80, team: 'kor' },
  ] as const;

  it('개입 분부터 90분까지만 만든다', () => {
    const scenario = buildScenarioTimeline(goals, baseline, 63);
    expect(scenario[0]?.minute).toBe(63);
    expect(scenario[scenario.length - 1]?.minute).toBe(FULL_TIME_MINUTES);
    expect(scenario).toHaveLength(FULL_TIME_MINUTES - 63 + 1);
  });

  it('개입 이후의 실제 득점을 반영하지 않는다 — 시나리오의 전제', () => {
    // 63분에 개입하면 스코어는 0-1에서 얼어붙는다. 67'·80' 득점은 시나리오에 없다.
    const scenario = buildScenarioTimeline(goals, baseline, 63);
    const atGoal = scenario.find((point) => point.minute === 67);
    const before = scenario.find((point) => point.minute === 66);
    // 실제 라인이라면 67분에 급등한다. 시나리오는 매끄럽게 이어져야 한다
    expect(Math.abs((atGoal?.win ?? 0) - (before?.win ?? 0))).toBeLessThan(0.02);

    // 0-1로 얼어붙었으므로 종료 시점은 패 확정이다
    expect(scenario[scenario.length - 1]?.lose).toBe(1);
  });

  it('같은 baseline·같은 분이면 실제 라인의 그 점과 일치한다 (경로가 하나임을 확인)', () => {
    const actual = buildWinProbTimeline(goals, baseline);
    const scenario = buildScenarioTimeline(goals, baseline, 63);
    const a = actual.find((point) => point.minute === 63);
    expect(scenario[0]?.win).toBeCloseTo(a?.win ?? 0, 6);
    expect(scenario[0]?.draw).toBeCloseTo(a?.draw ?? 0, 6);
  });

  it('전술이 유리해지면 시나리오 라인이 위로 간다', () => {
    const better: Probabilities = { win: 0.62, draw: 0.24, lose: 0.14 };
    const base = buildScenarioTimeline(goals, baseline, 63);
    const lifted = buildScenarioTimeline(goals, better, 63);
    expect(lifted[0]?.win ?? 0).toBeGreaterThan(base[0]?.win ?? 0);
  });

  it('범위를 벗어난 개입 분은 잘린다', () => {
    expect(buildScenarioTimeline(goals, baseline, 120)).toHaveLength(1);
    expect(buildScenarioTimeline(goals, baseline, -10)[0]?.minute).toBe(0);
  });
});

describe('커밋된 matches.json 산출물', () => {
  it('3경기 전부 91점이 채워져 있다', () => {
    for (const match of matches) {
      expect(match.winProbTimeline, match.id).toHaveLength(FULL_TIME_MINUTES + 1);
    }
  });

  it('킥오프 값이 score-params.json의 baseline과 같다 — 모델 교체 후 재계산 누락 탐지', () => {
    for (const match of matches) {
      const baseline = params.contexts[match.id]?.baseline;
      expect(baseline, match.id).toBeDefined();
      const kickoff = match.winProbTimeline[0];
      expect(kickoff?.win, match.id).toBeCloseTo(baseline?.win ?? 0, 3);
      expect(kickoff?.draw, match.id).toBeCloseTo(baseline?.draw ?? 0, 3);
      expect(kickoff?.lose, match.id).toBeCloseTo(baseline?.lose ?? 0, 3);
    }
  });

  it('종료 지점이 실제 스코어와 일치한다 (차트가 사실로 수렴한다)', () => {
    for (const match of matches) {
      const [kor = 0, opp = 0] = match.scoreline.split('-').map((part) => Number.parseInt(part, 10));
      const final = match.winProbTimeline[FULL_TIME_MINUTES];
      const expected = kor > opp ? 'win' : kor < opp ? 'lose' : 'draw';
      expect(final?.[expected], match.id).toBe(1);
    }
  });

  it('모든 점의 확률 합이 1이다', () => {
    for (const match of matches) {
      for (const point of match.winProbTimeline) {
        expect(point.win + point.draw + point.lose, `${match.id} ${point.minute}'`).toBeCloseTo(1, 9);
      }
    }
  });
});
