import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDayView,
  buildRoutineView,
  DEFAULT_ROUTINE_SETTINGS,
  menuSuggestions,
  nextWeightSuggestion,
  weekdayOf,
  missingMealLabels,
  sourceReliability,
  type MealRecord,
  type Profile,
} from '../src/model.ts';

const profile: Profile = {
  sex: 'female', ageYears: 30, heightCm: 165, weightKg: 60,
  activityLevel: 'light', goal: 'lose', resistanceTraining: false,
};
const record = (label: MealRecord['label'], kcal: number): MealRecord => ({
  id: label, label, name: '테스트', kcal, proteinG: 20,
  dateKey: '2026-12-18', createdAt: 1,
});

test('안 먹었어요로 확인한 끼니는 다음 슬롯에서 제외된다', () => {
  const view = buildDayView(profile, [], '2026-12-18', { skippedLabels: ['아침'] });
  assert.equal(view.plan.meals[0].label, '점심');
  assert.equal(view.plan.meals[1].label, '저녁');
});

test('기록하면 다음 두 끼니 범위가 다시 계산된다', () => {
  const before = buildDayView(profile, [], '2026-12-18');
  const after = buildDayView(profile, [record('아침', 900)], '2026-12-18');
  assert.equal(after.plan.meals[0].label, '점심');
  assert.notDeepEqual(after.plan.meals[0].kcalRange, before.plan.meals[1].kcalRange);
});

test('시간 지난 끼니만 기록 없음 확인 대상이다', () => {
  assert.deepEqual(missingMealLabels([], '2026-12-18', 9), []);
  assert.deepEqual(missingMealLabels([], '2026-12-18', 16), ['아침', '점심']);
  assert.deepEqual(
    missingMealLabels([record('아침', 400)], '2026-12-18', 16, ['점심']),
    [],
  );
});

test('상황 태그마다 다른 메뉴를 준다', () => {
  const home = menuSuggestions(600, 35, '집밥');
  const store = menuSuggestions(600, 35, '편의점');
  const delivery = menuSuggestions(600, 35, '배달');
  assert.notDeepEqual(home, store);
  assert.notDeepEqual(store, delivery);
  assert.ok(store.join(' ').includes('도시락') || store.join(' ').includes('삼각김밥'));
});

test('출처별 신뢰도를 구분한다', () => {
  assert.equal(sourceReliability('식약처 식품영양성분DB').label, '신뢰도 높음');
  assert.equal(sourceReliability('영양성분표').label, '신뢰도 높음');
  assert.equal(sourceReliability('내장 음식 데이터').label, '추정치');
  assert.equal(sourceReliability('AI 사진 분석').label, '신뢰도 낮음');
  assert.equal(sourceReliability('직접 입력').label, '사용자 확인');
});

test('루틴 뷰: 요일 분할과 목적별 식단 목표를 함께 준다', () => {
  // 2026-12-21은 월요일
  assert.equal(weekdayOf('2026-12-21'), 1);
  const plan = buildRoutineView({
    profile: { ...profile, goal: 'gain', resistanceTraining: true },
    inbody: {
      id: 'ib', dateKey: '2026-12-20', weightKg: 60, skeletalMuscleKg: 24,
      bodyFatPercent: 22, createdAt: 1,
      segmental: { leftArm: 88, rightArm: 96, trunk: 100, leftLeg: 100, rightLeg: 100 },
    },
    weights: [], meals: [], dateKey: '2026-12-21',
    settings: DEFAULT_ROUTINE_SETTINGS,
  });
  assert.equal(plan.today.kind, 'push');
  assert.equal(plan.week[2].kind, 'legs');
  assert.ok(plan.nutrition.targetKcal > plan.nutrition.maintenanceKcal);
  assert.match(plan.weakSummary ?? '', /왼팔 88%/);
});

test('수행 기록이 있으면 다음 무게를 이중 점진으로 제안한다', () => {
  const suggestion = nextWeightSuggestion(
    [{ id: 'p', dateKey: '2026-12-20', exercise: '바벨 벤치프레스', weightKg: 40, reps: 12, repsInReserve: 3, createdAt: 1 }],
    '바벨 벤치프레스', 12,
  );
  assert.equal(suggestion?.nextWeightKg, 42.5);
  assert.equal(nextWeightSuggestion([], '바벨 벤치프레스', 12), null);
});
