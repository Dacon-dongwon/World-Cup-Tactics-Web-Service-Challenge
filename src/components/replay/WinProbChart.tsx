import type { Outcome } from '@/lib/replay';
import { OUTCOME_LABEL } from '@/lib/replay';
import type { WinProbPoint } from '@/types/data';

/** SVG 좌표계 — `preserveAspectRatio="none"`으로 폭에 맞춰 늘어난다 */
const VIEW_W = 900;
const VIEW_H = 300;

const OUTCOMES: readonly { key: Outcome; color: string }[] = [
  { key: 'win', color: 'var(--color-win)' },
  { key: 'draw', color: 'var(--color-draw)' },
  { key: 'lose', color: 'var(--color-lose)' },
];

const MINUTE_TICKS = [0, 15, 30, 45, 60, 75, 90] as const;
const PROB_TICKS = [100, 75, 50, 25, 0] as const;

interface WinProbChartProps {
  timeline: WinProbPoint[];
  /** 득점 분 — 세로 눈금과 점의 위치 */
  goals: { minute: number; team: 'kor' | 'opp' }[];
  opponentName: string;
}

function x(minute: number): number {
  return (minute / 90) * VIEW_W;
}

function y(probability: number): number {
  return VIEW_H - probability * VIEW_H;
}

function pathOf(timeline: WinProbPoint[], outcome: Outcome): string {
  return timeline
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.minute).toFixed(1)},${y(point[outcome]).toFixed(1)}`)
    .join(' ');
}

/**
 * 요약 문장 — 차트의 대체 텍스트이자 스크린리더가 읽는 본문
 *
 * 이 문장은 **평가 어휘를 쓰지 않습니다.** "무너졌다"·"아쉽게" 같은 표현 없이 분과 수치만
 * 적습니다 (대회요강 심사 제외 사유 방어 — `src/lib/replay.ts`의 서술 규칙과 같은 규약).
 */
function describe(timeline: WinProbPoint[], goals: WinProbChartProps['goals'], outcome: Outcome): string {
  const at = (minute: number) => timeline.find((point) => point.minute === minute);
  const pct = (point: WinProbPoint | undefined) => `${Math.round((point?.[outcome] ?? 0) * 100)}%`;
  const label = OUTCOME_LABEL[outcome];

  const beats = goals
    .slice()
    .sort((a, b) => a.minute - b.minute)
    .map((goal) => `${goal.minute}분 ${goal.team === 'kor' ? '득점' : '실점'} 직후 ${pct(at(goal.minute))}`);

  return [
    `${label} 확률의 분 단위 추이`,
    `킥오프 ${pct(at(0))}`,
    ...beats,
    `종료 ${pct(at(90))}`,
  ].join(', ');
}

/**
 * F12 분 단위 확률 라인차트 — **선택된 결과 1계열**
 *
 * ## 왜 3계열을 동시에 그리지 않는가
 *
 * P20이 확인한 축구 관행은 승·무·패 3결과를 **함께 다루는 것**이지, 한 화면에 3선을
 * 겹치라는 것이 아닙니다. 375px에서 3계열 × (실제·시나리오) = 6선은 읽히지 않고, 승 1선만
 * 그리면 무승부가 사라집니다. → **계열 전환**으로 풀되, D-1이 확률 배열에 세운 결과 탭
 * 규약을 그대로 확장합니다. 덕분에 "한 화면에 결과색 하나"도 유지됩니다.
 *
 * ## 클라이언트 JS가 0인 이유
 *
 * 탭 상태가 라디오 버튼 + CSS `:has()`입니다. `useState`를 쓰면 91점 × 3결과 배열이
 * RSC 페이로드에 직렬화되고 하이드레이션 비용이 붙는데, **이 화면에 필요한 상호작용은
 * 계열 전환 하나뿐**입니다. 라디오는 화살표 키 이동·그룹 낭독을 브라우저에서 그냥 받고,
 * JS가 죽어도 차트가 남습니다(F08-R5와 같은 원칙).
 *
 * ## 축 글자를 SVG 밖에 두는 이유
 *
 * `preserveAspectRatio="none"`으로 그림을 늘리면 SVG 안의 글자도 같이 늘어납니다.
 * 720px 기준으로 맞춘 12px 글자는 343px 화면에서 5.7px가 됩니다 — 눈금 글자는 HTML로
 * 빼고 SVG에는 선만 남겼습니다. 선은 `vector-effect`로 굵기를 고정합니다.
 *
 * ## 텍스트 대응물
 *
 * WCAG 1.4.11의 완화 조항("the information is available in another form, such as in a
 * table that follows the graph")을 이 차트 **아래의 경기 기록 목록**이 만족시킵니다.
 * 각 계열에는 분·수치를 담은 `aria-label`이 따로 붙습니다.
 */
export function WinProbChart({ timeline, goals, opponentName }: WinProbChartProps) {
  if (timeline.length === 0) {
    // 빈 차트 상자를 만들지 않는다 — 사전 계산이 안 된 상태는 화면에서 사라진다
    return null;
  }

  return (
    <figure className="winprob">
      <figcaption className="winprob__caption">
        분 단위 확률 — 킥오프 시점 값은 전술보드가 보여 주는 값과 같습니다
      </figcaption>

      <div className="winprob__tabs" role="radiogroup" aria-label="표시할 결과">
        {OUTCOMES.map(({ key }, index) => (
          <span key={key} className="winprob__tab">
            <input
              type="radio"
              id={`winprob-${key}`}
              name="winprob-outcome"
              className="winprob__radio"
              defaultChecked={index === 0}
            />
            <label htmlFor={`winprob-${key}`} className="winprob__label">
              {OUTCOME_LABEL[key]}
            </label>
          </span>
        ))}
      </div>

      <div className="winprob__plot">
        <ul className="winprob__yaxis" aria-hidden="true">
          {PROB_TICKS.map((tick) => (
            <li key={tick}>{tick}</li>
          ))}
        </ul>

        <div className="winprob__canvas">
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none" aria-hidden="true">
            {/* 가로 눈금 — 0·100%는 상자 테두리가 대신하므로 그리지 않는다 */}
            {[25, 50, 75].map((tick) => (
              <line
                key={tick}
                className="winprob__grid"
                x1={0}
                x2={VIEW_W}
                y1={y(tick / 100)}
                y2={y(tick / 100)}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {/* 세로 눈금 — 45'(하프타임)만 실선으로 구분한다 */}
            {MINUTE_TICKS.filter((minute) => minute > 0 && minute < 90).map((minute) => (
              <line
                key={minute}
                className={minute === 45 ? 'winprob__half' : 'winprob__grid'}
                x1={x(minute)}
                x2={x(minute)}
                y1={0}
                y2={VIEW_H}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {/* 득점 시각 — 선이 꺾이는 지점이 왜 거기인지 축에서 읽히게 한다 */}
            {goals.map((goal) => (
              <line
                key={`${goal.minute}-${goal.team}`}
                className="winprob__event"
                x1={x(goal.minute)}
                x2={x(goal.minute)}
                y1={0}
                y2={VIEW_H}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          {/* 계열은 SVG를 따로 겹친다 — 눈금은 한 번만 그리고 선만 교체된다 */}
          {OUTCOMES.map(({ key, color }) => (
            <svg
              key={key}
              className="winprob__series"
              data-outcome={key}
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={`${opponentName}전 ${describe(timeline, goals, key)}`}
            >
              {/* 케이싱(외곽선)이 먼저 깔린다 — 얇은 선의 대비 문제를 색을 바꾸지 않고
                  푸는 방법. 근거와 실측은 globals.css의 `--color-chart-casing` 주석. */}
              <path
                className="winprob__casing"
                d={pathOf(timeline, key)}
                fill="none"
                strokeWidth={5}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={pathOf(timeline, key)}
                fill="none"
                stroke={color}
                strokeWidth={3}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ))}
        </div>
      </div>

      <ul className="winprob__xaxis" aria-hidden="true">
        {MINUTE_TICKS.map((minute) => (
          <li key={minute}>{minute}&apos;</li>
        ))}
      </ul>
    </figure>
  );
}
