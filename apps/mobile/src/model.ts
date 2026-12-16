import {
  dailyTarget,
  estimateBmr,
  planNextTwoMeals,
  type ActivityLevel,
  type Goal,
  type MealSlot,
  type NextTwoMealsPlan,
  type Sex,
} from '../../../packages/domain/src/index';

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

export interface MealRecord {
  id: string;
  label: MealLabel;
  name: string;
  kcal: number;
  proteinG: number;
  /** 로컬 날짜 YYYY-MM-DD */
  dateKey: string;
  createdAt: number;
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
export function buildDayView(profile: Profile, records: MealRecord[], dateKey: string): DayView {
  const bmr = estimateBmr(profile);
  const target = dailyTarget({
    sex: profile.sex,
    weightKg: profile.weightKg,
    bmrKcal: bmr.kcal,
    activityLevel: profile.activityLevel,
    goal: profile.goal,
    resistanceTraining: profile.resistanceTraining,
  });

  const today = records.filter((r) => r.dateKey === dateKey);
  const consumedKcal = today.reduce((sum, r) => sum + r.kcal, 0);
  const consumedProteinG = today.reduce((sum, r) => sum + r.proteinG, 0);
  const snackEaten = today.filter((r) => r.label === '간식').reduce((sum, r) => sum + r.kcal, 0);
  const snackProteinEaten = today
    .filter((r) => r.label === '간식')
    .reduce((sum, r) => sum + r.proteinG, 0);

  const doneLabels = new Set(today.map((r) => r.label));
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

/** 메뉴 조합 제안. 실제 메뉴 DB 연동 전 단계의 규칙 기반 제안이다. */
export function menuSuggestions(kcal: number, proteinG: number): string[] {
  if (proteinG >= 40) {
    return [
      `닭가슴살·두부 덮밥 + 채소 반찬 (단백질 ${proteinG}g 맞추기)`,
      `연어 또는 고등어 구이 정식, 밥은 ${kcal >= 650 ? '한 공기' : '반 공기'}`,
    ];
  }
  if (proteinG >= 28) {
    return [
      '계란·참치 김밥 + 두유 한 팩',
      `순두부찌개 + 밥 ${kcal >= 600 ? '한 공기' : '2/3 공기'}, 반찬은 나물 위주`,
    ];
  }
  return [
    '그릭요거트 + 삶은 계란 2개 + 과일',
    '닭가슴살 샌드위치 + 아메리카노',
  ];
}
