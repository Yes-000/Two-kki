import assert from "node:assert/strict";
import test from "node:test";

import { dailyTarget, estimateBmr } from "../src/energy.ts";
import { planNextTwoMeals } from "../src/next-two-meals.ts";
import { assessWeightTrend, targetAdjustmentKcal } from "../src/weight-trend.ts";
import { exerciseFocus, nextWorkingWeight } from "../src/pt.ts";

const lunch = { id: "lunch", label: "점심", baselineKcal: 700, baselineProteinG: 38.5, dayOffset: 0 as const };
const dinner = { id: "dinner", label: "저녁", baselineKcal: 600, baselineProteinG: 33, dayOffset: 0 as const };

test("기획 숫자 예시 1: 아침 750kcal 기록 후 점심·저녁 재계산", () => {
  const plan = planNextTwoMeals({
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 750,
    consumedProteinG: 25,
    snackReserveKcal: 200,
    snackReserveProteinG: 11,
    nextMeals: [lunch, dinner],
  });
  assert.equal(plan.meals[0].kcal, 600);
  assert.equal(plan.meals[1].kcal, 500);
  assert.equal(plan.snackReserveKcal, 150);
  assert.equal(750 + plan.meals[0].kcal + plan.meals[1].kcal + plan.snackReserveKcal, 2000);
  // 단백질은 칼로리를 줄여도 보호된다: 남은 단백질 대부분이 끼니로 간다.
  assert.ok(plan.meals[0].proteinG >= 40);
  assert.ok(plan.meals[1].proteinG >= 34);
});

test("기획 숫자 예시 2: 점심 650kcal 기록 후 저녁 유지, 내일 아침은 평소 범위", () => {
  const plan = planNextTwoMeals({
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 1400,
    consumedProteinG: 63,
    snackReserveKcal: 150,
    snackReserveProteinG: 8,
    nextMeals: [
      { ...dinner, plannedKcal: 500 },
      { id: "breakfast", label: "내일 아침", baselineKcal: 500, baselineProteinG: 30, dayOffset: 1 },
    ],
  });
  assert.equal(plan.meals[0].kcal, 500);
  assert.equal(plan.meals[0].proteinG, 42);
  assert.equal(plan.meals[1].kcal, 500);
  assert.equal(plan.snackReserveKcal, 100);
});

test("크게 과식해도 다음 끼니는 기본값 80% 하한 아래로 내려가지 않는다", () => {
  const plan = planNextTwoMeals({
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 1900,
    consumedProteinG: 60,
    snackReserveKcal: 200,
    snackReserveProteinG: 11,
    nextMeals: [lunch, dinner],
  });
  assert.ok(plan.meals[0].kcal >= 700 * 0.8);
  assert.ok(plan.meals[1].kcal >= 600 * 0.8);
  assert.ok(plan.forgivenKcal > 0, "흡수 못 한 초과분은 빚이 아니라 소멸한다");
});

test("저녁 과식 초과분은 내일 아침으로 최대 150kcal까지만 넘어간다", () => {
  const plan = planNextTwoMeals({
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 2600,
    consumedProteinG: 120,
    snackReserveKcal: 0,
    snackReserveProteinG: 0,
    nextMeals: [
      { id: "breakfast", label: "내일 아침", baselineKcal: 500, baselineProteinG: 30, dayOffset: 1 },
      { id: "lunch", label: "내일 점심", baselineKcal: 700, baselineProteinG: 38.5, dayOffset: 1 },
    ],
  });
  assert.equal(plan.meals[0].kcal, 400, "이월 상한보다 끼니 하한(기본값 80%)이 먼저다");
  assert.equal(plan.meals[1].kcal, 700, "그다음 끼니까지 빚을 끌고 가지 않는다");
  assert.equal(plan.forgivenKcal, 500);
});

test("과소식 부족분은 끼니 상한(130%)까지만 채우고 나머지는 간식 제안으로 분리한다", () => {
  const plan = planNextTwoMeals({
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 50,
    consumedProteinG: 2,
    snackReserveKcal: 200,
    snackReserveProteinG: 11,
    nextMeals: [lunch, dinner],
  });
  assert.ok(plan.meals[0].kcal <= 700 * 1.3);
  assert.ok(plan.meals[1].kcal <= 600 * 1.3);
  assert.ok(plan.snackSuggestionKcal > 0);
});

test("추가 운동 소모는 50%만 예산에 반영된다", () => {
  const plan = planNextTwoMeals({
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 750,
    consumedProteinG: 25,
    snackReserveKcal: 200,
    snackReserveProteinG: 11,
    nextMeals: [lunch, dinner],
    exerciseExtraKcal: 400,
  });
  assert.equal(plan.exerciseCreditKcal, 200);
  assert.ok(plan.meals[0].kcal > 600, "운동한 만큼 다음 끼니가 덜 줄어든다");
});

test("같은 입력은 항상 같은 출력이다(수정·삭제 후 재계산 멱등성)", () => {
  const input = {
    dailyKcal: 2000,
    dailyProteinG: 110,
    consumedKcal: 750,
    consumedProteinG: 25,
    snackReserveKcal: 200,
    snackReserveProteinG: 11,
    nextMeals: [lunch, dinner] as [typeof lunch, typeof dinner],
  };
  assert.deepEqual(planNextTwoMeals(input), planNextTwoMeals(input));
});

test("BMR: 인바디 제지방량이 있으면 Katch–McArdle, 없으면 Mifflin–St Jeor", () => {
  const withInbody = estimateBmr({
    sex: "male", ageYears: 30, heightCm: 175, weightKg: 75, leanBodyMassKg: 60,
  });
  assert.equal(withInbody.method, "katch-mcardle");
  assert.equal(withInbody.kcal, 1666);

  const without = estimateBmr({ sex: "male", ageYears: 30, heightCm: 175, weightKg: 75 });
  assert.equal(without.method, "mifflin-st-jeor");
  assert.equal(without.kcal, 1699);
});

test("하루 목표는 최소 하한 아래로 처방하지 않는다", () => {
  const target = dailyTarget({
    sex: "female", weightKg: 50, bmrKcal: 1100,
    activityLevel: "sedentary", goal: "lose", resistanceTraining: false,
  });
  assert.equal(target.targetKcal, 1200);
  assert.equal(target.floorApplied, true);
});

test("체중 추세는 기록이 쌓이기 전에는 목표 보정을 허용하지 않는다", () => {
  const early = assessWeightTrend({
    completeRecordDaysLast14: 5, weighInsLast14: 3, weightsKg: [75, 74.5, 75.2],
  });
  assert.equal(early.eligible, false);
  assert.ok(early.reasons.length > 0);

  const ready = assessWeightTrend({
    completeRecordDaysLast14: 12,
    weighInsLast14: 10,
    weightsKg: [75, 74.8, 74.9, 74.5, 74.4, 74.2, 74.1, 73.9, 73.8, 73.6, 73.5, 73.3, 73.2, 73.0],
  });
  assert.equal(ready.eligible, true);
  assert.ok(ready.trendKgPerWeek < 0);
});

test("목표 조정은 같은 방향 신호가 두 번 연속일 때만 100~150kcal", () => {
  assert.equal(targetAdjustmentKcal({ direction: -1, consecutiveSameDirection: 1 }), 0);
  assert.equal(targetAdjustmentKcal({ direction: -1, consecutiveSameDirection: 2 }), -125);
  assert.equal(
    targetAdjustmentKcal({ direction: 1, consecutiveSameDirection: 3, stepKcal: 999 }),
    150,
  );
});

test("인바디 부위별 근육량으로 약한 부위와 좌우 불균형을 찾는다", () => {
  const focus = exerciseFocus({
    leftArm: 92, rightArm: 99, trunk: 101, leftLeg: 88, rightLeg: 90,
  });
  assert.equal(focus.weakRegions[0]?.region, "leftLeg");
  assert.ok(focus.imbalances.some((i) => i.pair === "팔 좌우"));
  assert.equal(focus.emphasizeWeakRegions, true);
});

test("PT 무게는 보정 세트 기준으로만 점진하고 통증 시 중단한다", () => {
  assert.equal(
    nextWorkingWeight({ lastWeightKg: 60, repsDone: 10, targetReps: 10, repsInReserve: 3, incrementKg: 5 }).action,
    "increase",
  );
  assert.equal(
    nextWorkingWeight({ lastWeightKg: 60, repsDone: 10, targetReps: 10, repsInReserve: 0, incrementKg: 5 }).action,
    "decrease",
  );
  assert.equal(
    nextWorkingWeight({
      lastWeightKg: 60, repsDone: 10, targetReps: 10, repsInReserve: 3, incrementKg: 5,
      painOrDizziness: true,
    }).action,
    "stop",
  );
});
