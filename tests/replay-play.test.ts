/**
 * S2b 경기 재생 (F22)
 *
 * 이 파일이 지키는 것은 다섯 가지입니다.
 *
 * 1. **재생은 새 데이터를 만들지 않는다** — 헤드가 지나가는 91점은 빌드 타임 산출물이고,
 *    시나리오는 임의 분에서 `buildScenarioTimeline`이 그대로 냅니다. 이 사실이 깨지면
 *    "없는 데이터를 그리는 것"이 되므로 실제 데이터로 확인합니다.
 * 2. **스코어 경계가 차트와 같다** — `scoreAt`의 `<=`가 `buildWinProbTimeline`의 득실차
 *    규칙과 어긋나면 헤드가 59분일 때 선은 0-1인데 글자는 0-0이 됩니다.
 * 3. **득점 분에서 멈추되 그 자리에서 다시 가면 지나간다** — 자동 정지가 플래그 없이
 *    성립하는지가 `nextPlayhead`의 호출 규약 그 자체입니다.
 * 4. **자동 재생이 저절로 시작되지 않는다** — WCAG 2.2.2의 발동 전제("starts
 *    automatically")를 만들지 않는 것이 이 화면의 접근성 근거입니다.
 * 5. **F12 차트의 계열 전환은 여전히 JS가 0이다** — 재생 헤드가 라디오와 `:has()`를
 *    건드리지 않았는지 소스로 확인합니다.
 *
 * 컴포넌트는 `readFileSync` 소스 대조입니다 — vitest 4에서 TSX를 import하면 `jsx preserve`
 * 파싱에 실패합니다 (`declutter.test.ts`·`guide.test.ts`와 같은 방식).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  PLAYBACK_LAST_MINUTE,
  PLAYBACK_MS_PER_MINUTE,
  nextPlayhead,
  scoreAt,
} from '@/lib/replay';
import { buildScenarioTimeline } from '@/lib/winprob';
import { matches } from '@/lib/data';
import type { MatchId } from '@/types/data';

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

const board = source('src/components/replay/ReplayBoard.tsx');
const bar = source('src/components/replay/PlaybackBar.tsx');
const chart = source('src/components/replay/WinProbChart.tsx');
const css = source('src/app/globals.css');

const goalsOf = (id: MatchId) =>
  (matches.find((match) => match.id === id)?.events ?? [])
    .filter((event) => event.type === 'goal')
    .map((event) => ({ minute: event.minute, team: event.team }));

describe('스크러버가 데이터상 성립하는가 (F22 §1)', () => {
  it('세 경기 전부 0~90분 91점이 사전 계산돼 있다 — 헤드가 설 자리', () => {
    for (const match of matches) {
      expect(match.winProbTimeline).toHaveLength(PLAYBACK_LAST_MINUTE + 1);
      expect(match.winProbTimeline[0]?.minute).toBe(0);
      expect(match.winProbTimeline.at(-1)?.minute).toBe(PLAYBACK_LAST_MINUTE);
    }
  });

  it('이벤트가 없는 분에서도 시나리오가 나온다 — 스크러버의 존재 근거', () => {
    const goals = goalsOf('mex');
    // 37분은 멕시코전에 아무 이벤트도 없는 분이다. 기존 UI로는 고를 수 없던 지점
    expect(goals.some((goal) => goal.minute === 37)).toBe(false);

    const line = buildScenarioTimeline(goals, { win: 0.3, draw: 0.3, lose: 0.4 }, 37);
    expect(line[0]?.minute).toBe(37);
    expect(line.at(-1)?.minute).toBe(PLAYBACK_LAST_MINUTE);
    for (const point of line) {
      expect(point.win + point.draw + point.lose).toBeCloseTo(1, 6);
    }
  });

  it('멕시코전은 이벤트 분이 1개뿐이었다 — 스크러버 이전의 제약', () => {
    const minutes = new Set(matches.find((m) => m.id === 'mex')?.events.map((e) => e.minute));
    expect(minutes.size).toBe(1);
  });
});

describe('scoreAt — 차트와 같은 경계 (F22 §3)', () => {
  const goals = goalsOf('cze'); // 59' 실점 · 67' 득점 · 80' 득점

  it('득점 분의 값은 "득점 이후"다 — winprob.ts의 계약과 같은 `<=`', () => {
    expect(scoreAt(goals, 58)).toEqual({ kor: 0, opp: 0 });
    expect(scoreAt(goals, 59)).toEqual({ kor: 0, opp: 1 });
    expect(scoreAt(goals, 67)).toEqual({ kor: 1, opp: 1 });
    expect(scoreAt(goals, 80)).toEqual({ kor: 2, opp: 1 });
  });

  it('90분 값이 최종 스코어와 같다', () => {
    for (const match of matches) {
      const [kor, opp] = match.scoreline.split('-').map(Number);
      expect(scoreAt(goalsOf(match.id), PLAYBACK_LAST_MINUTE)).toEqual({ kor, opp });
    }
  });

  it('킥오프는 0-0이다', () => {
    expect(scoreAt(goals, 0)).toEqual({ kor: 0, opp: 0 });
  });
});

describe('nextPlayhead — 자동 정지가 플래그 없이 성립한다 (F22-R3)', () => {
  const goals = goalsOf('cze');

  it('보통 분에서는 1분 나아가고 멈추지 않는다', () => {
    expect(nextPlayhead(30, goals)).toEqual({ minute: 31, pause: false });
  });

  it('득점 분에 닿으면 멈춘다 — 곡선의 변곡점 (P20 Q2)', () => {
    expect(nextPlayhead(58, goals)).toEqual({ minute: 59, pause: true });
    expect(nextPlayhead(66, goals)).toEqual({ minute: 67, pause: true });
  });

  it('멈춘 자리에서 다시 재생하면 그 분을 다시 붙잡지 않는다', () => {
    // 59분에서 멈춘 뒤 재생 → 60분부터 검사하므로 59분이 다시 걸리지 않는다
    expect(nextPlayhead(59, goals)).toEqual({ minute: 60, pause: false });
  });

  it('90분에서 멈추고 그 너머로 가지 않는다', () => {
    expect(nextPlayhead(89, goals)).toEqual({ minute: 90, pause: true });
    expect(nextPlayhead(90, goals)).toEqual({ minute: 90, pause: true });
  });

  it('득점이 없는 경기에서도 종료에서는 멈춘다', () => {
    expect(nextPlayhead(89, [])).toEqual({ minute: 90, pause: true });
  });

  it('재생 속도가 90분을 12초 안에 지나간다 — 끝까지 보게 되는 길이', () => {
    expect(PLAYBACK_MS_PER_MINUTE * PLAYBACK_LAST_MINUTE).toBeLessThanOrEqual(12_000);
    // 100ms 미만은 금지 (P12의 HOPs 하한과 같은 근거)
    expect(PLAYBACK_MS_PER_MINUTE).toBeGreaterThanOrEqual(100);
  });
});

describe('자동 재생을 만들지 않는다 (F22-R5 · WCAG 2.2.2)', () => {
  it('재생 상태의 초기값이 false다 — 저절로 시작하지 않는다', () => {
    expect(board).toContain('useState(false)');
    expect(board).toMatch(/const \[playing, setPlaying\] = useState\(false\)/);
    expect(board).toMatch(/const \[playhead, setPlayhead\] = useState\(0\)/);
  });

  it('일시정지 버튼이 있고 눌림 상태를 낭독한다', () => {
    expect(bar).toContain('aria-pressed={playing}');
    expect(bar).toContain('일시정지');
  });

  it('reduced-motion이면 자동 재생 경로를 끊되 스크러버는 남는다 (HopsPlayer 선례)', () => {
    expect(board).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
    expect(board).toMatch(/if \(!playing \|\| reduced\) return/);
    expect(bar).toContain('자동 재생을 하지 않습니다');
    /*
      스크러버는 `reduced`와 무관하게 항상 렌더된다. 재생 헤드 줄(`playback__head`)이 닫힌
      뒤부터 range까지의 구간에 `reduced`가 없으면, 스크러버가 그 분기 밖에 있다는 뜻이다 —
      "자동 재생 경로만 제거하고 수동 조작은 남긴다"는 것이 이 검사의 대상이다.
    */
    const afterHead = bar.slice(bar.indexOf('className="playback__head"'));
    const beforeScrub = afterHead.slice(0, afterHead.indexOf('type="range"'));
    expect(beforeScrub).toContain('</div>');
    expect(beforeScrub.slice(beforeScrub.lastIndexOf('</div>'))).not.toContain('reduced');
  });

  it('타이머를 정리한다 — 껐다 켤 때 중첩되면 속도가 배가 된다', () => {
    expect(board).toContain('clearInterval(id)');
  });
});

describe('재생 헤드와 개입 시점은 다른 상태다 (F22-R2·R4 · F11-R7)', () => {
  it('개입을 열면 재생이 멈춘다', () => {
    expect(board).toMatch(/const interveneAt = useCallback\([\s\S]{0,200}setPlaying\(false\)/);
  });

  it('개입 시점(`minute`)은 헤드와 별개로 남는다 — 재개해도 파선이 유지된다', () => {
    // 시나리오는 `minute`에만 걸린다. `playhead`가 들어가면 재생 중 파선이 흔들린다
    expect(board).toMatch(
      /const scenario: ChartScenario \| null = useMemo\(\(\) => \{[\s\S]*?buildScenarioTimeline\(goals, p, minute\)/,
    );
    expect(board).not.toMatch(/buildScenarioTimeline\(goals, p, playhead\)/);
  });

  it('89분 상한을 헤드에도 적용한다 (F11-R6)', () => {
    expect(board).toContain('canIntervene={playhead <= LAST_INTERVENTION_MINUTE}');
  });

  it('상한을 넘으면 버튼을 없애되 사유를 적는다 — 조용히 빼지 않는다', () => {
    expect(bar).toContain("89&apos; 이후는 고를 수 없습니다");
  });
});

describe('예측 세대 회귀 — 블록 4가 고친 확률 동결 버그 (되돌리지 않는다)', () => {
  it('generation ref가 스토어의 appliedGeneration에서 시작한다', () => {
    // 0에서 시작하면 S1 → 헤더 "리플레이" 경로의 첫 개입 결과가 옛 세대로 오인돼 버려진다
    expect(board).toContain('useRef(usePredictionStore.getState().appliedGeneration)');
    expect(board).not.toMatch(/const generation = useRef\(0\)/);
  });
});

describe('F12 차트의 계열 전환은 여전히 JS가 0이다 (F12-R7)', () => {
  it('계열 전환이 라디오 + CSS `:has()` 그대로다', () => {
    expect(chart).toContain('type="radio"');
    expect(chart).toContain('name="winprob-outcome"');
    expect(css).toContain('.winprob:has(#winprob-win:checked)');
  });

  it('헤드는 aria-hidden 눈금 SVG의 세로선 하나다 — 계열 SVG를 건드리지 않는다', () => {
    expect(chart).toContain('className="winprob__playhead"');
    // 헤드선은 `aria-hidden` SVG 안, 즉 계열 SVG(`winprob__series`)보다 앞에 있다
    expect(chart.indexOf('winprob__playhead')).toBeLessThan(chart.indexOf('winprob__series'));
  });

  it('헤드에 CSS 전환을 걸지 않는다 — 실측으로 관측할 수 없는 효과를 만들지 않는다', () => {
    const rule = css.slice(css.indexOf('.winprob__playhead {'));
    expect(rule.slice(0, rule.indexOf('}'))).not.toContain('transition');
  });

  it('헤드 위치에 원을 찍지 않는다 — preserveAspectRatio="none"에서 타원이 된다', () => {
    expect(chart).not.toContain('<circle');
  });
});

describe('CSS 값을 복제하지 않는다 (F21 규약 계승)', () => {
  it('재생·개입 버튼이 기존 버튼 규격군에 병기된다', () => {
    expect(css).toMatch(/\.usage-guide__button,[^{]*\.playback__toggle,[^{]*\.share__open\s*\{/);
  });

  it('`.share__open`이 병기군의 맨 뒤에 남아 있다 — declutter 검사와 같은 순서', () => {
    expect(css).toMatch(/\.usage-guide__button,[^{]*\.share__open\s*\{/);
  });
});

describe('경기 기록이 진행 표시를 겸한다 (F10-R7)', () => {
  it('지나온 항목에만 표시가 붙는다 — 초기·무JS 화면은 그대로', () => {
    expect(board).toContain("data-past={engaged && entry.minute <= playhead ? '' : undefined}");
    expect(board).toMatch(/const engaged = playing \|\| playhead > 0/);
  });

  it('투명도를 낮추지 않는다 — 아직 오지 않은 기록의 대비를 떨어뜨리지 않는다', () => {
    const rule = css.slice(css.indexOf('.timeline__row[data-past] {'));
    const body = rule.slice(0, rule.indexOf('}'));
    expect(body).toContain('box-shadow');
    expect(body).not.toContain('opacity');
  });
});

describe('재생하는 것이 무엇인지 화면이 말한다 (F22-R6)', () => {
  it('경기 장면을 재현하지 않는다는 사유가 화면에 있다', () => {
    expect(bar).toContain('경기 장면이나 선수 위치를');
    expect(bar).toContain('미리 계산해 둔 분 단위 확률');
  });

  it('스크러버가 네이티브 range다 — APG 키보드 계약을 브라우저에서 받는다', () => {
    expect(bar).toContain('type="range"');
    expect(bar).toContain('aria-valuetext=');
    expect(bar).toContain('max={PLAYBACK_LAST_MINUTE}');
  });

  it('재생 중 매 분을 낭독하지 않는다 — 영역을 벗어날 수 없게 된다', () => {
    expect(bar).not.toContain('aria-live="polite"');
    expect(bar).not.toContain('aria-live="assertive"');
  });
});
