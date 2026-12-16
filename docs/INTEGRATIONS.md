# 외부 서비스 연결 가이드

다음두끼는 인증키·유료 계정이 필요한 기능을 가짜로 만들지 않는다.
키가 없으면 내장 데이터와 수동 확정으로 동작하고, 아래 설정만 하면
실제 서비스로 교체된다. 연결 지점은 `apps/mobile/src/services.ts`다.

## 1. 식약처 식품영양성분DB (음식 검색)

- 필요한 것: 공공데이터포털(data.go.kr) 계정과
  "식품의약품안전처_식품영양성분DB정보" 활용신청(개발계정 자동승인, 무료).
  신청 페이지: https://www.data.go.kr/data/15127578/openapi.do
- 발급받은 인증키를 앱 실행 환경에 넣는다.

  ```bash
  EXPO_PUBLIC_MFDS_API_KEY=발급받은인증키 npm --prefix apps/mobile run start
  ```

- 동작: 음식 검색이 내장 데이터 대신
  `https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03`
  를 호출하고, 화면 출처 표기가 "식약처 식품영양성분DB"로 바뀐다.
- 주의:
  - `EXPO_PUBLIC_` 환경변수는 앱 번들에 그대로 들어간다. 개인 테스트용으로는
    괜찮지만, 실서비스에서는 키를 앱에 넣지 말고 `apps/api` 백엔드가
    대신 호출하도록 바꿔야 한다.
  - 응답 필드명은 구·신 스키마를 방어적으로 읽고 있다. 실제 키로 첫 호출할 때
    열량·단백질·탄수화물·지방·나트륨 매핑이 맞는지 한 번 검증해야 한다
    (`services.ts`의 `mfdsItemToFood`).

## 2. AI 음식 사진 분석

- 필요한 것: 비전 모델 API 계정(유료)과, 키 보호·사진 전송 동의·EXIF 위치
  제거를 담당할 백엔드 분석 엔드포인트.
- 앱은 아래 환경변수에 엔드포인트 주소만 넣으면 된다.

  ```bash
  EXPO_PUBLIC_PHOTO_ANALYSIS_URL=https://내백엔드/analyze-photo
  ```

- 계약: `POST { photoUri }` → `{ candidates: [{ foodName, kcalRange: {min, max}, proteinG, confidence }] }`
- 동작: 사진 기록 화면에 "AI로 음식 후보 찾기"가 나타나고, 후보를 고른 뒤
  양 조절 칩으로 확정한다. 후보가 없거나 실패하면 수동 확정으로 폴백한다.
- 실서비스 전 필수: 사진을 외부로 보내기 전 별도 동의, EXIF 위치 제거,
  전송 구간 암호화, 분석 후 사진 보관 정책 고지.

## 3. 인바디 결과지 OCR

- 필요한 것: OCR API 계정(유료) 또는 비전 모델, 백엔드 엔드포인트.
- 설정:

  ```bash
  EXPO_PUBLIC_INBODY_OCR_URL=https://내백엔드/inbody-ocr
  ```

- 계약: `POST { photoUri }` →
  `{ weightKg, skeletalMuscleKg, bodyFatPercent, segmentalPercent: { leftArm, rightArm, trunk, leftLeg, rightLeg } }`
- 동작: 결과지 사진 첨부 후 "결과지 숫자 읽어오기"가 나타나고, 읽은 값은
  입력칸에 채워진 뒤 사용자가 결과지와 비교·수정하고 저장한다.
  OCR 없이도 사진 첨부 + 수동 입력은 그대로 동작한다.
- 인바디 공식 연동(InBody Connect)은 B2B 제휴형이라 개인 개발자가 바로
  붙일 수 없다. 제휴가 되면 이 어댑터 자리에 공식 연동을 넣는다.

## 4. 백엔드·계정 동기화

- `apps/api`에 계정·동기화 API 스캐폴드가 있다. 로컬 실행과 테스트는
  `apps/api/README.md` 참고.
- 실서비스에 필요한 것: 호스팅·도메인·HTTPS, PostgreSQL, 저장 암호화,
  건강정보 분리 동의와 개인정보처리방침, 이메일 인증, 앱 쪽 토큰 보관과
  오프라인 동기화 재시도. 실제 배포·유료 호스팅은 아직 하지 않았다.

## 5. 실제 기기 검증

- Expo Go로 실기기에서 카메라·앨범 권한, 사진 저장, 재시작 후 복원을
  확인해야 한다. 웹 프리뷰 검증만으로는 카메라 흐름을 보장할 수 없다.
