import { ProbabilityBar } from '@/components/prediction/ProbabilityBar';
import { PITCH_VIEWBOX } from '@/lib/tactics/geometry';
import type { TacticsCardModel } from '@/lib/share/card';
import type { PositionRole, Probabilities } from '@/types/data';

interface TacticsCardProps {
  model: TacticsCardModel;
  /**
   * `null`이면 재추론이 아직 끝나지 않은 상태 — 밴드 자리에 "곧 표시됩니다"가 들어간다.
   * 카드의 나머지는 URL만으로 결정되므로 그대로 그려진다 (빈 화면 금지).
   */
  probabilities: Probabilities | null;
}

/** 포지션 4색 (동결 팔레트) — 토큰과 같은 부호화라 카드가 피치와 같은 언어를 쓴다 */
const ROLE_FILL: Record<PositionRole, string> = {
  GK: 'var(--color-pos-gk)',
  DF: 'var(--color-pos-df)',
  MF: 'var(--color-pos-mf)',
  FW: 'var(--color-pos-fw)',
};

/**
 * 내 전술 카드 — 화면 표시본 (F16)
 *
 * 명세: [F16](../../../docs/planning/features/version1.0/F16_내_전술_카드.md)
 *
 * ## 훅이 없다
 *
 * `ProbabilityBar`와 같은 이유입니다 — 훅이 없으면 Server/Client 어디서 렌더해도 같은
 * HTML이 나옵니다. 이 카드는 S1·S2b의 공유 시트(Client)와 S3 랜딩(Server) 양쪽에
 * 그대로 들어갑니다.
 *
 * ## 미니맵을 `Pitch`로 재사용하지 않는 이유
 *
 * `Pitch`는 드래그·키보드·스냅 하이라이트를 위한 **조작 표면**이라 포인터 핸들러 8개를
 * 필수 프롭으로 요구하고, 토큰은 44px 히트 영역을 가진 `<button>`입니다. 카드에 그대로
 * 넣으면 "누를 수 있어 보이는데 아무 일도 없는" 요소가 11개 생깁니다. 카드에 필요한 것은
 * 좌표의 그림뿐이므로 원 11개만 그립니다 — 좌표계(`x`, `1-y`)와 포지션 4색은 그대로라
 * 피치와 같은 배치로 읽힙니다.
 *
 * ## 신규 시각 문법을 만들지 않는다 (F16 §8)
 *
 * 밴드는 `ProbabilityBar`(F07) 그대로, 색은 동결 팔레트 그대로, 슬라이더는 감독 용어
 * 라벨(ADR-002) 그대로입니다. 카드에만 있는 것은 **배치**뿐입니다.
 */
export function TacticsCard({ model, probabilities }: TacticsCardProps) {
  return (
    <article className="share-card" aria-label={`${model.opponentName}전 내 전술 카드`}>
      <header className="share-card__head">
        <p className="share-card__wordmark">
          <span className="text-text">RE:</span>
          <span className="text-accent">FORMATION</span>
        </p>
        {/* F16-R4 — 이 자리는 비지 않는다. 자유 전술이면 "자유 전술"이 들어온다 */}
        <span className="share-card__badge">{model.modeBadge}</span>
        {/* F17 — 교체가 없으면 배지도 없다. 기존 카드와 같은 모양이라야 비교 축이 흔들리지 않는다 */}
        {model.substitutionCount > 0 ? (
          <span className="share-card__badge">선발 변경 {model.substitutionCount}명</span>
        ) : null}
      </header>

      {/* F16-R2 — 경기 식별자는 항상 있다. "같은 멕시코전, 다른 전술"의 비교 축 */}
      <p className="share-card__match">
        <span className="flag" data-size="md">
          <span className="flag__code" aria-hidden="true">
            {model.opponentFlagCode.toUpperCase()}
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="flag__img"
            src={`/flags/${model.opponentFlagCode}.svg`}
            alt=""
            width={32}
            height={24}
          />
        </span>
        <span>
          {model.opponentName}전 · {model.roundLabel}
        </span>
      </p>

      <div className="share-card__body">
        <svg
          className="share-card__map"
          viewBox={`0 0 ${PITCH_VIEWBOX.width} ${PITCH_VIEWBOX.height}`}
          role="img"
          aria-label={`${model.formationLabel} 배치`}
        >
          <rect
            x={0.75}
            y={0.75}
            width={PITCH_VIEWBOX.width - 1.5}
            height={PITCH_VIEWBOX.height - 1.5}
            rx={3}
            fill="var(--color-pitch)"
            stroke="var(--color-pitch-line)"
            strokeOpacity={0.4}
            strokeWidth={1}
          />
          <line
            x1={0.75}
            y1={PITCH_VIEWBOX.height / 2}
            x2={PITCH_VIEWBOX.width - 0.75}
            y2={PITCH_VIEWBOX.height / 2}
            stroke="var(--color-pitch-line)"
            strokeOpacity={0.4}
            strokeWidth={1}
          />
          {model.positions.map((position, index) => (
            <circle
              // 슬롯 번호가 곧 키다 — 배열 순서가 슬롯을 의미한다 (tacticsStore 주석)
              key={index}
              cx={position.x * PITCH_VIEWBOX.width}
              // y=0이 자기 진영이므로 화면 위쪽(상대 진영)으로 뒤집는다 — Pitch와 같은 매핑
              cy={(1 - position.y) * PITCH_VIEWBOX.height}
              r={5.5}
              fill="var(--color-token-bg)"
              stroke={ROLE_FILL[model.slotRoles[index] ?? 'MF']}
              strokeWidth={2}
            />
          ))}
        </svg>

        <div className="share-card__tactics">
          <p className="share-card__formation">{model.formationLabel}</p>
          <dl className="share-card__sliders">
            {model.sliders.map((row) => (
              <div key={row.key}>
                <dt>{row.label}</dt>
                <dd>{row.qualitative}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <ProbabilityBar probabilities={probabilities} />

      {/* 워터마크는 자체 브랜드만 (P7) · 가공명 고지는 카드 단독으로 유통돼도 남아야 한다 */}
      <p className="share-card__foot">비공식 팬 프로젝트 · 선수명은 전부 가공명</p>
    </article>
  );
}
