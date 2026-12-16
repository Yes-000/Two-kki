import {
  KOREAN_FOODS,
  searchFoods,
  type FoodItem,
} from '../../../packages/domain/src/index';

/**
 * 외부 서비스 연결 지점.
 *
 * 식약처 식품영양성분DB, AI 음식 사진 분석, 인바디 결과지 OCR은
 * 각각 인증키·유료 계정이 있어야 실제로 동작한다. 키가 없으면
 * 로컬 데이터셋과 수동 확정으로 자연스럽게 폴백하고, 가짜 분석
 * 결과를 만들지 않는다. 키를 넣는 방법은 docs/INTEGRATIONS.md 참고.
 *
 * 주의: EXPO_PUBLIC_ 접두사 환경변수는 앱 번들에 그대로 들어간다.
 * 실서비스에서는 키를 앱에 넣지 말고 apps/api 백엔드를 거쳐 호출해야 한다.
 */

export interface FoodSearchResult {
  items: FoodItem[];
  /** 결과가 어디서 왔는지. 화면에 출처를 정직하게 표시하기 위한 값 */
  source: 'local' | 'mfds';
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

function num(value: unknown): number {
  const parsed = Number(String(value ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 식약처 식품영양성분DB정보 OpenAPI 어댑터.
 * 공공데이터포털(data.go.kr)에서 "식품의약품안전처_식품영양성분DB정보"
 * 활용신청 후 받은 인증키를 EXPO_PUBLIC_MFDS_API_KEY에 넣으면 동작한다.
 *
 * 응답 필드명은 구·신 스키마가 섞여 있어 방어적으로 읽는다.
 * 실제 키로 첫 호출 시 필드 매핑을 한 번 검증해야 한다.
 */
export function createMfdsFoodDatabase(apiKey: string | undefined): FoodDatabaseAdapter {
  return {
    name: '식약처 식품영양성분DB',
    configured: Boolean(apiKey),
    async search(query) {
      if (!apiKey) return localFoodDatabase.search(query);
      const params = new URLSearchParams({
        serviceKey: apiKey,
        pageNo: '1',
        numOfRows: '10',
        type: 'json',
        FOOD_NM_KR: query,
      });
      const response = await fetch(`${MFDS_ENDPOINT}?${params.toString()}`);
      if (!response.ok) throw new Error(`식약처 DB 응답 오류 (${response.status})`);
      const data: unknown = await response.json();
      const items = extractMfdsItems(data).map(mfdsItemToFood).filter(
        (item): item is FoodItem => item !== null,
      );
      return { items, source: 'mfds' };
    },
  };
}

function extractMfdsItems(data: unknown): Array<Record<string, unknown>> {
  const root = data as { body?: { items?: unknown }; response?: { body?: { items?: unknown } } };
  const items = root?.body?.items ?? root?.response?.body?.items;
  if (Array.isArray(items)) return items as Array<Record<string, unknown>>;
  const wrapped = items as { item?: unknown } | undefined;
  if (Array.isArray(wrapped?.item)) return wrapped.item as Array<Record<string, unknown>>;
  if (wrapped?.item && typeof wrapped.item === 'object') {
    return [wrapped.item as Record<string, unknown>];
  }
  return [];
}

function mfdsItemToFood(raw: Record<string, unknown>): FoodItem | null {
  const name = String(raw.FOOD_NM_KR ?? raw.DESC_KOR ?? '').trim();
  if (!name) return null;
  // 신 스키마: AMT_NUM1 에너지, AMT_NUM3 단백질, AMT_NUM4 지방,
  // AMT_NUM6 탄수화물, AMT_NUM13 나트륨(추정). 구 스키마: NUTR_CONT1~6.
  const kcal = num(raw.AMT_NUM1 ?? raw.NUTR_CONT1);
  if (!(kcal > 0)) return null;
  const servingGrams = num(raw.SERVING_SIZE ?? raw.FOOD_WEIGHT ?? raw.Z10500) || 100;
  return {
    id: `mfds-${String(raw.FOOD_CD ?? name)}`,
    name,
    category: String(raw.FOOD_CAT1_NM ?? raw.GROUP_NAME ?? '식약처 DB'),
    servingLabel: `${servingGrams}g 기준`,
    servingGrams,
    kcal: Math.round(kcal),
    proteinG: num(raw.AMT_NUM3 ?? raw.NUTR_CONT3),
    carbsG: num(raw.AMT_NUM6 ?? raw.NUTR_CONT2),
    fatG: num(raw.AMT_NUM4 ?? raw.NUTR_CONT4),
    sodiumMg: Math.round(num(raw.AMT_NUM13 ?? raw.NUTR_CONT6)),
    source: '식약처 식품영양성분DB',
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

/** 자주 먹는 음식 바로가기. 검색 전에도 한 번에 기록할 수 있게 한다. */
export const QUICK_FOODS: FoodItem[] = KOREAN_FOODS.slice(0, 8);
