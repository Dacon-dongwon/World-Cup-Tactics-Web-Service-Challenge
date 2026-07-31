'use client';

import { useState } from 'react';
import { benchOf } from '@/lib/share/lineup';
import { POSITION_LABEL, ROLE_LABEL } from '@/lib/tactics/geometry';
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
  onSubstitute: (slotIndex: number, playerId: string) => void;
}

/**
 * 선수 교체 (F17)
 *
 * 명세: [F17](../../../docs/planning/features/version1.0/F17_선수_교체.md) ·
 * 근거: [P22](../../../docs/research/RESEARCH-LOG.md)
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
 */
export function BenchPanel({ lineup, slots, onSubstitute }: BenchPanelProps) {
  /** 투입할 선수. `null`이면 1단계(누구를 넣을지 고르는 중) */
  const [pendingIn, setPendingIn] = useState<string | null>(null);
  /** 스크린리더에 결과를 알리는 문장 — 교체는 화면 여러 곳을 한꺼번에 바꾼다 */
  const [announcement, setAnnouncement] = useState('');

  const bench = benchOf(lineup);
  const incoming = bench.find((player) => player.id === pendingIn) ?? null;

  const handleOut = (slotIndex: number) => {
    if (!incoming) return;
    const outgoing = lineup[slotIndex];
    onSubstitute(slotIndex, incoming.id);
    setPendingIn(null);
    setAnnouncement(
      `${outgoing?.displayName ?? '선수'} 대신 ${incoming.displayName}이(가) ` +
        `${slots[slotIndex]?.code ?? ''} 자리에 들어갔습니다.`,
    );
  };

  return (
    <section aria-labelledby="bench-heading" className="min-w-0">
      <h2 id="bench-heading" className="mb-1 text-[15px] font-semibold">
        선수 교체
      </h2>
      <p className="mb-3 text-[13px] text-text-3">
        {incoming
          ? `${incoming.displayName}을(를) 넣습니다. 뺄 선수를 고르세요.`
          : '넣을 선수를 먼저 고르세요.'}
      </p>

      {/* 1단계 — 벤치. 2단계에서도 계속 보인다(선택을 바꿀 수 있어야 한다) */}
      <ul className="flex flex-wrap gap-2">
        {bench.map((player) => {
          const selected = player.id === pendingIn;
          return (
            <li key={player.id}>
              <button
                type="button"
                aria-pressed={selected}
                // 이름을 콘텐츠 계산에 맡기지 않는다 — 색 점(aria-hidden)과 약어가 섞여
                // 읽는 순서가 흔들린다. 피치 토큰이 `aria-label`을 쓰는 것과 같은 규약
                aria-label={`${player.displayName} ${ROLE_LABEL[player.position]}, 투입할 선수로 선택`}
                onClick={() => setPendingIn(selected ? null : player.id)}
                className="flex min-h-11 items-center gap-2 rounded-md border px-3 text-[13px]"
                /*
                  Tailwind v4의 `border`는 색을 `currentColor`로 둡니다 — 다크 테마에서
                  흰 테두리가 되어 동결 팔레트를 벗어납니다. 색은 토큰으로 명시합니다.
                */
                style={{
                  borderColor: selected ? ROLE_COLOR[player.position] : 'var(--color-line)',
                  borderWidth: selected ? 2 : 1,
                  backgroundColor: 'var(--color-surface)',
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
              </button>
            </li>
          );
        })}
      </ul>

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
        한계 고지 (F11의 방식)

        능력치 4종이 다 보이는데 확률에 닿는 것은 둘뿐이라는 사실을 화면이 스스로 말합니다.
        말하지 않으면 "체력이 높은 선수를 넣었는데 왜 안 변하지"가 버그로 읽힙니다.
      */}
      <p className="mt-4 text-[12px] leading-relaxed text-text-3">
        예측에 반영되는 능력치는 <b>공격·수비</b> 두 가지입니다. 체력·속도는 선수를 고르는 데
        참고하시라고 표시하지만, 이 둘을 확률로 옮길 근거를 아직 갖고 있지 않아 계산에는 쓰지
        않습니다.
      </p>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
