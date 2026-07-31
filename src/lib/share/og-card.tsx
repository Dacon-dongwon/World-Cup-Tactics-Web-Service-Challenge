/**
 * OG 카드 렌더 재료 (F14)
 *
 * 명세: [F14](../../../docs/planning/features/version1.0/F14_동적_OG_이미지.md) ·
 * 근거: [P8](../../../docs/research/findings/P8-공유결과화면.md) Q2·Q3 ·
 * [P17](../../../docs/research/findings/P17-공유기술실측.md) Q1
 *
 * ## 왜 확률 숫자가 카드에 없는가 — **`[변경 노트]`**
 *
 * F14 §3은 "F16 카드의 시각 요소를 서버 렌더로 재현"이라 적혀 있고, F16의 요소 ③은 확률
 * 밴드입니다. 그런데 이 서비스의 확률은 **수신자 브라우저의 ONNX 추론**으로만 나옵니다
 * (ADR-001·P4). 서버가 그 숫자를 만들 방법은 셋뿐이고 셋 다 막혀 있습니다.
 *
 * ① URL에 확률을 실어 그대로 그린다 → P8·F13이 정한 "URL은 계산 결과가 아니라 전술 상태를
 *    인코딩한다"를 뒤집습니다. 게다가 URL을 고치면 아무 숫자나 카드에 찍힙니다.
 * ② 서버에서 JS 폴백(`fallbackProbabilities`)으로 근사한다 → 그 값은 화면 배지가 "간이
 *    추정"이라고 스스로 고지하는 **다른 산식**입니다. 미리보기 62%와 열어 본 화면 58%가
 *    갈라집니다.
 * ③ 서버에서 ONNX를 돌린다 → 공유 경로에 서버 추론을 들이는 것이라 ADR-001을 뒤집습니다.
 *
 * → **카드에서 숫자를 뺍니다.** 대신 URL만으로 결정되는 것(배치·포메이션·네 지시·경기
 * 식별자·모드)을 전부 싣고, 확률은 "열면 이 브라우저에서 계산됩니다"로 적습니다.
 * P20·P21·F11이 세 번 적용한 원칙 — **없는 데이터를 그리지 않는다** — 과 같은 처리이고,
 * 열어 보게 만드는 이유가 되므로 공유 동기와도 어긋나지 않습니다.
 *
 * ## 색을 CSS 변수로 쓰지 못한다
 *
 * satori는 스타일시트를 읽지 않고 인라인 스타일만 봅니다. 그래서 동결 팔레트 값을 상수로
 * 복사해 씁니다(`og-theme.ts`) — **값을 새로 정한 것이 아니라 `globals.css`의 다크 테마
 * 값을 옮긴 것**이고, 어긋나면 `tests/og-palette.test.ts`가 실패합니다.
 *
 * ## 레이아웃이 전부 flex인 이유
 *
 * satori는 CSS의 부분집합만 구현합니다 — 자식이 둘 이상인 요소는 `display: flex`여야 하고,
 * `grid`·`float`·의사요소는 없습니다. 미니맵도 SVG가 아니라 절대 배치된 `div`로 그립니다.
 * SVG 지원 범위에 기대는 것보다 확실하고, 실패하면 카드 전체가 폴백으로 떨어집니다.
 */

import type { TacticsCardModel } from '@/lib/share/card';
import { OG_COLORS } from '@/lib/share/og-theme';
import type { PositionRole } from '@/types/data';

const ROLE_COLOR: Record<PositionRole, string> = {
  GK: OG_COLORS.posGk,
  DF: OG_COLORS.posDf,
  MF: OG_COLORS.posMf,
  FW: OG_COLORS.posFw,
};

/**
 * 미니맵 규격 — 세로 합계가 630px을 넘지 않게 잡은 값
 *
 * 처음 잡은 224×336은 상하 여백·머리글·꼬리글을 더하면 668px이 되어 **피치 아래쪽이
 * 잘렸습니다**(GK 토큰이 경계 밖으로 나갔습니다). satori는 넘친 자식을 조용히 자르므로
 * 실물 PNG를 보기 전에는 드러나지 않습니다 — 카드 높이는 계산해서 정합니다.
 */
const MAP = { width: 196, height: 294, token: 24 } as const;

/** 헤더 배지 — 모드(F16-R4)와 선발 변경(F17)이 같은 규격을 쓴다 */
const BADGE_STYLE = {
  display: 'flex',
  padding: '6px 18px',
  borderRadius: 999,
  border: `2px solid ${OG_COLORS.line}`,
  backgroundColor: OG_COLORS.surface,
  fontSize: 24,
  color: OG_COLORS.text2,
} as const;

/** 토큰이 피치 상자 안에 완전히 들어오게 자른다 */
function inside(value: number, extent: number): number {
  return Math.min(extent - MAP.token - 3, Math.max(3, value));
}

function Wordmark({ size }: { size: number }) {
  return (
    <div style={{ display: 'flex', fontSize: size, fontWeight: 700, letterSpacing: 1 }}>
      <div style={{ color: OG_COLORS.text }}>RE:</div>
      <div style={{ color: OG_COLORS.accent }}>FORMATION</div>
    </div>
  );
}

/** 미니맵 — 화면 카드와 같은 좌표계(`x`, `1-y`)와 같은 포지션 4색 */
function Minimap({ model }: { model: TacticsCardModel }) {
  return (
    <div
      style={{
        display: 'flex',
        position: 'relative',
        // 행이 좁아져도 피치가 줄지 않게 한다 — 줄면 토큰이 경계 밖으로 밀린다
        flexShrink: 0,
        width: MAP.width,
        height: MAP.height,
        borderRadius: 10,
        border: `2px solid ${OG_COLORS.line}`,
        backgroundColor: OG_COLORS.pitch,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: MAP.height / 2 - 1,
          width: MAP.width,
          height: 2,
          backgroundColor: OG_COLORS.pitchLine,
          opacity: 0.3,
        }}
      />
      {model.positions.map((position, index) => (
        <div
          key={index}
          style={{
            position: 'absolute',
            // 경계에 놓인 토큰(GK는 y≈0.05)이 테두리를 물지 않게 안쪽으로 가둔다.
            // 화면 피치는 SVG가 알아서 그리지만 여기서는 절대 좌표라 직접 잘라야 한다
            left: inside(position.x * MAP.width - MAP.token / 2, MAP.width),
            top: inside((1 - position.y) * MAP.height - MAP.token / 2, MAP.height),
            width: MAP.token,
            height: MAP.token,
            borderRadius: MAP.token,
            backgroundColor: OG_COLORS.tokenBg,
            border: `3px solid ${ROLE_COLOR[model.slotRoles[index] ?? 'MF']}`,
          }}
        />
      ))}
    </div>
  );
}

interface OgCardProps {
  model: TacticsCardModel;
  /** 국기 SVG의 data URI. 읽지 못했으면 `null` — 그 자리에 국가 코드가 남는다 (F09-R5와 같은 처리) */
  flagDataUri: string | null;
}

/** 전술 카드 (F14-R1) */
export function OgCard({ model, flagDataUri }: OgCardProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        padding: 48,
        backgroundColor: OG_COLORS.bg,
        color: OG_COLORS.text,
        fontFamily: 'RF Sans',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
        }}
      >
        <Wordmark size={30} />
        {/* satori는 자동 줄바꿈이 없다 — 배지가 둘이 될 수 있으므로 한 줄로 묶는다 */}
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={BADGE_STYLE}>{model.modeBadge}</div>
          {/* F17 — 교체하지 않은 카드에는 이 배지가 아예 없다. "변경 0명"은 정보가 아니다 */}
          {model.substitutionCount > 0 ? (
            <div style={BADGE_STYLE}>선발 변경 {model.substitutionCount}명</div>
          ) : null}
        </div>
      </div>

      {/* F14-R2·F16-R2 — 경기 식별자. 실명·FIFA IP 없이 국기와 국가명·라운드만 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 22 }}>
        {flagDataUri ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={flagDataUri} alt="" width={54} height={40} style={{ borderRadius: 4 }} />
        ) : (
          <div
            style={{
              display: 'flex',
              padding: '4px 10px',
              borderRadius: 4,
              border: `2px solid ${OG_COLORS.line}`,
              fontSize: 22,
              color: OG_COLORS.text2,
            }}
          >
            {model.opponentFlagCode.toUpperCase()}
          </div>
        )}
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>
          {model.opponentName}전 · {model.roundLabel}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 44, marginTop: 26 }}>
        <Minimap model={model} />

        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <div style={{ display: 'flex', fontSize: 76, fontWeight: 700 }}>
            {model.formationLabel}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
            {model.sliders.map((row) => (
              <div
                key={row.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  width: 620,
                  fontSize: 28,
                }}
              >
                <div style={{ display: 'flex', color: OG_COLORS.text2 }}>{row.label}</div>
                <div style={{ display: 'flex', fontWeight: 700 }}>{row.qualitative}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flex: 1 }} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* 숫자를 싣지 않는 대신 어디서 나오는지를 적는다 (모듈 상단 변경 노트) */}
        <div style={{ display: 'flex', fontSize: 26, color: OG_COLORS.text2 }}>
          승·무·패 확률은 링크를 열면 그 브라우저에서 계산됩니다
        </div>
        <div style={{ display: 'flex', fontSize: 20, color: OG_COLORS.text4 }}>
          비공식 팬 프로젝트 · 선수명은 전부 가공명
        </div>
      </div>
    </div>
  );
}

/**
 * 기본 브랜드 카드 (F14-R3·R5)
 *
 * 파싱 실패·루트 URL 양쪽이 이 카드를 씁니다. **외부 자산을 하나도 읽지 않습니다** —
 * 국기도 미니맵도 없습니다. 폴백이 폴백을 필요로 하면 폴백이 아니기 때문입니다.
 */
export function OgBrandCard() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        padding: 72,
        backgroundColor: OG_COLORS.bg,
        color: OG_COLORS.text,
        fontFamily: 'RF Sans',
      }}
    >
      <Wordmark size={44} />
      <div style={{ display: 'flex', fontSize: 76, fontWeight: 700, marginTop: 24 }}>
        같은 경기, 다른 전술
      </div>
      <div style={{ display: 'flex', fontSize: 30, color: OG_COLORS.text2, marginTop: 20 }}>
        브라우저 안에서 계산하는 전술 시뮬레이터
      </div>
      <div style={{ display: 'flex', fontSize: 20, color: OG_COLORS.text4, marginTop: 40 }}>
        비공식 팬 프로젝트 · 선수명은 전부 가공명
      </div>
    </div>
  );
}
