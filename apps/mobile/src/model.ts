import {
  assessWeightTrend,
  dailyPlan,
  dailyTarget,
  estimateBmr,
  exerciseFocus,
  nextWorkingWeight,
  planNextTwoMeals,
  type ActivityLevel,
  type BodyRegion,
  type DailyPlan,
  type Equipment,
  type ExperienceLevel,
  type TrainingDaysPerWeek,
  type ExerciseFocus,
  type Goal,
  type MealSlot,
  type NextTwoMealsPlan,
  type PainArea,
  type Readiness,
  type TrainingSplit,
  type SegmentalMuscle,
  type Sex,
  type WeightTrend,
} from '../../../packages/domain/src/index.ts';

export interface Profile {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  resistanceTraining: boolean;
}

export type MealLabel = '아침' | '점심' | '저녁' | '간식';

export type Portion = '적게' | '보통' | '많이';

/** 양 조절 칩 배율. 보통 기준 입력값에 곱해 최종 기록값을 만든다. */
export const PORTION_FACTOR: Record<Portion, number> = { 적게: 0.7, 보통: 1, 많이: 1.3 };

export interface MealRecord {
  id: string;
  label: MealLabel;
  name: string;
  kcal: number;
  proteinG: number;
  /** 로컬 날짜 YYYY-MM-DD */
  dateKey: string;
  createdAt: number;
  /** 음식 사진. 기기 파일 URI 또는 data URI. AI 분석 전 단계라 값은 사용자가 확정한다. */
  photoUri?: string;
  portion?: Portion;
  /** 검색·영양성분표로 기록한 경우의 추가 영양소. 모르면 생략 */
  carbsG?: number;
  fatG?: number;
  sodiumMg?: number;
  /** 값의 출처. 예: 내장 음식 데이터, 식약처 식품영양성분DB, 영양성분표, 직접 입력 */
  source?: string;
}

export interface WeightRecord {
  id: string;
  dateKey: string;
  weightKg: number;
  createdAt: number;
}

export interface InBodyRecord {
  id: string;
  dateKey: string;
  weightKg: number;
  skeletalMuscleKg: number;
  bodyFatPercent: number;
  /** 부위별 근육량, 표준 대비 % */
  segmental: SegmentalMuscle;
  createdAt: number;
  /** 결과지 사진. OCR 연동 전에는 첨부만 하고 숫자는 사용자가 확인한다. */
  photoUri?: string;
}

/** 건강정보 처리 동의. 민감정보라 일반 이용 동의와 분리해 받는다. */
export interface HealthConsent {
  /** 건강·식사 기록을 기기에 저장하고 계산에 쓰는 것에 대한 동의 */
  agreedAt: number;
  /** 사진 분석 등 외부 전송이 생기면 별도 동의를 다시 받는다. */
  version: number;
}

export const HEALTH_CONSENT_VERSION = 1;

/** 데이터 내보내기(JSON) 페이로드. 사진 원본은 용량 때문에 제외하고 존재 여부만 남긴다. */
export function buildExportPayload(state: {
  profile: Profile | null;
  records: MealRecord[];
  weights: WeightRecord[];
  inbodies: InBodyRecord[];
  exercises: ExerciseRecord[];
  performances?: PerformanceRecord[];
  routineSettings?: RoutineSettings;
  consent: HealthConsent | null;
}): string {
  const stripPhoto = <T extends { photoUri?: string }>(item: T) => ({
    ...item,
    photoUri: item.photoUri ? '(사진 있음, 내보내기에서 제외)' : undefined,
  });
  return JSON.stringify(
    {
      앱: '다음두끼',
      내보낸시각: new Date().toISOString(),
      동의: state.consent,
      프로필: state.profile,
      끼니기록: state.records.map(stripPhoto),
      체중기록: state.weights,
      인바디기록: state.inbodies.map(stripPhoto),
      운동기록: state.exercises,
      수행기록: state.performances ?? [],
      루틴설정: state.routineSettings ?? null,
    },
    null,
    2,
  );
}

export interface ExerciseRecord {
  id: string;
  dateKey: string;
  name: string;
  minutes: number;
  /** 평소 활동량에 포함되지 않은 추가 운동 추정 소모(kcal) */
  extraKcal: number;
  createdAt: number;
}

/** 인바디 체중·체지방률에서 제지방량을 도출한다. */
export function leanBodyMassOf(inbody: InBodyRecord): number {
  return Math.round(inbody.weightKg * (1 - inbody.bodyFatPercent / 100) * 10) / 10;
}

export const MAIN_MEALS: Array<Exclude<MealLabel, '간식'>> = ['아침', '점심', '저녁'];

/** 기본 배분: 아침 25% · 점심 35% · 저녁 30% · 간식 예약 10% */
const SHARE: Record<MealLabel, number> = { 아침: 0.25, 점심: 0.35, 저녁: 0.3, 간식: 0.1 };

export function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface DayView {
  bmrKcal: number;
  maintenanceKcal: number;
  targetKcal: number;
  proteinG: number;
  floorApplied: boolean;
  consumedKcal: number;
  consumedProteinG: number;
  plan: NextTwoMealsPlan;
}

function slot(
  label: Exclude<MealLabel, '간식'>,
  dayOffset: 0 | 1,
  targetKcal: number,
  proteinG: number,
): MealSlot {
  return {
    id: `${dayOffset}-${label}`,
    label: dayOffset === 1 ? `내일 ${label}` : label,
    baselineKcal: Math.round(targetKcal * SHARE[label]),
    baselineProteinG: Math.round(proteinG * SHARE[label]),
    dayOffset,
  };
}

/**
 * 오늘 기록에서 다음 두 끼니 계획을 도출한다. 추천은 저장하지 않고
 * 기록이 바뀔 때마다 이 함수로 다시 계산한다.
 */
export interface DayExtras {
  /** 인바디 제지방량(kg). 있으면 기초대사량을 체성분 기준으로 다시 계산한다. */
  leanBodyMassKg?: number;
  /** 오늘 추가 운동 추정 소모(kcal). 엔진이 50%까지만 예산에 반영한다. */
  exerciseExtraKcal?: number;
  /** 사용자가 "안 먹었어요"로 확인한 끼니. 0 기록과 구분해 다음 슬롯에서 제외한다. */
  skippedLabels?: MealLabel[];
  /** 루틴 식단 목표(운동일/휴식일·제지방 단백질)를 다음 두 끼 계산에 연결한다. */
  targetKcalOverride?: number;
  proteinGOverride?: number;
}

export type MealSituation = '집밥' | '편의점' | '배달';
export const MEAL_SITUATIONS: MealSituation[] = ['집밥', '편의점', '배달'];

/** 출처별 신뢰도 표시. 수치가 어디서 왔는지 화면에서 바로 읽히게 한다. */
export function sourceReliability(source?: string): { label: string; detail: string } {
  if (!source) return { label: '출처 없음', detail: '값의 근거를 알 수 없어요' };
  if (source.includes('식약처')) return { label: '신뢰도 높음', detail: '식약처 식품영양성분DB 값' };
  if (source.includes('영양성분표')) return { label: '신뢰도 높음', detail: '포장지 영양성분표 환산값' };
  if (source.includes('AI')) return { label: '신뢰도 낮음', detail: 'AI 추정이라 양 확인이 필요해요' };
  if (source.includes('직접')) return { label: '사용자 확인', detail: '직접 입력한 값' };
  return { label: '추정치', detail: '내장 음식 데이터 추정치' };
}

/** 시간이 지났는데 기록이 없는 끼니. 확인 전까지 0으로 계산하지 않는다. */
export function missingMealLabels(
  records: MealRecord[], dateKey: string, hour: number, skipped: MealLabel[] = [],
): Array<Exclude<MealLabel, '간식'>> {
  const done = new Set(records.filter((r) => r.dateKey === dateKey).map((r) => r.label));
  const due: Array<[Exclude<MealLabel, '간식'>, number]> = [['아침', 10], ['점심', 15], ['저녁', 21]];
  return due.filter(([label, endHour]) => hour >= endHour && !done.has(label) && !skipped.includes(label))
    .map(([label]) => label);
}

export function buildDayView(
  profile: Profile,
  records: MealRecord[],
  dateKey: string,
  extras: DayExtras = {},
): DayView {
  const bmr = estimateBmr({ ...profile, leanBodyMassKg: extras.leanBodyMassKg });
  const baseTarget = dailyTarget({
    sex: profile.sex,
    weightKg: profile.weightKg,
    bmrKcal: bmr.kcal,
    activityLevel: profile.activityLevel,
    goal: profile.goal,
    resistanceTraining: profile.resistanceTraining,
  });
  const target = {
    ...baseTarget,
    targetKcal: extras.targetKcalOverride ?? baseTarget.targetKcal,
    proteinG: extras.proteinGOverride ?? baseTarget.proteinG,
  };

  const today = records.filter((r) => r.dateKey === dateKey);
  const consumedKcal = today.reduce((sum, r) => sum + r.kcal, 0);
  const consumedProteinG = today.reduce((sum, r) => sum + r.proteinG, 0);
  const snackEaten = today.filter((r) => r.label === '간식').reduce((sum, r) => sum + r.kcal, 0);
  const snackProteinEaten = today
    .filter((r) => r.label === '간식')
    .reduce((sum, r) => sum + r.proteinG, 0);

  const doneLabels = new Set<MealLabel>([...today.map((r) => r.label), ...(extras.skippedLabels ?? [])]);
  const remainingToday = MAIN_MEALS.filter((label) => !doneLabels.has(label));
  const slots: MealSlot[] = remainingToday
    .slice(0, 2)
    .map((label) => slot(label, 0, target.targetKcal, target.proteinG));
  for (const label of MAIN_MEALS) {
    if (slots.length >= 2) break;
    slots.push(slot(label, 1, target.targetKcal, target.proteinG));
  }

  const plan = planNextTwoMeals({
    dailyKcal: target.targetKcal,
    dailyProteinG: target.proteinG,
    consumedKcal,
    consumedProteinG,
    snackReserveKcal: Math.max(0, Math.round(target.targetKcal * SHARE.간식) - snackEaten),
    snackReserveProteinG: Math.max(0, Math.round(target.proteinG * SHARE.간식) - snackProteinEaten),
    nextMeals: [slots[0], slots[1]],
    exerciseExtraKcal: extras.exerciseExtraKcal,
  });

  return {
    bmrKcal: bmr.kcal,
    maintenanceKcal: target.maintenanceKcal,
    targetKcal: target.targetKcal,
    proteinG: target.proteinG,
    floorApplied: target.floorApplied,
    consumedKcal,
    consumedProteinG,
    plan,
  };
}

/** 메뉴 조합 제안. 상황 태그(집밥/편의점/배달)별로 실행 가능한 조합을 준다. */
export function menuSuggestions(
  kcal: number, proteinG: number, situation: MealSituation = '집밥',
): string[] {
  const rice = kcal >= 650 ? '한 공기' : kcal >= 520 ? '2/3 공기' : '반 공기';
  if (situation === '편의점') {
    return proteinG >= 30
      ? ['닭가슴살 도시락 + 삶은 계란 1개', '참치 삼각김밥 1개 + 단백질 음료 + 샐러드']
      : ['계란·참치 김밥 + 두유 한 팩', '그릭요거트 + 삶은 계란 2개 + 과일'];
  }
  if (situation === '배달') {
    return proteinG >= 30
      ? [`순두부찌개 또는 닭갈비 1인분, 밥은 ${rice}, 튀김은 빼고`, '연어 포케 또는 닭가슴살 샐러드 + 현미밥 추가']
      : [`김치찌개 1인분, 밥은 ${rice}, 반찬은 나물 위주`, '닭가슴살 샌드위치 + 아메리카노'];
  }
  if (proteinG >= 40) {
    return [
      `닭가슴살·두부 덮밥 + 채소 반찬 (단백질 ${proteinG}g 맞추기)`,
      `연어 또는 고등어 구이 정식, 밥은 ${rice}`,
    ];
  }
  if (proteinG >= 28) {
    return [
      '계란·참치 김밥 + 두유 한 팩',
      `순두부찌개 + 밥 ${rice}, 반찬은 나물 위주`,
    ];
  }
  return [
    '그릭요거트 + 삶은 계란 2개 + 과일',
    '닭가슴살 샌드위치 + 아메리카노',
  ];
}

function daysBetween(a: string, b: string): number {
  const ms = new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime();
  return Math.round(ms / 86400000);
}

export interface WeightView {
  /** 최근 14일 체중 기록, 오래된 순 */
  recent: WeightRecord[];
  trend: WeightTrend;
  /** 추세 문장. 하루 값으로 판단하지 않는다. */
  summary: string;
}

/**
 * 체중 추세 화면용 파생값. 기록 완성도는 최근 14일 중 끼니 2개 이상
 * 기록한 날로 세고, 측정 간격은 실제 날짜 차이 평균을 쓴다.
 */
export function buildWeightView(
  weights: WeightRecord[],
  meals: MealRecord[],
  dateKey: string,
): WeightView {
  const recent = weights
    .filter((w) => daysBetween(w.dateKey, dateKey) >= 0 && daysBetween(w.dateKey, dateKey) < 14)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const mealsByDay = new Map<string, number>();
  for (const meal of meals) {
    if (daysBetween(meal.dateKey, dateKey) >= 0 && daysBetween(meal.dateKey, dateKey) < 14) {
      mealsByDay.set(meal.dateKey, (mealsByDay.get(meal.dateKey) ?? 0) + 1);
    }
  }
  const completeRecordDaysLast14 = [...mealsByDay.values()].filter((count) => count >= 2).length;

  const intervalDays =
    recent.length >= 2
      ? Math.max(1, daysBetween(recent[0].dateKey, recent[recent.length - 1].dateKey) / (recent.length - 1))
      : 1;

  const trend = assessWeightTrend({
    completeRecordDaysLast14,
    weighInsLast14: recent.length,
    weightsKg: recent.map((w) => w.weightKg),
    intervalDays,
  });

  let summary: string;
  if (recent.length < 4) {
    summary = '체중 기록이 4개 이상 쌓이면 추세를 보여줘요. 하루 값은 수분으로 ±0.5kg 출렁이는 게 정상이에요.';
  } else if (Math.abs(trend.trendKgPerWeek) < 0.1) {
    summary = '최근 추세는 거의 그대로예요. 목표를 바꿀 신호는 아직 없어요.';
  } else {
    summary = `최근 추세는 주당 약 ${Math.abs(trend.trendKgPerWeek).toFixed(2)}kg ${
      trend.trendKgPerWeek < 0 ? '줄어드는' : '늘어나는'
    } 방향이에요.`;
  }
  if (!trend.eligible && recent.length >= 4) {
    summary += ' 기록이 더 쌓이면 목표 칼로리 보정까지 이어져요.';
  }

  return { recent, trend, summary };
}

export interface RoutineItem {
  regionLabel: string;
  exercise: string;
  prescription: string;
}

const REGION_EXERCISES: Record<BodyRegion, string[]> = {
  leftArm: ['한 팔 덤벨 로우 (왼팔 먼저)', '덤벨 컬'],
  rightArm: ['한 팔 덤벨 로우 (오른팔 먼저)', '덤벨 컬'],
  trunk: ['데드버그', '플랭크'],
  leftLeg: ['스플릿 스쿼트 (왼다리 먼저)', '레그 프레스'],
  rightLeg: ['스플릿 스쿼트 (오른다리 먼저)', '레그 프레스'],
};

/**
 * 약한 부위 기반 오늘 루틴. 무게는 단정하지 않고 보정 세트 기준으로
 * 안내한다. 인바디 기록이 없으면 전신 기본 루틴을 준다.
 */
export function todayRoutine(inbody: InBodyRecord | null): { focus: ExerciseFocus | null; items: RoutineItem[] } {
  if (!inbody) {
    return {
      focus: null,
      items: [
        { regionLabel: '전신', exercise: '스쿼트 또는 레그 프레스', prescription: '2세트 · 8~12회 · 2~3개 더 할 수 있을 때 멈추기' },
        { regionLabel: '전신', exercise: '푸시업 또는 체스트 프레스', prescription: '2세트 · 8~12회 · 2~3개 더 할 수 있을 때 멈추기' },
        { regionLabel: '전신', exercise: '랫풀다운 또는 밴드 로우', prescription: '2세트 · 8~12회 · 2~3개 더 할 수 있을 때 멈추기' },
      ],
    };
  }
  const focus = exerciseFocus(inbody.segmental);
  const items: RoutineItem[] = [];
  for (const weak of focus.weakRegions.slice(0, 3)) {
    for (const exercise of REGION_EXERCISES[weak.region].slice(0, 1)) {
      items.push({
        regionLabel: `${weak.label} (표준의 ${weak.percentOfStandard}%)`,
        exercise,
        prescription: '3세트 · 8~12회 · 가볍게 시작해 2~3개 더 할 수 있을 때 멈추기',
      });
    }
  }
  if (items.length === 0) {
    items.push(
      { regionLabel: '전신', exercise: '스쿼트 또는 레그 프레스', prescription: '2세트 · 8~12회' },
      { regionLabel: '전신', exercise: '랫풀다운 또는 밴드 로우', prescription: '2세트 · 8~12회' },
    );
  }
  items.push({
    regionLabel: '마무리',
    exercise: '가볍게 걷기',
    prescription: '10분 · 숨이 약간 찰 정도',
  });
  return { focus, items };
}

/** 루틴 설정. 기본은 3분할 주 5일(월 가슴·어깨전면·삼두 … 금 등·어깨후면·이두). */
export interface RoutineSettings {
  daysPerWeek: TrainingDaysPerWeek;
  experience: ExperienceLevel;
  equipment: Equipment;
  /** 굴리는 방식: 다음 운동일에 할 분할. 완료하면 다음 분할로 넘어간다. */
  nextSplit?: TrainingSplit;
  /** 오늘 컨디션(준비도). 날짜가 바뀌면 보통으로 되돌린다. */
  readiness?: Readiness;
  readinessDateKey?: string;
  /** 통증 부위. 해당 종목은 대안으로 바꾸거나 제외한다. */
  painAreas?: PainArea[];
  /** 완료한 운동 기록(날짜·분할). 디로드 주기 계산에도 쓴다. */
  completedWorkouts?: Array<{ dateKey: string; kind: TrainingSplit }>;
}

export const DEFAULT_ROUTINE_SETTINGS: RoutineSettings = {
  daysPerWeek: 5,
  experience: 'beginner',
  equipment: 'gym',
  nextSplit: 'push',
  readiness: 'normal',
  painAreas: [],
  completedWorkouts: [],
};

/** 4주 블록의 마지막 주(주당 일수만큼의 운동)는 디로드로 본다. */
export function isDeloadWeek(settings: RoutineSettings): boolean {
  const done = settings.completedWorkouts?.length ?? 0;
  const block = settings.daysPerWeek * 4;
  return done >= block - settings.daysPerWeek && done % block >= block - settings.daysPerWeek;
}

/** 종목 수행 기록. 다음 무게는 이 기록의 이중 점진으로 정한다. */
export interface PerformanceRecord {
  id: string;
  dateKey: string;
  exercise: string;
  weightKg: number;
  reps: number;
  /** RIR: 몇 개 더 할 수 있었는지 */
  repsInReserve: number;
  createdAt: number;
}

/** JS getDay(일=0)를 월=1 … 일=7로 바꾼다. */
export function weekdayOf(dateKey: string): number {
  const day = new Date(`${dateKey}T00:00:00`).getDay();
  return day === 0 ? 7 : day;
}

/**
 * 오늘의 루틴·주간 분할·목적별 식단 목표·추세 조정 이유.
 * 인바디가 있으면 제지방량 BMR과 부위별 약점, 체중 추세가 쌓이면
 * 칼로리·볼륨 피드백까지 반영한다. 기록이 기초라는 원칙 그대로다.
 */
export function buildRoutineView(input: {
  profile: Profile;
  inbody: InBodyRecord | null;
  weights: WeightRecord[];
  meals: MealRecord[];
  dateKey: string;
  settings: RoutineSettings;
}): DailyPlan {
  const bmr = estimateBmr({
    ...input.profile,
    leanBodyMassKg: input.inbody ? leanBodyMassOf(input.inbody) : undefined,
  });
  const weightView = buildWeightView(input.weights, input.meals, input.dateKey);
  const latestWeight = [...input.weights].sort((a, b) => b.createdAt - a.createdAt)[0];
  return dailyPlan({
    sex: input.profile.sex,
    ageYears: input.profile.ageYears,
    heightCm: input.profile.heightCm,
    leanBodyMassKg: input.inbody ? leanBodyMassOf(input.inbody) : undefined,
    weightKg: latestWeight?.weightKg ?? input.profile.weightKg,
    bmrKcal: bmr.kcal,
    activityLevel: input.profile.activityLevel,
    goal: input.profile.goal,
    experience: input.settings.experience,
    equipment: input.settings.equipment,
    daysPerWeek: input.settings.daysPerWeek,
    segmental: input.inbody?.segmental,
    trendKgPerWeek: weightView.trend.trendKgPerWeek,
    trendEligible: weightView.trend.eligible,
    weekday: weekdayOf(input.dateKey),
    nextSplit: input.settings.nextSplit ?? 'push',
    readiness:
      input.settings.readinessDateKey === input.dateKey
        ? input.settings.readiness ?? 'normal'
        : 'normal',
    painAreas: input.settings.painAreas ?? [],
    deload: isDeloadWeek(input.settings),
  });
}

/** 최근 수행 기록 기준 다음 무게 제안. 기록이 없으면 null(보정 세트 안내). */
export function nextWeightSuggestion(
  performances: PerformanceRecord[],
  exercise: string,
  targetReps: number,
): { nextWeightKg: number; reason: string } | null {
  const last = performances
    .filter((p) => p.exercise === exercise)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!last) return null;
  const lowerBody = /스쿼트|레그|데드리프트|카프/.test(exercise);
  const result = nextWorkingWeight({
    lastWeightKg: last.weightKg,
    repsDone: last.reps,
    targetReps,
    repsInReserve: last.repsInReserve,
    incrementKg: lowerBody ? 5 : 2.5,
  });
  return { nextWeightKg: result.nextWeightKg, reason: result.reason };
}
