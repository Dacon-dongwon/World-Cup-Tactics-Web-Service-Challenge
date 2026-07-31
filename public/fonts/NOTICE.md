# 폰트 고지 — `public/fonts/`

## 수록 파일

| 파일 | 내용 |
|---|---|
| `RFSans-400.subset.woff2` | 본문·라벨 (Regular) |
| `RFSans-600.subset.woff2` | 섹션 라벨 (SemiBold) |
| `RFSans-700.subset.woff2` | 확률 수치·제목 (Bold) |
| `RFSans-og-400.otf` | **OG 이미지 전용** 라벨 (Regular) |
| `RFSans-og-700.otf` | **OG 이미지 전용** 수치·제목 (Bold) |
| `OFL.txt` | SIL Open Font License 1.1 원문 사본 |

## 출처와 파생 관계

원본은 **Pretendard** (Copyright © Kil Hyung-jin, <https://github.com/orioncactus/pretendard>)
이며 **SIL Open Font License 1.1**로 배포됩니다. 위 5개 파일은 전부 그 원본을
서브셋한 **파생본**입니다 — `woff2` 3종은 KS X 1001 완성형 한글 2,350자 + Latin + 기호,
`otf` 2종은 OG 카드가 실제로 찍는 182자입니다.

생성 절차는 두 스크립트에 전부 들어 있고, 같은 명령으로 재현됩니다.

```bash
python dev/fonts/subset_pretendard.py
python dev/fonts/subset_og.py
```

### OG용 파일만 `otf`인 이유

OG 이미지는 Next.js의 `next/og`(satori + resvg)가 서버에서 그리는데, **satori는 WOFF2를
읽지 못합니다**(지원 형식은 TTF·OTF·WOFF). 화면용 `woff2`를 그대로 넘기면 파싱이 실패해
모든 카드가 기본 브랜드 카드로 떨어집니다. 그렇다고 2,350자 서브셋을 OTF로 풀면 400KB를
넘어 서버 함수가 요청마다 읽기에 과하므로, **OG 카드가 실제로 쓰는 글자만** 따로 뽑습니다.

문자 목록(`OG_STRINGS`)은 화면 문구를 **문장 통째로** 적습니다 — 글자를 손으로 추리면
빠뜨린 한 글자가 이미지에서 두부(□)로 나가고, 실물 PNG를 열어 보기 전에는 발견되지
않기 때문입니다. **카드 문구를 고치면 `dev/fonts/subset_og.py`도 함께 고쳐야 합니다.**

## 왜 이름이 "RF Sans"인가

공식 [OFL FAQ 2.6](https://openfontlicense.org/ofl-faq/)은 **웹폰트 서브셋을 수정본
(Modified Version)으로 규정**하고, OFL 1.1 §3에 따라 수정본은 **예약 폰트 이름(RFN)인
"Pretendard"를 사용할 수 없습니다.** FAQ 2.7~2.8의 예외("기능적 동등성")는 *동일한 전체
문자 인벤토리 유지*를 요구하므로, 글리프를 덜어낸 이 서브셋은 예외에 해당하지 않습니다.

따라서 name 테이블의 패밀리명·풀네임·PostScript명과 파일명에서 RFN을 제거하고
`RF Sans`로 바꿨습니다. **글자 아웃라인은 원본과 동일**하므로 제출한 기획서 PDF와
배포 화면의 글자 모양은 어긋나지 않습니다.

OFL §1이 요구하는 **저작권 표기(nameID 0)와 라이선스 표기(nameID 13·14)는 폰트 파일
내부에 그대로 보존**되어 있습니다. 확인:

```bash
python -c "from fontTools.ttLib import TTFont; f=TTFont('public/fonts/RFSans-400.subset.woff2'); print(f['name'].getDebugName(0)); print(f['name'].getDebugName(13))"
```

## 재배포 조건 (OFL 1.1 요약 — 원문이 우선)

- 이 폰트는 단독 판매할 수 없으며, 본 저작권·라이선스 고지와 함께 배포되어야 합니다.
- 파생본에도 동일한 OFL 1.1이 적용됩니다.
- 예약 폰트 이름("Pretendard")을 파생본에 사용할 수 없습니다 — 위 조치의 근거.
