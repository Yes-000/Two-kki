# Two-kki (다음두끼)

먹은 것을 기록하면, 다음 두 끼니의 값과 메뉴가 다시 계산되는 웰니스 앱.

음식·영양성분표 사진과 식사·운동·체중 기록이 토대이고, 추천은 기록에서
매번 도출되는 파생값이다. 저녁 전용 앱이 아니며 모든 끼니가 추천 대상이다.
인바디 기록은 식단 계산과 부위별 운동 추천 양쪽에 반영된다.

## 현재 상태

- 기획: [docs/PLAN.md](docs/PLAN.md)
- 구조: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 외부 서비스 연결: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)
- 백엔드: [apps/api/README.md](apps/api/README.md)

구현된 것:

- 계산 엔진(`packages/domain`) — 다음 두 끼니 재계산, 기초대사량·하루 목표,
  체중 추세, 인바디 약한 부위, 한국 음식 영양 데이터셋, 영양성분표 환산
- Expo 앱(`apps/mobile`, 화면 문구 전부 한글) — 건강정보 동의, 온보딩,
  끼니 타임라인, 음식 검색·사진·영양성분표·직접 입력 기록, 다음 두 끼니
  재계산, 체중 추세, 인바디 결과지 사진 첨부·수동 입력, 운동 루틴,
  기록 내보내기(JSON)·전체 삭제, AsyncStorage 로컬 저장, 앱 아이콘
- 백엔드 스캐폴드(`apps/api`) — 계정·기록 동기화 API, 로컬 실행·테스트 가능

인증키·유료 계정이 있어야 완성되는 것은 가짜로 만들지 않고 연결 지점까지만
구현했다. 키를 넣는 방법은 [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) 참고:

- 식약처 식품영양성분DB 실제 값 (연동 완료, 공공데이터포털 무료 인증키를 넣으면 활성화. 키가 없으면 내장 추정치로 폴백)
- AI 음식 사진 분석 후보 (비전 모델 계정 + 백엔드 엔드포인트 필요)
- 인바디 결과지 OCR (OCR 계정 + 백엔드 엔드포인트 필요)
- 백엔드 실배포 (호스팅·도메인·HTTPS·PostgreSQL 필요, 아직 배포 안 함)
- 실제 기기(Expo Go) 카메라 검증

앱 아이콘 PNG는 GitHub 연동이 바이너리 푸시를 지원하지 않아 레포에 없고,
`python3 apps/mobile/tools/make-icon.py`로 로컬에서 생성한다(app.json은
생성될 경로를 참조한다).

## 실행과 테스트

```bash
npm test          # 도메인 테스트 (Node 24, 의존성 설치 없이 실행)
npm run test:api  # 백엔드 API 테스트
npm run start:mobile
```

- `energy.ts` — 기초대사량 추정(인바디 제지방량 있으면 Katch–McArdle),
  하루 목표 칼로리·단백질, 최소 하한 보호
- `next-two-meals.ts` — 기록할 때마다 다음 두 끼니 재계산. 끼니 하한
  (기본값 80%)·상한(130%), 간식 예약 흡수, 날짜를 넘는 이월 상한,
  단백질 보호, 운동 소모 50% 반영
- `weight-trend.ts` — 체중 7~14일 추세 게이트와 목표 보정폭 제한
- `pt.ts` — 인바디 부위별 근육량 기반 약한 부위·좌우 불균형, 보정 세트
  기준 무게 점진
- `foods.ts` — 자주 먹는 한국 음식 로컬 데이터셋과 검색(추정치 폴백),
  `mfds.ts` — 식약처 응답을 1회 제공량 기준으로 환산
- `nutrition-label.ts` — 영양성분표 기준량을 먹은 양으로 환산
