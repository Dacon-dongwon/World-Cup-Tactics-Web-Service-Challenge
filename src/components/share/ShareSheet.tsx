'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { CardBoundary } from '@/components/share/CardBoundary';
import { TacticsCard } from '@/components/share/TacticsCard';
import { allocate100 } from '@/lib/prediction/allocate';
import { buildCardModel } from '@/lib/share/card';
import { shareText } from '@/lib/share/emoji';
import {
  copyShareText,
  shareFeedback,
  shareLink,
  type ShareCapabilities,
} from '@/lib/share/execute';
import { shareStatePath, type ShareState } from '@/lib/share/state';
import { usePredictionStore } from '@/store/predictionStore';

interface ShareSheetProps {
  /** 지금 화면의 전술 — 부모가 만든다(S1은 스토어, S2b는 개입 상태) */
  state: ShareState;
}

const TOAST_MS = 4000;

/**
 * 브라우저 능력 탐지 (F15-R1 · P17 Q3)
 *
 * 호출 시점에 매번 읽습니다. 모듈 로드 시점에 한 번 굳히면 SSR에서 `navigator`가 없어
 * 전 사용자가 미지원 경로로 떨어집니다.
 *
 * `navigator.share`를 그대로 넘기지 않고 감싸는 이유: 메서드를 떼어 내면 `this`가 풀려
 * 일부 브라우저에서 `Illegal invocation`이 납니다.
 */
function capabilities(): ShareCapabilities {
  if (typeof navigator === 'undefined') return {};
  const share =
    typeof navigator.share === 'function'
      ? (data: { title?: string; text?: string; url?: string }) => navigator.share(data)
      : undefined;
  const writeText =
    typeof navigator.clipboard?.writeText === 'function'
      ? (text: string) => navigator.clipboard.writeText(text)
      : undefined;
  return { share, writeText };
}

/**
 * 공유 시트 (F15 실행 · F16 카드)
 *
 * 명세: [F15](../../../docs/planning/features/version1.0/F15_공유_실행_3계층.md) ·
 * [F16](../../../docs/planning/features/version1.0/F16_내_전술_카드.md)
 *
 * ## 2단(열기 → 공유)인 이유
 *
 * F16-R1이 "공유 흐름이 시작되면 카드를 **미리보기로** 표시"를 요구합니다. 버튼 한 번에
 * OS 시트가 뜨면 미리보기가 설 자리가 없습니다. 열기는 카드를 보여 주고, 공유는 그 안에서
 * 누릅니다 — 패널 안의 클릭도 사용자 제스처라 `navigator.share`의 transient activation
 * 요건(P17 Q3)은 그대로 충족됩니다.
 *
 * ## 결과가 없을 때 자동 발사하지 않는 이유 (F16-R5)
 *
 * R5는 "결과 도착까지 지연"입니다. 도착 순간에 대신 눌러 주는 구현은 **제스처 컨텍스트가
 * 이미 끊겨 있어** `navigator.share`가 거부됩니다(HTTPS+transient activation 요건).
 * 그래서 지연을 "버튼을 잠그고 카드에 계산 중을 표시하는 것"으로 구현합니다 — R5가 막으려던
 * 것(미완성 카드 공유)은 그대로 막히고, 사용자는 한 번 더 누르면 됩니다.
 *
 * ## 확률의 기준은 **경기 전체**다
 *
 * S2b의 비교 패널은 개입 분 기준 조건부 확률을 대표 숫자로 씁니다. 카드는 그것을 쓰지
 * 않습니다 — 링크를 받은 사람은 전술을 **다시 추론**하므로(F13-R2) 재현되는 값은 경기
 * 전체 확률뿐이고, 카드에 조건부 확률을 실으면 보낸 사람과 받은 사람의 화면이 어긋납니다.
 * 대신 그 기준을 패널에 문장으로 적습니다.
 */
export function ShareSheet({ state }: ShareSheetProps) {
  const p = usePredictionStore((store) => store.p);

  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  /** F15-R6 — 클립보드가 막혔을 때 화면에 펼치는 원문 */
  const [manualText, setManualText] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const announce = useCallback((message: string | null) => {
    setFeedback(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (message) toastTimer.current = setTimeout(() => setFeedback(null), TOAST_MS);
  }, []);

  const buildUrl = useCallback(() => {
    const path = shareStatePath(state);
    // 오리진은 실행 환경에서 읽는다 — 프리뷰 배포·로컬·프로덕션에서 링크가 각자 맞아야 한다
    return typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
  }, [state]);

  // 카드의 서술 요소는 확률과 무관하게 즉시 만들어진다 (buildCardModel 주석)
  const model = buildCardModel(state);
  const counts = p ? allocate100(p) : null;

  const handleShare = useCallback(async () => {
    const url = buildUrl();
    const outcome = await shareLink(
      { title: 'RE:FORMATION — 내 전술', text: `${model.opponentName}전, 내 전술`, url },
      capabilities(),
    );
    setManualText(outcome.tier === 'manual' ? url : null);
    announce(shareFeedback(outcome));
  }, [model.opponentName, buildUrl, announce]);

  const handleCopyText = useCallback(async () => {
    // F16-R5 — 확률이 없으면 이모지 그리드가 만들어지지 않는다. 버튼도 잠겨 있다
    if (!counts) return;
    const text = shareText(model, counts, buildUrl());
    const outcome = await copyShareText(text, capabilities());
    setManualText(outcome.tier === 'manual' ? text : null);
    announce(shareFeedback(outcome));
  }, [model, counts, buildUrl, announce]);

  return (
    <section className="share" aria-label="전술 공유">
      <button
        type="button"
        className="share__open"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? '공유 닫기' : '내 전술 공유'}
      </button>

      {open ? (
        <div className="share__panel">
          <CardBoundary
            fallback={
              /* F16-R6 — 카드가 죽어도 공유는 산다. 왜 카드가 없는지만 알린다 */
              <p className="share__note">
                카드 미리보기를 그리지 못했습니다. 링크 공유는 그대로 쓸 수 있습니다.
              </p>
            }
          >
            {/* 카드는 즉시 그린다 — 밴드 자리만 "곧 표시됩니다"로 남는다(F16-R5의
                "로딩 상태를 카드에 표시"). 공유 실행만 결과 도착까지 잠근다 */}
            <TacticsCard model={model} probabilities={p} />
          </CardBoundary>

          <p className="share__basis">
            확률은 이 전술로 <b>경기 전체</b>를 시뮬레이션한 값입니다. 링크를 받은 사람의
            브라우저에서 같은 값이 다시 계산됩니다 — 서버에 저장되는 것은 없습니다.
          </p>

          <div className="share__actions">
            {/* F16-R5 — 확률이 도착할 때까지 공유를 잠근다(미완성 카드 공유 금지).
                도착 순간 대신 눌러 주지 않는 이유는 위 주석 참조(transient activation) */}
            <button
              type="button"
              className="share__primary"
              onClick={handleShare}
              disabled={!counts}
            >
              공유하기
            </button>
            <button
              type="button"
              className="share__secondary"
              onClick={handleCopyText}
              disabled={!counts}
            >
              텍스트로 복사
            </button>
          </div>

          {!counts ? (
            <p className="share__note">확률을 계산하는 중입니다. 끝나면 공유할 수 있습니다.</p>
          ) : null}

          {manualText ? (
            <div className="share__manual">
              <label htmlFor="share-manual">직접 복사하기</label>
              <textarea
                id="share-manual"
                readOnly
                rows={manualText.includes('\n') ? 8 : 2}
                value={manualText}
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* F15-R3 — 어느 계층으로 끝났든 한 곳에서 알린다. 취소는 문구가 없다(F15-R5) */}
      <p className="share__toast" role="status" aria-live="polite" data-visible={Boolean(feedback)}>
        {feedback}
      </p>
    </section>
  );
}
