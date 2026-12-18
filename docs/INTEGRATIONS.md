# 외부 서비스 연결 가이드

다음두끼는 인증키·유료 계정이 필요한 기능을 가짜로 만들지 않는다.
키가 없으면 내장 데이터와 수동 확정으로 동작하고, 아래 설정만 하면
실제 서비스로 교체된다. 연결 지점은 `apps/mobile/src/services.ts`다.

## 1. 식약처 식품영양성분DB (음식 검색)

음식 검색 수치를 내장 추정치에서 식약처 공식 데이터로 바꾸는 연동이다.
키가 없어도 앱은 내장 데이터로 동작하고, 화면에 출처가 "추정치"로 표시된다.

### 키 발급 (무료, 본인 계정 필요)

1. 공공데이터포털(https://www.data.go.kr) 회원가입 후 로그인한다.
2. "식품의약품안전처_식품영양성분DB정보"를 검색하거나
   https://www.data.go.kr/data/15127578/openapi.do 로 이동한다.
3. **활용신청**을 누른다. 개발계정은 자동승인이라 보통 바로 쓸 수 있다.
   활용 목적은 "개인 식단 기록 앱 음식 영양정보 조회" 정도로 적으면 된다.
4. 마이페이지 → 오픈API → 인증키 발급현황에서 인증키를 확인한다.
   Encoding 키와 Decoding 키 중 어느 쪽을 넣어도 앱이 처리한다.

### 키 넣는 위치

키는 코드에 넣지 않는다. 실행 환경변수로만 준다.

**공개 웹 배포(Cloudflare Pages) — 프록시 방식 (권장)**

키를 웹 번들에 넣지 않는다. `apps/mobile/public/_worker.js`(Pages 고급
모드 프록시)가 같은 오리진 `/api/mfds` 요청을 받아 서버 환경변수로
식약처 API를 대신 호출하고, `_routes.json`이 그 경로만 워커로 보낸다.
나머지 경로는 정적 자산으로 그대로 서빙된다.

1. Cloudflare Pages 프로젝트 `two-kki` → Settings → Environment variables
   → Production에 `MFDS_API_KEY` = 발급받은 인증키를 추가한다
   (Encoding/Decoding 어느 쪽이든 된다).
2. 키 없이 웹 빌드한다: `npx --prefix apps/mobile expo export --platform web`
   (빌드 산출물 `dist/`에 `_worker.js`와 `_routes.json`이 포함된다).
3. `tools/deploy-pages.py`로 배포한다. 스크립트가 `_worker.js`와
   `_routes.json`을 정적 자산이 아닌 배포 폼 필드로 보낸다.

앱은 번들에 키가 없으면 웹에서 `/api/mfds` 프록시를 먼저 시도하고,
실패하면 내장 데이터로 폴백한다. 프록시는 `getFoodNtrCpntDbInq03`
하나만 허용하고 검색어(`FOOD_NM_KR`) 외 파라미터는 고정값이라
다른 주소로 우회할 수 없다.

**로컬/Expo 실행 — 직접 호출**

```bash
EXPO_PUBLIC_MFDS_API_KEY=발급받은인증키 npm --prefix apps/mobile run start
```

`apps/mobile/.env.example`에 변수 이름만 적어 뒀다. 실제 키가 든 `.env`
파일은 커밋하지 않는다.

### 동작 방식

- 검색하면 `getFoodNtrCpntDbInq03`를 호출하고, 기준량(보통 100g)당 값을
  1회 제공량(식품중량) 기준으로 환산해 보여준다. 출처 표기는
  "식약처 식품영양성분DB"로 바뀐다.
- 같은 검색어는 세션 캐시로 재사용한다. 호출 실패·5초 시간 초과·0건이면
  내장 데이터로 폴백하고 그 사실을 화면에 알린다. 기록이 끊기지 않는다.
- 나트륨처럼 측정값이 없는 성분은 0으로 지어내지 않고 비워 둔다.

### 주의

- `EXPO_PUBLIC_` 환경변수는 앱 번들에 그대로 들어간다. 공개 웹 배포본을
  키로 빌드하면 누구나 키를 꺼내 쓸 수 있고, 무료 한도를 소진하면
  본인 검색까지 폴백으로 떨어진다. 공개 배포는 위 프록시 방식
  (`MFDS_API_KEY` 서버 환경변수)만 쓰고, `EXPO_PUBLIC_MFDS_API_KEY`는
  로컬 실행에만 쓴다.
- 응답 필드 매핑(AMT_NUM1 열량, 3 단백질, 4 지방, 6 탄수화물, 13 나트륨,
  SERVING_SIZE 기준량, Z10500 식품중량)은 공공데이터 표준데이터 항목 순서와
  실제 응답 사례로 맞췄고 목(mock) 테스트로 고정했다. 실제 키로 첫 호출할 때
  김치찌개 같은 음식의 열량이 상식 범위인지 한 번 눈으로 확인하는 게 좋다.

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
