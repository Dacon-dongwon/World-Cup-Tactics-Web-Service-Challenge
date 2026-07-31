'use client';

import { useState } from 'react';
import { benchOf } from '@/lib/share/lineup';
import { POSITION_LABEL, ROLE_LABEL } from '@/lib/tactics/geometry';
import { MAX_SUBSTITUTIONS } from '@/lib/tactics/history';
import type { Player, PositionRole, PositionSlot } from '@/types/data';

/** 포지션 4색 (동결 팔레트) — 피치 토큰·카드와 같은 부호화 */
const ROLE_COLOR: Record<PositionRole, string> = {
  GK: 'var(--color-pos-gk)',
  DF: 'var(--color-pos-df)',
  MF: 'var(--color-pos-mf)',
  FW: 'var(--color-pos-fw)',
};

interface BenchPanelProps {
  /** 슬롯 순서 11명 */
  lineup: readonly Player[];
  slots: readonly PositionSlot[];
  /** 교체되어 나간 선수 id — 다시 투입할 수 없다 (F19) */
  outgoing: readonly string[];
  onSubstitute: (slotIndex: number, playerId: string) => void;
}

/**
 * 선수 교체 (F17) + 교체 규칙 (F19)
 *
 * 명세: [F17](../../../docs/planning/features/version1.0/F17_선수_교체.md) ·
 * [F19](../../../docs/planning/features/version1.0/F19_전술_변경_이력.md) ·
 * 근거: [P22·P23](../../../docs/research/RESEARCH-LOG.md)
 *
 * ## 왜 피치를 건드리지 않는가
 *
 * 토큰 탭은 F03의 클릭-클릭 이동에서 **"선수 선택"** 으로 이미 쓰이고 있습니다. 교체를
 * 거기에 얹으면 같은 입력이 상황에 따라 이동이 되기도 교체가 되기도 하는 **모드**가 생깁니다.
 * NN/g가 모드를 정당화하는 조건은 "옵션은 많은데 입력 수단이 부족할 때"인데, 우리는 패널을
 * 둘 자리가 있으므로 그 전제가 성립하지 않습니다. 교체는 이 패널 안에서 시작하고 끝납니다.
 *
 * ## 드래그를 만들지 않는다
 *
 * WCAG 2.2 Understanding 2.5.7이 드래그 대안의 표준 예시로 드는 것이 정확히 이 방식입니다
 * — "항목을 선택한 뒤 대상을 지정". 드래그 경로를 아예 만들지 않으므로 **대안을 따로 만들
 * 의무가 발생하지 않습니다.** F02가 피치에서 드래그를 쓰고 F03을 함께 둬야 했던 것과 다릅니다.
 *
 * ## 막힌 버튼에 `disabled`를 쓰지 않는 이유 (F19)
 *
 * 네이티브 `disabled`는 **포커스를 받지 못합니다.** 키보드·스크린리더 사용자는 그 버튼에
 * 닿을 수 없고, 그러면 "왜 못 누르는가"를 들을 방법이 없어집니다 — 규칙이 있다는 사실 자체가
 * 전달되지 않습니다. `aria-disabled`는 **포커스는 남기고 조작만 무효화**하므로 이유를 읽어 줄
 * 수 있습니다(WAI-ARIA APG의 권고). 눈으로 보는 쪽에는 흐린 표시와 "교체 아웃" 표지가,
 * 누른 사람에게는 문장이 갑니다.
 */
export function BenchPanel({ lineup, slots, outgoing, onSubstitute }: BenchPanelProps) {
  /** 투입할 선수. `null`이면 1단계(누구를 넣을지 고르는 중) */
  const [pendingIn, setPendingIn] = useState<string | null>(null);
  /** 스크린리더에 결과를 알리는 문장 — 교체는 화면 여러 곳을 한꺼번에 바꾼다 */
  const [announcement, setAnnouncement] = useState('');
  /** 규칙에 막혔을 때의 사유 — 이쪽은 **눈에도 보인다** */
  const [blockNotice, setBlockNotice] = useState('');

  const bench = benchOf(lineup);
  const used = outgoing.length;
  const remaining = Math.max(0, MAX_SUBSTITUTIONS - used);
  const exhausted = remaining === 0;
  const incoming = bench.find((player) => player.id === pendingIn) ?? null;

  const handleIn = (player: Player) => {
    // 나간 선수는 목록에서 지우지 않는다 — 사라지면 "왜 없지"가 되고, 이유가 붙어 남아 있으면
    // 규칙을 배우게 된다
    if (outgoing.includes(player.id)) {
      setPendingIn(null);
      setBlockNotice(
        `${player.displayName} 선수는 이미 교체되어 나갔습니다. 다시 투입할 수 없습니다.`,
      );
      return;
    }
    if (exhausted) {
      setPendingIn(null);
      setBlockNotice(
        `교체 ${MAX_SUBSTITUTIONS}명을 모두 썼습니다. 되돌리기나 초기화로 다시 고를 수 있습니다.`,
      );
      return;
    }
    setBlockNotice('');
    setPendingIn(player.id === pendingIn ? null : player.id);
  };

  const handleOut = (slotIndex: number) => {
    if (!incoming) return;
    const outgoingPlayer = lineup[slotIndex];
    onSubstitute(slotIndex, incoming.id);
    setPendingIn(null);
    setBlockNotice('');
    setAnnouncement(
      `${outgoingPlayer?.displayName ?? '선수'} 대신 ${incoming.displayName}이(가) ` +
        `${slots[slotIndex]?.code ?? ''} 자리에 들어갔습니다.`,
    );
  };

  return (
    <section aria-labelledby="bench-heading" className="min-w-0">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="bench-heading" className="text-[15px] font-semibold">
          선수 교체
        </h2>
        {/* 남은 횟수는 조작 전에 보여야 의미가 있다 — 다 쓰고 나서 알리면 이미 늦다 */}
        <p className="text-[13px] text-text-3">
          남은 교체 <b className="text-text-2">{remaining}</b>명 / {MAX_SUBSTITUTIONS}명
        </p>
      </div>
      <p className="mb-3 text-[13px] text-text-3">
        {exhausted
          ? '교체를 모두 썼습니다. 아래 전술 로그에서 되돌리거나 초기화하세요.'
          : incoming
            ? `${incoming.displayName}을(를) 넣습니다. 뺄 선수를 고르세요.`
            : '넣을 선수를 먼저 고르세요.'}
      </p>

      {/* 1단계 — 벤치. 2단계에서도 계속 보인다(선택을 바꿀 수 있어야 한다) */}
      <ul className="flex flex-wrap gap-2">
        {bench.map((player) => {
          const selected = player.id === pendingIn;
          const isOut = outgoing.includes(player.id);
          const blocked = isOut || exhausted;
          const reason = isOut ? '이미 교체되어 나감, 투입 불가' : '교체 횟수 소진, 투입 불가';
          return (
            <li key={player.id}>
              <button
                type="button"
                aria-pressed={selected}
                // 네이티브 `disabled`가 아니다 — 포커스를 남겨야 이유를 읽어 줄 수 있다
                aria-disabled={blocked}
                // 이름을 콘텐츠 계산에 맡기지 않는다 — 색 점(aria-hidden)과 약어가 섞여
                // 읽는 순서가 흔들린다. 피치 토큰이 `aria-label`을 쓰는 것과 같은 규약
                aria-label={
                  blocked
                    ? `${player.displayName} ${ROLE_LABEL[player.position]}, ${reason}`
                    : `${player.displayName} ${ROLE_LABEL[player.position]}, 투입할 선수로 선택`
                }
                onClick={() => handleIn(player)}
                className="flex min-h-11 items-center gap-2 rounded-md border px-3 text-[13px]"
                /*
                  Tailwind v4의 `border`는 색을 `currentColor`로 둡니다 — 다크 테마에서
                  흰 테두리가 되어 동결 팔레트를 벗어납니다. 색은 토큰으로 명시합니다.
                */
                style={{
                  borderColor: selected ? ROLE_COLOR[player.position] : 'var(--color-line)',
                  borderWidth: selected ? 2 : 1,
                  backgroundColor: 'var(--color-surface)',
                  // 막힌 항목은 흐리게. 대비를 잃는 대신 **글자로 된 표지**를 함께 답니다
                  opacity: blocked ? 0.55 : 1,
                  cursor: blocked ? 'not-allowed' : undefined,
                }}
              >
                {/* 포지션은 색 단독으로 전달되지 않는다 — 약어를 함께 적는다 (DESIGN.md §1.4) */}
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: ROLE_COLOR[player.position] }}
                />
                {/* 이름 계산은 `aria-label`이 맡으므로 여기 텍스트는 눈으로 읽는 몫만 한다 */}
                <span>{player.displayName}</span>
                <span className="text-text-3">{player.position}</span>
                {/* 이유가 화면에도 남는다 — 흐린 것만으로는 "왜"가 전달되지 않는다 */}
                {isOut ? (
                  <span aria-hidden="true" className="text-[11px] text-text-3">
                    교체 아웃
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      {/* 규칙에 막힌 조작의 사유 — 눈과 스크린리더 양쪽에 같은 문장이 간다 */}
      {blockNotice ? (
        <p role="status" className="mt-3 text-[13px] text-warn">
          {blockNotice}
        </p>
      ) : null}

      {/* 2단계 — 뺄 선발. 넣을 선수를 고르기 전에는 존재하지 않는다 */}
      {incoming ? (
        <div className="mt-4">
          <h3 className="mb-2 text-[13px] font-semibold">뺄 선수</h3>
          <ul className="flex flex-wrap gap-2">
            {lineup.map((player, slotIndex) => {
              const slot = slots[slotIndex];
              return (
                <li key={player.id}>
                  <button
                    type="button"
                    onClick={() => handleOut(slotIndex)}
                    aria-label={
                      `${player.displayName} 빼고 ${incoming.displayName} 투입` +
                      `${slot ? ` — ${POSITION_LABEL[slot.code]} 자리` : ''}`
                    }
                    className="flex min-h-11 items-center gap-2 rounded-md border px-3 text-[13px]"
                    style={{
                      borderColor: 'var(--color-line)',
                      backgroundColor: 'var(--color-surface)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: ROLE_COLOR[player.position] }}
                    />
                    <span>{player.displayName}</span>
                    <span className="text-text-3">{slot?.code}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => setPendingIn(null)}
            className="mt-2 min-h-11 text-[13px] text-text-3 underline"
          >
            교체 취소
          </button>
        </div>
      ) : null}

      {/*
        두 고지문을 접는 이유 (F21)

        375×667 실측에서 이 패널은 488px이었고 그중 **137px이 이 두 단락**이었습니다. 둘 다
        한 번 읽으면 끝나는 규칙 설명인데, 매번 조작하는 벤치 목록과 같은 무게로 상시 노출돼
        있었습니다.

        **모달이 아니라 `<details>`인 이유**: 모달은 JS가 죽으면 열리지 않습니다. 고지문은
        "무엇을 구현하지 않았는지"를 밝히는 글이라 JS 상태와 무관하게 읽을 수 있어야 합니다
        (F08-R5). `<details>`는 브라우저 기본 동작이라 JS 없이 열립니다.

        접되 **조용히 빼지는 않습니다** — `<summary>`가 화면에 남아 여기에 무엇이 있는지
        말합니다 (F17-R8·F19-R9가 세운 규약).
      */}
      <details className="mt-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-semibold text-text-2">
          예측 반영 범위와 교체 규칙
        </summary>

        {/*
          한계 고지 (F11의 방식)

          능력치 4종이 다 보이는데 확률에 닿는 것은 둘뿐이라는 사실을 화면이 스스로 말합니다.
          말하지 않으면 "체력이 높은 선수를 넣었는데 왜 안 변하지"가 버그로 읽힙니다.
        */}
        <p className="text-[12px] leading-relaxed text-text-3">
          예측에 반영되는 능력치는 <b>공격·수비</b> 두 가지입니다. 체력·속도는 선수를 고르는 데
          참고하시라고 표시하지만, 이 둘을 확률로 옮길 근거를 아직 갖고 있지 않아 계산에는 쓰지
          않습니다.
        </p>

        {/*
          규칙 고지 (F19)

          무엇을 구현했고 **무엇을 구현하지 않았는지**를 같은 자리에서 밝힙니다. "5명"만 적고
          "3회 기회"를 조용히 빼면, 규칙을 아는 사람에게는 빠뜨린 것으로 보입니다.
        */}
        <p className="mt-2 text-[12px] leading-relaxed text-text-3">
          경기 규칙에 따라 <b>교체는 {MAX_SUBSTITUTIONS}명까지</b>이고, 한 번 교체되어 나간
          선수는 다시 들어올 수 없습니다(IFAB 경기규칙 제3조). 실제 규칙의
          &ldquo;3회 교체 기회&rdquo;는 경기 정지 횟수를 세는 규정이라, 경기 시계가 없는 이
          화면에서는 다루지 않습니다.
        </p>
      </details>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
