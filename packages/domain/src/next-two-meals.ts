/**
 * 다음두끼 핵심 엔진.
 *
 * 한 끼를 기록할 때마다 다음 두 끼니(M+1, M+2)의 칼로리·단백질 값을
 * 다시 계산한다. 프레임워크·DB를 모르는 순수 함수이며, 같은 입력에는
 * 항상 같은 출력이 나온다(기록 수정·삭제 후 재계산해도 멱등).
 *
 * 정책 (docs/PLAN.md 계산 규칙):
 * - 끼니당 보정은 기본값의 -20% ~ +30% 이내. 하한(기본값 80%) 아래로는
 *   어떤 경우에도 추천하지 않는다. 과식해도 다음 끼니는 존재한다.
 * - 초과분은 간식 예약에서 먼저 흡수하되, 한 번의 재계산에서 간식
 *   예약은 최대 50kcal까지만 줄인다. 간식을 통째로 없애는 벌로 만들지
 *   않기 위해서다. 나머지는 오늘 남은 끼니에 균등 분산한다.
 * - 오늘 안에서 흡수 못 한 초과분은 내일 첫 끼니로 최대
 *   min(하루 목표의 7.5%, 150kcal)까지만 넘어가고, 나머지는 소멸한다.
 *   빚 장부를 만들지 않는다.
 * - 단백질은 칼로리를 줄일 때도 보호한다. 남은 단백질은 간식보다
 *   끼니에 먼저 배분한다.
 * - 추가 운동 소모는 평소 활동량과 이중 계산하지 않도록 추정값의
 *   50%까지만 오늘 예산에 더한다.
 */

export const POLICY = {
  /** 끼니 하한: 기본값의 80% */
  mealFloorRatio: 0.8,
  /** 끼니 상한: 기본값의 130% */
  mealCeilingRatio: 1.3,
  /** 한 번의 재계산에서 간식 예약이 흡수하는 최대량(kcal) */
  snackAbsorbCapKcal: 50,
  /** 날짜를 넘는 보정 상한: 하루 목표 대비 비율 */
  carryOverRatioCap: 0.075,
  /** 날짜를 넘는 보정 상한: 절대값(kcal) */
  carryOverKcalCap: 150,
  /** 추가 운동 소모 중 예산에 반영하는 비율 */
  exerciseCreditRatio: 0.5,
} as const;

export interface MealSlot {
  id: string;
  label: string;
  /** 평소 이 끼니의 기본값(kcal). 하한·상한의 기준이다. */
  baselineKcal: number;
  baselineProteinG: number;
  /** 직전 재계산에서 정해진 현재 계획값. 없으면 기본값과 같다. */
  plannedKcal?: number;
  /** 0 = 오늘, 1 = 내일. 내일 끼니는 내일 예산이 기준이라 이월 상한만 적용된다. */
  dayOffset: 0 | 1;
}

export interface NextTwoMealsInput {
  dailyKcal: number;
  dailyProteinG: number;
  /** 오늘 지금까지 기록된 섭취 합계. 기록 없는 끼니를 0으로 넣지 않는다. */
  consumedKcal: number;
  consumedProteinG: number;
  snackReserveKcal: number;
  snackReserveProteinG: number;
  /** 다음 두 끼니. 시간순으로 정확히 2개. */
  nextMeals: [MealSlot, MealSlot];
  /** 평소 활동량에 포함되지 않은 추가 운동의 추정 소모(kcal). */
  exerciseExtraKcal?: number;
}

export interface PlannedMeal {
  id: string;
  label: string;
  dayOffset: 0 | 1;
  kcal: number;
  proteinG: number;
  /** 화면 표시용 범위. M+1은 좁게(±5%), M+2는 넓게(±10%). */
  kcalRange: { min: number; max: number };
  /** 직전 계획값 대비 변화(kcal). "610–680 → 470–540" 표시에 쓴다. */
  deltaKcal: number;
}

export interface NextTwoMealsPlan {
  meals: [PlannedMeal, PlannedMeal];
  snackReserveKcal: number;
  snackReserveProteinG: number;
  /** 하한·이월 상한 때문에 흡수하지 못하고 소멸시킨 초과분(kcal). */
  forgivenKcal: number;
  /** 부족분을 끼니 상한까지 채우고도 남아 간식으로 제안하는 양(kcal). */
  snackSuggestionKcal: number;
  exerciseCreditKcal: number;
}

function plannedOf(slot: MealSlot): number {
  return slot.plannedKcal ?? slot.baselineKcal;
}

function floorOf(slot: MealSlot): number {
  return slot.baselineKcal * POLICY.mealFloorRatio;
}

function ceilingOf(slot: MealSlot): number {
  return slot.baselineKcal * POLICY.mealCeilingRatio;
}

/** amount를 슬롯들에 균등 분산하되 각 슬롯의 cap을 넘지 않는다. 남은 양을 반환한다. */
function distribute(
  amount: number,
  slots: MealSlot[],
  capOf: (slot: MealSlot) => number,
  apply: (slot: MealSlot, share: number) => void,
): number {
  let remaining = amount;
  let open = slots.filter((s) => capOf(s) > 0);
  while (remaining > 0.001 && open.length > 0) {
    const share = remaining / open.length;
    const nextOpen: MealSlot[] = [];
    for (const slot of open) {
      const cap = capOf(slot);
      const used = Math.min(share, cap);
      apply(slot, used);
      remaining -= used;
      if (cap - used > 0.001) nextOpen.push(slot);
    }
    open = nextOpen;
  }
  return Math.max(0, remaining);
}

function round10(value: number): number {
  return Math.round(value / 10) * 10;
}

export function planNextTwoMeals(input: NextTwoMealsInput): NextTwoMealsPlan {
  const { nextMeals } = input;
  if (nextMeals.length !== 2) throw new RangeError("nextMeals must contain exactly two meals");
  for (const slot of nextMeals) {
    if (slot.baselineKcal <= 0) throw new RangeError(`baselineKcal must be positive: ${slot.id}`);
  }

  const exerciseCreditKcal = Math.round(
    Math.max(0, input.exerciseExtraKcal ?? 0) * POLICY.exerciseCreditRatio,
  );

  const kcal = new Map<string, number>(nextMeals.map((s) => [s.id, plannedOf(s)]));
  let snackKcal = Math.max(0, input.snackReserveKcal);
  let forgivenKcal = 0;
  let snackSuggestionKcal = 0;

  const todaySlots = nextMeals.filter((s) => s.dayOffset === 0);
  const tomorrowSlots = nextMeals.filter((s) => s.dayOffset === 1);

  const plannedToday = todaySlots.reduce((sum, s) => sum + plannedOf(s), 0) + snackKcal;
  const allowanceToday = input.dailyKcal - input.consumedKcal + exerciseCreditKcal;
  const delta = allowanceToday - plannedToday;

  if (delta < 0) {
    let cut = -delta;

    const snackCut = Math.min(snackKcal, POLICY.snackAbsorbCapKcal, cut);
    snackKcal -= snackCut;
    cut -= snackCut;

    if (cut > 0 && todaySlots.length > 0) {
      cut = distribute(
        cut,
        todaySlots,
        (s) => Math.max(0, (kcal.get(s.id) ?? 0) - floorOf(s)),
        (s, share) => kcal.set(s.id, (kcal.get(s.id) ?? 0) - share),
      );
    }

    if (cut > 0 && tomorrowSlots.length > 0) {
      const first = tomorrowSlots[0];
      const carryCap = Math.min(
        input.dailyKcal * POLICY.carryOverRatioCap,
        POLICY.carryOverKcalCap,
        Math.max(0, (kcal.get(first.id) ?? 0) - floorOf(first)),
      );
      const carried = Math.min(cut, carryCap);
      kcal.set(first.id, (kcal.get(first.id) ?? 0) - carried);
      cut -= carried;
    }

    forgivenKcal = Math.round(cut);
  } else if (delta > 0 && todaySlots.length > 0) {
    const leftover = distribute(
      delta,
      todaySlots,
      (s) => Math.max(0, ceilingOf(s) - (kcal.get(s.id) ?? 0)),
      (s, share) => kcal.set(s.id, (kcal.get(s.id) ?? 0) + share),
    );
    snackSuggestionKcal = Math.round(leftover);
  }
  // 오늘 남은 끼니가 없고 부족분이 남으면 내일 끼니를 억지로 키우지 않는다.

  // 단백질: 남은 양을 끼니에 먼저 배분한다. 간식 단백질은 예약 비율만큼만.
  const remainingProtein = Math.max(0, input.dailyProteinG - input.consumedProteinG);
  const snackProtein =
    input.snackReserveKcal > 0
      ? Math.min(
          remainingProtein,
          input.snackReserveProteinG * (snackKcal / input.snackReserveKcal),
        )
      : 0;
  const mealProteinPool = Math.max(0, remainingProtein - snackProtein);
  const todayBaselineProtein = todaySlots.reduce((sum, s) => sum + s.baselineProteinG, 0);

  const meals = nextMeals.map((slot, index): PlannedMeal => {
    const value = Math.round(kcal.get(slot.id) ?? plannedOf(slot));
    const spread = index === 0 ? 0.05 : 0.1;
    const proteinG =
      slot.dayOffset === 1
        ? slot.baselineProteinG
        : todayBaselineProtein > 0
          ? Math.round((mealProteinPool * slot.baselineProteinG) / todayBaselineProtein)
          : slot.baselineProteinG;
    return {
      id: slot.id,
      label: slot.label,
      dayOffset: slot.dayOffset,
      kcal: value,
      proteinG,
      kcalRange: {
        min: round10(value * (1 - spread)),
        max: round10(value * (1 + spread)),
      },
      deltaKcal: value - Math.round(plannedOf(slot)),
    };
  }) as [PlannedMeal, PlannedMeal];

  return {
    meals,
    snackReserveKcal: Math.round(snackKcal),
    snackReserveProteinG: Math.round(snackProtein),
    forgivenKcal,
    snackSuggestionKcal,
    exerciseCreditKcal,
  };
}
