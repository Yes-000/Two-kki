import assert from 'node:assert/strict';
import test from 'node:test';
import {
  convertNutritionLabel,
  convertNutritionLabelServings,
} from '../src/nutrition-label.ts';

test('총 내용량 기준 표를 먹은 양으로 환산한다', () => {
  // 총 500g에 1,000kcal, 단백질 40g인 식품을 150g 먹음 → 30%
  const result = convertNutritionLabel({
    basisAmount: 500,
    eatenAmount: 150,
    kcal: 1000,
    proteinG: 40,
    carbsG: 120,
    fatG: 30,
    sodiumMg: 2000,
    sugarG: 10,
  });
  assert.ok(result);
  assert.equal(result.ratio, 0.3);
  assert.equal(result.kcal, 300);
  assert.equal(result.proteinG, 12);
  assert.equal(result.carbsG, 36);
  assert.equal(result.fatG, 9);
  assert.equal(result.sodiumMg, 600);
  assert.equal(result.sugarG, 3);
});

test('다 먹으면 표 값 그대로다', () => {
  const result = convertNutritionLabel({ basisAmount: 200, eatenAmount: 200, kcal: 450, proteinG: 9 });
  assert.ok(result);
  assert.equal(result.ratio, 1);
  assert.equal(result.kcal, 450);
  assert.equal(result.proteinG, 9);
  assert.equal(result.carbsG, 0);
});

test('1회 제공량 기준 표에서 회분 수로 환산한다', () => {
  // 1회 제공량 250kcal·단백질 6g, 1.5회분 먹음
  const result = convertNutritionLabelServings({
    kcalPerServing: 250,
    proteinGPerServing: 6,
    sodiumMgPerServing: 800,
    servingsEaten: 1.5,
  });
  assert.ok(result);
  assert.equal(result.ratio, 1.5);
  assert.equal(result.kcal, 375);
  assert.equal(result.proteinG, 9);
  assert.equal(result.sodiumMg, 1200);
});

test('유효하지 않은 입력은 null이다', () => {
  assert.equal(convertNutritionLabel({ basisAmount: 0, eatenAmount: 100, kcal: 100 }), null);
  assert.equal(convertNutritionLabel({ basisAmount: 100, eatenAmount: 0, kcal: 100 }), null);
  assert.equal(convertNutritionLabel({ basisAmount: 100, eatenAmount: -5, kcal: 100 }), null);
  assert.equal(convertNutritionLabelServings({ kcalPerServing: 100, servingsEaten: 0 }), null);
});
