import { formations } from '@/lib/data';
import { SLIDER_HINT, SLIDER_KEYS, SLIDER_LABEL } from '@/lib/tactics/preview';

/**
 * `localStorage` 키 — 테마(`rf-theme`)와 같은 `rf-` 접두 규약
 *
 * 값은 `'1'` 하나뿐입니다. 본 시점이나 버전을 적어 두면 나중에 그 값으로 무언가를 판단하고
 * 싶어지는데, 저장이 막힌 브라우저에서는 그 판단이 통째로 성립하지 않습니다. 저장소에
 * 의존하는 것은 **강조 점을 지우는 일 하나**로 묶어 둡니다.
 */
export const GUIDE_STORAGE_KEY = 'rf-guide-seen';

/** 안내 항목이 가리키는 조작 — 화면에 실제로 있는 것만 있다 */
export type GuideTopic = 'formation' | 'move' | 'sliders' | 'substitution' | 'share';

export interface GuideStep {
  id: GuideTopic;
  /** 명세 역추적 — 이 항목이 설명하는 기능 ID */
  features: readonly string[];
  title: string;
  /** 본문. 여러 줄이면 문단이 나뉜다 */
  body: readonly string[];
}

/**
 * 슬라이더 4종의 설명은 `SLIDER_HINT`를 **그대로 가져옵니다**
 *
 * 안내문에 같은 내용을 손으로 옮겨 적으면 슬라이더 문구를 고칠 때 한쪽만 바뀌고, 그 차이는
 * 안내를 열어 본 사람만 발견합니다. 화면이 이미 갖고 있는 문장을 재사용하면 어긋날 자리가
 * 없습니다 (`tests/guide.test.ts`가 이 대응을 고정합니다).
 */
const sliderLines: readonly string[] = SLIDER_KEYS.map(
  (key) => `${SLIDER_LABEL[key]} — ${SLIDER_HINT[key]}`,
);

/**
 * 사용법 안내 항목 (F18)
 *
 * 순서는 **화면의 세로 순서**와 같습니다 — 피치(포메이션·이동) → 전술 지시 → 교체 → 공유.
 * 안내를 읽고 화면을 내려다보면 같은 순서로 나타나므로, 항목마다 "그게 어디 있지"를 다시
 * 찾지 않아도 됩니다.
 */
export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'formation',
    features: ['F01'],
    title: '포메이션 고르기',
    body: [
      `전술 섹션 맨 위에서 ${formations.map((formation) => formation.label).join(' · ')} ` +
        '네 가지 중 하나를 고릅니다. 고르면 11명이 그 대형의 자리로 함께 옮겨 갑니다.',
    ],
  },
  {
    id: 'move',
    features: ['F02', 'F03'],
    title: '선수 옮기기',
    body: [
      '피치 위의 토큰을 끌어다 놓습니다. 끌지 않고도 됩니다 — 토큰을 한 번 누르고, 보내고 싶은 자리를 한 번 더 누르면 그 자리로 갑니다.',
      '키보드만으로도 같은 일을 합니다. Tab으로 토큰까지 간 뒤 Space로 고르고, 방향키로 옮기고, Enter로 확정합니다. Esc를 누르면 옮기기 전 자리로 돌아갑니다.',
    ],
  },
  {
    id: 'sliders',
    features: ['F04'],
    title: '전술 지시 4종',
    body: [
      '슬라이더를 움직이면 확률이 곧바로 따라옵니다. 네 가지 모두 얻는 것과 내주는 것이 함께 있습니다.',
      ...sliderLines,
    ],
  },
  {
    id: 'substitution',
    features: ['F17'],
    title: '선수 교체',
    body: [
      '전술 섹션 아래 벤치에서 넣을 선수를 먼저 고르고, 이어서 뺄 선수를 고르면 교체됩니다. 끌어다 놓을 필요가 없습니다.',
      '확률에 반영되는 능력치는 공격·수비 두 가지입니다. 체력·속도는 선수를 고르는 참고 정보로만 표시합니다.',
    ],
  },
  {
    id: 'share',
    features: ['F13', 'F15', 'F16'],
    title: '전술 공유하기',
    body: [
      '지금 짠 전술이 링크 하나에 그대로 담깁니다. 받은 사람은 같은 배치를 보고, 확률은 그 사람의 브라우저가 다시 계산합니다.',
    ],
  },
];

/** `localStorage`가 던지는 환경(프라이빗 모드 등)을 호출부가 신경 쓰지 않게 하는 최소 인터페이스 */
export interface GuideStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * 안내를 이미 본 적이 있는가
 *
 * 저장소가 없거나(서버 렌더·프라이빗 모드) 읽기가 실패하면 **"본 적 없음"** 으로 답합니다.
 * 반대로 답하면 저장이 막힌 브라우저에서 안내 표시가 영영 나타나지 않습니다 — 저장소 사고의
 * 대가는 "점이 매번 뜬다"여야지 "안내가 사라진다"가 아닙니다.
 */
export function hasSeenGuide(storage: GuideStorage | null | undefined): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(GUIDE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** 본 것으로 기록. 실패해도 이번 세션의 화면 상태는 이미 바뀌어 있으므로 조용히 넘어간다 */
export function markGuideSeen(storage: GuideStorage | null | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(GUIDE_STORAGE_KEY, '1');
  } catch {
    // 사파리 프라이빗 모드·용량 초과 — 다음 방문에 점이 다시 뜰 뿐 기능은 그대로다
  }
}

/** 브라우저 밖(서버 렌더·테스트)에서는 `null`. 접근 자체가 던지는 환경도 여기서 흡수한다 */
export function browserGuideStorage(): GuideStorage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}
