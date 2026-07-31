/**
 * 사용법 안내 (F18)
 *
 * 이 파일이 지키는 것은 두 가지입니다.
 *
 * 1. **안내가 화면과 어긋나지 않는다** — 안내문은 조작 방법을 말하는 글이라, 화면이 바뀌었는데
 *    글이 그대로면 틀린 설명이 됩니다. 그 어긋남은 안내를 열어 본 사람만 발견하므로
 *    (F18-R2에 따라 자동으로 뜨지 않습니다) 사람 눈으로 잡힐 것을 기대할 수 없습니다.
 * 2. **저장소 사고가 안내를 지우지 않는다** — 프라이빗 모드에서 대가는 "점이 매번 뜬다"여야지
 *    "안내가 사라진다"가 아닙니다 (F18-R3).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GUIDE_STEPS,
  GUIDE_STORAGE_KEY,
  hasSeenGuide,
  markGuideSeen,
  type GuideStorage,
} from '@/lib/guide/steps';
import { formations } from '@/lib/data';
import { SLIDER_HINT, SLIDER_KEYS, SLIDER_LABEL } from '@/lib/tactics/preview';

/**
 * 테마 키는 **소스를 읽어** 대조합니다
 *
 * `ThemeToggle`을 import하면 vitest가 TSX를 파싱하지 못하고, 무엇보다 그 키는
 * `layout.tsx`의 **인라인 부트 스크립트 본문**에도 문자열로 박혀 있어 상수 하나를 봐서는
 * 전부를 볼 수 없습니다 (`layout.tsx` 주석 참조). 텍스트 대조는 두 자리를 함께 봅니다 —
 * `og-palette.test.ts`가 CSS 원본을 읽는 것과 같은 방식입니다.
 */
function storageKeysInSource(): string[] {
  const files = ['src/components/ThemeToggle.tsx', 'src/app/layout.tsx'];
  const keys = new Set<string>();
  for (const file of files) {
    const source = readFileSync(join(process.cwd(), file), 'utf8');
    for (const match of source.matchAll(/'(rf-[\w-]+)'/g)) {
      if (match[1]) keys.add(match[1]);
    }
  }
  return [...keys];
}

/** 항목 전체를 한 덩어리 문자열로 — "어딘가에 적혀 있는가"를 묻는 검사에 쓴다 */
const allText = GUIDE_STEPS.map((step) => [step.title, ...step.body].join('\n')).join('\n');

function fakeStorage(initial: Record<string, string> = {}): GuideStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
  };
}

describe('안내 항목 커버리지', () => {
  it('화면의 조작 5종을 모두 덮는다', () => {
    expect(GUIDE_STEPS.map((step) => step.id)).toEqual([
      'formation',
      'move',
      'sliders',
      'substitution',
      'share',
    ]);
  });

  it('블록 1에서 추가된 선수 교체(F17)가 빠져 있지 않다', () => {
    const features = GUIDE_STEPS.flatMap((step) => step.features);
    expect(features).toContain('F17');
  });

  it('슬라이더 4종의 라벨과 설명이 화면과 같은 문자열이다', () => {
    // 손으로 옮겨 적으면 슬라이더 문구를 고칠 때 한쪽만 바뀐다
    for (const key of SLIDER_KEYS) {
      expect(allText).toContain(SLIDER_LABEL[key]);
      expect(allText).toContain(SLIDER_HINT[key]);
    }
  });

  it('포메이션 라벨이 실제 프리셋 목록과 같다', () => {
    for (const formation of formations) {
      expect(allText).toContain(formation.label);
    }
  });

  it('키보드 경로(Space·방향키·Enter·Esc)를 전부 적는다', () => {
    // WCAG 2.5.7 대안이 존재해도 안내가 없으면 발견되지 않는다 (F03)
    for (const token of ['Space', '방향키', 'Enter', 'Esc']) {
      expect(allText).toContain(token);
    }
  });

  it('모든 항목에 제목과 본문이 있다', () => {
    for (const step of GUIDE_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
      expect(step.body.every((line) => line.trim().length > 0)).toBe(true);
    }
  });
});

describe('저장소 규약 (F18-R3·R6)', () => {
  it('키는 `rf-` 규약을 따르고 기존 키와 겹치지 않는다', () => {
    expect(GUIDE_STORAGE_KEY).toBe('rf-guide-seen');

    const existing = storageKeysInSource();
    // 대조 대상이 실제로 잡혔는지 먼저 확인한다 — 정규식이 빗나가면 아래 검사가 공허해진다
    expect(existing).toContain('rf-theme');
    expect(existing).not.toContain(GUIDE_STORAGE_KEY);
  });

  it('저장소가 없으면 "본 적 없음"으로 답한다', () => {
    expect(hasSeenGuide(null)).toBe(false);
    expect(hasSeenGuide(undefined)).toBe(false);
  });

  it('읽기가 던지는 환경에서도 "본 적 없음"이며 예외가 새어 나가지 않는다', () => {
    const hostile: GuideStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(() => hasSeenGuide(hostile)).not.toThrow();
    expect(hasSeenGuide(hostile)).toBe(false);
  });

  it('쓰기가 막혀도 호출부가 죽지 않는다', () => {
    const readOnly: GuideStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => markGuideSeen(readOnly)).not.toThrow();
    expect(() => markGuideSeen(null)).not.toThrow();
  });

  it('한 번 본 뒤에는 본 것으로 남는다', () => {
    const storage = fakeStorage();
    expect(hasSeenGuide(storage)).toBe(false);
    markGuideSeen(storage);
    expect(hasSeenGuide(storage)).toBe(true);
  });

  it('다른 값이 들어 있으면 본 것으로 치지 않는다', () => {
    // 옛 형식·손으로 넣은 값이 "봤다"로 읽히면 첫 방문자가 안내를 놓친다
    expect(hasSeenGuide(fakeStorage({ [GUIDE_STORAGE_KEY]: 'true' }))).toBe(false);
    expect(hasSeenGuide(fakeStorage({ [GUIDE_STORAGE_KEY]: '' }))).toBe(false);
  });
});
