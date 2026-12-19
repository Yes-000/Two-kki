/**
 * 인바디·체중 추세 기반 운동 루틴 추천 엔진.
 *
 * 원칙:
 * - 인바디는 "어디를 더 할지"와 시작 무게의 대략적인 범위만 정한다.
 *   실제 무게는 보정 세트(RIR 2~3)와 수행 기록의 이중 점진으로 확정한다.
 * - 시작 무게에는 성별·연령·경력·부위 근육량을 반영하고, 무게 단위
 *   (바벨 총중량/덤벨 한쪽/머신 스택 등)를 항상 함께 표시한다.
 * - 분할은 요일 고정이 아니라 굴리는(rolling) 방식이다. 3분할 순서를
 *   유지하며 운동을 완료한 날 기준으로 다음 분할로 넘어가고, 놓친 날은
 *   다음 운동일로 밀린다. 그래서 주 5일에서도 하체가 주 2회 가까이
 *   돌아온다. 주간 표는 예상 일정이다.
 * - 체중은 7~14일 추세로만 판단해 칼로리·볼륨을 단계 조정한다.
 */

import {
  dailyTarget,
  MIN_DAILY_KCAL,
  type ActivityLevel,
  type Goal,
  type Sex,
} from "./energy.ts";
import { exerciseFocus, type BodyRegion, type SegmentalMuscle } from "./pt.ts";

export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type Equipment = "gym" | "home" | "bodyweight";
export type TrainingDaysPerWeek = 2 | 3 | 4 | 5 | 6;

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  beginner: "입문 (1년 미만)",
  intermediate: "중급 (1~3년)",
  advanced: "고급 (3년 이상)",
};

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  gym: "헬스장",
  home: "홈트 (덤벨)",
  bodyweight: "맨몸",
};

export type SplitKind = "push" | "pull" | "legs" | "rest";
export type TrainingSplit = Exclude<SplitKind, "rest">;

/** 3분할 순서. 굴리는 방식은 이 순서를 계속 반복한다. */
export const SPLIT_ORDER: TrainingSplit[] = ["push", "pull", "legs"];

export function nextSplitKind(kind: TrainingSplit): TrainingSplit {
  return SPLIT_ORDER[(SPLIT_ORDER.indexOf(kind) + 1) % SPLIT_ORDER.length]!;
}

export const SPLIT_TITLES: Record<SplitKind, string> = {
  push: "가슴 · 어깨 전면 · 삼두",
  pull: "등 · 어깨 후면 · 이두",
  legs: "하체 · 어깨 측면",
  rest: "휴식 · 가벼운 유산소",
};

/**
 * 주당 운동 일수별 운동 요일(월=1 … 일=7). 어느 요일에 운동하는지만
 * 정하고, 어떤 분할을 하는지는 굴리는 순서가 정한다.
 */
export const TRAINING_WEEKDAYS: Record<TrainingDaysPerWeek, number[]> = {
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 4, 5],
  6: [1, 2, 3, 4, 5, 6],
};

export const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"] as const;

/** 무게 단위. 화면에 범위와 함께 반드시 표시한다. */
export type WeightUnit =
  | "barbell-total"
  | "dumbbell-each"
  | "dumbbell-total"
  | "machine-stack"
  | "cable-stack"
  | "bodyweight";

export const WEIGHT_UNIT_LABELS: Record<WeightUnit, string> = {
  "barbell-total": "바벨 총중량(봉 포함)",
  "dumbbell-each": "덤벨 한쪽 무게",
  "dumbbell-total": "덤벨 양쪽 합계",
  "machine-stack": "머신 스택 무게",
  "cable-stack": "케이블 스택 무게",
  bodyweight: "맨몸",
};

/** 오늘 컨디션(준비도). 근육통·피곤하면 볼륨과 무게를 낮춘다. */
export type Readiness = "good" | "normal" | "sore" | "poor";

export const READINESS_LABELS: Record<Readiness, string> = {
  good: "컨디션 좋음",
  normal: "보통",
  sore: "근육통 있음",
  poor: "피곤·수면 부족",
};

/** 통증 부위. 해당 관절에 부담이 큰 종목은 대안으로 바꾸거나 제외한다. */
export type PainArea = "shoulder" | "elbow" | "wrist" | "back" | "hip" | "knee";

export const PAIN_AREA_LABELS: Record<PainArea, string> = {
  shoulder: "어깨",
  elbow: "팔꿈치",
  wrist: "손목",
  back: "허리",
  hip: "고관절",
  knee: "무릎",
};

/** 종목당 세트 상한. 보너스가 겹쳐도 이 이상 늘리지 않는다. */
export const MAX_SETS_PER_EXERCISE = 5;
/** 약한 부위 세트 보너스는 하루 최대 이 종목 수까지만 붙인다. */
export const MAX_WEAK_BONUS_EXERCISES = 2;

export interface ExercisePrescription {
  name: string;
  muscle: string;
  sets: number;
  repRange: [number, number];
  restSec: number;
  startWeightKg: { min: number; max: number } | null;
  weightUnit: WeightUnit;
  weightUnitLabel: string;
  weakRegionBonus: boolean;
  /** 통증 때문에 대안 종목으로 바꿨는지. */
  substitutedForPain: boolean;
  note: string;
}

export interface SplitDay {
  weekday: number;
  weekdayLabel: string;
  kind: SplitKind;
  title: string;
  exercises: ExercisePrescription[];
  /** 통증 때문에 제외한 종목과 이유. */
  excluded: { name: string; reason: string }[];
  cardio: string;
  /** 굴리는 방식의 예상 일정인지(오늘 이후). 지난 요일은 확정 기록이 아니다. */
  isEstimate: boolean;
}

interface CatalogExercise {
  name: string;
  muscle: string;
  /** 체중 대비 시작 무게 비율(입문 남성 기준). 맨몸이면 null. */
  bodyweightRatio: number | null;
  unit: WeightUnit;
  /** 상체/하체/고립 구분. 성별·경력 계수를 다르게 적용한다. */
  category: "upper" | "lower" | "isolation";
  region?: BodyRegion | "arms" | "legs";
  unilateral?: boolean;
  /** 부담이 큰 관절. 통증 입력과 겹치면 대안/제외한다. */
  jointStress?: PainArea[];
  /** 통증 시 대안 종목. */
  alternative?: { name: string; muscle: string; bodyweightRatio: number | null; unit: WeightUnit; note: string };
  note: string;
}

const CATALOG: Record<TrainingSplit, Record<Equipment, CatalogExercise[]>> = {
  push: {
    gym: [
      { name: "바벨 벤치프레스", muscle: "가슴", bodyweightRatio: 0.45, unit: "barbell-total", category: "upper", region: "trunk", jointStress: ["shoulder", "wrist"], alternative: { name: "머신 체스트 프레스", muscle: "가슴", bodyweightRatio: 0.4, unit: "machine-stack", note: "통증 없는 범위에서만 밀어요." }, note: "어깨가 아프면 덤벨 프레스로 바꿔요." },
      { name: "인클라인 덤벨 프레스", muscle: "가슴 상부", bodyweightRatio: 0.16, unit: "dumbbell-each", category: "upper", region: "trunk", jointStress: ["shoulder"], alternative: { name: "인클라인 머신 프레스", muscle: "가슴 상부", bodyweightRatio: 0.35, unit: "machine-stack", note: "통증 없는 각도로 맞춰요." }, note: "한쪽씩 무게를 맞춰 좌우 차이를 확인해요." },
      { name: "케이블 플라이", muscle: "가슴", bodyweightRatio: 0.12, unit: "cable-stack", category: "isolation", region: "trunk", jointStress: ["shoulder"], note: "전면 어깨 개입을 줄이고 가슴만 모아줘요." },
      { name: "케이블 푸시다운", muscle: "삼두", bodyweightRatio: 0.2, unit: "cable-stack", category: "isolation", region: "arms", jointStress: ["elbow"], alternative: { name: "로프 푸시다운 (가볍게)", muscle: "삼두", bodyweightRatio: 0.12, unit: "cable-stack", note: "팔꿈치 통증이 있으면 무게를 절반으로 줄여요." }, note: "팔꿈치를 몸통에 붙이고 끝까지 펴요." },
    ],
    home: [
      { name: "덤벨 플로어 프레스", muscle: "가슴", bodyweightRatio: 0.16, unit: "dumbbell-each", category: "upper", region: "trunk", jointStress: ["shoulder"], note: "바닥에 닿으면 잠깐 멈춰요." },
      { name: "인클라인 푸시업", muscle: "가슴 상부", bodyweightRatio: null, unit: "bodyweight", category: "upper", region: "trunk", jointStress: ["wrist", "shoulder"], alternative: { name: "벽 푸시업", muscle: "가슴", bodyweightRatio: null, unit: "bodyweight", note: "손목 부담이 적어요." }, note: "쉬우면 발을 올려요." },
      { name: "덤벨 숄더 프레스", muscle: "어깨 전면", bodyweightRatio: 0.1, unit: "dumbbell-each", category: "upper", jointStress: ["shoulder"], alternative: { name: "덤벨 레터럴 레이즈", muscle: "어깨 측면", bodyweightRatio: 0.04, unit: "dumbbell-each", note: "어깨 통증 시 프레스 대신 가볍게 해요." }, note: "앉아서 하면 허리 부담이 줄어요." },
      { name: "덤벨 킥백", muscle: "삼두", bodyweightRatio: 0.05, unit: "dumbbell-each", category: "isolation", region: "arms", jointStress: ["elbow"], note: "반동 없이 천천히 펴요." },
    ],
    bodyweight: [
      { name: "푸시업", muscle: "가슴", bodyweightRatio: null, unit: "bodyweight", category: "upper", region: "trunk", jointStress: ["wrist", "shoulder"], alternative: { name: "벽 푸시업", muscle: "가슴", bodyweightRatio: null, unit: "bodyweight", note: "손목 부담이 적어요." }, note: "무릎을 대도 돼요. 자세가 먼저예요." },
      { name: "파이크 푸시업", muscle: "어깨 전면", bodyweightRatio: null, unit: "bodyweight", category: "upper", jointStress: ["shoulder", "wrist"], note: "엉덩이를 높이 들고 머리를 바닥 쪽으로 내려요." },
      { name: "의자 딥스", muscle: "삼두", bodyweightRatio: null, unit: "bodyweight", category: "upper", region: "arms", jointStress: ["shoulder", "elbow"], note: "어깨가 아프면 범위를 줄여요." },
    ],
  },
  pull: {
    gym: [
      { name: "루마니안 데드리프트", muscle: "등 · 후면사슬", bodyweightRatio: 0.6, unit: "barbell-total", category: "lower", region: "legs", jointStress: ["back", "hip"], alternative: { name: "머신 백 익스텐션", muscle: "등 · 후면사슬", bodyweightRatio: 0.3, unit: "machine-stack", note: "허리 통증 시 가볍게 해요." }, note: "엉덩이를 뒤로 빼며 내려가요. 허리를 곧게 유지해요." },
      { name: "랫풀다운", muscle: "등 (광배)", bodyweightRatio: 0.5, unit: "cable-stack", category: "upper", region: "trunk", jointStress: ["shoulder"], note: "가슴을 펴고 팔꿈치를 아래로 당겨요." },
      { name: "시티드 케이블 로우", muscle: "등 (중부)", bodyweightRatio: 0.45, unit: "cable-stack", category: "upper", region: "trunk", jointStress: ["back"], alternative: { name: "체스트 서포티드 로우", muscle: "등 (중부)", bodyweightRatio: 0.35, unit: "machine-stack", note: "가슴을 대고 하면 허리 부담이 줄어요." }, note: "견갑을 모으며 당겨요." },
      { name: "리버스 펙덱 플라이", muscle: "어깨 후면", bodyweightRatio: 0.2, unit: "machine-stack", category: "isolation", jointStress: ["shoulder"], note: "가볍게, 반동 없이 해요." },
      { name: "덤벨 컬", muscle: "이두", bodyweightRatio: 0.08, unit: "dumbbell-each", category: "isolation", region: "arms", unilateral: true, jointStress: ["elbow", "wrist"], note: "약한 팔부터 시작해 횟수를 맞춰요." },
    ],
    home: [
      { name: "원암 덤벨 로우", muscle: "등", bodyweightRatio: 0.18, unit: "dumbbell-each", category: "upper", region: "trunk", unilateral: true, jointStress: ["back"], alternative: { name: "가슴 지지 덤벨 로우", muscle: "등", bodyweightRatio: 0.14, unit: "dumbbell-each", note: "벤치에 가슴을 대고 해요." }, note: "약한 쪽부터, 반대쪽은 같은 횟수만 해요." },
      { name: "덤벨 데드리프트", muscle: "등 · 후면사슬", bodyweightRatio: 0.3, unit: "dumbbell-total", category: "lower", region: "legs", jointStress: ["back", "hip"], note: "허리를 곧게 유지해요. 무게는 양쪽 합계예요." },
      { name: "벤트오버 레터럴 레이즈", muscle: "어깨 후면", bodyweightRatio: 0.04, unit: "dumbbell-each", category: "isolation", jointStress: ["back", "shoulder"], alternative: { name: "엎드려 레터럴 레이즈", muscle: "어깨 후면", bodyweightRatio: 0.03, unit: "dumbbell-each", note: "벤치에 엎드리면 허리 부담이 줄어요." }, note: "아주 가볍게 시작해요." },
      { name: "덤벨 컬", muscle: "이두", bodyweightRatio: 0.08, unit: "dumbbell-each", category: "isolation", region: "arms", unilateral: true, jointStress: ["elbow", "wrist"], note: "약한 팔부터 시작해요." },
    ],
    bodyweight: [
      { name: "테이블 로우", muscle: "등", bodyweightRatio: null, unit: "bodyweight", category: "upper", region: "trunk", jointStress: ["shoulder"], note: "몸을 곧게 유지하고 가슴을 테이블 쪽으로 당겨요." },
      { name: "슈퍼맨 홀드", muscle: "등 · 후면사슬", bodyweightRatio: null, unit: "bodyweight", category: "isolation", region: "trunk", jointStress: ["back"], alternative: { name: "버드독", muscle: "등 · 코어", bodyweightRatio: null, unit: "bodyweight", note: "허리 부담이 적어요." }, note: "허리가 아프면 범위를 줄여요." },
      { name: "리버스 스노우 엔젤", muscle: "어깨 후면", bodyweightRatio: null, unit: "bodyweight", category: "isolation", jointStress: ["shoulder"], note: "천천히, 견갑을 모으며 해요." },
      { name: "타월 컬 (등척성)", muscle: "이두", bodyweightRatio: null, unit: "bodyweight", category: "isolation", region: "arms", jointStress: ["elbow"], note: "수건을 밟고 20초씩 당겨 버텨요." },
    ],
  },
  legs: {
    gym: [
      { name: "레그 프레스", muscle: "하체 전체", bodyweightRatio: 1.1, unit: "machine-stack", category: "lower", region: "legs", jointStress: ["knee", "hip"], alternative: { name: "박스 스쿼트 (가볍게)", muscle: "하체 전체", bodyweightRatio: 0.3, unit: "barbell-total", note: "통증 없는 깊이까지만 앉아요." }, note: "무릎이 아프면 발 위치를 위로 올려요." },
      { name: "루마니안 데드리프트", muscle: "햄스트링 · 둔근", bodyweightRatio: 0.55, unit: "barbell-total", category: "lower", region: "legs", jointStress: ["back", "hip"], alternative: { name: "레그 컬", muscle: "햄스트링", bodyweightRatio: 0.3, unit: "machine-stack", note: "허리 부담 없이 햄스트링을 해요." }, note: "엉덩이를 뒤로 빼며 내려가요." },
      { name: "레그 컬", muscle: "햄스트링", bodyweightRatio: 0.3, unit: "machine-stack", category: "isolation", region: "legs", jointStress: ["knee"], note: "햄스트링 굴곡을 따로 채워요. 반동 없이 감아요." },
      { name: "레그 익스텐션", muscle: "대퇴사두", bodyweightRatio: 0.3, unit: "machine-stack", category: "isolation", region: "legs", jointStress: ["knee"], alternative: { name: "벽 스쿼트 (등척성)", muscle: "대퇴사두", bodyweightRatio: null, unit: "bodyweight", note: "무릎 통증 시 30초씩 버텨요." }, note: "무릎 통증이 있으면 가볍게 해요." },
      { name: "덤벨 레터럴 레이즈", muscle: "어깨 측면", bodyweightRatio: 0.05, unit: "dumbbell-each", category: "isolation", jointStress: ["shoulder"], note: "팔꿈치를 살짝 굽히고 어깨 높이까지만 올려요." },
      { name: "카프 레이즈", muscle: "종아리", bodyweightRatio: 0.5, unit: "machine-stack", category: "isolation", region: "legs", note: "끝 지점에서 1초 멈춰요." },
    ],
    home: [
      { name: "고블릿 스쿼트", muscle: "하체 전체", bodyweightRatio: 0.2, unit: "dumbbell-total", category: "lower", region: "legs", jointStress: ["knee", "hip"], alternative: { name: "의자 스쿼트", muscle: "하체 전체", bodyweightRatio: null, unit: "bodyweight", note: "의자에 앉았다 일어나요." }, note: "덤벨 하나를 가슴 앞에 들고 앉아요. 무게는 그 덤벨 무게예요." },
      { name: "덤벨 루마니안 데드리프트", muscle: "햄스트링 · 둔근", bodyweightRatio: 0.25, unit: "dumbbell-total", category: "lower", region: "legs", jointStress: ["back", "hip"], alternative: { name: "글루트 브리지", muscle: "둔근 · 햄스트링", bodyweightRatio: null, unit: "bodyweight", note: "허리 부담이 적어요." }, note: "무게는 양쪽 합계예요." },
      { name: "스플릿 스쿼트", muscle: "대퇴사두 · 둔근", bodyweightRatio: 0.1, unit: "dumbbell-each", category: "lower", region: "legs", unilateral: true, jointStress: ["knee", "hip"], note: "약한 다리부터, 반대쪽은 같은 횟수만 해요." },
      { name: "덤벨 레터럴 레이즈", muscle: "어깨 측면", bodyweightRatio: 0.05, unit: "dumbbell-each", category: "isolation", jointStress: ["shoulder"], note: "반동 없이 올려요." },
    ],
    bodyweight: [
      { name: "스쿼트", muscle: "하체 전체", bodyweightRatio: null, unit: "bodyweight", category: "lower", region: "legs", jointStress: ["knee", "hip"], alternative: { name: "의자 스쿼트", muscle: "하체 전체", bodyweightRatio: null, unit: "bodyweight", note: "의자에 앉았다 일어나요." }, note: "의자에 앉았다 일어나듯 해요." },
      { name: "글루트 브리지", muscle: "둔근 · 햄스트링", bodyweightRatio: null, unit: "bodyweight", category: "lower", region: "legs", jointStress: ["back"], note: "위에서 1초 조여요." },
      { name: "스플릿 스쿼트 (맨몸)", muscle: "대퇴사두 · 둔근", bodyweightRatio: null, unit: "bodyweight", category: "lower", region: "legs", unilateral: true, jointStress: ["knee", "hip"], note: "약한 다리부터 해요." },
      { name: "벽 레터럴 레이즈 (등척성)", muscle: "어깨 측면", bodyweightRatio: null, unit: "bodyweight", category: "isolation", jointStress: ["shoulder"], note: "벽을 옆으로 밀며 20초 버텨요." },
    ],
  },
};

/** 목적·경력별 세트·횟수·휴식·유산소 처방. */
export function goalPrescription(goal: Goal, experience: ExperienceLevel): {
  setsPerExercise: number;
  repRange: [number, number];
  restSec: number;
  cardio: string;
  methodNote: string;
} {
  const baseSets = experience === "beginner" ? 2 : experience === "intermediate" ? 3 : 4;
  if (goal === "lose") {
    return {
      setsPerExercise: baseSets,
      repRange: [10, 15],
      restSec: 60,
      cardio: "운동 후 걷기·사이클 20~30분 (숨이 약간 찰 정도)",
      methodNote: "감량은 근손실 방지가 핵심이라 무게를 유지하면서 횟수를 채우고, 유산소는 식사량을 더 줄이는 대신 활동량으로 적자를 만들어요.",
    };
  }
  if (goal === "gain") {
    return {
      setsPerExercise: baseSets + 1,
      repRange: [6, 10],
      restSec: 120,
      cardio: "가벼운 걷기 10분만 (과한 유산소는 증량을 방해해요)",
      methodNote: "증량은 점진적 과부하가 핵심이라 무게를 조금씩 올리고, 휴식을 충분히 가져 매 세트 힘을 써요.",
    };
  }
  return {
    setsPerExercise: baseSets,
    repRange: [8, 12],
    restSec: 90,
    cardio: "걷기·사이클 15~20분",
    methodNote: "유지는 지금 무게와 횟수를 지키는 게 목표예요. 여유가 생기면 횟수부터 늘려요.",
  };
}

/** 경력 계수는 종목 종류마다 다르게 곱한다(하체 복합이 가장 크게 는다). */
const EXPERIENCE_FACTOR: Record<ExperienceLevel, Record<CatalogExercise["category"], number>> = {
  beginner: { upper: 1, lower: 1, isolation: 1 },
  intermediate: { upper: 1.4, lower: 1.6, isolation: 1.3 },
  advanced: { upper: 1.9, lower: 2.3, isolation: 1.7 },
};

/** 성별 계수. 상체는 차이가 크고 하체는 상대적으로 작다. */
function sexFactor(sex: Sex | undefined, category: CatalogExercise["category"]): number {
  if (sex !== "female") return 1;
  return category === "upper" ? 0.6 : category === "lower" ? 0.8 : 0.65;
}

/** 연령 계수. 나이가 들수록 시작 무게를 보수적으로 잡는다. */
export function ageFactor(ageYears: number | undefined): number {
  if (ageYears === undefined || !Number.isFinite(ageYears)) return 1;
  if (ageYears < 30) return 1;
  if (ageYears < 40) return 0.95;
  if (ageYears < 50) return 0.88;
  if (ageYears < 60) return 0.8;
  return 0.7;
}

function roundToPlate(kg: number): number {
  return Math.max(2.5, Math.round(kg / 2.5) * 2.5);
}

/**
 * 시작 무게 범위. 체중 비율 × 성별 × 연령 × 경력 × 부위 근육량 보정으로
 * 대략적인 구간만 제시하고, 확정은 보정 세트로 한다.
 */
export function startWeightRange(input: {
  bodyweightRatio: number;
  weightKg: number;
  experience: ExperienceLevel;
  sex?: Sex;
  ageYears?: number;
  category?: CatalogExercise["category"];
  segmentalPercent?: number;
  /** 준비도·디로드 하향 배율(기본 1). */
  readinessFactor?: number;
}): { min: number; max: number } {
  const category = input.category ?? "upper";
  const segmentalFactor = Math.min(1.15, Math.max(0.8, (input.segmentalPercent ?? 100) / 100));
  const center =
    input.bodyweightRatio *
    input.weightKg *
    EXPERIENCE_FACTOR[input.experience][category] *
    sexFactor(input.sex, category) *
    ageFactor(input.ageYears) *
    segmentalFactor *
    (input.readinessFactor ?? 1);
  const min = roundToPlate(center * 0.8);
  const max = Math.max(min + 2.5, roundToPlate(center * 1.2));
  return { min, max };
}

function segmentalPercentFor(
  segmental: SegmentalMuscle | undefined,
  region: CatalogExercise["region"],
): number | undefined {
  if (!segmental || !region) return undefined;
  if (region === "arms") return Math.min(segmental.leftArm, segmental.rightArm);
  if (region === "legs") return Math.min(segmental.leftLeg, segmental.rightLeg);
  return segmental[region];
}

function isWeakRegion(
  segmental: SegmentalMuscle | undefined,
  region: CatalogExercise["region"],
): boolean {
  const percent = segmentalPercentFor(segmental, region);
  return percent !== undefined && percent < 95;
}

export interface RoutineInput {
  goal: Goal;
  experience: ExperienceLevel;
  equipment: Equipment;
  daysPerWeek: TrainingDaysPerWeek;
  weightKg: number;
  sex?: Sex;
  ageYears?: number;
  segmental?: SegmentalMuscle;
  volumeAdjustment?: -1 | 0 | 1;
  /** 오늘 요일(월=1 … 일=7). 굴리는 일정의 기준점. */
  todayWeekday?: number;
  /** 다음 운동일에 할 분할. 완료할 때마다 다음 분할로 넘어간다. */
  nextSplit?: TrainingSplit;
  readiness?: Readiness;
  painAreas?: PainArea[];
  /** 디로드 주간이면 볼륨·무게를 낮춘다. */
  deload?: boolean;
}

function readinessAdjustment(readiness: Readiness | undefined, deload: boolean): {
  setDelta: number;
  weightFactor: number;
  note: string | null;
} {
  if (deload) {
    return { setDelta: -2, weightFactor: 0.8, note: "디로드 주간이라 볼륨과 무게를 낮춰 회복해요." };
  }
  if (readiness === "sore") {
    return { setDelta: -1, weightFactor: 0.9, note: "근육통이 있어 세트와 무게를 낮췄어요. 통증이 심하면 쉬어요." };
  }
  if (readiness === "poor") {
    return { setDelta: -1, weightFactor: 0.85, note: "피곤한 날이라 세트와 무게를 낮췄어요. 무리하지 않아요." };
  }
  return { setDelta: 0, weightFactor: 1, note: null };
}

function buildExercises(
  kind: TrainingSplit,
  input: RoutineInput,
  applyReadiness: boolean,
): { exercises: ExercisePrescription[]; excluded: SplitDay["excluded"] } {
  const prescription = goalPrescription(input.goal, input.experience);
  const volume = input.volumeAdjustment ?? 0;
  const readiness = applyReadiness
    ? readinessAdjustment(input.readiness, input.deload ?? false)
    : { setDelta: 0, weightFactor: 1, note: null };
  const pain = new Set(input.painAreas ?? []);
  const excluded: SplitDay["excluded"] = [];
  let weakBonusUsed = 0;

  const exercises: ExercisePrescription[] = [];
  for (const exercise of CATALOG[kind][input.equipment]) {
    const painful = (exercise.jointStress ?? []).filter((area) => pain.has(area));
    let effective = exercise;
    let substituted = false;
    if (painful.length > 0) {
      if (exercise.alternative) {
        effective = {
          ...exercise,
          name: exercise.alternative.name,
          muscle: exercise.alternative.muscle,
          bodyweightRatio: exercise.alternative.bodyweightRatio,
          unit: exercise.alternative.unit,
          note: `${exercise.name} 대신 해요. ${exercise.alternative.note}`,
        };
        substituted = true;
      } else {
        excluded.push({
          name: exercise.name,
          reason: `${painful.map((a) => PAIN_AREA_LABELS[a]).join("·")} 통증 때문에 제외했어요.`,
        });
        continue;
      }
    }
    const weak = isWeakRegion(input.segmental, exercise.region);
    const weakBonus = weak && weakBonusUsed < MAX_WEAK_BONUS_EXERCISES;
    if (weakBonus) weakBonusUsed += 1;
    const sets = Math.min(
      MAX_SETS_PER_EXERCISE,
      Math.max(1, prescription.setsPerExercise + (weakBonus ? 1 : 0) + volume + readiness.setDelta),
    );
    exercises.push({
      name: effective.name,
      muscle: effective.muscle,
      sets,
      repRange: prescription.repRange,
      restSec: prescription.restSec,
      startWeightKg:
        effective.bodyweightRatio === null
          ? null
          : startWeightRange({
              bodyweightRatio: effective.bodyweightRatio,
              weightKg: input.weightKg,
              experience: input.experience,
              sex: input.sex,
              ageYears: input.ageYears,
              category: exercise.category,
              segmentalPercent: segmentalPercentFor(input.segmental, exercise.region),
              readinessFactor: readiness.weightFactor,
            }),
      weightUnit: effective.unit,
      weightUnitLabel: WEIGHT_UNIT_LABELS[effective.unit],
      weakRegionBonus: weakBonus,
      substitutedForPain: substituted,
      note: weakBonus
        ? `${effective.note} 인바디에서 약한 부위라 세트를 1개 더해요.`
        : effective.note,
    });
  }
  return { exercises, excluded };
}

/**
 * 이번 주 예상 일정(월~일). 운동 요일은 주당 일수가 정하고, 분할은
 * 오늘(또는 다음 운동일)에 nextSplit이 오도록 굴리는 순서로 배치한다.
 * 운동을 놓치면 nextSplit이 그대로라 다음 운동일로 밀린다.
 */
export function weeklySplit(input: RoutineInput): SplitDay[] {
  const prescription = goalPrescription(input.goal, input.experience);
  const todayWeekday = input.todayWeekday ?? 1;
  const nextSplit = input.nextSplit ?? "push";
  const trainingDays = TRAINING_WEEKDAYS[input.daysPerWeek];

  // 오늘 이후 첫 운동일에 nextSplit을 놓고, 앞뒤 운동일은 순서대로 채운다.
  const anchorDay = trainingDays.find((d) => d >= todayWeekday) ?? trainingDays[0]! + 7;
  const kindByWeekday = new Map<number, TrainingSplit>();
  for (const day of trainingDays) {
    const offset = Math.round((day - anchorDay) / 1);
    // 운동일 간격이 아니라 운동 횟수 기준으로 순서를 센다.
    const anchorIndex = trainingDays.indexOf(anchorDay > 7 ? anchorDay - 7 : anchorDay);
    const dayIndex = trainingDays.indexOf(day);
    let steps = dayIndex - anchorIndex;
    if (anchorDay > 7) steps -= trainingDays.length;
    void offset;
    const idx = ((SPLIT_ORDER.indexOf(nextSplit) + steps) % 3 + 3) % 3;
    kindByWeekday.set(day, SPLIT_ORDER[idx]!);
  }

  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const kind = kindByWeekday.get(weekday);
    const isEstimate = weekday >= todayWeekday;
    if (!kind) {
      return {
        weekday,
        weekdayLabel: WEEKDAY_LABELS[weekday - 1]!,
        kind: "rest" as SplitKind,
        title: SPLIT_TITLES.rest,
        exercises: [],
        excluded: [],
        cardio: input.goal === "lose" ? "걷기 30~40분 (활동량으로 적자 보완)" : "가볍게 걷기 20분",
        isEstimate,
      };
    }
    const { exercises, excluded } = buildExercises(kind, input, weekday === todayWeekday);
    return {
      weekday,
      weekdayLabel: WEEKDAY_LABELS[weekday - 1]!,
      kind,
      title: SPLIT_TITLES[kind],
      exercises,
      excluded,
      cardio: prescription.cardio,
      isEstimate,
    };
  });
}

/** 오늘(월=1 … 일=7) 루틴. */
export function routineForWeekday(input: RoutineInput, weekday: number): SplitDay {
  const day = weeklySplit(input).find((d) => d.weekday === weekday);
  if (!day) throw new RangeError(`weekday must be 1..7, got ${weekday}`);
  return day;
}

/** 목표 변화 속도(체중 대비 %/주). */
export const TARGET_RATE_PERCENT_PER_WEEK: Record<Goal, { min: number; max: number }> = {
  lose: { min: -0.75, max: -0.25 },
  maintain: { min: -0.1, max: 0.1 },
  gain: { min: 0.1, max: 0.25 },
};

export type FeedbackStatus = "no-data" | "on-track" | "too-slow" | "too-fast";

export interface GoalFeedback {
  status: FeedbackStatus;
  actualRatePercentPerWeek: number | null;
  targetRate: { min: number; max: number };
  kcalAdjustment: number;
  volumeAdjustment: -1 | 0 | 1;
  reason: string;
}

export function goalFeedback(input: {
  goal: Goal;
  weightKg: number;
  trendKgPerWeek: number;
  trendEligible: boolean;
}): GoalFeedback {
  const targetRate = TARGET_RATE_PERCENT_PER_WEEK[input.goal];
  if (!input.trendEligible || input.weightKg <= 0) {
    return {
      status: "no-data",
      actualRatePercentPerWeek: null,
      targetRate,
      kcalAdjustment: 0,
      volumeAdjustment: 0,
      reason: "체중·식사 기록이 더 쌓이면 추세를 보고 칼로리와 루틴을 조정해요. 지금은 기본 목표를 유지해요.",
    };
  }
  const actual = Math.round((input.trendKgPerWeek / input.weightKg) * 100 * 100) / 100;
  const goalLabel = input.goal === "lose" ? "감량" : input.goal === "gain" ? "증량" : "유지";

  if (actual >= targetRate.min && actual <= targetRate.max) {
    return {
      status: "on-track",
      actualRatePercentPerWeek: actual,
      targetRate,
      kcalAdjustment: 0,
      volumeAdjustment: 0,
      reason: `주당 ${actual}%로 ${goalLabel} 목표 속도(${targetRate.min}~${targetRate.max}%) 안에 있어요. 칼로리와 루틴을 그대로 유지해요.`,
    };
  }

  const tooSlow =
    (input.goal === "lose" && actual > targetRate.max) ||
    (input.goal === "gain" && actual < targetRate.min);
  if (tooSlow) {
    const step = input.goal === "lose" ? -150 : 150;
    return {
      status: "too-slow",
      actualRatePercentPerWeek: actual,
      targetRate,
      kcalAdjustment: step,
      volumeAdjustment: input.goal === "lose" ? 0 : 1,
      reason:
        input.goal === "lose"
          ? `주당 ${actual}%로 감량이 느려요. 하루 ${Math.abs(step)}kcal를 줄이고, 근손실을 막기 위해 운동 무게는 유지해요.`
          : `주당 ${actual}%로 증량이 느려요. 하루 ${step}kcal를 늘리고 운동 볼륨을 세트 1개씩 늘려요.`,
    };
  }

  if (input.goal === "lose") {
    return {
      status: "too-fast",
      actualRatePercentPerWeek: actual,
      targetRate,
      kcalAdjustment: 150,
      volumeAdjustment: -1,
      reason: `주당 ${actual}%로 너무 빨리 빠지고 있어요. 근손실 위험이 커서 하루 150kcal를 늘리고 운동 볼륨을 세트 1개씩 줄여요.`,
    };
  }
  if (input.goal === "gain") {
    return {
      status: "too-fast",
      actualRatePercentPerWeek: actual,
      targetRate,
      kcalAdjustment: -100,
      volumeAdjustment: 0,
      reason: `주당 ${actual}%로 너무 빨리 늘고 있어요. 지방이 많이 붙을 수 있어 하루 100kcal를 줄여요.`,
    };
  }
  const step = actual > 0 ? -100 : 100;
  return {
    status: "too-fast",
    actualRatePercentPerWeek: actual,
    targetRate,
    kcalAdjustment: step,
    volumeAdjustment: 0,
    reason: `유지 목표인데 주당 ${actual}% 움직이고 있어요. 하루 ${Math.abs(step)}kcal를 ${step < 0 ? "줄여" : "늘려"} 균형을 맞춰요.`,
  };
}

export interface NutritionPlan {
  maintenanceKcal: number;
  baseTargetKcal: number;
  /** 오늘 목표(운동일/휴식일 반영, 하한 보호). */
  targetKcal: number;
  trainingDayKcal: number;
  restDayKcal: number;
  isTrainingDay: boolean;
  proteinG: number;
  /** 단백질 기준 설명(제지방량/목표체중/체중). */
  proteinBasis: string;
  /** 끼니당 단백질 권장(g). 하루 단백질을 3끼로 나눈 값. */
  proteinPerMealG: number;
  fatG: number;
  carbsG: number;
  floorApplied: boolean;
  feedback: GoalFeedback;
}

/**
 * 목적별 식단 목표 + 추세 조정.
 * - 단백질·지방은 제지방량(있으면) 또는 목표체중(BMI 25 상한) 기준이라
 *   체지방이 높은 사람에게 과하게 잡히지 않는다.
 * - 매크로 합이 목표 칼로리를 넘지 않게 지방→단백질 순으로 줄인다.
 * - 운동일/휴식일 칼로리를 나누되 주간 평균은 유지한다.
 */
export function nutritionPlan(input: {
  sex: Sex;
  weightKg: number;
  heightCm?: number;
  leanBodyMassKg?: number;
  bmrKcal: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  resistanceTraining: boolean;
  trendKgPerWeek: number;
  trendEligible: boolean;
  isTrainingDay?: boolean;
  daysPerWeek?: TrainingDaysPerWeek;
}): NutritionPlan {
  const base = dailyTarget({
    sex: input.sex,
    weightKg: input.weightKg,
    bmrKcal: input.bmrKcal,
    activityLevel: input.activityLevel,
    goal: input.goal,
    resistanceTraining: input.resistanceTraining,
  });
  const feedback = goalFeedback({
    goal: input.goal,
    weightKg: input.weightKg,
    trendKgPerWeek: input.trendKgPerWeek,
    trendEligible: input.trendEligible,
  });
  const floor = MIN_DAILY_KCAL[input.sex];
  const adjusted = base.targetKcal + feedback.kcalAdjustment;
  const weeklyAverageKcal = Math.max(floor, adjusted);

  const days = input.daysPerWeek ?? 5;
  const trainingBonus = 100;
  const restPenalty = days >= 7 ? 0 : Math.round((trainingBonus * days) / (7 - days));
  const trainingDayKcal = weeklyAverageKcal + trainingBonus;
  const restDayKcal = Math.max(floor, weeklyAverageKcal - restPenalty);
  const isTrainingDay = input.isTrainingDay ?? true;
  const targetKcal = isTrainingDay ? trainingDayKcal : restDayKcal;

  // 단백질·지방 기준 체중: 제지방량 > 목표체중(BMI 25) > 실제 체중 순.
  let basisKg = input.weightKg;
  let proteinBasis = `체중 ${input.weightKg}kg 기준`;
  let proteinPerKg = input.goal === "lose" ? 1.8 : input.goal === "gain" ? 1.6 : 1.4;
  let fatPerKg = input.goal === "gain" ? 1.0 : input.goal === "lose" ? 0.8 : 0.9;
  if (input.leanBodyMassKg && input.leanBodyMassKg > 0 && input.leanBodyMassKg < input.weightKg) {
    basisKg = input.leanBodyMassKg;
    proteinBasis = `제지방량 ${Math.round(basisKg * 10) / 10}kg 기준`;
    proteinPerKg = input.goal === "lose" ? 2.4 : input.goal === "gain" ? 2.0 : 1.8;
    fatPerKg = input.goal === "gain" ? 1.1 : input.goal === "lose" ? 0.9 : 1.0;
  } else if (input.heightCm && input.heightCm > 0) {
    const bmi25Kg = 25 * (input.heightCm / 100) ** 2;
    if (input.weightKg > bmi25Kg) {
      basisKg = bmi25Kg;
      proteinBasis = `목표체중 약 ${Math.round(basisKg)}kg 기준 (체지방이 높을 때 과하게 잡지 않아요)`;
    }
  }

  let proteinG = Math.round(basisKg * proteinPerKg);
  let fatG = Math.round(basisKg * fatPerKg);
  // 매크로 합이 목표를 넘으면 지방을 먼저, 그래도 넘으면 단백질을 줄인다.
  const minFatG = Math.round(basisKg * 0.5);
  while (proteinG * 4 + fatG * 9 > targetKcal && fatG > minFatG) fatG -= 1;
  while (proteinG * 4 + fatG * 9 > targetKcal && proteinG > 0) proteinG -= 1;
  const carbsG = Math.max(0, Math.floor((targetKcal - proteinG * 4 - fatG * 9) / 4));

  return {
    maintenanceKcal: base.maintenanceKcal,
    baseTargetKcal: base.targetKcal,
    targetKcal,
    trainingDayKcal,
    restDayKcal,
    isTrainingDay,
    proteinG,
    proteinBasis,
    proteinPerMealG: Math.round(proteinG / 3),
    fatG,
    carbsG,
    floorApplied: base.floorApplied || adjusted < floor || restDayKcal <= floor,
    feedback,
  };
}

export interface DailyPlan {
  today: SplitDay;
  week: SplitDay[];
  nutrition: NutritionPlan;
  methodNote: string;
  weakSummary: string | null;
  /** 준비도·디로드 조정 설명. 없으면 null. */
  readinessNote: string | null;
  /** 다음 운동일 분할 제목. */
  nextSplitTitle: string;
}

export function dailyPlan(input: {
  sex: Sex;
  ageYears?: number;
  heightCm?: number;
  leanBodyMassKg?: number;
  weightKg: number;
  bmrKcal: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  experience: ExperienceLevel;
  equipment: Equipment;
  daysPerWeek: TrainingDaysPerWeek;
  segmental?: SegmentalMuscle;
  trendKgPerWeek: number;
  trendEligible: boolean;
  weekday: number;
  nextSplit?: TrainingSplit;
  readiness?: Readiness;
  painAreas?: PainArea[];
  deload?: boolean;
}): DailyPlan {
  const isTrainingDay = TRAINING_WEEKDAYS[input.daysPerWeek].includes(input.weekday);
  const nutrition = nutritionPlan({
    ...input,
    resistanceTraining: true,
    isTrainingDay,
    daysPerWeek: input.daysPerWeek,
  });
  const routineInput: RoutineInput = {
    goal: input.goal,
    experience: input.experience,
    equipment: input.equipment,
    daysPerWeek: input.daysPerWeek,
    weightKg: input.weightKg,
    sex: input.sex,
    ageYears: input.ageYears,
    segmental: input.segmental,
    volumeAdjustment: nutrition.feedback.volumeAdjustment,
    todayWeekday: input.weekday,
    nextSplit: input.nextSplit,
    readiness: input.readiness,
    painAreas: input.painAreas,
    deload: input.deload,
  };
  const week = weeklySplit(routineInput);
  const today = week.find((d) => d.weekday === input.weekday);
  if (!today) throw new RangeError(`weekday must be 1..7, got ${input.weekday}`);
  let weakSummary: string | null = null;
  if (input.segmental) {
    const focus = exerciseFocus(input.segmental);
    const parts: string[] = [];
    if (focus.weakRegions.length > 0) {
      parts.push(
        `약한 부위 ${focus.weakRegions.map((w) => `${w.label} ${w.percentOfStandard}%`).join(" · ")} — 해당 종목 중 최대 ${MAX_WEAK_BONUS_EXERCISES}개까지 세트를 1개 더해요.`,
      );
    }
    if (focus.imbalances.length > 0) {
      parts.push(
        `좌우 차이 ${focus.imbalances.map((i) => `${i.pair} ${i.differencePercent}%p`).join(" · ")} — 약한 쪽부터 시작하고 반대쪽은 같은 횟수만 해요.`,
      );
    }
    weakSummary = parts.length > 0 ? parts.join(" ") : "부위별 근육량이 고른 편이에요. 기본 분할대로 진행해요.";
  }
  const readiness = readinessAdjustment(input.readiness, input.deload ?? false);
  return {
    today,
    week,
    nutrition,
    methodNote: goalPrescription(input.goal, input.experience).methodNote,
    weakSummary,
    readinessNote: today.kind === "rest" ? null : readiness.note,
    nextSplitTitle: SPLIT_TITLES[input.nextSplit ?? "push"],
  };
}
