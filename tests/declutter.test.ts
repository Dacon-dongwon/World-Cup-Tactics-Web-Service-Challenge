/**
 * S1 화면 정돈 (F21)
 *
 * 이 파일이 지키는 것은 네 가지입니다.
 *
 * 1. **공유가 모달이되 F18·F19와 같은 `<dialog>` 규약을 쓴다** — 닫힘 이벤트를 신뢰하지
 *    않고 Esc 폴백을 직접 답니다. 실측에서 `close()`가 `close` 이벤트를 발화시키지 않는
 *    환경을 봤습니다 (F18 주석).
 * 2. **JS 없이 읽혀야 하는 것은 모달에 넣지 않는다** — 벤치 고지문은 `<details>`입니다
 *    (F08-R5). 반대로 원래부터 JS 전용인 공유 시트만 모달로 갔습니다.
 * 3. **CSS 값을 복제하지 않는다** — 세 모달은 같은 규칙에 셀렉터로 병기됩니다. 복제하면
 *    한쪽만 고쳐지고 그 차이는 세 번째 모달을 연 사람만 발견합니다.
 * 4. **전환이 멈춰도 모달이 보인다** — 모달 본체에 투명도를 걸지 않습니다. 브라우저 페인이
 *    프레임을 만들지 않아 전환 진행을 실측할 수 없었으므로, 확인하지 못한 효과에
 *    "보이느냐 마느냐"를 걸지 않습니다.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

const shareSheet = source('src/components/share/ShareSheet.tsx');
const benchPanel = source('src/components/tactics/BenchPanel.tsx');
const board = source('src/components/tactics/TacticsBoard.tsx');
const css = source('src/app/globals.css');

describe('공유 모달의 `<dialog>` 규약 (F21 · F15-R7)', () => {
  it('네이티브 `<dialog>`를 `showModal()`로 연다', () => {
    expect(shareSheet).toContain('<dialog');
    expect(shareSheet).toContain('showModal()');
    expect(shareSheet).toContain('aria-modal="true"');
    expect(shareSheet).toContain('aria-haspopup="dialog"');
  });

  it('Esc 폴백을 직접 단다 — 네이티브가 죽은 환경을 봤다 (F18 실측)', () => {
    expect(shareSheet).toContain("event.key === 'Escape'");
    expect(shareSheet).toMatch(/Escape'\)\s*dialogRef\.current\?\.close\(\)/);
  });

  it('배경 클릭으로 닫힌다 — `<dialog>` 자신이 클릭 대상일 때', () => {
    expect(shareSheet).toContain('event.target === dialogRef.current');
  });

  /**
   * 닫힘 이벤트에 상태를 걸면, `close` 이벤트가 오지 않는 환경에서 지난 수동 복사 원문이
   * 다음 열기까지 남습니다. F18의 `markGuideSeen`·F19의 `confirming`과 같은 처리입니다.
   */
  it('정리는 여는 시점에 한다 — `close`/`cancel` 이벤트에 걸지 않는다', () => {
    expect(shareSheet).not.toContain('onClose');
    expect(shareSheet).not.toContain('onCancel');
    const open = shareSheet.slice(shareSheet.indexOf('const open = useCallback'));
    expect(open.slice(0, 200)).toContain('setManualText(null)');
  });

  /**
   * `showModal()`은 배경을 inert로 만듭니다. 결과 문구가 모달 밖에 있으면 정작 공유를
   * 실행하는 동안 보이지도 낭독되지도 않습니다.
   */
  it('결과 문구(`share__toast`)가 모달 안에 있다', () => {
    const toastAt = shareSheet.indexOf('share__toast');
    const closeTagAt = shareSheet.indexOf('</dialog>');
    expect(toastAt).toBeGreaterThan(0);
    expect(closeTagAt).toBeGreaterThan(0);
    expect(toastAt).toBeLessThan(closeTagAt);
  });

  /** F16-R1 미리보기·F16-R5 잠금·F15-R6 수동 복사는 모달 안으로 자리만 옮겼다 */
  it('카드 미리보기와 3계층 실행이 그대로 남는다', () => {
    expect(shareSheet).toContain('<TacticsCard');
    expect(shareSheet).toContain('CardBoundary');
    expect(shareSheet).toContain('disabled={!counts}');
    expect(shareSheet).toContain('share__manual');
  });
});

describe('진입점 위치 (F21 · F15-R7)', () => {
  it('공유가 피치 아래 액션 줄에서 사용법과 나란히 있다', () => {
    const helpAt = board.indexOf('token-keyboard-help');
    const guideAt = board.indexOf('<UsageGuide />');
    const shareAt = board.indexOf('<ShareSheet');
    const dockAt = board.indexOf('<PredictionDock');
    expect(helpAt).toBeLessThan(guideAt);
    expect(guideAt).toBeLessThan(shareAt);
    // 예측 도크보다 위 — 즉 우측 열이 아니라 피치 열에 있다
    expect(shareAt).toBeLessThan(dockAt);
  });

  it('공유 진입점은 화면에 하나뿐이다', () => {
    expect(board.match(/<ShareSheet/g)).toHaveLength(1);
  });

  /** D-1 — 슬라이더를 조작하는 내내 확률이 화면에 있어야 한다 */
  it('예측 도크는 우측 열 sticky 그대로다', () => {
    expect(board).toContain('<PredictionDock opponentName={opponentName} />');
    expect(css).toContain('.prob-dock');
  });
});

describe('JS 없이 읽혀야 하는 고지문 (F08-R5)', () => {
  it('벤치 고지문 두 단락이 `<details>` 안에 있다', () => {
    const openAt = benchPanel.indexOf('<details');
    const closeAt = benchPanel.indexOf('</details>');
    expect(openAt).toBeGreaterThan(0);
    expect(closeAt).toBeGreaterThan(openAt);
    const inside = benchPanel.slice(openAt, closeAt);
    expect(inside).toContain('예측에 반영되는 능력치는');
    expect(inside).toContain('IFAB 경기규칙 제3조');
  });

  /** 접되 조용히 빼지 않는다 — 진입 표지가 화면에 남는다 (F17-R8·F19-R9) */
  it('`<summary>`가 무엇이 들어 있는지 말한다', () => {
    expect(benchPanel).toMatch(/<summary[^>]*>[\s\S]*?예측 반영 범위와 교체 규칙/);
  });

  it('고지문을 모달로 옮기지 않았다 — 벤치에는 `<dialog>`가 없다', () => {
    expect(benchPanel).not.toContain('<dialog');
  });
});

describe('모달 CSS는 값을 복제하지 않는다 (F21)', () => {
  it.each([
    ['상자', '.share__dialog', '.usage-guide__dialog'],
    ['패널', '.share__panel', '.usage-guide__panel'],
    ['머리', '.share__head', '.usage-guide__head'],
    ['닫기', '.share__close', '.usage-guide__close'],
    ['바닥', '.share__foot', '.usage-guide__foot'],
  ])('%s 규칙에 셀렉터로 병기돼 있다', (_label, added, existing) => {
    // 같은 규칙 블록의 셀렉터 목록에 함께 있어야 한다 — `{` 앞에서 만나야 통과
    const pattern = new RegExp(
      `${existing.replace('.', '\\.')},[^{]*${added.replace('.', '\\.')}\\s*\\{`,
    );
    expect(css).toMatch(pattern);
  });

  it('진입 버튼도 기존 버튼 규격에 병기된다', () => {
    expect(css).toMatch(/\.usage-guide__button,[^{]*\.share__open\s*\{/);
  });
});

describe('여는 전환 (F21)', () => {
  it('`@starting-style`로 세 모달을 한꺼번에 다룬다', () => {
    // 주석에도 같은 글자가 나오므로 **at-rule 형태**(`@starting-style {`)로 찾습니다
    const at = css.indexOf('@starting-style {');
    expect(at).toBeGreaterThan(0);
    const block = css.slice(at, at + 300);
    expect(block).toContain('.usage-guide__dialog[open]');
    expect(block).toContain('.tactics-log__dialog[open]');
    expect(block).toContain('.share__dialog[open]');
  });

  /**
   * 전환이 멈춰도 모달은 보여야 합니다. 본체에 `opacity`를 걸면 그 실패 모드가
   * "모달이 통째로 안 보임"이 됩니다 — 움직이는 것은 `translate` 하나뿐입니다.
   */
  it('모달 본체에 투명도를 걸지 않는다', () => {
    // 규칙 블록만 잘라 본다. 주석에도 `@starting-style`이라는 글자가 나오므로 그것을
    // 경계로 삼으면 선언부에 닿기 전에 잘립니다 — 닫는 중괄호로 끊습니다.
    const at = css.indexOf('.usage-guide__dialog,');
    const block = css.slice(at, css.indexOf('\n  }', at));
    expect(block).toContain('transition: translate');
    expect(block).not.toMatch(/^\s*opacity:/m);
  });

  /** 전역 규약이 뒤에 와야 `transition-duration: 0.01ms !important`가 이깁니다 */
  it('`prefers-reduced-motion` 전역 규약이 전환 선언보다 뒤에 있다', () => {
    expect(css.indexOf('@media (prefers-reduced-motion: reduce)')).toBeGreaterThan(
      css.lastIndexOf('@starting-style {'),
    );
  });
});
