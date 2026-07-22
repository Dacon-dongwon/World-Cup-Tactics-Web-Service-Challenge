# analysis — 분석 노트북

| 노트북 | 목적 | 산출물 |
|---|---|---|
| [eda_worldcup.ipynb](eda_worldcup.ipynb) | 설계 근거 EDA — 모델 4가지 가정(포아송·저스코어 보정·무승부 처리·개최국 효과)을 역대 월드컵 데이터로 실증 | 기획서용 그림 4장 → `docs/planning/assets/eda-fig1~4-*.png` |

구현 단계의 본 학습 노트북(피처 엔지니어링 → GBDT/로지스틱 → ONNX → SHAP)은 이 EDA의 후속으로 추가된다.

---

## 데이터 재수집 방법 (원본은 커밋하지 않음)

사용 데이터: **Fjelstul World Cup Database** — © 2022 Joshua C. Fjelstul, Ph.D., **CC BY-SA 4.0**
남자 월드컵 1930–2022 · 여자 1991–2019, CSV 27개 테이블 (~12MB).

원본 CSV는 `data/` 아래에 두며 **`.gitignore`로 저장소에서 제외**한다. 재수집:

**방법 1 — GitHub (권장, 로그인·키 불필요)**

```bash
git clone --depth 1 https://github.com/jfjelstul/worldcup
```

클론 후 `worldcup/data-csv/*.csv` → 이 레포의 `data/github/`로 복사.

**방법 2 — Kaggle (kagglehub)**

```python
import kagglehub

# 최신 버전 다운로드
path = kagglehub.dataset_download("joshfjelstul/world-cup-database")
print("Path to dataset files:", path)
```

다운로드 경로의 CSV들을 `data/kaggle/`로 복사.
(미러: https://www.kaggle.com/datasets/joshfjelstul/world-cup-database)

> 참고: GitHub본과 Kaggle본은 내용은 같으나 파일 바이트 단위로는 동일하지 않다(포맷 차이).
> 노트북은 **`data/github/`를 정본**으로 읽는다.

---

## 라이선스 분리 고지 [P10]

- 이 데이터셋의 라이선스는 **CC BY-SA 4.0**이다: 저작자 표시 의무 + 이를 활용한 **파생 데이터셋은 동일 라이선스로 재배포**해야 한다(SA 조항).
- 그래서 원본·파생 데이터 파일은 저장소에 포함하지 않고, **노트북과 파생 그림만 커밋**한다.
  이 저장소의 코드·문서 라이선스와 데이터 라이선스는 별개로 관리한다.
- 모든 파생 그림에는 출처 라벨을 부착한다:
  `데이터: Fjelstul World Cup Database (CC BY-SA 4.0) · 남자 월드컵 1930–2022 · 실제 역사 데이터`

## 실행 방법

```bash
jupyter nbconvert --to notebook --execute --inplace analysis/eda_worldcup.ipynb
```

그림은 `docs/planning/assets/`에 저장된다. 실행 전 `data/github/`에 CSV가 있어야 한다.
