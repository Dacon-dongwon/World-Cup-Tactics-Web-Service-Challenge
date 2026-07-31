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
 *
 * ## 2단의 2번째가 인라인 패널이 아니라 `<dialog>`인 이유 (F21 · F15-R7)
 *
 * 인라인 패널은 열릴 때 문서를 **~400px 밀어냅니다.** 375×667 실측에서 이 시트는 문서
 * y=2379에 있었고, 열면 방금 누른 버튼이 화면 밖으로 나갔습니다. 카드 미리보기(F16-R1)는
 * 그 자체로 큰 그래픽이라 어디에 두든 인라인이면 같은 일이 일어납니다.
 *
 * 모달 판정은 F18 §4의 기준을 그대로 씁니다 — **조작 경로의 중간 단계인가?** 공유는
 * 독립 진입점에서 시작해 그 안에서 끝나고, 열려 있는 동안 피치를 만질 일이 없습니다.
 * `PlayerInfoCard`가 팝오버로 남은 이유(F03 이동의 중간 단계)와 정확히 반대편입니다.
 *
 * F08-R5(JS가 죽어도 화면이 성립한다)와 충돌하지 않는 것은, 이 시트가 **원래부터 100%
 * JS 의존**이기 때문입니다 — 패널 자체가 상태로 열리고 `navigator.share`·클립보드가 없으면
 * 아무 동작도 없습니다. 확률·배치·고지문은 그대로 화면에 남습니다.
 *
 * `<dialog>` 사용 규약은 F18·F19와 같습니다: `showModal()`이 포커스 트랩·배경 비활성화·
 * 포커스 반환을 맡되, **닫힘 이벤트를 신뢰하지 않고** Esc 폴백을 직접 답니다.
 */
export function ShareSheet({ state }: ShareSheetProps) {
  const p = usePredictionStore((store) => store.p);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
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

  /**
   * 여는 시점에 지난 흔적을 지웁니다 — **닫힘 이벤트가 아닙니다**
   *
   * F18 실측에서 `dialog.close()`가 `close` 이벤트를 발화시키지 않는 환경을 봤습니다.
   * 닫힐 때 정리하는 구현은 그 환경에서 지난 수동 복사 원문이 다음 열기까지 남습니다.
   * 우리가 확실히 아는 시점은 "열었다"뿐이므로 정리도 거기서 합니다 (F19 `confirming`과 동형).
   */
  const open = useCallback(() => {
    setManualText(null);
    dialogRef.current?.showModal();
  }, []);

  /** 배경 클릭으로 닫기 — `<dialog>` 자신이 클릭 대상일 때가 곧 배경이다 */
  const handleDialogClick = useCallback((event: React.MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialogRef.current) dialogRef.current?.close();
  }, []);

  /** Esc 폴백 — 네이티브가 이미 하는 일이지만 실측에서 작동하지 않은 환경을 봤다 (F18 주석) */
  const handleDialogKeyDown = useCallback((event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') dialogRef.current?.close();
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
      <button type="button" className="share__open" aria-haspopup="dialog" onClick={open}>
        내 전술 공유
      </button>

      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        className="share__dialog"
        onClick={handleDialogClick}
        onKeyDown={handleDialogKeyDown}
      >
        <div className="share__panel">
          <div className="share__head">
            <h2 id="share-dialog-title" className="text-[17px] font-bold">
              내 전술 공유
            </h2>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="share__close"
              aria-label="공유 닫기"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <div className="share__body">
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

          {/*
            실행 버튼과 결과 문구는 **모달 안**에 함께 있습니다.

            처음에는 토스트를 모달 밖에 두려 했습니다 — 닫은 뒤에도 남게 하려는 의도였는데,
            `showModal()`이 배경을 inert로 만들므로 **정작 공유를 실행하는 동안 그 문구가
            낭독되지도 보이지도 않습니다.** 피드백이 필요한 순간은 모달이 열려 있는 그때이고,
            사용자는 결과를 읽고 나서 닫습니다 (F15는 실행 후 자동으로 닫지 않습니다).
          */}
          <div className="share__foot">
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

            {/* F15-R3 — 어느 계층으로 끝났든 한 곳에서 알린다. 취소는 문구가 없다(F15-R5) */}
            <p
              className="share__toast"
              role="status"
              aria-live="polite"
              data-visible={Boolean(feedback)}
            >
              {feedback}
            </p>
          </div>
        </div>
      </dialog>
    </section>
  );
}
