/**
 * 인바디·체중 추세 기반 운동 루틴 추천 엔진.
 *
 * 원칙(ECC 기획 검토 반영):
 * - 인바디는 "어디를 더 할지"(약한 부위·좌우 불균형)와 시작 무게의
 *   대략적인 범위만 정한다. 실제 무게는 보정 세트(RIR 2~3)와 수행
 *   기록의 이중 점진으로 확정한다. 수치만으로 무게를 단정하지 않는다.
 * - 체중은 하루 값이 아니라 7~14일 추세로만 판단한다. 목표 변화 속도
 *   대비 실제 추세가 벗어나면 칼로리를 단계적으로(±100~200kcal) 조정하고
 *   운동 볼륨도 함께 조정한다. 칼로리 하한은 어떤 경우에도 지킨다.
 * - 분할은 3분할(가슴+어깨전면+삼두 / 등+어깨후면+이두 /
 *   하체+어깨측면)을 기본으로, 주당 일수에 따라 배치한다.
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
export type TrainingDaysPerWeek = 3 | 4 | 5;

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

export const SPLIT_TITLES: Record<SplitKind, string> = {
  push: "가슴 · 어깨 전면 · 삼두",
  pull: "등 · 어깨 후면 · 이두",
  legs: "하체 · 어깨 측면",
  rest: "휴식 · 가벼운 유산소",
};

/** 요일 배치(월=1 … 일=7). 5일은 사용자 지정 3분할 5일 그대로다. */
const WEEK_LAYOUT: Record<TrainingDaysPerWeek, SplitKind[]> = {
  3: ["push", "rest", "pull", "rest", "legs", "rest", "rest"],
  4: ["push", "pull", "rest", "legs", "push", "rest", "rest"],
  5: ["push", "pull", "legs", "push", "pull", "rest", "rest"],
};

export const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"] as const;

export interface ExercisePrescription {
  name: string;
  /** 주동근. 화면 표시와 약한 부위 매칭에 쓴다. */
  muscle: string;
  sets: number;
  repRange: [number, number];
  restSec: number;
  /**
   * 인바디·체중 기준 시작 무게 범위(kg). 맨몸 운동이면 null.
   * 이 범위 안에서 보정 세트로 실제 무게를 확정한다.
   */
  startWeightKg: { min: number; max: number } | null;
  /** 약한 부위라 세트를 추가했는지. */
  weakRegionBonus: boolean;
  note: string;
}

export interface SplitDay {
  /** 월=1 … 일=7 */
  weekday: number;
  weekdayLabel: string;
  kind: SplitKind;
  title: string;
  exercises: ExercisePrescription[];
  cardio: string;
}

interface CatalogExercise {
  name: string;
  muscle: string;
  /** 체중 대비 시작 무게 비율(입문 기준). 맨몸이면 null. */
  bodyweightRatio: number | null;
  /** 부위별 근육량과 연결되는 부위. 약하면 세트 추가·무게 하향. */
  region?: BodyRegion | "arms" | "legs";
  unilateral?: boolean;
  note: string;
}

const CATALOG: Record<Exclude<SplitKind, "rest">, Record<Equipment, CatalogExercise[]>> = {
  push: {
    gym: [
      { name: "바벨 벤치프레스", muscle: "가슴", bodyweightRatio: 0.45, region: "trunk", note: "어깨가 아프면 덤벨 프레스로 바꿔요." },
      { name: "인클라인 덤벨 프레스", muscle: "가슴 상부", bodyweightRatio: 0.16, region: "trunk", note: "한쪽씩 무게를 맞춰 좌우 차이를 확인해요." },
      { name: "머신 숄더 프레스", muscle: "어깨 전면", bodyweightRatio: 0.25, region: "arms", note: "허리를 과하게 젖히지 않아요." },
      { name: "케이블 푸시다운", muscle: "삼두", bodyweightRatio: 0.2, region: "arms", note: "팔꿈치를 몸통에 붙이고 끝까지 펴요." },
    ],
    home: [
      { name: "덤벨 플로어 프레스", muscle: "가슴", bodyweightRatio: 0.16, region: "trunk", note: "바닥에 닿으면 잠깐 멈춰요." },
      { name: "인클라인 푸시업", muscle: "가슴 상부", bodyweightRatio: null, region: "trunk", note: "쉬우면 발을 올려요." },
      { name: "덤벨 숄더 프레스", muscle: "어깨 전면", bodyweightRatio: 0.1, region: "arms", note: "앉아서 하면 허리 부담이 줄어요." },
      { name: "덤벨 킥백", muscle: "삼두", bodyweightRatio: 0.05, region: "arms", note: "반동 없이 천천히 펴요." },
    ],
    bodyweight: [
      { name: "푸시업", muscle: "가슴", bodyweightRatio: null, region: "trunk", note: "무릎을 대도 돼요. 자세가 먼저예요." },
      { name: "파이크 푸시업", muscle: "어깨 전면", bodyweightRatio: null, region: "arms", note: "엉덩이를 높이 들고 머리를 바닥 쪽으로 내려요." },
      { name: "의자 딥스", muscle: "삼두", bodyweightRatio: null, region: "arms", note: "어깨가 아프면 범위를 줄여요." },
    ],
  },
  pull: {
    gym: [
      { name: "랫풀다운", muscle: "등 (광배)", bodyweightRatio: 0.5, region: "trunk", note: "가슴을 펴고 팔꿈치를 아래로 당겨요." },
      { name: "시티드 케이블 로우", muscle: "등 (중부)", bodyweightRatio: 0.45, region: "trunk", note: "견갑을 모으며 당겨요." },
      { name: "리버스 펙덱 플라이", muscle: "어깨 후면", bodyweightRatio: 0.2, region: "arms", note: "가볍게, 반동 없이 해요." },
      { name: "덤벨 컬", muscle: "이두", bodyweightRatio: 0.08, region: "arms", unilateral: true, note: "약한 팔부터 시작해 횟수를 맞춰요." },
    ],
    home: [
      { name: "원암 덤벨 로우", muscle: "등", bodyweightRatio: 0.18, region: "trunk", unilateral: true, note: "약한 쪽부터, 반대쪽은 같은 횟수만 해요." },
      { name: "덤벨 데드리프트", muscle: "등 · 후면사슬", bodyweightRatio: 0.3, region: "legs", note: "허리를 곧게 유지해요." },
      { name: "벤트오버 레터럴 레이즈", muscle: "어깨 후면", bodyweightRatio: 0.04, region: "arms", note: "아주 가볍게 시작해요." },
      { name: "덤벨 컬", muscle: "이두", bodyweightRatio: 0.08, region: "arms", unilateral: true, note: "약한 팔부터 시작해요." },
    ],
    bodyweight: [
      { name: "테이블 로우", muscle: "등", bodyweightRatio: null, region: "trunk", note: "몸을 곧게 유지하고 가슴을 테이블 쪽으로 당겨요." },
      { name: "슈퍼맨 홀드", muscle: "등 · 후면사슬", bodyweightRatio: null, region: "trunk", note: "허리가 아프면 범위를 줄여요." },
      { name: "리버스 스노우 엔젤", muscle: "어깨 후면", bodyweightRatio: null, region: "arms", note: "천천히, 견갑을 모으며 해요." },
      { name: "타월 컬 (등척성)", muscle: "이두", bodyweightRatio: null, region: "arms", note: "수건을 밟고 20초씩 당겨 버텨요." },
    ],
  },
  legs: {
    gym: [
      { name: "레그 프레스", muscle: "하체 전체", bodyweightRatio: 1.1, region: "legs", note: "무릎이 아프면 발 위치를 위로 올려요." },
      { name: "루마니안 데드리프트", muscle: "햄스트링 · 둔근", bodyweightRatio: 0.55, region: "legs", note: "엉덩이를 뒤로 빼며 내려가요." },
      { name: "레그 익스텐션", muscle: "대퇴사두", bodyweightRatio: 0.3, region: "legs", note: "무릎 통증이 있으면 가볍게 해요." },
      { name: "덤벨 레터럴 레이즈", muscle: "어깨 측면", bodyweightRatio: 0.05, region: "arms", note: "팔꿈치를 살짝 굽히고 어깨 높이까지만 올려요." },
      { name: "카프 레이즈", muscle: "종아리", bodyweightRatio: 0.5, region: "legs", note: "끝 지점에서 1초 멈춰요." },
    ],
    home: [
      { name: "고블릿 스쿼트", muscle: "하체 전체", bodyweightRatio: 0.2, region: "legs", note: "덤벨을 가슴 앞에 들고 앉아요." },
      { name: "덤벨 루마니안 데드리프트", muscle: "햄스트링 · 둔근", bodyweightRatio: 0.25, region: "legs", note: "엉덩이를 뒤로 빼며 내려가요." },
      { name: "스플릿 스쿼트", muscle: "대퇴사두 · 둔근", bodyweightRatio: 0.1, region: "legs", unilateral: true, note: "약한 다리부터, 반대쪽은 같은 횟수만 해요." },
      { name: "덤벨 레터럴 레이즈", muscle: "어깨 측면", bodyweightRatio: 0.05, region: "arms", note: "반동 없이 올려요." },
    ],
    bodyweight: [
      { name: "스쿼트", muscle: "하체 전체", bodyweightRatio: null, region: "legs", note: "의자에 앉았다 일어나듯 해요." },
      { name: "글루트 브리지", muscle: "둔근 · 햄스트링", bodyweightRatio: null, region: "legs", note: "위에서 1초 조여요." },
      { name: "스플릿 스쿼트 (맨몸)", muscle: "대퇴사두 · 둔근", bodyweightRatio: null, region: "legs", unilateral: true, note: "약한 다리부터 해요." },
      { name: "벽 레터럴 레이즈 (등척성)", muscle: "어깨 측면", bodyweightRatio: null, region: "arms", note: "벽을 옆으로 밀며 20초 버텨요." },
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

const EXPERIENCE_FACTOR: Record<ExperienceLevel, number> = {
  beginner: 1,
  intermediate: 1.5,
  advanced: 2.1,
};

function roundToPlate(kg: number): number {
  return Math.max(2.5, Math.round(kg / 2.5) * 2.5);
}

/**
 * 시작 무게 범위. 체중 비율 × 경력 계수 × 부위 근육량 보정으로
 * 대략적인 구간만 제시하고, 확정은 보정 세트로 한다.
 */
export function startWeightRange(input: {
  bodyweightRatio: number;
  weightKg: number;
  experience: ExperienceLevel;
  /** 해당 부위 근육량 표준 대비 %. 없으면 100으로 본다. */
  segmentalPercent?: number;
}): { min: number; max: number } {
  const segmentalFactor = Math.min(1.15, Math.max(0.8, (input.segmentalPercent ?? 100) / 100));
  const center =
    input.bodyweightRatio * input.weightKg * EXPERIENCE_FACTOR[input.experience] * segmentalFactor;
  return { min: roundToPlate(center * 0.8), max: roundToPlate(center * 1.2) };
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
  /** 인바디 부위별 근육량(표준 대비 %). 없으면 약한 부위 보정 없이 기본 루틴. */
  segmental?: SegmentalMuscle;
  /** 체중 추세 피드백에서 온 볼륨 조정(-1 줄이기, 0 유지, 1 늘리기). */
  volumeAdjustment?: -1 | 0 | 1;
}

/** 주간 분할표(월~일). 약한 부위 종목은 세트를 1개 추가한다. */
export function weeklySplit(input: RoutineInput): SplitDay[] {
  const prescription = goalPrescription(input.goal, input.experience);
  const volume = input.volumeAdjustment ?? 0;
  return WEEK_LAYOUT[input.daysPerWeek].map((kind, index) => {
    const weekday = index + 1;
    if (kind === "rest") {
      return {
        weekday,
        weekdayLabel: WEEKDAY_LABELS[index]!,
        kind,
        title: SPLIT_TITLES.rest,
        exercises: [],
        cardio: input.goal === "lose" ? "걷기 30~40분 (활동량으로 적자 보완)" : "가볍게 걷기 20분",
      };
    }
    const exercises = CATALOG[kind][input.equipment].map((exercise) => {
      const weak = isWeakRegion(input.segmental, exercise.region);
      const sets = Math.max(
        1,
        prescription.setsPerExercise + (weak ? 1 : 0) + volume,
      );
      return {
        name: exercise.name,
        muscle: exercise.muscle,
        sets,
        repRange: prescription.repRange,
        restSec: prescription.restSec,
        startWeightKg:
          exercise.bodyweightRatio === null
            ? null
            : startWeightRange({
                bodyweightRatio: exercise.bodyweightRatio,
                weightKg: input.weightKg,
                experience: input.experience,
                segmentalPercent: segmentalPercentFor(input.segmental, exercise.region),
              }),
        weakRegionBonus: weak,
        note: weak
          ? `${exercise.note} 인바디에서 약한 부위라 세트를 1개 더해요.`
          : exercise.note,
      } satisfies ExercisePrescription;
    });
    return {
      weekday,
      weekdayLabel: WEEKDAY_LABELS[index]!,
      kind,
      title: SPLIT_TITLES[kind],
      exercises,
      cardio: prescription.cardio,
    };
  });
}

/** 오늘(월=1 … 일=7) 루틴. */
export function routineForWeekday(input: RoutineInput, weekday: number): SplitDay {
  const day = weeklySplit(input).find((d) => d.weekday === weekday);
  if (!day) throw new RangeError(`weekday must be 1..7, got ${weekday}`);
  return day;
}

/** 목표 변화 속도(체중 대비 %/주). 이 범위 안이면 조정하지 않는다. */
export const TARGET_RATE_PERCENT_PER_WEEK: Record<Goal, { min: number; max: number }> = {
  lose: { min: -0.75, max: -0.25 },
  maintain: { min: -0.1, max: 0.1 },
  gain: { min: 0.1, max: 0.25 },
};

export type FeedbackStatus = "no-data" | "on-track" | "too-slow" | "too-fast";

export interface GoalFeedback {
  status: FeedbackStatus;
  /** 실제 추세(체중 대비 %/주). 데이터 부족이면 null. */
  actualRatePercentPerWeek: number | null;
  targetRate: { min: number; max: number };
  /** 칼로리 조정 제안(kcal/일). 하한 보호는 nutritionPlan에서 적용한다. */
  kcalAdjustment: number;
  /** 운동 볼륨 조정 제안(-1 세트 줄이기, 0 유지, 1 늘리기). */
  volumeAdjustment: -1 | 0 | 1;
  reason: string;
}

/**
 * 체중 추세 피드백 루프. 목표 속도보다 느리면 칼로리를 단계적으로
 * 조정하고, 너무 빠르면 근손실·지방 과다를 막기 위해 되돌린다.
 * 추세 자격(기록 충분)이 없으면 조정하지 않는다.
 */
export function goalFeedback(input: {
  goal: Goal;
  weightKg: number;
  trendKgPerWeek: number;
  /** assessWeightTrend의 eligible. 기록이 부족하면 false. */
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

  // 목표 방향으로 너무 느린 경우(감량인데 안 빠짐, 증량인데 안 늠, 유지인데 움직임)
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

  // 너무 빠른 경우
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
  // 유지인데 움직이는 경우: 움직이는 반대 방향으로 소폭 조정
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
  /** 추세 조정 전 기본 목표. */
  baseTargetKcal: number;
  /** 추세 피드백을 반영한 최종 목표(하한 보호 적용). */
  targetKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  floorApplied: boolean;
  feedback: GoalFeedback;
}

/**
 * 목적별 식단 목표 + 추세 조정. 단백질은 체중 기준, 지방은 체중당
 * 0.8g(감량)~1.0g(증량), 나머지는 탄수화물로 채운다.
 */
export function nutritionPlan(input: {
  sex: Sex;
  weightKg: number;
  bmrKcal: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  resistanceTraining: boolean;
  trendKgPerWeek: number;
  trendEligible: boolean;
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
  const targetKcal = Math.max(floor, adjusted);
  const fatPerKg = input.goal === "gain" ? 1.0 : input.goal === "lose" ? 0.8 : 0.9;
  const fatG = Math.round(input.weightKg * fatPerKg);
  const carbsG = Math.max(
    0,
    Math.round((targetKcal - base.proteinG * 4 - fatG * 9) / 4),
  );
  return {
    maintenanceKcal: base.maintenanceKcal,
    baseTargetKcal: base.targetKcal,
    targetKcal,
    proteinG: base.proteinG,
    fatG,
    carbsG,
    floorApplied: base.floorApplied || adjusted < floor,
    feedback,
  };
}

export interface DailyPlan {
  today: SplitDay;
  week: SplitDay[];
  nutrition: NutritionPlan;
  methodNote: string;
  weakSummary: string | null;
}

/** 오늘의 루틴 + 주간 분할 + 식단 목표를 한 번에 계산한다. */
export function dailyPlan(input: {
  sex: Sex;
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
  /** 월=1 … 일=7 */
  weekday: number;
}): DailyPlan {
  const nutrition = nutritionPlan({ ...input, resistanceTraining: true });
  const routineInput: RoutineInput = {
    goal: input.goal,
    experience: input.experience,
    equipment: input.equipment,
    daysPerWeek: input.daysPerWeek,
    weightKg: input.weightKg,
    segmental: input.segmental,
    volumeAdjustment: nutrition.feedback.volumeAdjustment,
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
        `약한 부위 ${focus.weakRegions.map((w) => `${w.label} ${w.percentOfStandard}%`).join(" · ")} — 해당 종목 세트를 1개 더해요.`,
      );
    }
    if (focus.imbalances.length > 0) {
      parts.push(
        `좌우 차이 ${focus.imbalances.map((i) => `${i.pair} ${i.differencePercent}%p`).join(" · ")} — 약한 쪽부터 시작하고 반대쪽은 같은 횟수만 해요.`,
      );
    }
    weakSummary = parts.length > 0 ? parts.join(" ") : "부위별 근육량이 고른 편이에요. 기본 분할대로 진행해요.";
  }
  return {
    today,
    week,
    nutrition,
    methodNote: goalPrescription(input.goal, input.experience).methodNote,
    weakSummary,
  };
}
