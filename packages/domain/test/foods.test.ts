import assert from "node:assert/strict";
import test from "node:test";

import {
  KOREAN_FOODS,
  rankFrequentFoods,
  scaleFood,
  searchFoods,
} from "../src/foods.ts";

test("한국 음식 110종 이상이 카테고리별로 분산돼 있다", () => {
  assert.ok(KOREAN_FOODS.length >= 110, `현재 ${KOREAN_FOODS.length}종`);

  const byCategory = new Map<string, number>();
  for (const food of KOREAN_FOODS) {
    byCategory.set(food.category, (byCategory.get(food.category) ?? 0) + 1);
  }
  for (const category of [
    "밥류",
    "국·찌개",
    "면류",
    "고기·구이",
    "분식",
    "빵·간식",
    "음료",
    "과일",
    "편의점·다이어트",
  ]) {
    assert.ok((byCategory.get(category) ?? 0) >= 10, `${category} 항목이 부족하다`);
  }
});

test("id가 중복되지 않고 모든 값이 양수다(나트륨은 0 허용)", () => {
  const ids = new Set(KOREAN_FOODS.map((f) => f.id));
  assert.equal(ids.size, KOREAN_FOODS.length);

  for (const food of KOREAN_FOODS) {
    assert.ok(food.name.length > 0, food.id);
    assert.ok(food.category.length > 0, food.id);
    assert.ok(food.servingLabel.length > 0, food.id);
    assert.ok(food.source.length > 0, food.id);
    assert.ok(food.servingGrams > 0, food.id);
    assert.ok(food.kcal > 0, food.id);
    assert.ok(food.proteinG > 0, food.id);
    assert.ok(food.carbsG > 0, food.id);
    assert.ok(food.fatG > 0, food.id);
    // 로컬 데이터는 나트륨이 항상 있다(식약처 항목만 undefined일 수 있다).
    assert.ok(food.sodiumMg !== undefined && food.sodiumMg >= 0, food.id);
  }
});

test("출처는 추정치임을 정직하게 표기한다", () => {
  for (const food of KOREAN_FOODS) {
    assert.match(food.source, /추정치/);
  }
});

test("이름으로 검색하면 정확히 그 음식이 맨 앞에 온다", () => {
  const kimchi = searchFoods("김치찌개");
  assert.equal(kimchi[0]?.name, "김치찌개");

  const gimbap = searchFoods("김밥");
  assert.equal(gimbap[0]?.name, "김밥");
  assert.ok(gimbap.some((f) => f.name === "참치김밥"));
});

test("별칭으로도 검색된다", () => {
  assert.equal(searchFoods("오뎅")[0]?.name, "어묵");
  assert.equal(searchFoods("자장면")[0]?.name, "짜장면");
  assert.equal(searchFoods("해장국")[0]?.name, "콩나물해장국");
  assert.equal(searchFoods("삶은계란")[0]?.name, "삶은달걀");
  // 이름 앞부분 일치(계란빵)가 별칭 일치(삶은달걀)보다 먼저 온다.
  assert.equal(searchFoods("계란")[0]?.name, "계란빵");
  assert.ok(searchFoods("계란").some((f) => f.name === "삶은달걀"));
});

test("공백은 무시하고, 빈 쿼리는 빈 배열이다", () => {
  assert.equal(searchFoods("김치 찌개")[0]?.name, "김치찌개");
  assert.equal(searchFoods("  김밥  ")[0]?.name, "김밥");
  assert.deepEqual(searchFoods(""), []);
  assert.deepEqual(searchFoods("   "), []);
});

test("앞부분 일치가 부분 일치보다 먼저 온다", () => {
  const results = searchFoods("치킨");
  assert.equal(results[0]?.name, "치킨마요덮밥");
  assert.ok(results.some((f) => f.name === "후라이드치킨"));
  assert.ok(results.some((f) => f.name === "양념치킨"));
});

test("limit을 지키고 기본값은 8개다", () => {
  assert.equal(searchFoods("밥", 3).length, 3);
  assert.ok(searchFoods("밥").length <= 8);
  assert.deepEqual(searchFoods("밥", 0), []);
  assert.deepEqual(searchFoods("없는음식xyz"), []);
});

test("scaleFood는 배율을 적용해 반올림한다", () => {
  const kimchiJjigae = KOREAN_FOODS.find((f) => f.id === "kimchi-jjigae");
  assert.ok(kimchiJjigae);

  assert.deepEqual(scaleFood(kimchiJjigae, 1), {
    kcal: 320,
    proteinG: 18,
    carbsG: 22,
    fatG: 17,
    sodiumMg: 1800,
  });
  assert.deepEqual(scaleFood(kimchiJjigae, 1.5), {
    kcal: 480,
    proteinG: 27,
    carbsG: 33,
    fatG: 25.5,
    sodiumMg: 2700,
  });
  assert.deepEqual(scaleFood(kimchiJjigae, 0.5), {
    kcal: 160,
    proteinG: 9,
    carbsG: 11,
    fatG: 8.5,
    sodiumMg: 900,
  });

  const americano = KOREAN_FOODS.find((f) => f.id === "americano");
  assert.ok(americano);
  assert.deepEqual(scaleFood(americano, 2), {
    kcal: 20,
    proteinG: 1,
    carbsG: 3,
    fatG: 0.4,
    sodiumMg: 20,
  });
});

test("rankFrequentFoods는 횟수 내림차순, 동률이면 최근순이다", () => {
  const ranked = rankFrequentFoods([
    { name: "김치찌개", kcal: 320, proteinG: 18, createdAt: 1000 },
    { name: "흰쌀밥", kcal: 310, proteinG: 6, createdAt: 2000 },
    { name: "김치찌개", kcal: 244, proteinG: 10, createdAt: 3000 },
    { name: "라면", kcal: 500, proteinG: 11, createdAt: 4000 },
    { name: "흰쌀밥", kcal: 310, proteinG: 6, createdAt: 500 },
  ]);

  // 김치찌개·흰쌀밥 모두 2회지만 김치찌개의 마지막 기록이 더 최근이다.
  assert.deepEqual(
    ranked.map((f) => f.name),
    ["김치찌개", "흰쌀밥", "라면"],
  );
  // kcal·proteinG는 가장 최근 기록의 값이다.
  assert.deepEqual(ranked[0], {
    name: "김치찌개",
    count: 2,
    kcal: 244,
    proteinG: 10,
    lastRecordedAt: 3000,
  });
  assert.equal(ranked[1]?.lastRecordedAt, 2000);
});

test("rankFrequentFoods는 공백만 다른 이름을 묶고 limit을 지킨다", () => {
  const records = [
    { name: "김치 찌개", kcal: 300, proteinG: 15, createdAt: 1000 },
    { name: "김치찌개", kcal: 244, proteinG: 10, createdAt: 2000 },
    { name: "  ", kcal: 0, proteinG: 0, createdAt: 3000 },
    { name: "라면", kcal: 500, proteinG: 11, createdAt: 4000 },
  ];
  const ranked = rankFrequentFoods(records);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0]?.name, "김치찌개"); // 가장 최근 기록의 이름
  assert.equal(ranked[0]?.count, 2);

  assert.equal(rankFrequentFoods(records, 1).length, 1);
  assert.deepEqual(rankFrequentFoods(records, 0), []);
  assert.deepEqual(rankFrequentFoods([]), []);
});
