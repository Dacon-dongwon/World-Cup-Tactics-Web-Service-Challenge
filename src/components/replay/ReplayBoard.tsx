'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { allocate100 } from '@/lib/prediction/allocate';
import { WilsonBandRow } from '@/components/prediction/WilsonBandRow';
import { WinProbChart, type ChartScenario } from '@/components/replay/WinProbChart';
import { ShareSheet } from '@/components/share/ShareSheet';
import { FormationPicker } from '@/components/tactics/FormationPicker';
import { SliderSheet } from '@/components/tactics/SliderSheet';
import { defaults, formations, getFormation, koreaSquad } from '@/lib/data';
import { usePredictionEngine } from '@/hooks/usePredictionEngine';
import { adjust } from '@/lib/tactics/adjust';
import { adjustConstants, getMatchContext } from '@/lib/tactics/constants';
import { assignSquad } from '@/lib/tactics/geometry';
import { OUTCOME_LABEL, formatActors, type Outcome, type TimelineEntry } from '@/lib/replay';
import { buildScenarioTimeline } from '@/lib/winprob';
import { usePredictionStore } from '@/store/predictionStore';
import type { ShareState } from '@/lib/share/state';
import type { FormationId, MatchId, Sliders, WinProbPoint } from '@/types/data';

interface ReplayBoardProps {
  matchId: MatchId;
  opponentName: string;
  timeline: WinProbPoint[];
  goals: { minute: number; team: 'kor' | 'opp' }[];
  entries: TimelineEntry[];
  /** "2-1" — 비교 패널의 사실 쪽 */
  scoreline: string;
  actualOutcome: Outcome;
}

/** 개입 가능한 분 — 종료 휘슬 이후는 고르게 하지 않는다 (F11-R6) */
const LAST_INTERVENTION_MINUTE = 89;

/**
 * S2b 리플레이 조율자 (F10 상호작용 · F11 개입 · F12 차트)
 *
 * ## 왜 화면 전체가 Client가 됐는가
 *
 * F12만 있을 때는 계열 전환이 CSS로 끝나 클라이언트 JS가 0이었습니다. F11은 다릅니다 —
 * 개입 시점·전술·재추론 결과가 **차트와 목록과 비교 패널 셋에 동시에 걸리는 상태**라,
 * 세 곳이 각자 상태를 들면 어긋납니다. Next.js가 Client Component도 서버 렌더하므로
 * **초기 HTML에는 차트와 경기 기록이 그대로 들어 있습니다** — JS가 죽어도 사실 화면은
 * 남고, 잃는 것은 개입 버튼뿐입니다 (S1의 F08-R5와 같은 구조).
 *
 * ## 개입 오버레이가 아니라 인라인 섹션인 이유
 *
 * F11-R1의 문구는 "전술보드 오버레이"지만, 375px에서 오버레이를 띄우면 **차트가 가려집니다.**
 * 개입의 요점은 두 라인이 갈라지는 것을 보는 것이라, 조작하는 동안 차트가 보여야 합니다
 * (D-1이 S1에서 "조작 중 확률이 보인다"로 세운 원칙과 같습니다).
 *
 * ## 선수 개별 배치를 개입 대상에서 뺀 이유 — 없는 데이터
 *
 * F11-R1은 "해당 시점의 **실제 배치**를 초기값으로 제시한다"고 정합니다. 그런데
 * `matches.json`에는 분 단위 라인업이 없습니다(이벤트만 있습니다). 63분의 실제 배치를
 * 만들어 제시하면 그것이 곧 P20·P21이 두 번 기각한 "없는 데이터를 그럴듯하게 그리는 것"
 * 입니다. → **포메이션 프리셋과 슬라이더만** 개입 대상으로 둡니다. 이 둘은 실제 배치를
 * 주장하지 않는 **감독 지시 그 자체**라 데이터 없이도 정직합니다.
 */
export function ReplayBoard({
  matchId,
  opponentName,
  timeline,
  goals,
  entries,
  scoreline,
  actualOutcome,
}: ReplayBoardProps) {
  const [minute, setMinute] = useState<number | null>(null);
  const [formationId, setFormationId] = useState<FormationId>(defaults.formationId);
  const [sliders, setSliders] = useState<Sliders>(defaults.sliders);
  /** F11-R4 — 전술을 실제로 바꿨는가. 열어만 보고 닫으면 재예측이 없다 */
  const [touched, setTouched] = useState(false);

  const engine = usePredictionEngine();
  const setContext = usePredictionStore((state) => state.setContext);
  const p = usePredictionStore((state) => state.p);
  const band = usePredictionStore((state) => state.band);
  const iterations = usePredictionStore((state) => state.iterations);
  const elapsedMs = usePredictionStore((state) => state.elapsedMs);
  const degraded = usePredictionStore((state) => state.degraded);
  const status = usePredictionStore((state) => state.status);

  /**
   * 세대는 **스토어와 공유**된다 — 0에서 시작하면 안 된다
   *
   * `usePredictionStore`는 모듈 싱글턴이라 S1과 같은 스토어입니다. S1에서 조작하다가
   * 헤더의 "리플레이"로 넘어오면(U2 1단계) `appliedGeneration`이 이미 올라가 있고,
   * 여기서 0부터 세면 첫 개입 결과가 "옛 세대"로 오인돼 버려집니다 — 개입해도 확률이
   * 그대로인 화면이 됩니다. 하드 로드로 들어오면 스토어가 새것이라 드러나지 않습니다.
   *
   * `scheduler.ts`의 `startGeneration`과 같은 이유이고 같은 처방입니다.
   */
  const generation = useRef(usePredictionStore.getState().appliedGeneration);

  /** 개입 시점의 실제 스코어 — 시나리오가 출발하는 사실 */
  const scoreAt = useCallback(
    (at: number) => {
      const scored = goals.filter((goal) => goal.minute <= at);
      return {
        kor: scored.filter((goal) => goal.team === 'kor').length,
        opp: scored.filter((goal) => goal.team === 'opp').length,
      };
    },
    [goals],
  );

  /**
   * 조정 계층 → 예측 엔진 (F05·F06 재사용 — 신규 추론 경로를 만들지 않는다)
   *
   * 배치는 프리셋 그대로라 배치 파생 지표가 항등입니다. 슬라이더와 포메이션만이
   * λ를 움직이며, 그것이 이 화면이 주장할 수 있는 개입의 전부입니다.
   */
  const commit = useCallback(
    (nextFormationId: FormationId, nextSliders: Sliders) => {
      const slots = getFormation(nextFormationId).slots;
      const squad = assignSquad(slots, koreaSquad);
      const context = getMatchContext(matchId);
      const result = adjust(
        {
          eloDiff: context.features.elo_diff,
          lambda0: context.lambda0,
          sliders: nextSliders,
          positions: slots.map((slot) => ({ x: slot.x, y: slot.y })),
          slotRoles: slots.map((slot) => slot.role),
          playerRoles: squad.map((player) => player.position),
          presetSlots: slots,
        },
        adjustConstants,
      );
      generation.current += 1;
      setContext({
        matchId,
        effectiveEloDiff: result.effectiveEloDiff,
        lambda: result.lambda,
        lambda0: context.lambda0,
        generation: generation.current,
      });
    },
    [matchId, setContext],
  );

  const handleFormation = useCallback(
    (id: FormationId) => {
      if (id === formationId) return;
      setFormationId(id);
      setTouched(true);
      commit(id, sliders);
    },
    [formationId, sliders, commit],
  );

  const handleSlider = useCallback(
    (key: keyof Sliders, value: number) => {
      const next = { ...sliders, [key]: Math.min(100, Math.max(0, Math.round(value))) };
      setSliders(next);
      setTouched(true);
      commit(formationId, next);
    },
    [sliders, formationId, commit],
  );

  /** F11-R5 — 계산 중 다른 시점을 고르면 진행 중 계산을 버리고 새로 시작한다 */
  const selectMinute = useCallback(
    (next: number) => {
      engine.cancel();
      setMinute((current) => (current === next ? null : next));
      setFormationId(defaults.formationId);
      setSliders(defaults.sliders);
      setTouched(false);
    },
    [engine],
  );

  const closePanel = useCallback(() => {
    engine.cancel();
    setMinute(null);
    setTouched(false);
  }, [engine]);

  // 패널을 닫으면 남은 계산도 의미가 없다
  useEffect(() => {
    if (minute === null) engine.cancel();
  }, [minute, engine]);

  const scenario: ChartScenario | null = useMemo(() => {
    if (minute === null || !touched || !p) return null;
    return { fromMinute: minute, timeline: buildScenarioTimeline(goals, p, minute) };
  }, [minute, touched, p, goals]);

  const actualAt = minute === null ? null : timeline.find((point) => point.minute === minute);

  /**
   * ## 비교 패널이 쓰는 숫자는 **개입 시점 기준**이다
   *
   * 브라우저 실측에서 잡은 결함: 엔진이 내는 `p`는 **경기 전체(킥오프부터)** 확률인데,
   * 그것을 "63분 0-1 상황의 실제 확률" 옆에 그대로 놓으면 승 67% vs 9%가 나란히 서서
   * **다른 기준의 두 수를 비교하게** 만듭니다. 차트의 시나리오 라인은 처음부터 조건부라
   * 화면 안에서도 12%와 67%가 동시에 보이고 있었습니다.
   *
   * → 대표 숫자는 `scenario.timeline[0]`(= 개입 분의 조건부 확률)로 바꿉니다. 실제 열과
   * 같은 기준이라야 나란히 놓는 것이 의미가 있습니다. 경기 전체 확률은 **밴드가 실제로
   * 설명하는 대상**이므로 그 아래에 자기 이름을 달고 남습니다.
   */
  /**
   * 공유 대상 상태 (F13 인코딩 입력 · F16 카드)
   *
   * 개입 화면의 배치는 **프리셋 그대로**입니다 — 분 단위 실제 라인업 데이터가 없어 개입
   * 대상에서 뺐기 때문입니다(이 파일 상단 주석). 그래서 좌표도 프리셋을 싣습니다. 링크를
   * 받은 사람이 복원하는 것도 같은 프리셋이라 화면이 어긋나지 않습니다.
   */
  const shareState: ShareState | null = useMemo(() => {
    if (minute === null) return null;
    return {
      formationId,
      positions: getFormation(formationId).slots.map((slot) => ({ x: slot.x, y: slot.y })),
      sliders,
      opponentMatchId: matchId,
      interventionMinute: minute,
      /*
        선발을 **말하지 않는다** (F17)

        개입 화면은 교체를 지원하지 않습니다. `matches.json`의 `sub` 이벤트에 IN/OUT 방향이
        없어 그 분의 실제 라인업을 모르기 때문이고, 모르는 것을 링크에 적으면 없는 사실을
        만드는 것이 됩니다. `null`은 수신 측에서 기본 배정으로 복원되므로 이 화면과 같은
        11명이 뜹니다 — 좌표를 프리셋으로 싣는 것과 같은 판단입니다.
      */
      lineup: null,
    };
  }, [minute, formationId, sliders, matchId]);

  const fullMatchCounts = p ? allocate100(p) : null;
  const scenarioCounts = scenario?.timeline[0] ? allocate100(scenario.timeline[0]) : null;
  const actualCounts = actualAt ? allocate100(actualAt) : null;

  return (
    <>
      <WinProbChart
        timeline={timeline}
        goals={goals}
        opponentName={opponentName}
        scenario={scenario}
      />

      <h2 className="mt-8 text-[15px] font-semibold">경기 기록</h2>
      <ol className="timeline">
        {entries.map((entry) => {
          const open = minute === entry.minute;
          const selectable = entry.minute <= LAST_INTERVENTION_MINUTE;
          return (
            <li
              key={`${entry.minute}-${entry.kind}-${entry.actors.join('-')}`}
              className="timeline__row"
              data-open={open ? '' : undefined}
            >
              <span className="timeline__minute">{entry.minute}&apos;</span>
              <span className="timeline__kind" data-kind={entry.kind}>
                {entry.kind}
              </span>
              <span className="timeline__actors">{formatActors(entry)}</span>
              {selectable ? (
                <button
                  type="button"
                  className="timeline__intervene"
                  aria-expanded={open}
                  onClick={() => selectMinute(entry.minute)}
                >
                  {open ? '개입 닫기' : '이 시점에 개입'}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-[12px] text-text-4">
        확정된 기록만 표시합니다 — 출처가 상충하는 항목은 화면에 올리지 않습니다.
      </p>

      {minute !== null ? (
        <section className="intervene" aria-label={`${minute}분 개입`}>
          <header className="intervene__head">
            <h2 className="text-[15px] font-semibold">
              {minute}&apos; — 이 시점에 다른 선택지
            </h2>
            <button type="button" className="intervene__close" onClick={closePanel}>
              닫기
            </button>
          </header>

          {/* 데이터가 없는 것을 화면이 스스로 밝힌다. 만들어 낸 배치를 보여 주지 않는
              대신, 왜 안 보여 주는지를 말합니다 (F11-R1 divergence). */}
          <p className="intervene__note">
            분 단위 실제 라인업 데이터가 없어 <b>기본 배치</b>에서 시작합니다. 바꿀 수 있는
            것은 포메이션과 네 가지 지시이며, 실제 감독·선수의 선택을 평가하지 않습니다.
          </p>

          <FormationPicker formations={formations} value={formationId} onChange={handleFormation} />
          <div className="mt-4">
            <SliderSheet sliders={sliders} onChange={handleSlider} />
          </div>

          <div className="compare">
            <article className="compare__col">
              <h3 className="compare__title">실제 경기</h3>
              <p className="compare__score">{scoreline}</p>
              <p className="compare__meta">
                최종 {OUTCOME_LABEL[actualOutcome]} · {minute}&apos; 시점 스코어{' '}
                {scoreAt(minute).kor}-{scoreAt(minute).opp}
              </p>
              {actualCounts ? (
                <p className="compare__probs">
                  <span className="compare__basis">{minute}&apos; 시점 기준</span>승{' '}
                  {actualCounts.win} · 무 {actualCounts.draw} · 패 {actualCounts.lose}
                </p>
              ) : null}
            </article>

            <article className="compare__col">
              <h3 className="compare__title">당신의 시나리오</h3>
              {!touched ? (
                <p className="compare__meta">
                  포메이션이나 지시를 바꾸면 여기에 확률이 나타납니다.
                </p>
              ) : scenarioCounts && fullMatchCounts ? (
                <>
                  <p className="compare__probs compare__probs--lead">
                    <span className="compare__basis">{minute}&apos; 시점 기준</span>승{' '}
                    {scenarioCounts.win} · 무 {scenarioCounts.draw} · 패 {scenarioCounts.lose}
                  </p>
                  {/* 밴드가 설명하는 대상은 이 수입니다 — 시뮬레이션이 돌린 것은 경기
                      전체 확률이지 조건부 확률이 아닙니다. 이름을 붙여 남깁니다. */}
                  <p className="compare__basis mt-3">
                    이 전술의 경기 전체 확률 — 승 {fullMatchCounts.win} · 무{' '}
                    {fullMatchCounts.draw} · 패 {fullMatchCounts.lose}
                  </p>
                  <WilsonBandRow
                    counts={fullMatchCounts}
                    band={band}
                    iterations={iterations}
                    degraded={degraded}
                    elapsedMs={elapsedMs}
                  />
                  <button
                    type="button"
                    className="intervene__precise"
                    onClick={engine.runPrecise}
                    disabled={status === 'simulating' || status === 'inferring'}
                  >
                    정밀 모드로 다시 계산
                  </button>
                </>
              ) : (
                <p className="compare__meta">계산 중입니다.</p>
              )}
            </article>
          </div>

          {/* F11-R3 — 단정 표현을 쓰지 않는다. 이 문장이 비교 패널의 해석 규칙이다 */}
          <p className="intervene__note">
            양쪽 모두 <b>{minute}&apos; 시점의 스코어를 조건으로 한 확률</b>입니다. 실제로
            일어난 일은 왼쪽 하나뿐이고, 오른쪽은 같은 지점에서 다른 지시를 골랐을 때의
            분포입니다. 시나리오는 개입 이후의 실제 득점을 반영하지 않습니다.
          </p>

          {/* 전술을 바꾸기 전에는 공유하지 않는다 — 그 전의 `p`는 기본 상대(체코) 기준
              사전 계산값이라, 다른 경기의 개입 화면에서 공유하면 카드의 숫자가 이 화면이
              말하는 것과 달라집니다 (U2-6 "비교 결과 공유"의 전제) */}
          {touched && shareState ? <ShareSheet state={shareState} /> : null}
        </section>
      ) : null}
    </>
  );
}
