import assert from "node:assert/strict";
import test from "node:test";

import { scaleFood } from "../src/foods.ts";
import { parseMfdsResponse } from "../src/mfds.ts";

/** 식약처 항목 목 데이터. 기본값은 김치찌개 100g당 61kcal, 1회 제공량 400g. */
function item(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    FOOD_CD: "D000001",
    FOOD_NM_KR: "김치찌개",
    DB_GRP_NM: "음식",
    FOOD_CAT1_NM: "찌개 및 전골류",
    SERVING_SIZE: "100g",
    Z10500: "400.000g",
    AMT_NUM1: "61.000", // 에너지 kcal
    AMT_NUM3: "2.500", // 단백질 g
    AMT_NUM4: "3.500", // 지방 g
    AMT_NUM6: "4.000", // 탄수화물 g
    AMT_NUM13: "450.000", // 나트륨 mg
    ...overrides,
  };
}

function response(items: unknown): unknown {
  return {
    header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
    body: { items, totalCount: Array.isArray(items) ? items.length : 0 },
  };
}

test("기준량당 값을 1회 제공량 기준으로 환산한다(김치찌개 61kcal×4=244kcal)", () => {
  const [food] = parseMfdsResponse(response([item()]), "김치찌개");
  assert.ok(food);
  assert.equal(food.id, "mfds-D000001");
  assert.equal(food.name, "김치찌개");
  assert.equal(food.category, "찌개 및 전골류");
  assert.equal(food.servingLabel, "1회 제공량 400g");
  assert.equal(food.servingGrams, 400);
  assert.equal(food.kcal, 244);
  assert.equal(food.proteinG, 10);
  assert.equal(food.fatG, 14);
  assert.equal(food.carbsG, 16);
  assert.equal(food.sodiumMg, 1800);
  assert.equal(food.source, "식약처 식품영양성분DB");
});

test("나트륨 빈 칸은 0이 아니라 undefined이고 scaleFood로도 전파된다", () => {
  const [food] = parseMfdsResponse(response([item({ AMT_NUM13: "" })]));
  assert.ok(food);
  assert.equal(food.sodiumMg, undefined);
  assert.equal(scaleFood(food, 0.5).sodiumMg, undefined);
  assert.equal(scaleFood(food, 0.5).kcal, 122);
});

test("쉼표·단위가 붙은 숫자를 파싱한다", () => {
  const [food] = parseMfdsResponse(
    response([
      item({
        FOOD_NM_KR: "간장",
        Z10500: "1,000.000g",
        AMT_NUM1: "50.000",
        AMT_NUM13: "6,506.860",
      }),
    ]),
  );
  assert.ok(food);
  assert.equal(food.servingGrams, 1000);
  assert.equal(food.servingLabel, "1회 제공량 1000g");
  assert.equal(food.kcal, 500);
  assert.equal(food.sodiumMg, 65069); // 6,506.86mg × 10, 정수 반올림
});

test("Z10500이 없거나 0이면 기준량 자체가 1회분이다", () => {
  const results = parseMfdsResponse(
    response([
      item({ FOOD_CD: "A1", FOOD_NM_KR: "우유", SERVING_SIZE: "100mL", Z10500: "", AMT_NUM1: "65.000" }),
      item({ FOOD_CD: "A2", FOOD_NM_KR: "두유", SERVING_SIZE: "100g", Z10500: "0.000g", AMT_NUM1: "45.000" }),
    ]),
  );
  const noServing = results.find((f) => f.name === "우유");
  const zeroServing = results.find((f) => f.name === "두유");
  assert.ok(noServing);
  assert.ok(zeroServing);
  assert.equal(noServing.servingLabel, "100mL 기준");
  assert.equal(noServing.servingGrams, 100);
  assert.equal(noServing.kcal, 65);
  assert.equal(zeroServing.servingLabel, "100g 기준");
  assert.equal(zeroServing.servingGrams, 100);
  assert.equal(zeroServing.kcal, 45);
});

test("같은 이름·기준·열량·제공량은 코드가 달라도 한 번만 남는다", () => {
  const results = parseMfdsResponse(
    response([
      item({ FOOD_CD: "D000001" }),
      item({ FOOD_CD: "D000002" }), // 코드만 다른 중복
      item({ FOOD_CD: "D000003", Z10500: "200.000g" }), // 제공량이 달라 별도 항목
    ]),
    "김치찌개",
  );
  assert.equal(results.length, 2);
  assert.deepEqual(
    results.map((f) => f.servingGrams),
    [400, 200],
  );
});

test("0건이면 items가 없어도 빈 배열이다", () => {
  assert.deepEqual(
    parseMfdsResponse({
      header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
      body: { totalCount: 0 },
    }),
    [],
  );
  assert.deepEqual(parseMfdsResponse(response([])), []);
});

test("resultCode가 00이 아니면 에러를 던진다(폴백 판단용)", () => {
  assert.throws(
    () =>
      parseMfdsResponse({
        header: { resultCode: "99", resultMsg: "SERVICE ERROR" },
        body: {},
      }),
    /99.*SERVICE ERROR/,
  );
  assert.throws(() => parseMfdsResponse(null), /형식/);
  assert.throws(() => parseMfdsResponse({ body: {} }), /형식/);
});

test("열량이 없거나 0인 항목과 이름 없는 항목은 제외한다", () => {
  const results = parseMfdsResponse(
    response([
      item({ FOOD_CD: "B1", FOOD_NM_KR: "물", AMT_NUM1: "" }),
      item({ FOOD_CD: "B2", FOOD_NM_KR: "얼음", AMT_NUM1: "0.000" }),
      item({ FOOD_CD: "B3", FOOD_NM_KR: "", AMT_NUM1: "100.000" }),
      item({ FOOD_CD: "B4", FOOD_NM_KR: "김치찌개", AMT_NUM1: "61.000" }),
    ]),
  );
  assert.deepEqual(
    results.map((f) => f.name),
    ["김치찌개"],
  );
});

test("정렬: 정확히 같은 이름 > 앞부분 일치 > 음식 > 100g 기준 > 짧은 이름", () => {
  const results = parseMfdsResponse(
    response([
      // 입력 순서를 기대 순서의 역순으로 섞어 정렬이 실제로 동작하는지 본다.
      item({ FOOD_CD: "C6", FOOD_NM_KR: "김치찌개맛", DB_GRP_NM: "가공식품", SERVING_SIZE: "100g" }),
      item({ FOOD_CD: "C5", FOOD_NM_KR: "김치찌개베이스", DB_GRP_NM: "음식", SERVING_SIZE: "100mL" }),
      item({ FOOD_CD: "C4", FOOD_NM_KR: "김치찌개소스", DB_GRP_NM: "음식", SERVING_SIZE: "100g" }),
      item({ FOOD_CD: "C3", FOOD_NM_KR: "김치찌개즙", DB_GRP_NM: "음식", SERVING_SIZE: "100g" }),
      item({ FOOD_CD: "C2", FOOD_NM_KR: "김치찌개", DB_GRP_NM: "가공식품", SERVING_SIZE: "100mL" }),
      item({ FOOD_CD: "C1", FOOD_NM_KR: "김치찌개", DB_GRP_NM: "음식", SERVING_SIZE: "100g" }),
    ]),
    "김치찌개",
  );
  assert.deepEqual(
    results.map((f) => f.id),
    ["mfds-C1", "mfds-C2", "mfds-C3", "mfds-C4", "mfds-C5", "mfds-C6"],
  );
});

test("쿼리의 공백은 무시하고 정확 일치를 판정한다", () => {
  const results = parseMfdsResponse(
    response([
      item({ FOOD_CD: "D2", FOOD_NM_KR: "김치찌개용양념", DB_GRP_NM: "음식" }),
      item({ FOOD_CD: "D1", FOOD_NM_KR: "김치 찌개", DB_GRP_NM: "가공식품" }),
    ]),
    "김치찌개",
  );
  assert.equal(results[0]?.id, "mfds-D1");
});

test("최대 10개까지만 돌려준다", () => {
  const items = Array.from({ length: 15 }, (_, i) =>
    item({
      FOOD_CD: `E${i}`,
      FOOD_NM_KR: `음식${i}`,
      AMT_NUM1: `${50 + i}.000`,
    }),
  );
  assert.equal(parseMfdsResponse(response(items), "음식").length, 10);
});
