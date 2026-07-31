'use client';

import { allocate100 } from '@/lib/prediction/allocate';
import { PLAYBACK_LAST_MINUTE, scoreAt } from '@/lib/replay';
import type { WinProbPoint } from '@/types/data';

interface PlaybackBarProps {
  /** 현재 재생 헤드 (0~90) */
  minute: number;
  playing: boolean;
  /** `prefers-reduced-motion: reduce` — 자동 재생 경로가 없는 상태 */
  reduced: boolean;
  goals: { minute: number; team: 'kor' | 'opp' }[];
  /** 사전 계산된 91점. 헤드 위치의 실제 확률을 여기서 읽는다 */
  timeline: WinProbPoint[];
  /** 이 분에 개입할 수 있는가 (F11-R6 상한) */
  canIntervene: boolean;
  /** 지금 이 분이 개입 시점으로 열려 있는가 */
  interveningHere: boolean;
  onSeek(minute: number): void;
  onTogglePlay(): void;
  onIntervene(): void;
}

/**
 * F22 재생 컨트롤 — 확정된 곡선 위를 지나가는 헤드
 *
 * ## 이것이 재생하는 것은 **확률이지 경기가 아니다**
 *
 * 헤드가 지나가는 91점은 빌드 타임에 굳은 `winProbTimeline`입니다. 경기 장면도, 분 단위
 * 선수 위치도 재생하지 않습니다 — 그 데이터가 없기 때문이고(P10이 이벤트 데이터셋을 채택
 * 금지로 확정), 없는 것을 그럴듯하게 움직이면 P20 Q3가 모멘텀 차트를 기각한 것과 같은
 * 잘못이 됩니다. 화면이 그 사실을 스스로 밝히는 것이 아래 고지문입니다.
 *
 * ## 스크러버가 네이티브 `<input type="range">`인 이유
 *
 * P20 Q4(c)가 회수한 ARIA APG Slider 계약은 ←→↑↓·Home·End 6종과
 * `aria-valuenow`/`min`/`max`를 **직접 구현하라**고 요구하고, APG 자신이 "터치 보조기술에서의
 * 한계"를 경고합니다. 네이티브 range는 그 전부를 브라우저가 줍니다. P20은 이 결정을
 * "S2b 세션에서"로 유보했고, 여기가 그 자리입니다. F04 `SliderSheet`가 이미 같은 선택이라
 * 새 패턴도 아닙니다.
 *
 * ## 재생 중 낭독하지 않는다
 *
 * 120ms마다 스크린리더가 분을 읽으면 이 영역을 벗어날 수 없습니다. 현재 값은
 * `aria-live`를 걸지 않고, range의 `aria-valuetext`가 **사용자가 직접 조작할 때만** 읽습니다
 * (`HopsPlayer`가 프레임 표시에 `aria-live="off"`를 건 것과 같은 판단).
 */
export function PlaybackBar({
  minute,
  playing,
  reduced,
  goals,
  timeline,
  canIntervene,
  interveningHere,
  onSeek,
  onTogglePlay,
  onIntervene,
}: PlaybackBarProps) {
  const score = scoreAt(goals, minute);
  const point = timeline.find((item) => item.minute === minute);
  const counts = point ? allocate100(point) : null;
  const ended = minute >= PLAYBACK_LAST_MINUTE;

  return (
    <section className="playback" aria-label="경기 재생">
      <div className="playback__head">
        {reduced ? (
          /* 자동 재생 경로만 없앤다 — 스크러버가 그대로 남아 있어 잃는 것은 "저절로
             흐르는 것"뿐이다. `HopsPlayer`가 같은 이유로 "다음 시뮬레이션 보기"를 남긴
             것과 같은 처리이며, 접근성 설정에 대한 응답은 기능 박탈이 아니다. */
          <p className="playback__reduced">
            동작 최소화 설정이 켜져 있어 <b>자동 재생을 하지 않습니다.</b> 아래 막대로 직접
            분을 옮길 수 있고, 개입은 그대로 됩니다.
          </p>
        ) : (
          <button
            type="button"
            className="playback__toggle"
            aria-pressed={playing}
            onClick={onTogglePlay}
          >
            {playing ? '일시정지' : ended ? '처음부터' : '재생'}
          </button>
        )}

        <p className="playback__clock">
          <span className="playback__minute tabular-nums">{minute}&apos;</span>
          <span className="playback__score tabular-nums">
            {score.kor}-{score.opp}
          </span>
        </p>
      </div>

      <input
        type="range"
        className="playback__scrub"
        min={0}
        max={PLAYBACK_LAST_MINUTE}
        step={1}
        value={minute}
        aria-label="경기 시각"
        /* 숫자만 읽으면 "43"이 무엇인지 알 수 없다 — APG가 `aria-valuetext`를 두는
           목적 그대로, 분과 그 시점의 사실(스코어)을 함께 읽힌다 */
        aria-valuetext={`${minute}분, ${score.kor}-${score.opp}`}
        onChange={(event) => onSeek(Number(event.target.value))}
      />

      {/* 승·무·패 3값을 다 적는다 — 차트의 계열 전환은 CSS 라디오라 이 글자가 어느 계열이
          선택됐는지 모른다. 한 값만 적으면 탭을 "무"로 두었을 때 글자와 선이 어긋난다. */}
      {counts ? (
        <p className="playback__probs">
          <span className="playback__basis">{minute}&apos; 시점 실제</span>승 {counts.win} · 무{' '}
          {counts.draw} · 패 {counts.lose}
        </p>
      ) : null}

      <div className="playback__actions">
        {canIntervene ? (
          <button
            type="button"
            className="playback__intervene"
            aria-expanded={interveningHere}
            onClick={onIntervene}
          >
            {interveningHere ? '개입 닫기' : `${minute}' 이 시점에 개입`}
          </button>
        ) : (
          /* 구현하지 않은 것을 조용히 빼지 않는다 (F17-R8·F19-R9·F21 선례) */
          <p className="playback__note">
            89&apos; 이후는 고를 수 없습니다 — 남은 시간이 없어 다른 지시의 결과를 말할 수
            없습니다.
          </p>
        )}
      </div>

      <p className="playback__note">
        재생되는 것은 <b>미리 계산해 둔 분 단위 확률</b>입니다. 경기 장면이나 선수 위치를
        재현하지 않습니다 — 분 단위 라인업·이벤트 데이터가 없고, 없는 것을 그리지 않습니다.
      </p>
    </section>
  );
}
