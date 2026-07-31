/**
 * 공유 실행 3계층 (F15)
 *
 * 명세: [F15](../../../docs/planning/features/version1.0/F15_공유_실행_3계층.md) ·
 * 근거: [P8](../../../docs/research/findings/P8-공유결과화면.md) Q2 ·
 * [P17](../../../docs/research/findings/P17-공유기술실측.md) Q3
 *
 * ## 왜 `navigator`를 직접 만지지 않는가
 *
 * 이 파일이 판정하는 것은 전부 **분기**입니다 — 시트가 없을 때, 사용자가 닫았을 때,
 * 클립보드 권한이 막혔을 때. 그런데 그 세 상황은 브라우저에서 재현하기 가장 어려운
 * 상태입니다(Firefox 데스크톱이 없으면 미지원 경로를 밟을 수조차 없습니다). 능력을
 * 인자로 받으면 `tests/share.test.ts`가 세 경로를 전부 밟습니다.
 *
 * 실제 `navigator` 결선은 `ShareSheet`가 합니다 — 그쪽이 `'use client'` 경계입니다.
 *
 * ## P17이 확정한 것
 *
 * - `navigator.share`는 **Firefox 데스크톱 전 버전 미지원** → feature detection 필수.
 * - HTTPS + transient activation(버튼 클릭 안에서 호출) 요건. 그래서 이 함수는
 *   `await` 사이에 지연을 넣지 않습니다 — 제스처 컨텍스트가 끊기면 호출이 거부됩니다.
 */

/** 어느 계층으로 끝났는가 */
export type ShareTier = 'web-share' | 'clipboard' | 'manual';

/** 왜 아래 계층으로 내려갔는가 — `null`이면 강등 없음 */
export type ShareFallbackReason = 'unsupported' | 'rejected';

export interface ShareOutcome {
  tier: ShareTier;
  /** 사용자가 시트를 닫은 것. 오류가 아니다 (F15-R5) */
  cancelled: boolean;
  fallbackFrom: ShareFallbackReason | null;
}

/** 브라우저 능력 — 없는 것은 `undefined`로 들어온다 */
export interface ShareCapabilities {
  share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}

export interface SharePayload {
  title: string;
  text: string;
  url: string;
}

/** `AbortError`는 취소다. 이름으로만 판정한다 — `DOMException`은 환경마다 있고 없다 */
function isAbort(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) return false;
  return (error as { name?: unknown }).name === 'AbortError';
}

async function copy(text: string, capabilities: ShareCapabilities): Promise<boolean> {
  if (!capabilities.writeText) return false;
  try {
    await capabilities.writeText(text);
    return true;
  } catch {
    // F15-R6 — 권한 거부·비보안 컨텍스트. 여기서 삼키고 호출자가 수동 복사 UI를 연다
    return false;
  }
}

/**
 * 계층 ② → ① → ③ (F15-R1·R4·R5·R6)
 *
 * 시트가 있으면 시트, 없거나 거부되면 URL 클립보드, 그마저 막히면 수동 복사.
 * 취소(R5)는 **폴백하지 않습니다** — 사용자가 그만두겠다고 한 것을 클립보드 복사로
 * 바꿔치기하면 의도를 뒤집는 것입니다.
 */
export async function shareLink(
  payload: SharePayload,
  capabilities: ShareCapabilities,
): Promise<ShareOutcome> {
  if (capabilities.share) {
    try {
      await capabilities.share({ title: payload.title, text: payload.text, url: payload.url });
      return { tier: 'web-share', cancelled: false, fallbackFrom: null };
    } catch (error) {
      if (isAbort(error)) {
        return { tier: 'web-share', cancelled: true, fallbackFrom: null };
      }
      const copied = await copy(payload.url, capabilities);
      return {
        tier: copied ? 'clipboard' : 'manual',
        cancelled: false,
        fallbackFrom: 'rejected',
      };
    }
  }

  const copied = await copy(payload.url, capabilities);
  return { tier: copied ? 'clipboard' : 'manual', cancelled: false, fallbackFrom: 'unsupported' };
}

/**
 * 보조 경로 — "텍스트로 복사"(이모지 그리드)
 *
 * 사용자가 텍스트를 명시적으로 고른 것이므로 OS 시트로 올리지 않습니다. 클립보드가 막히면
 * 수동 복사로 내려갑니다 (F15-R6).
 */
export async function copyShareText(
  text: string,
  capabilities: ShareCapabilities,
): Promise<ShareOutcome> {
  const copied = await copy(text, capabilities);
  return { tier: copied ? 'clipboard' : 'manual', cancelled: false, fallbackFrom: null };
}

/** 결과 → 토스트 문구 (F15-R3). 취소는 문구가 없다 — 조용히 되돌아간다 (F15-R5) */
export function shareFeedback(outcome: ShareOutcome): string | null {
  if (outcome.cancelled) return null;
  if (outcome.tier === 'web-share') return '공유했습니다.';
  if (outcome.tier === 'clipboard') {
    if (outcome.fallbackFrom === 'unsupported') {
      return '이 브라우저는 공유 시트를 지원하지 않아 링크를 복사했습니다.';
    }
    if (outcome.fallbackFrom === 'rejected') {
      return '공유 시트를 열 수 없어 링크를 복사했습니다.';
    }
    return '복사했습니다.';
  }
  return '클립보드를 쓸 수 없어 아래에 펼쳤습니다. 직접 복사해 주세요.';
}
