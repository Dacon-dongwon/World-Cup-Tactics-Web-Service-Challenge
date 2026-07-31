'use client';

import { useCallback, useRef, useState } from 'react';
import {
  EVENT_KIND_LABEL,
  describeEntry,
  type HistoryEntry,
} from '@/lib/tactics/history';

interface TacticsLogProps {
  /** 오래된 것부터 담긴 이력 — 화면에는 뒤집어 보여 준다 */
  entries: readonly HistoryEntry[];
  onUndo: () => void;
  onReset: () => void;
  /** 공유 링크로 들어온 화면인가 — 초기화가 돌아갈 지점이 다르다 (F19-R6) */
  fromLink: boolean;
}

/**
 * 전술 변경 이력 (F19)
 *
 * 명세: [F19](../../../docs/planning/features/version1.0/F19_전술_변경_이력.md)
 *
 * ## 되돌리기는 모달 밖, 목록과 초기화는 모달 안
 *
 * 되돌리기는 **조작의 연장**입니다 — 방금 한 것이 마음에 안 들어 무르는 동작이라, 두 번
 * 눌러야 닿으면 무르는 것이 조작보다 비싸집니다. 반면 목록 읽기와 초기화는 멈춰서 하는
 * 일이고, 초기화는 되돌릴 수 없으므로 오히려 한 겹 뒤에 있는 편이 안전합니다.
 *
 * ## 변경이 없으면 줄 자체가 없다
 *
 * 아무것도 하지 않은 첫 화면에 "변경 0건"을 적을 이유가 없습니다. F16이 "선발 변경 0명"
 * 배지를 만들지 않기로 한 것과 같은 판단입니다 — 0은 정보가 아니라 잡음입니다. 덕분에
 * JS가 죽은 화면에 **눌러도 아무 일 없는 버튼이 남지 않는다**는 F08-R5 쪽 이득도 같이
 * 얻습니다(서버 렌더 시점의 이력은 항상 비어 있습니다).
 *
 * ## `<dialog>` 사용 규약은 F18과 같다
 *
 * `showModal()`이 포커스 트랩·배경 비활성화·포커스 반환을 맡습니다. 다만 이 환경 실측에서
 * **`close` 이벤트가 발화하지 않았고 Escape의 `cancel`도 오지 않았으므로**, 상태를 닫힘
 * 이벤트에 걸지 않고 Esc 폴백을 직접 답니다 (F18 주석 참조).
 */
export function TacticsLog({ entries, onUndo, onReset, fromLink }: TacticsLogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  /** 초기화 2단계 확인 — 중첩 `<dialog>`를 만들지 않으려고 같은 자리에서 처리한다 */
  const [confirming, setConfirming] = useState(false);

  const count = entries.length;
  const last = entries[count - 1] ?? null;

  const open = useCallback(() => {
    // 열 때마다 확인 단계를 접어 둔다 — 닫힘 이벤트를 신뢰할 수 없으므로 여는 쪽에서 정리한다
    setConfirming(false);
    dialogRef.current?.showModal();
  }, []);

  const handleDialogClick = useCallback((event: React.MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialogRef.current) dialogRef.current?.close();
  }, []);

  const handleDialogKeyDown = useCallback((event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') dialogRef.current?.close();
  }, []);

  const handleReset = useCallback(() => {
    onReset();
    setConfirming(false);
    dialogRef.current?.close();
  }, [onReset]);

  return (
    <>
      <div className="tactics-log__bar" hidden={count === 0}>
        <span className="text-[13px] text-text-3">
          변경 <b className="text-text-2">{count}</b>건
        </span>
        <button
          type="button"
          onClick={onUndo}
          className="tactics-log__action"
          aria-label={last ? `마지막 조작 되돌리기 — ${describeEntry(last)}` : '되돌리기'}
        >
          되돌리기
        </button>
        <button
          type="button"
          onClick={open}
          aria-haspopup="dialog"
          className="tactics-log__action"
        >
          전술 로그
        </button>
      </div>

      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="tactics-log-title"
        className="tactics-log__dialog"
        onClick={handleDialogClick}
        onKeyDown={handleDialogKeyDown}
      >
        <div className="tactics-log__panel">
          <div className="tactics-log__head">
            <h2 id="tactics-log-title" className="text-[17px] font-bold">
              전술 로그
            </h2>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="tactics-log__close"
              aria-label="전술 로그 닫기"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <div className="tactics-log__body">
            {fromLink ? (
              <p className="tactics-log__note">
                공유 링크로 받은 전술에서 시작했습니다. 링크에는 최종 전술만 담기고 변경 이력은
                담기지 않으므로, 여기 기록은 이 화면에서 한 조작부터입니다. 초기화하면 링크가 준
                전술로 돌아갑니다.
              </p>
            ) : null}

            {count === 0 ? (
              <p className="tactics-log__note">아직 바꾼 것이 없습니다.</p>
            ) : (
              <ol className="tactics-log__list">
                {/* 최근이 위 — 방금 한 것을 찾으러 스크롤하지 않게 한다 */}
                {[...entries].reverse().map((entry, index) => (
                  <li key={entry.event.id} className="tactics-log__item">
                    <span aria-hidden="true" className="tactics-log__num">
                      {count - index}
                    </span>
                    <span className="tactics-log__kind">{EVENT_KIND_LABEL[entry.event.kind]}</span>
                    <span className="tactics-log__text">{describeEntry(entry)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="tactics-log__foot">
            {confirming ? (
              <>
                <p className="tactics-log__note">
                  변경 {count}건을 모두 버리고 {fromLink ? '링크가 준' : '처음'} 전술로 돌아갑니다.
                </p>
                <div className="tactics-log__confirm">
                  <button type="button" onClick={handleReset} className="tactics-log__danger">
                    초기화합니다
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="tactics-log__action"
                  >
                    취소
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="tactics-log__action"
                disabled={count === 0}
              >
                처음 상태로 초기화
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
