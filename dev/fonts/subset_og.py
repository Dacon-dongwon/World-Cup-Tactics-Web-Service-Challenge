"""OG 이미지 전용 초소형 서브셋 생성기 (F14)

왜 화면용 woff2를 못 쓰는가
    OG 이미지는 Next.js의 ``next/og``(satori + resvg)가 서버에서 그립니다. satori가
    읽을 수 있는 폰트는 **TTF·OTF·WOFF뿐이고 WOFF2는 지원하지 않습니다.**
    ``public/fonts/RFSans-*.subset.woff2``(화면용)를 그대로 넘기면 파싱에 실패해
    F14-R4(렌더 실패 폴백) 경로로 떨어집니다 — 즉 카드가 항상 기본 브랜드 카드가 됩니다.

왜 KS X 1001 전체가 아닌가
    화면용 서브셋은 2,350자라 OTF로 풀면 400KB를 넘습니다. OG 카드가 쓰는 글자는
    ``OG_TEXT``에 적힌 것이 전부이고(경기명·지시 라벨·질적 라벨·고정 문구), 그 집합은
    100자 안팎입니다. 서버 함수가 요청마다 읽는 파일이므로 작을수록 좋습니다.

    **문자열을 바꾸면 이 파일도 함께 고쳐야 합니다.** 빠진 글자는 tofu(□)로 나옵니다.
    OG 카드에 들어가는 문자열은 전부 ``src/app/**/opengraph-image.tsx``와
    ``src/lib/share/card.ts``에 있습니다.

라이선스
    원본은 Pretendard(SIL OFL 1.1). 서브셋은 수정본이므로 RFN('Pretendard')을 쓰지 않고
    ``RF Sans``로 이름을 바꿉니다 — 근거와 절차는 subset_pretendard.py 모듈 docstring과
    public/fonts/NOTICE.md에 있습니다. 산출물은 PNG가 아니라 **폰트 파일**이므로
    저장소 동봉 조건(OFL.txt)이 그대로 적용됩니다.

실행
    python dev/fonts/subset_og.py
"""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

SOURCE_DIRS = [
    Path("C:/Windows/Fonts"),
    Path.home() / "AppData/Local/Microsoft/Windows/Fonts",
]

# OG 카드는 굵기 두 단만 씁니다 — 라벨(400)과 수치·제목(700).
WEIGHTS = {"Regular": 400, "Bold": 700}

OUT_DIR = Path(__file__).resolve().parents[2] / "public" / "fonts"

SUBSET_FAMILY = "RF Sans"

# OG 카드에 실제로 찍히는 문자열 — **문장을 통째로** 적습니다.
#
# 글자를 손으로 추려 적으면 한 글자를 빠뜨렸을 때 그 자리만 두부(□)가 되고, 그것은
# 실물 카드를 눈으로 보기 전에는 발견되지 않습니다. 원문을 그대로 두면 빠질 수가 없고,
# 문구를 고칠 때 여기도 같이 고쳐야 한다는 것이 눈에 보입니다.
OG_STRINGS = [
    # players.json teams[].nameKo — 카드의 상대 표기
    "대한민국", "체코", "멕시코", "남아프리카공화국",
    # card.ts — 경기 식별 줄 · 모드 배지
    "전", "조별리그 1차전", "조별리그 2차전", "조별리그 3차전", "자유 전술", "개입",
    # og-card.tsx — 선발 변경 배지 (F17). "발"·"변"은 다른 문구에 없던 글자다
    "선발 변경", "명",
    # preview.ts SLIDER_LABEL · qualitativeLabel
    "라인 높이", "압박 강도", "공격 폭", "템포",
    "매우 낮음", "낮음", "보통", "높음", "매우 높음",
    # og-card.tsx 고정 문구
    "승·무·패 확률은 링크를 열면 그 브라우저에서 계산됩니다",
    "비공식 팬 프로젝트 · 선수명은 전부 가공명",
    "같은 경기, 다른 전술",
    "브라우저 안에서 계산하는 전술 시뮬레이터",
]

OG_TEXT = "".join(
    [
        "".join(chr(c) for c in range(0x0020, 0x007F)),  # ASCII — 워드마크·수치·국가 코드
        "·—′",  # 구분점·대시·분(分) 기호
        *OG_STRINGS,
    ]
)


def find_source(weight_name: str) -> Path:
    filename = f"Pretendard-{weight_name}.otf"
    for directory in SOURCE_DIRS:
        candidate = directory / filename
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        f"{filename}을 찾지 못했습니다. Pretendard(SIL OFL 1.1)를 설치한 뒤 재실행하세요: "
        "https://github.com/orioncactus/pretendard"
    )


def rename_family(font: TTFont, weight_name: str) -> None:
    """nameID 0(저작권)·13·14(라이선스)는 보존하고 패밀리명만 RFN 밖으로 옮긴다."""
    full_name = f"{SUBSET_FAMILY} {weight_name}"
    replacements = {
        1: SUBSET_FAMILY,
        2: weight_name,
        3: f"{full_name} OG subset of Pretendard (SIL OFL 1.1)",
        4: full_name,
        6: f"{SUBSET_FAMILY.replace(' ', '')}-OG-{weight_name}",
        16: SUBSET_FAMILY,
        17: weight_name,
    }
    name_table = font["name"]
    for record in list(name_table.names):
        value = replacements.get(record.nameID)
        if value is not None:
            name_table.setName(
                value, record.nameID, record.platformID, record.platEncID, record.langID
            )


def build(weight_name: str, weight_value: int, text: str) -> None:
    src = find_source(weight_name)
    out = OUT_DIR / f"RFSans-og-{weight_value}.otf"

    font = TTFont(str(src))
    options = subset.Options()
    # flavor를 비워 두면 원본과 같은 sfnt(OTF/CFF)로 나옵니다 — satori가 읽는 형식입니다.
    options.flavor = None
    options.desubroutinize = True
    # OG는 정적 텍스트라 합자·문맥 대체가 필요 없습니다. 커닝만 남깁니다.
    options.layout_features = ["kern"]
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ["DSIG"]

    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    rename_family(font, weight_name)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    font.save(str(out))
    font.close()

    size_kb = out.stat().st_size / 1024
    print(f"  {out.name:<28} {size_kb:7.1f} KB  <- {src.name}")


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(f"OG 서브셋 문자 수: {len(set(OG_TEXT)):,}자")
    for name, value in WEIGHTS.items():
        build(name, value, OG_TEXT)
    print(f"\n패밀리명: '{SUBSET_FAMILY}' (RFN 'Pretendard' 회피 — OFL FAQ 2.6)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
