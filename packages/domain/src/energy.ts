export type Sex = "female" | "male";
export type Goal = "lose" | "maintain" | "gain";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "athlete";

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  athlete: 1.9,
};

/** 하루 목표 칼로리의 절대 하한. 이 아래로는 어떤 경우에도 처방하지 않는다. */
export const MIN_DAILY_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };

function requirePositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive number, got ${value}`);
  }
}

export interface BmrInput {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  /** 인바디 제지방량(kg). 있으면 Katch–McArdle로 교차 계산한다. */
  leanBodyMassKg?: number;
}

export interface BmrEstimate {
  kcal: number;
  method: "mifflin-st-jeor" | "katch-mcardle";
}

/**
 * 기초대사량 추정. 측정값이 아니므로 화면에서는 항상 범위로 보여준다.
 * 인바디 제지방량이 있으면 체성분을 반영하는 Katch–McArdle을 우선한다.
 */
export function estimateBmr(input: BmrInput): BmrEstimate {
  requirePositive("ageYears", input.ageYears);
  requirePositive("heightCm", input.heightCm);
  requirePositive("weightKg", input.weightKg);

  if (input.leanBodyMassKg !== undefined) {
    requirePositive("leanBodyMassKg", input.leanBodyMassKg);
    if (input.leanBodyMassKg >= input.weightKg) {
      throw new RangeError("leanBodyMassKg must be less than weightKg");
    }
    return { kcal: Math.round(370 + 21.6 * input.leanBodyMassKg), method: "katch-mcardle" };
  }

  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.ageYears;
  const kcal = input.sex === "male" ? base + 5 : base - 161;
  return { kcal: Math.round(kcal), method: "mifflin-st-jeor" };
}

export interface DailyTargetInput {
  sex: Sex;
  weightKg: number;
  bmrKcal: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  resistanceTraining: boolean;
  /** 감량 적자(kcal/일). 기본 400, 상한 500. */
  deficitKcal?: number;
  /** 증량 흑자(kcal/일). 기본 250, 상한 300. */
  surplusKcal?: number;
}

export interface DailyTarget {
  maintenanceKcal: number;
  targetKcal: number;
  proteinG: number;
  /** 하한에 걸려 목표가 올려졌는지 여부. 화면에서 이유를 설명할 때 쓴다. */
  floorApplied: boolean;
}

function proteinPerKg(goal: Goal, resistanceTraining: boolean): number {
  if (goal === "lose") return resistanceTraining ? 1.8 : 1.4;
  if (goal === "gain") return 1.6;
  return resistanceTraining ? 1.4 : 1.2;
}

export function dailyTarget(input: DailyTargetInput): DailyTarget {
  requirePositive("weightKg", input.weightKg);
  requirePositive("bmrKcal", input.bmrKcal);

  const maintenanceKcal = Math.round(input.bmrKcal * ACTIVITY_FACTORS[input.activityLevel]);

  let targetKcal = maintenanceKcal;
  if (input.goal === "lose") {
    const deficit = Math.min(input.deficitKcal ?? 400, 500);
    if (deficit < 0) throw new RangeError("deficitKcal must not be negative");
    targetKcal = maintenanceKcal - deficit;
  } else if (input.goal === "gain") {
    const surplus = Math.min(input.surplusKcal ?? 250, 300);
    if (surplus < 0) throw new RangeError("surplusKcal must not be negative");
    targetKcal = maintenanceKcal + surplus;
  }

  const floor = MIN_DAILY_KCAL[input.sex];
  const floorApplied = targetKcal < floor;
  if (floorApplied) targetKcal = floor;

  return {
    maintenanceKcal,
    targetKcal: Math.round(targetKcal),
    proteinG: Math.round(input.weightKg * proteinPerKg(input.goal, input.resistanceTraining)),
    floorApplied,
  };
}
