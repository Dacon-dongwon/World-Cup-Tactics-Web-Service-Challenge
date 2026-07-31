'use client';

import { Component, type ReactNode } from 'react';

interface CardBoundaryProps {
  children: ReactNode;
  /** 카드 자리를 대신 채울 것 — 빈 자리를 남기지 않는다 */
  fallback: ReactNode;
}

interface CardBoundaryState {
  failed: boolean;
}

/**
 * 카드 미리보기 렌더 실패 격리 (F16-R6)
 *
 * ## 왜 경계가 카드에만 걸리는가
 *
 * R6은 "카드 미리보기 렌더가 실패하면 카드 없이 URL 공유로 강등한다"입니다. 즉 **공유
 * 자체는 살아 있어야** 합니다. 공유 버튼까지 함께 감싸면 카드 하나가 죽을 때 공유 경로도
 * 같이 죽어 R6이 요구한 강등이 일어나지 않습니다. 그래서 경계는 카드만 감싸고, 버튼은
 * 바깥에 둡니다 — 강등이 별도 분기 없이 구조로 일어납니다.
 *
 * 클래스 컴포넌트인 것은 선택이 아닙니다 — React에는 아직 훅 기반 에러 경계가 없습니다.
 */
export class CardBoundary extends Component<CardBoundaryProps, CardBoundaryState> {
  override state: CardBoundaryState = { failed: false };

  static getDerivedStateFromError(): CardBoundaryState {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
