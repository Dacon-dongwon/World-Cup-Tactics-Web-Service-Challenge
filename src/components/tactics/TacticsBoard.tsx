'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UsageGuide } from '@/components/guide/UsageGuide';
import { Pitch } from '@/components/pitch/Pitch';
import { PredictionDetails, PredictionDock } from '@/components/prediction/PredictionPanel';
import { ShareSheet } from '@/components/share/ShareSheet';
import { BenchPanel } from '@/components/tactics/BenchPanel';
import { FormationPicker } from '@/components/tactics/FormationPicker';
import { SliderSheet } from '@/components/tactics/SliderSheet';
import { TacticsLog } from '@/components/tactics/TacticsLog';
import { defaults, formations, getFormation, getPlayer } from '@/lib/data';
import {
  defaultLineup,
  lineupCodes,
  resolveLineup,
  squadAbilities,
} from '@/lib/share/lineup';
import type { ShareState } from '@/lib/share/state';
import { adjust, placementZ, sliderZ, type SquadAbility } from '@/lib/tactics/adjust';
import { adjustConstants, getMatchContext } from '@/lib/tactics/constants';
import {
  applyKeyboardStep,
  clampPosition,
  nearestSlot,
  resolveDrop,
  toNormalized,
  PITCH_HORIZONTAL_MQ,
  type PitchOrientation,
} from '@/lib/tactics/geometry';
import {
  previewGeometry,
  previewZ,
  shouldDegradePreview,
  type PreviewTier,
} from '@/lib/tactics/preview';
import { COMMIT_DEBOUNCE_MS, createCommitScheduler } from '@/lib/tactics/scheduler';
import { usePredictionStore } from '@/store/predictionStore';
import { useTacticsStore } from '@/store/tacticsStore';
import type {
  FormationId,
  MatchId,
  Player,
  Position,
  PositionRole,
  SliderKey,
  Sliders,
} from '@/types/data';

/** 프리셋 전환 애니메이션 시간 — DESIGN.md §5 토큰 스냅과 같은 값 */
const TRANSITION_MS = 120;

interface DragState {
  index: number;
  pointerId: number;
  origin: Position;
  current: Position;
  /** 잡은 지점과 토큰 중심의 차 — 토큰이 손가락 중심으로 튀지 않게 한다 */
  grabOffset: { dx: number; dy: number };
}

/** 커밋 한 건이 나르는 전술 전량 — 좌표·지시·선발 (F04 · F17) */
interface CommitSnapshot {
  positions: Position[];
  sliders: Sliders;
  abilities: SquadAbility[];
  playerRoles: PositionRole[];
}

interface TacticsBoardProps {
  opponentMatchId: MatchId;
  opponentName: string;
  /** 공유 링크(`/?s=`)로 들어온 전술. 없으면 기본 상태로 시작한다 (F08-R6) */
  initialTactics?: ShareState | null;
}

/**
 * 전술보드 조율자 (F01·F02·F03·F04·F08)
 *
 * ## 왜 드래그 로직이 토큰이 아니라 여기 있는가
 *
 * "진행 중인 드래그는 하나"(F02-R3)와 "드래그 중에는 키보드 선택을 시작하지 않는다"는
 * **컴포넌트 경계를 넘는 불변식**입니다. 토큰마다 자기 드래그 상태를 들면 강제할 수 없습니다.
 *
 * ## `'use client'`인데 SSR을 깨지 않는 이유
 *
 * Next.js는 Client Component도 첫 요청에서 서버 렌더합니다. 두 스토어의 초기값이 전부
 * `defaults.json`에서 결정론적으로 나오므로 서버 HTML과 클라이언트 첫 렌더가 같고,
 * JS가 죽어도 그 HTML(피치·토큰·슬라이더·확률)이 화면에 남습니다 (F08-R5).
 */
export function TacticsBoard({
  opponentMatchId,
  opponentName,
  initialTactics = null,
}: TacticsBoardProps) {
  /**
   * 공유 상태 주입 — **렌더 중에 한 번**, `useEffect`가 아니다 (F08-R6)
   *
   * 효과로 미루면 기본 전술이 한 프레임 그려졌다가 공유 전술로 튑니다. 무엇보다 서버가
   * 그린 HTML이 기본 전술이라 **첫 페인트가 링크와 다른 화면**이 됩니다 — 공유 링크의
   * 요점이 "받은 사람이 같은 전술을 본다"인데 그것이 깨집니다.
   *
   * 렌더 중 주입은 서버·클라이언트가 같은 입력(`initialTactics`)으로 같은 결과를 내므로
   * 하이드레이션도 어긋나지 않습니다. `useRef` 가드가 "한 번"을 보장합니다.
   *
   * ## 확률 씨앗도 같은 자리에서 놓는 이유 (F20-R5)
   *
   * 예측 스토어의 초기값 `INITIAL_PROBABILITIES`는 `defaults.precomputed`, 즉 **기본
   * 상대(체코)의 값**입니다. `/?m=mex`로 곧장 들어오면 "멕시코전"인데 체코의 49%가 한 번
   * 그려졌다가 9%대로 튑니다. 상대별 baseline이 `score-params.json`에 이미 있으므로
   * 첫 페인트부터 제 값을 놓습니다 — F08-R1이 요구하는 "즉시 표시"는 **맞는 확률**을
   * 즉시 표시하는 것입니다.
   *
   * 체코 baseline은 `defaults.precomputed`와 같은 값이라 기본 경로의 동작은 그대로입니다.
   */
  const seeded = useRef(false);
  if (!seeded.current) {
    seeded.current = true;
    if (opponentMatchId !== defaults.opponentMatchId) {
      usePredictionStore.getState().resetForMatch(getMatchContext(opponentMatchId).baseline);
    }
    if (initialTactics) {
      // 링크의 선발 코드를 id로 옮긴다. v1 링크(`lineup: null`)는 기본 배정이 된다 (F17)
      const linkSlots = getFormation(initialTactics.formationId).slots;
      useTacticsStore.getState().hydrate({
        formationId: initialTactics.formationId,
        positions: initialTactics.positions,
        sliders: initialTactics.sliders,
        lineup: resolveLineup(initialTactics.lineup, linkSlots).map((player) => player.id),
      });
    }
  }

  const formationId = useTacticsStore((state) => state.formationId);
  const positions = useTacticsStore((state) => state.positions);
  const sliders = useTacticsStore((state) => state.sliders);
  const lineup = useTacticsStore((state) => state.lineup);
  const outgoing = useTacticsStore((state) => state.outgoing);
  const history = useTacticsStore((state) => state.history);
  const substitute = useTacticsStore((state) => state.substitute);
  const undo = useTacticsStore((state) => state.undo);
  const resetTactics = useTacticsStore((state) => state.resetTactics);
  const selectedTokenIndex = useTacticsStore((state) => state.selectedTokenIndex);
  const setFormation = useTacticsStore((state) => state.setFormation);
  const movePlayer = useTacticsStore((state) => state.movePlayer);
  const setSlider = useTacticsStore((state) => state.setSlider);
  const selectToken = useTacticsStore((state) => state.selectToken);

  const setContext = usePredictionStore((state) => state.setContext);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [snapTargetIndex, setSnapTargetIndex] = useState<number | null>(null);
  const [keyboardDraft, setKeyboardDraft] = useState<{ index: number; position: Position } | null>(
    null,
  );
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [previewTier, setPreviewTier] = useState<PreviewTier>('full');

  /**
   * 피치 방향 — **조작 계산에만** 쓴다
   *
   * 화면 매핑(프레임 종횡비·토큰 좌표·SVG 회전)은 전부 CSS 미디어쿼리가 합니다. 여기서
   * 방향을 아는 것은 포인터 역변환·방향키 축·정보 카드가 열리는 쪽 세 군데 때문이고,
   * 셋 다 마운트 이후에만 실행되므로 초기값이 `vertical`이어도 어긋나지 않습니다.
   *
   * 반대로 방향을 렌더에까지 쓰면 서버가 뷰포트를 모르므로 데스크톱 첫 페인트가 세로로
   * 나왔다가 튑니다.
   */
  const [orientation, setOrientation] = useState<PitchOrientation>('vertical');

  useEffect(() => {
    const query = window.matchMedia(PITCH_HORIZONTAL_MQ);
    const sync = () => setOrientation(query.matches ? 'horizontal' : 'vertical');
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  const transitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewSamples = useRef<number[]>([]);

  const slots = useMemo(() => getFormation(formationId).slots, [formationId]);

  /**
   * 선발 11명 — 스토어의 id 배열을 선수로 옮긴다 (F17)
   *
   * 예전에는 `assignSquad(slots, koreaSquad)`가 매번 자동 배정했습니다. 이제 그 배정은
   * **초기값일 뿐**이고, 사용자가 교체하면 스토어가 정본입니다. id가 깨진 경우의 복구는
   * 스토어(`sanitizeLineup`)와 여기(`getPlayer` 누락 시 기본 배정) 둘 다에서 막습니다.
   */
  const squad = useMemo(() => {
    const players = lineup.map((id) => getPlayer(id));
    if (players.some((player) => !player)) return defaultLineup(slots);
    return players as ReturnType<typeof defaultLineup>;
  }, [lineup, slots]);

  /** 스쿼드 능력 채널의 기준선 — 이 배정에서 z=0이라 조정 계층이 항등이다 (FT-R3) */
  const baselineAbilities = useMemo(() => squadAbilities(defaultLineup(slots)), [slots]);
  const currentAbilities = useMemo(() => squadAbilities(squad), [squad]);

  /**
   * 렌더용 좌표 — 스토어 좌표 위에 드래그·키보드 draft를 덮는다
   *
   * 스토어에 쓰지 않는 이유: `pointermove`마다 커밋하면 리렌더가 폭주하고(F02 §4),
   * Esc로 되돌릴 중간 상태가 사라집니다(F03-R5).
   */
  const renderPositions = useMemo(() => {
    if (!drag && !keyboardDraft) return positions;
    const next = [...positions];
    if (drag) next[drag.index] = drag.current;
    if (keyboardDraft) next[keyboardDraft.index] = keyboardDraft.position;
    return next;
  }, [positions, drag, keyboardDraft]);

  // --- 커밋 파이프라인 (F04-R2·R4) -------------------------------------------
  /**
   * 스냅샷에 **선발 정보까지** 싣는 이유 (F17)
   *
   * 교체 직후에는 아직 리렌더 전이라 `squad`를 닫아 둔 클로저가 옛 11명을 가리킵니다.
   * 슬라이더가 `setSlider` 뒤에 새 값을 직접 넘기는 것과 같은 이유로, 능력치와 포지션도
   * 호출자가 만들어 넘깁니다 — 한 프레임 늦은 확률은 "조작했는데 안 변했다"로 읽힙니다.
   */
  const commitRef = useRef<((snapshot: CommitSnapshot) => void) | null>(null);

  /**
   * 세대 워터마크 — 스케줄러가 다시 만들어져도 뒤로 가지 않게 한다
   *
   * `scheduler`는 상대·포메이션·기준 스쿼드가 바뀌면 새로 만들어집니다. 세대가 그때마다
   * 0으로 돌아가면 `setResult`의 "옛 세대 폐기"(F04-R4)가 새 결과를 옛 결과로 오인해
   * 전부 버리고, 화면이 옛 확률에 얼어붙습니다. 예약 대기 중이던 스냅샷은 재생성 시
   * `cancel()`되므로(아래 효과의 정리 함수) 커밋 시점에 표시하면 발급된 세대를 빠짐없이
   * 덮습니다.
   */
  const generationMark = useRef(0);

  const scheduler = useMemo(
    () =>
      createCommitScheduler<CommitSnapshot>((snapshot, generation) => {
        generationMark.current = generation;
        const context = getMatchContext(opponentMatchId);
        const result = adjust(
          {
            eloDiff: context.features.elo_diff,
            lambda0: context.lambda0,
            sliders: snapshot.sliders,
            positions: snapshot.positions,
            slotRoles: slots.map((slot) => slot.role),
            playerRoles: snapshot.playerRoles,
            presetSlots: slots,
            squadProfiles: snapshot.abilities,
            baselineSquadProfiles: baselineAbilities,
          },
          adjustConstants,
        );
        // B5의 Worker가 이 컨텍스트를 읽어 확률을 갱신한다. `generation`을 함께 실어
        // 늦게 도착한 옛 결과를 버릴 수 있게 한다 (F04-R4).
        setContext({
          matchId: opponentMatchId,
          effectiveEloDiff: result.effectiveEloDiff,
          lambda: result.lambda,
          lambda0: context.lambda0,
          generation,
        });
      }, COMMIT_DEBOUNCE_MS, generationMark.current),
    [opponentMatchId, slots, baselineAbilities, setContext],
  );

  useEffect(() => {
    commitRef.current = (snapshot) => scheduler.schedule(snapshot);
    return () => scheduler.cancel();
  }, [scheduler]);

  const playerRoles = useMemo(() => squad.map((player) => player.position), [squad]);

  const scheduleCommit = useCallback(
    (
      nextPositions: Position[],
      nextSliders: Sliders,
      // 교체처럼 선발이 함께 바뀌는 조작만 이 둘을 직접 넘긴다
      nextAbilities: SquadAbility[] = currentAbilities,
      nextRoles: PositionRole[] = playerRoles,
    ) => {
      commitRef.current?.({
        positions: nextPositions,
        sliders: nextSliders,
        abilities: nextAbilities,
        playerRoles: nextRoles,
      });
    },
    [currentAbilities, playerRoles],
  );

  // --- F04 시각 프리뷰 -------------------------------------------------------
  const preview = useMemo(() => {
    const placement = placementZ(
      renderPositions,
      slots.map((slot) => slot.role),
      slots,
      adjustConstants,
    );
    return previewGeometry(previewZ(sliderZ(sliders), placement));
  }, [renderPositions, slots, sliders]);

  /**
   * 프리뷰 지연 측정 (F04-R5)
   *
   * 입력 시각과 다음 페인트 사이를 재고, 예산 초과가 반복되면 효과를 한 단 내립니다.
   * **값은 건드리지 않습니다** — 축소되는 것은 표현뿐입니다.
   */
  const measurePreview = useCallback((startedAt: number) => {
    if (typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() => {
      previewSamples.current = [...previewSamples.current.slice(-8), performance.now() - startedAt];
      if (shouldDegradePreview(previewSamples.current)) {
        // 한 번 강등되면 되돌리지 않는다 — 켜졌다 꺼졌다 하는 것이 더 산만하다
        setPreviewTier('lines');
      }
    });
  }, []);

  const handleSliderChange = useCallback(
    (key: SliderKey, value: number) => {
      const startedAt = typeof performance !== 'undefined' ? performance.now() : 0;
      setSlider(key, value);
      const next = { ...sliders, [key]: Math.min(100, Math.max(0, Math.round(value))) };
      scheduleCommit(positions, next);
      if (startedAt) measurePreview(startedAt);
    },
    [setSlider, sliders, positions, scheduleCommit, measurePreview],
  );

  /**
   * 선발이 함께 바뀌는 조작의 커밋 (F17)
   *
   * 스토어를 갱신한 **직후** `getState()`로 최신 선발을 읽습니다. 리렌더를 기다리면 확률이
   * 한 프레임 늦고, 클로저에 잡힌 옛 `squad`를 쓰면 교체 전 값으로 계산됩니다.
   */
  const commitWithStoreLineup = useCallback(
    (nextPositions: Position[], nextSliders: Sliders) => {
      const players = useTacticsStore.getState().lineup.map((id) => getPlayer(id));
      if (players.some((player) => !player)) {
        scheduleCommit(nextPositions, nextSliders);
        return;
      }
      const list = players as Player[];
      scheduleCommit(
        nextPositions,
        nextSliders,
        squadAbilities(list),
        list.map((player) => player.position),
      );
    },
    [scheduleCommit],
  );

  const handleSubstitute = useCallback(
    (slotIndex: number, playerId: string) => {
      substitute(slotIndex, playerId);
      commitWithStoreLineup(positions, sliders);
    },
    [substitute, commitWithStoreLineup, positions, sliders],
  );

  /**
   * 되돌리기·초기화의 커밋 (F19)
   *
   * 이 둘은 포메이션·좌표·지시·선발을 **한꺼번에** 바꾸므로, 클로저에 잡힌 `positions`·
   * `sliders`를 쓰면 되돌리기 전 값으로 확률을 계산합니다. 스토어를 갱신한 직후 `getState()`로
   * 읽는 것이 `commitWithStoreLineup`이 선발에 대해 하는 것과 같은 처리입니다.
   */
  const commitFromStore = useCallback(() => {
    const next = useTacticsStore.getState();
    commitWithStoreLineup(next.positions, next.sliders);
  }, [commitWithStoreLineup]);

  /**
   * 계산 전제가 바뀔 때마다 다시 커밋한다 (F01 · F08-R3 · F20-R5)
   *
   * 의존성이 `scheduler`인 것은 의도입니다. 스케줄러는 **상대·포메이션·기준 스쿼드**가
   * 바뀔 때만 다시 만들어지므로, 그 정체성이 곧 "계산의 전제가 달라졌다"는 신호입니다.
   *
   * ## 왜 핸들러의 커밋만으로는 부족한가
   *
   * `handleFormationChange`는 이벤트 핸들러라 **리렌더 전에** 커밋을 예약합니다. 그 예약은
   * 아직 옛 스케줄러에 걸려 있고, 곧이어 `slots`가 바뀌면서 새 스케줄러가 만들어지면 위
   * 효과의 정리 함수가 옛 스케줄러를 `cancel()`합니다 — **예약이 통째로 사라집니다.**
   * 프리셋을 바꿔도 확률이 그대로였던 원인이 이것이고, 여기서 다시 커밋해 되살립니다.
   *
   * 상대가 바뀐 경우에는 확률까지 새 상대의 사전 계산값으로 갈아끼웁니다. 소프트
   * 내비게이션에서는 컴포넌트가 다시 마운트되지 않아 렌더 중 주입 블록(`seeded`)이 돌지
   * 않으므로, 엔진 결과가 도착하기까지 옛 상대의 숫자가 새 제목 아래 남게 됩니다.
   */
  const seededMatch = useRef(opponentMatchId);
  useEffect(() => {
    if (seededMatch.current !== opponentMatchId) {
      seededMatch.current = opponentMatchId;
      usePredictionStore.getState().resetForMatch(getMatchContext(opponentMatchId).baseline);
    }
    commitFromStore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduler]);

  const handleUndo = useCallback(() => {
    undo();
    commitFromStore();
  }, [undo, commitFromStore]);

  const handleResetTactics = useCallback(() => {
    resetTactics();
    commitFromStore();
  }, [resetTactics, commitFromStore]);

  const cancelDrag = useCallback(() => {
    dragRef.current = null;
    setDrag(null);
    setSnapTargetIndex(null);
  }, []);

  // --- F01 프리셋 전환 -------------------------------------------------------
  const handleFormationChange = useCallback(
    (id: FormationId) => {
      if (id === formationId) return;
      cancelDrag();
      setKeyboardDraft(null);
      setFormation(id);

      // 전환 중에는 드래그 시작을 무시한다 (F01-R2). 연타하면 이전 타이머를 버리므로
      // **마지막 선택만** 적용된다.
      setIsTransitioning(true);
      if (transitionTimer.current) clearTimeout(transitionTimer.current);
      transitionTimer.current = setTimeout(() => setIsTransitioning(false), TRANSITION_MS);

      const nextPositions = getFormation(id).slots.map((slot) => ({ x: slot.x, y: slot.y }));
      // 포메이션이 바뀌면 스토어가 같은 11명을 새 역할에 다시 세운다 — 그 결과로 커밋한다
      commitWithStoreLineup(nextPositions, sliders);
    },
    [formationId, setFormation, sliders, commitWithStoreLineup, cancelDrag],
  );

  useEffect(
    () => () => {
      if (transitionTimer.current) clearTimeout(transitionTimer.current);
    },
    [],
  );

  // --- F02 드래그 ------------------------------------------------------------
  // `orientation`을 의존성에 넣어 두는 것이 중요하다 — 이 함수를 붙잡은 핸들러들이
  // 방향이 바뀐 뒤에도 옛 축으로 계산하면 잡은 곳과 다른 곳에 토큰이 놓인다.
  const pointerToNormalized = useCallback(
    (clientX: number, clientY: number): Position | null => {
      const rect = frameRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return null;
      return toNormalized(clientX, clientY, rect, orientation);
    },
    [orientation],
  );

  const handleTokenPointerDown = useCallback(
    (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
      // F02-R7 — 두 번째 손가락은 무시 (P19 C4)
      if (!event.isPrimary) return;
      // F02-R3 — 진행 중 드래그가 있으면 새 드래그를 시작하지 않는다
      if (dragRef.current) return;
      // F01-R2 — 프리셋 전환 애니메이션 중
      if (isTransitioning) return;

      const point = pointerToNormalized(event.clientX, event.clientY);
      const origin = positions[index];
      if (!point || !origin) return;

      // P19 C1 — 토큰을 DOM에서 재부착하지 않으므로 여기서 바로 캡처해도 된다.
      // 재부착하는 설계로 바꾼다면 이 호출을 재부착 **뒤로** 옮겨야 한다.
      // P19 C2 — pointerId가 이미 사라졌으면 NotFoundError. 캡처 없는 드래그는
      // 손가락을 놓쳐 유령 상태가 되므로, 실패하면 아예 시작하지 않는다.
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        return;
      }

      const next: DragState = {
        index,
        pointerId: event.pointerId,
        origin,
        current: origin,
        grabOffset: { dx: origin.x - point.x, dy: origin.y - point.y },
      };
      dragRef.current = next;
      setDrag(next);
      setKeyboardDraft(null);
    },
    [isTransitioning, positions, pointerToNormalized],
  );

  const handleTokenPointerMove = useCallback(
    (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
      const state = dragRef.current;
      // 캡처 밖에서 움직이는 다른 포인터는 무시 (F02-R7의 이동 단계)
      if (!state || state.index !== index || state.pointerId !== event.pointerId) return;

      const point = pointerToNormalized(event.clientX, event.clientY);
      if (!point) return;
      const current = clampPosition({
        x: point.x + state.grabOffset.dx,
        y: point.y + state.grabOffset.dy,
      });

      // 스토어에 쓰지 않는다 — 로컬 상태만 (F02 §4 · P19 체크리스트)
      const nextState = { ...state, current };
      dragRef.current = nextState;
      setDrag(nextState);
      // 드롭존 하이라이트는 좌표 근접 판정 — 캡처 중 pointerenter 는 발화하지 않는다 (P19 C3)
      setSnapTargetIndex(nearestSlot(current, slots, positions, index));
    },
    [slots, positions, pointerToNormalized],
  );

  const handleTokenPointerUp = useCallback(
    (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
      const state = dragRef.current;
      if (!state || state.index !== index || state.pointerId !== event.pointerId) return;

      const point = pointerToNormalized(event.clientX, event.clientY);
      const target = point
        ? resolveDrop(
            { x: point.x + state.grabOffset.dx, y: point.y + state.grabOffset.dy },
            slots,
            positions,
            index,
          )
        : null;

      cancelDrag();

      // F02-R5 — 피치 밖 드롭이면 원위치. 스토어를 건드리지 않으므로 커밋도 없다
      if (!target) return;

      movePlayer(index, target);
      const nextPositions = [...positions];
      nextPositions[index] = clampPosition(target);
      scheduleCommit(nextPositions, sliders);
    },
    [slots, positions, movePlayer, sliders, scheduleCommit, cancelDrag, pointerToNormalized],
  );

  const handleTokenPointerCancel = useCallback(
    (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
      const state = dragRef.current;
      if (!state || state.index !== index || state.pointerId !== event.pointerId) return;
      // F02-R6의 구현체 — 회전·전화 수신 등으로 브라우저가 제스처를 가져갈 때
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // 이미 해제됐으면 던진다. 취소 자체는 계속 진행해야 한다
      }
      cancelDrag();
    },
    [cancelDrag],
  );

  // F02-R6 — 회전·리사이즈는 진행 중 드래그를 취소한다. 좌표는 정규화라
  // 재렌더만으로 정합하므로 취소 외에 할 일이 없다 (F01-R6)
  useEffect(() => {
    if (!drag) return;
    const onViewportChange = () => cancelDrag();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', onViewportChange);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
    };
  }, [drag, cancelDrag]);

  // F02-R4 · F03-R5 — Esc. 포커스가 토큰을 떠났을 수도 있어 window 에서도 받는다
  useEffect(() => {
    if (!drag && !keyboardDraft && selectedTokenIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      cancelDrag();
      setKeyboardDraft(null);
      selectToken(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drag, keyboardDraft, selectedTokenIndex, cancelDrag, selectToken]);

  // --- F03 클릭-클릭 · 키보드 -------------------------------------------------
  const commitTo = useCallback(
    (index: number, point: Position, excludeSlotIndex: number | null = null) => {
      const target = resolveDrop(point, slots, positions, index, excludeSlotIndex);
      if (!target) return;
      movePlayer(index, target);
      const nextPositions = [...positions];
      nextPositions[index] = clampPosition(target);
      scheduleCommit(nextPositions, sliders);
    },
    [slots, positions, movePlayer, sliders, scheduleCommit],
  );

  const handleTokenActivate = useCallback(
    (index: number, event: React.MouseEvent<HTMLButtonElement>) => {
      // F03-R4 — 선택 상태에서 다른 토큰을 눌러도 **이동이 아니라 선택 전환**.
      // 표면 클릭까지 올라가면 "목적지 지정"으로 오해되므로 여기서 멈춘다.
      event.stopPropagation();
      if (isTransitioning) return;
      // 드래그 직후의 합성 click 은 무시한다 — 드롭이 곧 선택이 되면 혼란스럽다
      if (dragRef.current) return;

      setKeyboardDraft(null);
      selectToken(selectedTokenIndex === index ? null : index);
    },
    [isTransitioning, selectToken, selectedTokenIndex],
  );

  const handleSurfaceClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (selectedTokenIndex === null || isTransitioning) return;
      const point = pointerToNormalized(event.clientX, event.clientY);
      if (!point) return;
      // F03-R2 — 목적지 탭으로 이동 후 선택 해제
      commitTo(selectedTokenIndex, point);
      setKeyboardDraft(null);
      selectToken(null);
    },
    [selectedTokenIndex, isTransitioning, commitTo, selectToken, pointerToNormalized],
  );

  const handleTokenKeyDown = useCallback(
    (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (isTransitioning) return;
      // 드래그 중에는 키보드 경로를 열지 않는다 — 두 경로가 같은 토큰을 동시에 움직이는 상태 차단
      if (dragRef.current) return;

      const draft = keyboardDraft?.index === index ? keyboardDraft : null;

      if (event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        if (draft) {
          setKeyboardDraft(null);
          selectToken(null);
          return;
        }
        const origin = positions[index];
        if (!origin) return;
        // F03-R3 — 선택 모드 진입 + 방향키 활성화
        selectToken(index);
        setKeyboardDraft({ index, position: origin });
        return;
      }

      if (!draft) {
        // 선택 모드가 아니면 방향키를 가로채지 않는다 — 페이지 스크롤을 막으면 접근성 퇴행
        return;
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        // 자기 홈 슬롯은 스냅 후보에서 뺀다 — 방향키 2%가 스냅 반경 8%에 갇혀
        // 짧은 이동이 통째로 무시되는 것을 막는다 (geometry.resolveDrop 주석 참조)
        commitTo(index, draft.position, index);
        setKeyboardDraft(null);
        selectToken(null);
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        // F03-R5 — 위치를 변경하지 않는다 (draft 폐기)
        setKeyboardDraft(null);
        selectToken(null);
        return;
      }

      // 방향키는 화면 기준이다 — 가로 피치에서 `→`가 전진이 되게 축을 넘긴다
      const moved = applyKeyboardStep(draft.position, event.key, orientation);
      if (!moved) return;
      // 선택 모드에서 페이지가 스크롤되면 토큰이 시야에서 사라진다
      event.preventDefault();
      setKeyboardDraft({ index, position: moved });
    },
    [isTransitioning, keyboardDraft, positions, selectToken, commitTo, orientation],
  );

  const selectedPlayer = selectedTokenIndex === null ? null : squad[selectedTokenIndex];

  /**
   * 공유 대상 상태 (F13 인코딩 입력)
   *
   * 드래그 중의 `renderPositions`가 아니라 **커밋된 `positions`** 를 씁니다 — 확률은
   * 커밋된 배치로 계산된 값이므로, 손에 들고 있는 중간 좌표를 실으면 링크의 배치와 링크의
   * 확률이 서로 다른 전술을 가리키게 됩니다.
   */
  const shareState: ShareState = useMemo(
    () => ({
      formationId,
      positions,
      sliders,
      opponentMatchId,
      // S1은 리플레이 개입이 아니다 — 카드는 "자유 전술" 배지를 단다 (F16-R4)
      interventionMinute: null,
      // F17 — 받은 사람이 같은 11명을 본다. 기본 배정이어도 명시해 두는 편이 안전하다
      lineup: lineupCodes(squad),
    }),
    [formationId, positions, sliders, opponentMatchId, squad],
  );

  return (
    /*
      데스크톱 골격이 "피치 좌 · 패널 우"에서 "피치 위 · 전술 바 아래"로 바뀌었습니다.

      전 골격은 1280×720에서 오른쪽 320px 기둥에 1360px(뷰포트 높이의 1.9배)를 쌓고
      왼쪽 640px에는 269px 피치만 둬서, 무게중심이 오른쪽으로 쏠리고 피치는 오히려
      작았습니다. 세로 피치의 폭이 가용 **높이**에 묶여 있어 가로를 더 줘도 커지지
      않는 구조였습니다 (globals.css `max-width: calc(56dvh * 2/3)`).

      가로 피치는 그 병목을 풉니다. 컨트롤은 아래 가로 바로 내리되 **예측을 같은 줄
      오른쪽**에 둬서, 슬라이더를 조작하는 내내 확률이 눈에 남는 D-1의 원칙을
      세로에서 가로로 옮깁니다.
    */
    <div className="flex flex-col gap-5">
      <div className="flex min-w-0 flex-col items-center gap-3">
        <Pitch
          frameRef={frameRef}
          positions={renderPositions}
          slots={slots}
          squad={squad}
          orientation={orientation}
          preview={preview}
          previewTier={previewTier}
          draggingIndex={drag?.index ?? null}
          selectedIndex={selectedTokenIndex}
          snapTargetIndex={snapTargetIndex}
          ghost={drag ? drag.origin : null}
          disabled={isTransitioning}
          onTokenPointerDown={handleTokenPointerDown}
          onTokenPointerMove={handleTokenPointerMove}
          onTokenPointerUp={handleTokenPointerUp}
          onTokenPointerCancel={handleTokenPointerCancel}
          onTokenActivate={handleTokenActivate}
          onTokenKeyDown={handleTokenKeyDown}
          onSurfaceClick={handleSurfaceClick}
        />

        {/*
          조작 안내 + 액션 줄 — 서버가 그리는 한 줄과 모달 진입점 둘이 같은 자리에 있습니다.

          사용법 버튼을 헤더가 아니라 여기 두는 이유는 375px에서 제목 오른쪽 여유가 47px뿐이라
          버튼을 넣으면 `h1`이 잘리기 때문입니다. 이 자리는 실측상 모바일 y=534 · 데스크톱
          y=545로 **양쪽 다 첫 화면 안**이고, 이미 조작 안내가 있는 맥락이라 의미도 맞습니다.

          ## 공유를 여기로 올린 이유 (F21 · F15-R7)

          공유 시트는 우측 열 하단에 있었고 375×667 실측에서 문서 y=2379 — **네 번째 화면
          끝**이었습니다. 요강이 "동적 인터랙션이 실제로 작동하지 않으면 평가 제외"라고 할 때,
          찾지 못한 기능은 작동하지 않은 것과 결과가 같습니다. 진입점을 이 줄에 합류시키면
          첫 화면 안으로 들어오고, **행 높이는 그대로입니다**(이미 44px 버튼 행이었습니다).

          두 버튼을 나란히 두는 것이 맞는 이유: 둘 다 "이 화면에서 열 수 있는 것"이고, 둘 다
          어떤 조작의 중간 단계가 아닙니다 (F18 §4의 모달 판정 기준).
        */}
        <div className="flex flex-col items-center gap-2">
          {/* 키보드 경로 안내 — 선택 상태에서 토큰이 aria-describedby 로 참조한다 */}
          <p id="token-keyboard-help" className="text-center text-[13px] text-text-3">
            토큰을 끌거나, 탭해서 고른 뒤 목적지를 탭하세요. 키보드는 Space로 고르고 방향키로
            옮긴 뒤 Enter로 확정합니다.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <UsageGuide />
            <ShareSheet state={shareState} />
          </div>
        </div>
        {/* 조작 결과를 스크린리더에 알린다 — 조작마다 읽히지 않게 선택 시점에만 */}
        <p aria-live="polite" className="sr-only">
          {selectedPlayer
            ? `${selectedPlayer.displayName} 선택됨, 방향키로 이동`
            : ''}
        </p>
      </div>

      {/*
        하단 전술 바 — 데스크톱 2열(좌 전술 · 우 예측), 모바일 1열.

        카드 래퍼(`rounded-lg border bg-surface p-4`)는 걷어낸 채로 둡니다. 같은 규격의
        카드를 세 번 반복하면 셋 다 같은 무게가 되어 위계가 사라집니다. `.control-group`이
        구분선과 간격만으로 묶습니다.
      */}
      <div className="min-w-0 lg:flex lg:items-start lg:gap-8">
        <section className="control-group lg:min-w-0 lg:flex-1">
          <h2 className="mb-3 text-[15px] font-semibold">전술</h2>

          {/* F19 — 변경이 있을 때만 나타나는 줄. 되돌리기는 여기, 목록·초기화는 모달 안 */}
          <TacticsLog
            entries={history}
            onUndo={handleUndo}
            onReset={handleResetTactics}
            fromLink={initialTactics !== null}
          />

          <FormationPicker
            formations={formations}
            value={formationId}
            onChange={handleFormationChange}
          />
          <div className="mt-4">
            <SliderSheet sliders={sliders} onChange={handleSliderChange} />
          </div>

          {/* F17 — 벤치는 상시 노출한다. 모드 뒤에 숨기면 "벤치 15명이 화면에 없다"는
              원래 문제가 형태만 바꿔 남는다 (P22) */}
          <div className="mt-6 border-t pt-4" style={{ borderColor: 'var(--color-line)' }}>
            <BenchPanel
              lineup={squad}
              slots={slots}
              outgoing={outgoing}
              onSubstitute={handleSubstitute}
            />
          </div>
        </section>

        {/*
          모바일에서 `display: contents`인 이유 — `PredictionDock`의 `sticky bottom-0`은
          **부모가 화면에 걸쳐 있는 동안만** 붙어 있습니다. 세로 배치에서 이 래퍼가 상자를
          가지면 도크가 전술 섹션을 스크롤하는 동안 떨어져 나가, "슬라이더를 만지는 내내
          확률이 보인다"는 D-1의 결론이 깨집니다. 상자를 없애면 도크의 부모가 바깥 바가 되어
          전술 섹션까지 포함합니다.
        */}
        <div className="contents lg:block lg:w-[380px] lg:shrink-0">
          <div className="control-group">
            <PredictionDetails />
          </div>

          {/* 공유는 피치 아래 액션 줄로 올라갔습니다 (F21) — 여기에는 예측만 남습니다 */}
          <PredictionDock opponentName={opponentName} />
        </div>
      </div>
    </div>
  );
}
