'use client';

import { useEffect, useMemo } from 'react';

import { TacticsCard } from '@/components/share/TacticsCard';
import { buildCardModel } from '@/lib/share/card';
import { defaults, getFormation } from '@/lib/data';
import { usePredictionEngine } from '@/hooks/usePredictionEngine';
import { adjust } from '@/lib/tactics/adjust';
import { adjustConstants, getMatchContext } from '@/lib/tactics/constants';
import { defaultLineup, resolveLineup, squadAbilities } from '@/lib/share/lineup';
import type { ShareState } from '@/lib/share/state';
import { usePredictionStore } from '@/store/predictionStore';

interface ShareLandingProps {
  state: ShareState;
  /** 값을 잘라서 살린 흔적 — 있으면 화면이 스스로 밝힌다 (F13-R5) */
  repaired: boolean;
}

/**
 * S3 공유 수신 랜딩 — 복원 + 재추론 (F13-R2)
 *
 * 명세: [F13](../../../docs/planning/features/version1.0/F13_전술상태_URL_인코딩.md) ·
 * [화면흐름 S3](../../../docs/planning/ui/version1.0/화면흐름_v1_0.md)
 *
 * ## 서버가 아니라 수신자 브라우저가 계산한다
 *
 * URL에 실린 것은 **계산 결과가 아니라 전술 상태**입니다(P8). 그래서 이 화면은 받은 전술로
 * 조정 계층을 한 번 돌려 예측 컨텍스트를 만들고, S1·S2b와 **같은 엔진**(`usePredictionEngine`)
 * 이 그것을 받아 추론합니다. 공유 경로에 서버가 없다는 ADR-001이 코드에서도 그대로입니다 —
 * 이 파일에는 fetch가 없습니다(F13 수용 기준: 외부 API 호출 0건).
 *
 * ## 사전 계산값을 잠깐 보여 주지 않는 이유
 *
 * 예측 스토어의 초기값은 `defaults.precomputed`(기본 상대·기본 전술 기준)입니다. 다른 화면
 * 에서는 그것이 곧 화면의 상태라 "직전 값 유지"(F05-R2)가 맞지만, 여기서는 **받은 전술의
 * 값이 아닙니다.** 남의 전술 카드 위에 내 기본값을 얹는 셈이라, 첫 결과가 도착하기 전까지는
 * 밴드 자리를 "곧 표시됩니다"로 둡니다. 카드의 나머지(배치·포메이션·지시)는 URL만으로
 * 결정되므로 첫 페인트부터 전부 보입니다 — 빈 화면이 되지 않습니다.
 */
export function ShareLanding({ state, repaired }: ShareLandingProps) {
  const setContext = usePredictionStore((store) => store.setContext);
  const p = usePredictionStore((store) => store.p);
  const appliedGeneration = usePredictionStore((store) => store.appliedGeneration);

  usePredictionEngine();

  const matchId = state.opponentMatchId ?? defaults.opponentMatchId;

  useEffect(() => {
    const slots = getFormation(state.formationId).slots;
    // F17 — 링크가 지정한 선발로 재현한다. v1 링크는 기본 배정이 된다.
    // 여기서 `assignSquad`를 다시 돌리면 보낸 사람과 받은 사람의 확률이 갈라진다
    const squad = resolveLineup(state.lineup, slots);
    const context = getMatchContext(matchId);
    const result = adjust(
      {
        eloDiff: context.features.elo_diff,
        lambda0: context.lambda0,
        sliders: state.sliders,
        positions: state.positions,
        slotRoles: slots.map((slot) => slot.role),
        playerRoles: squad.map((player) => player.position),
        presetSlots: slots,
        squadProfiles: squadAbilities(squad),
        baselineSquadProfiles: squadAbilities(defaultLineup(slots)),
      },
      adjustConstants,
    );
    setContext({
      matchId,
      effectiveEloDiff: result.effectiveEloDiff,
      lambda: result.lambda,
      lambda0: context.lambda0,
      generation: 1,
    });
  }, [state, matchId, setContext]);

  const model = useMemo(() => buildCardModel(state), [state]);

  return (
    <>
      {repaired ? (
        <p className="link-notice" role="status">
          링크의 일부 값이 범위를 벗어나 있어 경계값으로 맞춰 복원했습니다.
        </p>
      ) : null}

      <TacticsCard model={model} probabilities={appliedGeneration > 0 ? p : null} />

      <p className="mt-4 text-[13px] text-text-3">
        이 확률은 지금 이 브라우저에서 다시 계산한 값입니다 — 링크에는 전술만 담겨 있고,
        서버에 저장된 것은 없습니다.
      </p>
    </>
  );
}
