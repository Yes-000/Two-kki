import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dailyPlan,
  goalFeedback,
  goalPrescription,
  nextWorkingWeight,
  nutritionPlan,
  routineForWeekday,
  startWeightRange,
  weeklySplit,
  type RoutineInput,
} from "../src/index.ts";

const base: RoutineInput = {
  goal: "lose",
  experience: "beginner",
  equipment: "gym",
  daysPerWeek: 5,
  weightKg: 70,
};

test("3분할 5일: 월 가슴+어깨전면+삼두, 화 등+어깨후면+이두, 수 하체+어깨측면, 목/금 반복, 주말 휴식", () => {
  const week = weeklySplit(base);
  assert.deepEqual(
    week.map((d) => d.kind),
    ["push", "pull", "legs", "push", "pull", "rest", "rest"],
  );
  assert.equal(week[0]!.title, "가슴 · 어깨 전면 · 삼두");
  assert.equal(week[1]!.title, "등 · 어깨 후면 · 이두");
  assert.equal(week[2]!.title, "하체 · 어깨 측면");
  assert.ok(week[2]!.exercises.some((e) => e.muscle === "어깨 측면"));
  assert.equal(week[5]!.exercises.length, 0);
});

test("주당 3일/4일 배치도 분할 순서를 지킨다", () => {
  assert.deepEqual(
    weeklySplit({ ...base, daysPerWeek: 3 }).map((d) => d.kind),
    ["push", "rest", "pull", "rest", "legs", "rest", "rest"],
  );
  assert.deepEqual(
    weeklySplit({ ...base, daysPerWeek: 4 }).map((d) => d.kind),
    ["push", "pull", "rest", "legs", "push", "rest", "rest"],
  );
});

test("약한 부위(표준 95% 미만) 종목은 세트 1개 추가, 시작 무게는 낮아진다", () => {
  const weakLegs = { leftArm: 100, rightArm: 100, trunk: 100, leftLeg: 85, rightLeg: 88 };
  const wed = routineForWeekday({ ...base, segmental: weakLegs }, 3);
  const legPress = wed.exercises.find((e) => e.name === "레그 프레스")!;
  assert.equal(legPress.weakRegionBonus, true);
  const normal = routineForWeekday(base, 3).exercises.find((e) => e.name === "레그 프레스")!;
  assert.equal(legPress.sets, normal.sets + 1);
  assert.ok(legPress.startWeightKg!.max <= normal.startWeightKg!.max);
});

test("시작 무게 범위는 체중·경력에 비례하고 구간으로 제시된다", () => {
  const beginner = startWeightRange({ bodyweightRatio: 0.45, weightKg: 70, experience: "beginner" });
  const advanced = startWeightRange({ bodyweightRatio: 0.45, weightKg: 70, experience: "advanced" });
  assert.ok(beginner.min < beginner.max);
  assert.ok(advanced.min > beginner.max);
  // 입문 벤치프레스 시작 구간은 체중 70kg 기준 대략 25~40kg
  assert.ok(beginner.min >= 20 && beginner.max <= 42.5);
});

test("목적별 처방: 감량은 고반복·짧은 휴식·유산소, 증량은 저반복·긴 휴식·볼륨 추가", () => {
  const lose = goalPrescription("lose", "intermediate");
  const gain = goalPrescription("gain", "intermediate");
  assert.ok(lose.repRange[0] > gain.repRange[0]);
  assert.ok(lose.restSec < gain.restSec);
  assert.ok(gain.setsPerExercise > lose.setsPerExercise);
  assert.match(lose.cardio, /20~30분/);
});

test("추세 피드백: 감량이 느리면 -150kcal, 너무 빠르면 +150kcal와 볼륨 감소", () => {
  const slow = goalFeedback({ goal: "lose", weightKg: 70, trendKgPerWeek: -0.05, trendEligible: true });
  assert.equal(slow.status, "too-slow");
  assert.equal(slow.kcalAdjustment, -150);
  const fast = goalFeedback({ goal: "lose", weightKg: 70, trendKgPerWeek: -0.8, trendEligible: true });
  assert.equal(fast.status, "too-fast");
  assert.equal(fast.kcalAdjustment, 150);
  assert.equal(fast.volumeAdjustment, -1);
  const ok = goalFeedback({ goal: "lose", weightKg: 70, trendKgPerWeek: -0.35, trendEligible: true });
  assert.equal(ok.status, "on-track");
  assert.equal(ok.kcalAdjustment, 0);
});

test("추세 피드백: 증량이 느리면 +150kcal와 볼륨 증가, 너무 빠르면 -100kcal", () => {
  const slow = goalFeedback({ goal: "gain", weightKg: 60, trendKgPerWeek: 0.02, trendEligible: true });
  assert.equal(slow.status, "too-slow");
  assert.equal(slow.kcalAdjustment, 150);
  assert.equal(slow.volumeAdjustment, 1);
  const fast = goalFeedback({ goal: "gain", weightKg: 60, trendKgPerWeek: 0.3, trendEligible: true });
  assert.equal(fast.status, "too-fast");
  assert.equal(fast.kcalAdjustment, -100);
});

test("기록이 부족하면 추세 조정을 하지 않는다", () => {
  const fb = goalFeedback({ goal: "lose", weightKg: 70, trendKgPerWeek: 0, trendEligible: false });
  assert.equal(fb.status, "no-data");
  assert.equal(fb.kcalAdjustment, 0);
  assert.equal(fb.volumeAdjustment, 0);
});

test("목적별 식단: 감량은 유지보다 적게, 증량은 많게, 단백질·지방·탄수화물 배분", () => {
  const common = {
    sex: "male" as const, weightKg: 70, bmrKcal: 1700,
    activityLevel: "moderate" as const, resistanceTraining: true,
    trendKgPerWeek: 0, trendEligible: false,
  };
  const lose = nutritionPlan({ ...common, goal: "lose" });
  const gain = nutritionPlan({ ...common, goal: "gain" });
  assert.ok(lose.targetKcal < lose.maintenanceKcal);
  assert.ok(gain.targetKcal > gain.maintenanceKcal);
  assert.equal(lose.proteinG, 126); // 70kg × 1.8
  assert.ok(lose.carbsG > 0 && gain.carbsG > lose.carbsG);
});

test("추세 조정을 해도 칼로리 하한 아래로는 내려가지 않는다", () => {
  const plan = nutritionPlan({
    sex: "female", weightKg: 45, bmrKcal: 1100, activityLevel: "sedentary",
    goal: "lose", resistanceTraining: false,
    trendKgPerWeek: 0, trendEligible: true, // 안 빠짐 → -150 제안
  });
  assert.equal(plan.feedback.kcalAdjustment, -150);
  assert.ok(plan.targetKcal >= 1200);
  assert.equal(plan.floorApplied, true);
});

test("dailyPlan: 오늘 루틴·주간표·식단·약한 부위 설명을 함께 준다", () => {
  const plan = dailyPlan({
    sex: "male", weightKg: 70, bmrKcal: 1700, activityLevel: "moderate",
    goal: "gain", experience: "intermediate", equipment: "gym", daysPerWeek: 5,
    segmental: { leftArm: 90, rightArm: 98, trunk: 100, leftLeg: 100, rightLeg: 100 },
    trendKgPerWeek: 0.02, trendEligible: true, weekday: 1,
  });
  assert.equal(plan.today.kind, "push");
  assert.equal(plan.week.length, 7);
  assert.match(plan.weakSummary!, /왼팔 90%/);
  assert.match(plan.weakSummary!, /좌우 차이/);
  assert.equal(plan.nutrition.feedback.status, "too-slow");
  // 증량 느림 → 볼륨 +1이 오늘 루틴 세트에 반영된다
  const bench = plan.today.exercises[0]!;
  assert.ok(bench.sets >= 5);
});

test("수행 기록 이중 점진: 여유 있으면 증량, 실패 지점이면 감량, 통증이면 중단", () => {
  const up = nextWorkingWeight({ lastWeightKg: 40, repsDone: 12, targetReps: 12, repsInReserve: 3, incrementKg: 2.5 });
  assert.equal(up.action, "increase");
  assert.equal(up.nextWeightKg, 42.5);
  const down = nextWorkingWeight({ lastWeightKg: 40, repsDone: 8, targetReps: 12, repsInReserve: 0, incrementKg: 2.5 });
  assert.equal(down.action, "decrease");
  const stop = nextWorkingWeight({ lastWeightKg: 40, repsDone: 8, targetReps: 12, repsInReserve: 2, incrementKg: 2.5, painOrDizziness: true });
  assert.equal(stop.action, "stop");
});

test("맨몸 장비에서는 무게 범위를 제시하지 않는다", () => {
  const mon = routineForWeekday({ ...base, equipment: "bodyweight" }, 1);
  assert.ok(mon.exercises.length > 0);
  assert.ok(mon.exercises.every((e) => e.startWeightKg === null));
});

test("성별·연령 계수: 입문 여성 벤치 시작 무게가 남성보다 낮다", () => {
  const male = startWeightRange({ bodyweightRatio: 0.45, weightKg: 60, experience: "beginner", sex: "male", ageYears: 25 });
  const female = startWeightRange({ bodyweightRatio: 0.45, weightKg: 60, experience: "beginner", sex: "female", ageYears: 25 });
  assert.ok(female.max < male.min, `female ${female.min}~${female.max}, male ${male.min}~${male.max}`);
  assert.ok(female.max <= 20);
  const older = startWeightRange({ bodyweightRatio: 0.45, weightKg: 60, experience: "beginner", sex: "male", ageYears: 55 });
  assert.ok(older.max < male.max);
});

test("무게 단위 라벨: 바벨 총중량·덤벨 한쪽·머신 스택 구분", () => {
  const push = routineForWeekday(base, 1);
  assert.equal(push.exercises.find((e) => e.name === "바벨 벤치프레스")!.weightUnitLabel, "바벨 총중량(봉 포함)");
  assert.equal(push.exercises.find((e) => e.name === "인클라인 덤벨 프레스")!.weightUnitLabel, "덤벨 한쪽 무게");
  const legs = routineForWeekday(base, 3);
  assert.equal(legs.exercises.find((e) => e.name === "레그 프레스")!.weightUnitLabel, "머신 스택 무게");
  assert.ok(legs.exercises.some((e) => e.name === "레그 컬"));
  const pull = routineForWeekday(base, 2);
  assert.ok(pull.exercises.some((e) => e.name === "루마니안 데드리프트"));
});

test("세트 상한: 보너스가 겹쳐도 종목당 5세트, 약한 부위 보너스는 최대 2종목", () => {
  const week = weeklySplit({
    goal: "gain", experience: "advanced", equipment: "gym", daysPerWeek: 5, weightKg: 80,
    segmental: { leftArm: 80, rightArm: 80, trunk: 80, leftLeg: 80, rightLeg: 80 },
    volumeAdjustment: 1,
  });
  for (const day of week) {
    assert.ok(day.exercises.every((e) => e.sets <= 5));
    assert.ok(day.exercises.filter((e) => e.weakRegionBonus).length <= 2);
  }
});

test("굴리는 방식: 하체가 다음 운동일로 돌아오고, 놓치면 밀린다", () => {
  // 수요일 하체 완료 후 nextSplit=push인 목요일: 목 가슴, 금 등, 다음 월 하체 예상
  const thu = weeklySplit({ ...base, todayWeekday: 4, nextSplit: "push" });
  assert.deepEqual(thu.map((d) => d.kind), ["push", "pull", "legs", "push", "pull", "rest", "rest"]);
  // 금요일 등까지 완료, 토요일 기준 nextSplit=legs: 다음 월요일 하체
  const sat = weeklySplit({ ...base, todayWeekday: 6, nextSplit: "legs" });
  // 이번 주는 가슴·등·하체·가슴·등이었고, 다음 운동일(다음 주 월요일)이 하체다
  assert.deepEqual(sat.map((d) => d.kind), ["push", "pull", "legs", "push", "pull", "rest", "rest"]);
  // 수요일 하체를 놓쳐 목요일에도 nextSplit=legs면 목요일이 하체로 밀린다
  const missed = weeklySplit({ ...base, todayWeekday: 4, nextSplit: "legs" });
  assert.equal(missed[3]!.kind, "legs");
  assert.equal(missed[4]!.kind, "push");
});

test("주 2~6일: 일수에 맞게 분할이 굴러간다", () => {
  const kinds = (days: 2 | 3 | 4 | 5 | 6) =>
    weeklySplit({ ...base, daysPerWeek: days, todayWeekday: 1, nextSplit: "push" })
      .filter((d) => d.kind !== "rest").map((d) => d.kind);
  assert.deepEqual(kinds(2), ["push", "pull"]);
  assert.deepEqual(kinds(3), ["push", "pull", "legs"]);
  assert.deepEqual(kinds(4), ["push", "pull", "legs", "push"]);
  assert.deepEqual(kinds(5), ["push", "pull", "legs", "push", "pull"]);
  assert.deepEqual(kinds(6), ["push", "pull", "legs", "push", "pull", "legs"]);
  // 주 2일에서 다음 분할이 legs면 그 주에 하체가 들어온다
  const two = weeklySplit({ ...base, daysPerWeek: 2, todayWeekday: 1, nextSplit: "legs" });
  assert.deepEqual(two.filter((d) => d.kind !== "rest").map((d) => d.kind), ["legs", "push"]);
});

test("준비도·통증: 근육통이면 볼륨·무게 하향, 통증 종목은 대안/제외", () => {
  const normal = routineForWeekday(base, 1);
  const sore = routineForWeekday({ ...base, readiness: "sore" }, 1);
  assert.ok(sore.exercises[0]!.sets < normal.exercises[0]!.sets + 1);
  assert.ok(sore.exercises[0]!.startWeightKg!.max <= normal.exercises[0]!.startWeightKg!.max);
  const shoulderPain = routineForWeekday({ ...base, painAreas: ["shoulder"] }, 1);
  assert.ok(shoulderPain.exercises.some((e) => e.substitutedForPain));
  assert.ok(!shoulderPain.exercises.some((e) => e.name === "바벨 벤치프레스"));
  const kneePain = routineForWeekday({ ...base, painAreas: ["knee"] }, 3);
  assert.ok(kneePain.excluded.length > 0 || kneePain.exercises.some((e) => e.substitutedForPain));
});

test("식단 매크로: 제지방 기준 단백질, 합이 목표 칼로리를 넘지 않는다", () => {
  const plan = nutritionPlan({
    sex: "female", weightKg: 90, heightCm: 160, bmrKcal: 1500,
    activityLevel: "sedentary", goal: "lose", resistanceTraining: true,
    trendKgPerWeek: 0, trendEligible: false,
  });
  assert.ok(plan.proteinG * 4 + plan.fatG * 9 + plan.carbsG * 4 <= plan.targetKcal);
  assert.ok(plan.carbsG >= 0);
  assert.match(plan.proteinBasis, /목표체중/);
  const lean = nutritionPlan({
    sex: "female", weightKg: 90, heightCm: 160, leanBodyMassKg: 50, bmrKcal: 1500,
    activityLevel: "sedentary", goal: "lose", resistanceTraining: true,
    trendKgPerWeek: 0, trendEligible: false,
  });
  assert.match(lean.proteinBasis, /제지방량/);
  assert.equal(lean.proteinG, 120); // 50kg × 2.4
  assert.ok(lean.proteinPerMealG > 0);
});

test("운동일/휴식일 칼로리 분리, 주간 평균 유지", () => {
  const common = {
    sex: "male" as const, weightKg: 70, bmrKcal: 1700,
    activityLevel: "moderate" as const, goal: "maintain" as const,
    resistanceTraining: true, trendKgPerWeek: 0, trendEligible: false,
    daysPerWeek: 5 as const,
  };
  const training = nutritionPlan({ ...common, isTrainingDay: true });
  const rest = nutritionPlan({ ...common, isTrainingDay: false });
  assert.ok(training.targetKcal > rest.targetKcal);
  const weeklyAvg = (training.trainingDayKcal * 5 + training.restDayKcal * 2) / 7;
  assert.ok(Math.abs(weeklyAvg - training.baseTargetKcal) <= 2);
});
