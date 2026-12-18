import {
  KOREAN_FOODS,
  parseMfdsResponse,
  searchFoods,
  type FoodItem,
} from '../../../packages/domain/src/index.ts';

/**
 * 외부 서비스 연결 지점.
 *
 * 식약처 식품영양성분DB, AI 음식 사진 분석, 인바디 결과지 OCR은
 * 각각 인증키·유료 계정이 있어야 실제로 동작한다. 키가 없으면
 * 로컬 데이터셋과 수동 확정으로 자연스럽게 폴백하고, 가짜 분석
 * 결과를 만들지 않는다. 키를 넣는 방법은 docs/INTEGRATIONS.md 참고.
 *
 * 주의: EXPO_PUBLIC_ 접두사 환경변수는 앱 번들에 그대로 들어간다.
 * 공개 웹 배포에서는 키를 번들에 넣지 말고, Pages 프록시
 * (apps/mobile/public/_worker.js)가 서버 환경변수 MFDS_API_KEY로
 * 대신 호출하게 한다. 키가 없을 때 웹에서는 같은 오리진 프록시를
 * 먼저 시도하고, 실패하면 내장 데이터로 폴백한다.
 */

export interface FoodSearchResult {
  items: FoodItem[];
  /** 결과가 어디서 왔는지. 화면에 출처를 정직하게 표시하기 위한 값 */
  source: 'local' | 'mfds';
  /** 폴백이 일어난 이유 등, 화면에 그대로 보여줄 안내 문구 */
  notice?: string;
}

export interface FoodDatabaseAdapter {
  readonly name: string;
  readonly configured: boolean;
  search(query: string): Promise<FoodSearchResult>;
}

/** 내장 한국 음식 데이터셋. 키 없이 항상 동작한다. */
export const localFoodDatabase: FoodDatabaseAdapter = {
  name: '내장 음식 데이터',
  configured: true,
  async search(query) {
    return { items: searchFoods(query), source: 'local' };
  },
};

const MFDS_ENDPOINT =
  'https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03';

/**
 * 식약처 식품영양성분DB정보 OpenAPI 어댑터.
 * 공공데이터포털(data.go.kr)에서 "식품의약품안전처_식품영양성분DB정보"
 * 활용신청 후 받은 인증키를 EXPO_PUBLIC_MFDS_API_KEY에 넣으면 동작한다.
 * 키 발급 절차는 docs/INTEGRATIONS.md 참고.
 *
 * 동작 원칙:
 * - 키가 있으면 식약처 API를 직접 호출한다(로컬/개인 테스트용).
 * - 키가 없고 웹이면 같은 오리진 프록시(/api/mfds)를 호출한다.
 *   프록시가 서버 환경변수 MFDS_API_KEY로 대신 호출하므로 키가
 *   공개 번들에 들어가지 않는다.
 * - 호출 실패·시간 초과·0건이면 내장 데이터로 폴백하고, 그 사실을
 *   notice로 화면에 알린다. 검색이 끊겨 기록이 막히면 안 된다.
 * - 같은 검색어는 세션 캐시로 재사용해 무료 한도와 응답 시간을 아낀다.
 * - 응답 변환(기준량→1회 제공량 환산 등)은 도메인 parseMfdsResponse가 한다.
 */
export interface MfdsAdapterOptions {
  /**
   * 프록시 경로. 기본값은 웹(http/https)에서만 '/api/mfds'이고,
   * 네이티브에서는 프록시가 없어 null이다. 테스트에서 주입할 수 있다.
   */
  proxyUrl?: string | null;
}

function defaultProxyUrl(): string | null {
  const protocol = (globalThis as { location?: { protocol?: string } })
    .location?.protocol;
  return protocol === 'http:' || protocol === 'https:' ? '/api/mfds' : null;
}

export function createMfdsFoodDatabase(
  apiKey: string | undefined,
  fetchFn: typeof fetch = fetch,
  options: MfdsAdapterOptions = {},
): FoodDatabaseAdapter {
  const proxyUrl = options.proxyUrl === undefined ? defaultProxyUrl() : options.proxyUrl;
  const cache = new Map<string, FoodSearchResult>();
  return {
    name: '식약처 식품영양성분DB',
    configured: Boolean(apiKey || proxyUrl),
    async search(query) {
      if (!apiKey && !proxyUrl) return localFoodDatabase.search(query);
      // 공백이 들어가면 식약처 검색이 0건이 된다.
      const keyword = query.replace(/\s+/g, '');
      const cached = cache.get(keyword);
      if (cached) return cached;
      try {
        let requestUrl: string;
        if (apiKey) {
          // 포털이 주는 Encoding 키를 그대로 넣어도, Decoding 키를 넣어도 되게 한다.
          let key = apiKey;
          try { key = decodeURIComponent(apiKey); } catch { /* 원본 사용 */ }
          const params = new URLSearchParams({
            serviceKey: key,
            pageNo: '1',
            numOfRows: '30',
            type: 'json',
            FOOD_NM_KR: keyword,
          });
          requestUrl = `${MFDS_ENDPOINT}?${params.toString()}`;
        } else {
          // 프록시에는 검색어만 보낸다. 키는 서버 환경변수에만 있다.
          const params = new URLSearchParams({ FOOD_NM_KR: keyword });
          requestUrl = `${proxyUrl}?${params.toString()}`;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        let response: Response;
        try {
          response = await fetchFn(requestUrl, {
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
        if (!response.ok) throw new Error(`식약처 DB 응답 오류 (${response.status})`);
        const items = parseMfdsResponse(await response.json(), keyword);
        if (items.length === 0) {
          const local = await localFoodDatabase.search(query);
          return {
            ...local,
            notice: '식약처 DB에 결과가 없어 내장 음식 데이터 추정치를 보여줘요.',
          };
        }
        const result: FoodSearchResult = { items, source: 'mfds' };
        cache.set(keyword, result);
        return result;
      } catch {
        const local = await localFoodDatabase.search(query);
        return {
          ...local,
          notice: '식약처 DB에 연결하지 못해 내장 음식 데이터 추정치를 보여줘요.',
        };
      }
    },
  };
}

/** 사진 분석 후보. 사용자가 칩으로 확정하기 전에는 기록이 아니다. */
export interface PhotoAnalysisCandidate {
  foodName: string;
  /** 보통 1인분 기준 추정 열량 범위 */
  kcalRange: { min: number; max: number };
  proteinG: number;
  /** 0~1. 낮으면 화면에서 더 강하게 확인을 요구한다 */
  confidence: number;
}

export interface PhotoAnalysisAdapter {
  readonly name: string;
  readonly configured: boolean;
  /**
   * 음식 사진을 분석해 후보를 돌려준다. 키가 없으면 null을 돌려주고
   * 화면은 수동 확정 흐름으로 폴백한다. 가짜 후보를 만들지 않는다.
   */
  analyze(photoUri: string): Promise<PhotoAnalysisCandidate[] | null>;
}

/**
 * AI 사진 분석 어댑터 자리. 실제 연동에는 비전 모델 API 키와
 * 백엔드 프록시(키 보호·사진 전송 동의·EXIF 제거)가 필요하다.
 * EXPO_PUBLIC_PHOTO_ANALYSIS_URL에 백엔드 분석 엔드포인트를 넣으면
 * 그쪽으로 사진을 보내 후보를 받는다. 응답 형식은
 * { candidates: PhotoAnalysisCandidate[] }.
 */
export function createPhotoAnalysisAdapter(endpoint: string | undefined): PhotoAnalysisAdapter {
  return {
    name: 'AI 음식 사진 분석',
    configured: Boolean(endpoint),
    async analyze(photoUri) {
      if (!endpoint) return null;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoUri }),
      });
      if (!response.ok) throw new Error(`사진 분석 응답 오류 (${response.status})`);
      const data = (await response.json()) as { candidates?: PhotoAnalysisCandidate[] };
      return Array.isArray(data.candidates) ? data.candidates : null;
    },
  };
}

/** 인바디 결과지 OCR 결과. 모든 값은 사용자가 확인·수정 후 저장한다. */
export interface InBodyOcrResult {
  weightKg?: number;
  skeletalMuscleKg?: number;
  bodyFatPercent?: number;
  segmentalPercent?: {
    leftArm?: number;
    rightArm?: number;
    trunk?: number;
    leftLeg?: number;
    rightLeg?: number;
  };
}

export interface InBodyOcrAdapter {
  readonly name: string;
  readonly configured: boolean;
  /** 키가 없으면 null. 화면은 사진 첨부 + 수동 입력으로 폴백한다. */
  recognize(photoUri: string): Promise<InBodyOcrResult | null>;
}

export function createInBodyOcrAdapter(endpoint: string | undefined): InBodyOcrAdapter {
  return {
    name: '인바디 결과지 OCR',
    configured: Boolean(endpoint),
    async recognize(photoUri) {
      if (!endpoint) return null;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoUri }),
      });
      if (!response.ok) throw new Error(`인바디 OCR 응답 오류 (${response.status})`);
      return (await response.json()) as InBodyOcrResult;
    },
  };
}

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } })
  .process?.env ?? {};

export const foodDatabase: FoodDatabaseAdapter = createMfdsFoodDatabase(
  env.EXPO_PUBLIC_MFDS_API_KEY,
);
export const photoAnalysis: PhotoAnalysisAdapter = createPhotoAnalysisAdapter(
  env.EXPO_PUBLIC_PHOTO_ANALYSIS_URL,
);
export const inBodyOcr: InBodyOcrAdapter = createInBodyOcrAdapter(
  env.EXPO_PUBLIC_INBODY_OCR_URL,
);

/**
 * 빠른 선택 바로가기. 기록이 없을 때 검색 없이 한 번에 고를 수 있게
 * 끼니·간식에서 자주 먹는 음식으로 골랐다. 기록이 쌓이면 화면에서는
 * 본인의 자주 먹는 음식이 이 목록보다 앞에 온다.
 */
const QUICK_FOOD_IDS = [
  'kimchi-jjigae', 'gimbap', 'chicken-breast', 'boiled-eggs',
  'brown-rice', 'doenjang-jjigae', 'greek-yogurt', 'americano',
];
export const QUICK_FOODS: FoodItem[] = QUICK_FOOD_IDS
  .map((id) => KOREAN_FOODS.find((food) => food.id === id))
  .filter((food): food is FoodItem => food !== undefined);
