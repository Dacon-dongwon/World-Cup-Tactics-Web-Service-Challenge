'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GUIDE_STEPS,
  browserGuideStorage,
  hasSeenGuide,
  markGuideSeen,
} from '@/lib/guide/steps';

/**
 * 사용법 안내 (F18)
 *
 * 명세: [F18](../../../docs/planning/features/version1.0/F18_사용법_안내.md)
 *
 * ## 첫 화면을 덮지 않는다 (F08-R1)
 *
 * 이 안내는 **자동으로 뜨지 않습니다.** F08이 지키는 것은 "첫 진입에서 배치와 확률이 이미
 * 보인다"이고, P5가 오버레이 온보딩을 배제한 근거도 거기 있습니다. 첫 방문자에게 주는 것은
 * 버튼 위의 작은 점 하나뿐이고, 그 점은 버튼 상자 밖으로 나가지 않으므로 **레이아웃이 전혀
 * 움직이지 않습니다**.
 *
 * ## 여기서는 모달이 정당한 이유
 *
 * `PlayerInfoCard`가 팝오버인 것은 토큰 탭이 F03 클릭-클릭 이동의 **중간 단계**여서,
 * 포커스 트랩이 "목적지 탭"을 막으면 이동 경로가 통째로 죽기 때문입니다. `BenchPanel`이
 * 교체 모드를 만들지 않은 것도 같은 계열의 판단입니다 (P22).
 *
 * 이 안내는 **어떤 조작의 중간 단계도 아닙니다** — 독립 진입점에서 열리고, 열려 있는 동안
 * 피치를 만질 일이 없습니다. 그래서 배경을 막는 것이 손해가 아니라 이득입니다.
 *
 * ## 네이티브 `<dialog>`를 쓰는 이유
 *
 * `showModal()`은 포커스 트랩·Esc 닫기·**닫은 뒤 연 요소로 포커스 반환**·배경 비활성화를
 * 브라우저가 보장합니다. 손으로 만들면 이 넷이 전부 우리 결함 표면이 됩니다.
 *
 * ## 마운트 전에 버튼을 숨기되 자리는 남기는 이유
 *
 * 서버는 저장값을 모르고, JS가 죽으면 이 버튼은 눌러도 아무 일이 없습니다. 그래서 서버가
 * 그리는 HTML에서는 `visibility: hidden`으로 둡니다 — **자리는 차지하므로 마운트 시점에
 * 레이아웃이 밀리지 않고**(CLS 0), JS가 죽은 화면에는 작동하지 않는 버튼이 보이지 않습니다.
 * `visibility: hidden`은 접근성 트리에서도 빠지므로 스크린리더가 헛읽지 않습니다.
 */
export function UsageGuide() {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    setMounted(true);
    setSeen(hasSeenGuide(browserGuideStorage()));
  }, []);

  /**
   * 기록은 **여는 시점**에 합니다 — 닫힘 이벤트가 아닙니다
   *
   * 점이 하는 일은 "여기 안내가 있다"를 아직 모르는 사람에게 알리는 것뿐이라, **연 순간
   * 그 목적은 끝납니다.** 닫는 방식이 무엇이었는지는 상관이 없습니다.
   *
   * 처음에는 `close` 이벤트에 걸었다가 브라우저 실측에서 되돌렸습니다. 실측 환경에서
   * `dialog.close()`가 **`close` 이벤트를 발화시키지 않았고**(직접 호출로도 재현), 그
   * 결과 점이 사라지지 않고 저장도 되지 않았습니다. `close`는 버블링하지 않는 이벤트라
   * 프레임워크·환경에 따라 놓치는 사례가 알려져 있기도 합니다. 어느 쪽이든 **"닫혔다"는
   * 신호에 기억을 매달 이유가 없습니다** — 우리가 확실히 아는 시점은 "열었다"입니다.
   */
  const open = useCallback(() => {
    dialogRef.current?.showModal();
    markGuideSeen(browserGuideStorage());
    setSeen(true);
  }, []);

  /**
   * 배경 클릭으로 닫기 — `<dialog>` 자신이 클릭 대상일 때가 곧 배경입니다.
   * 내용은 자식 요소이므로 `event.target`이 달라져 여기 걸리지 않습니다.
   */
  const handleDialogClick = useCallback((event: React.MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialogRef.current) dialogRef.current?.close();
  }, []);

  /**
   * Esc 폴백 — 네이티브가 이미 하는 일이지만 실측에서 **작동하지 않은 환경**을 봤습니다
   *
   * 모달 `<dialog>`의 Esc는 브라우저의 close request 경로라 우리가 손댈 자리가 아닙니다.
   * 그런데 브라우저 실측에서 신뢰된(`isTrusted`) Escape keydown이 문서까지 도달했는데도
   * `cancel`이 발화하지 않았습니다. 정상 브라우저에서는 네이티브가 먼저 닫고 이 핸들러의
   * `close()`는 no-op이 되므로, 중복이 아니라 **한쪽이 죽었을 때의 폴백**입니다.
   */
  const handleDialogKeyDown = useCallback((event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') dialogRef.current?.close();
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        className="usage-guide__button"
        style={mounted ? undefined : { visibility: 'hidden' }}
        tabIndex={mounted ? undefined : -1}
      >
        사용법
        {/* 첫 방문 표시. 버튼 상자 밖에 그려지므로 있고 없고가 레이아웃을 바꾸지 않는다 */}
        {mounted && !seen ? <span aria-hidden="true" className="usage-guide__dot" /> : null}
      </button>

      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="usage-guide-title"
        className="usage-guide__dialog"
        onClick={handleDialogClick}
        onKeyDown={handleDialogKeyDown}
      >
        <div className="usage-guide__panel">
          <div className="usage-guide__head">
            <h2 id="usage-guide-title" className="text-[17px] font-bold">
              전술보드 사용법
            </h2>
            {/* `formmethod="dialog"`가 아니라 명시 호출 — 이 버튼은 폼 안에 있지 않다 */}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="usage-guide__close"
              aria-label="사용법 닫기"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <ol className="usage-guide__list">
            {GUIDE_STEPS.map((step, index) => (
              <li key={step.id} className="usage-guide__step">
                <h3 className="text-[15px] font-semibold">
                  {/* 번호는 목록 표지가 아니라 본문의 일부다 — `ol` 기본 표지는 숨긴다 */}
                  <span aria-hidden="true" className="usage-guide__num">
                    {index + 1}
                  </span>
                  {step.title}
                </h3>
                {step.body.map((line) => (
                  <p key={line} className="usage-guide__body">
                    {line}
                  </p>
                ))}
              </li>
            ))}
          </ol>

          <p className="usage-guide__foot">
            확률은 이 브라우저 안에서 계산됩니다. 서버로 아무것도 보내지 않습니다.
          </p>
        </div>
      </dialog>
    </>
  );
}
