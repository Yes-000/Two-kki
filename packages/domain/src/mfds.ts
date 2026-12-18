/**
 * 식약처 식품영양성분DB API 응답 파싱 (순수 함수, 네트워크 호출 없음).
 *
 * 대상 API:
 *   GET https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03
 *   (type=json, FOOD_NM_KR 부분일치 — 공백을 넣으면 0건이라 호출부가 공백을 제거한다)
 *
 * 응답 형태:
 *   { header: { resultCode: "00", resultMsg }, body: { items: [...], totalCount } }
 *   0건이면 body에 items 자체가 없다.
 *
 * 항목 필드:
 *   FOOD_CD 코드, FOOD_NM_KR 이름, DB_GRP_NM 구분(음식/가공식품 등),
 *   FOOD_CAT1_NM 분류, SERVING_SIZE 영양성분 함량 기준량("100g"/"100mL" 등),
 *   Z10500 1회 제공량 식품중량("400.000g"),
 *   AMT_NUM1 에너지kcal, AMT_NUM3 단백질g, AMT_NUM4 지방g,
 *   AMT_NUM6 탄수화물g, AMT_NUM13 나트륨mg
 *   (표준데이터 순서: 에너지, 수분, 단백질, 지방, 회분, 탄수화물, 당류,
 *    식이섬유, 칼슘, 철, 인, 칼륨, 나트륨)
 *
 * 주의점:
 * - 숫자는 문자열이고 쉼표·단위가 붙을 수 있다("6,506.860", "400.000g").
 * - 빈 문자열은 0이 아니라 "측정 안 함"이다. 나트륨이 비면 sodiumMg를
 *   undefined로 둔다. 단백질·탄수화물·지방은 FoodItem에서 필수라 빈 칸이면
 *   0으로 채운다(측정 안 함과 0을 구분하지 못하는 한계).
 * - 같은 이름·값이 코드만 다르게 중복되고, 100mL 산출 줄과 100g 분석 줄이
 *   섞여 온다. 그래서 중복 제거와 정렬을 여기서 한다.
 * - resultCode가 "00"이 아니면 빈 배열이 아니라 에러를 던진다. 호출부가
 *   로컬 데이터 폴백 여부를 판단할 수 있어야 하기 때문이다. 0건(items 없음)은
 *   정상 응답이므로 빈 배열이다.
 */

import type { FoodItem } from "./foods.ts";

export const MFDS_SOURCE = "식약처 식품영양성분DB";

/** 한 번에 보여줄 최대 개수. */
const MAX_RESULTS = 10;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

/**
 * 쉼표·단위가 붙은 숫자 문자열을 파싱한다.
 * "6,506.860" → 6506.86, "400.000g" → 400, "100mL" → 100.
 * 빈 문자열·"-"·숫자 없음은 측정 안 함으로 보고 undefined를 돌려준다.
 */
function parseNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/,/g, "").trim();
  const match = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)/.exec(cleaned);
  if (!match) return undefined;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** 400 → "400", 355.5 → "355.5"처럼 표기용으로 다듬는다. */
function formatAmount(v: number): string {
  return String(round1(v));
}

interface Candidate {
  food: FoodItem;
  index: number;
  dedupeKey: string;
  /** 0: 쿼리와 정확히 같은 이름, 1: 앞부분 일치, 2: 그 외 */
  nameRank: number;
  /** 0: DB_GRP_NM이 '음식', 1: 그 외 */
  groupRank: number;
  /** 0: 100g 기준, 1: 그 외 g 기준, 2: mL 기준 */
  basisRank: number;
  /** 나트륨이 측정된 줄을 중복 제거에서 우선 남기기 위한 값. 0: 있음, 1: 없음 */
  sodiumRank: number;
}

/**
 * 식약처 응답(JSON으로 파싱된 값)을 FoodItem 배열로 바꾼다.
 *
 * - 영양성분은 기준량(SERVING_SIZE)당 값을 1회 제공량(Z10500) 기준으로
 *   환산한다(factor = servingGrams / basisGrams). Z10500이 없거나 0이면
 *   기준량 자체를 1회분으로 삼고 servingLabel을 "100g 기준"처럼 적는다.
 *   기준량 자체를 읽을 수 없으면 100g으로 가정한다.
 * - 열량이 없거나 0인 항목, 이름이 없는 항목은 제외한다.
 * - 중복(이름+기준+열량+제공량)은 정렬 후 먼저 오는 것만 남긴다.
 * - 정렬: 쿼리와 정확히 같은 이름 > 이름 앞부분 일치 > DB_GRP_NM '음식' >
 *   100g 기준 > 짧은 이름. 최대 10개.
 *
 * @throws header.resultCode가 "00"이 아니거나 응답 형식이 깨졌을 때.
 *         0건(items 없음)은 에러가 아니라 빈 배열이다.
 */
export function parseMfdsResponse(data: unknown, query?: string): FoodItem[] {
  if (!isRecord(data) || !isRecord(data.header)) {
    throw new Error("식약처 API 응답 형식이 올바르지 않습니다(header 없음)");
  }
  const resultCode = asTrimmedString(data.header.resultCode);
  if (resultCode !== "00") {
    const resultMsg =
      asTrimmedString(data.header.resultMsg) ||
      asTrimmedString(data.header.resultMessage);
    throw new Error(
      `식약처 API 오류 (resultCode: ${resultCode || "없음"})` +
        (resultMsg ? `: ${resultMsg}` : ""),
    );
  }
  if (!isRecord(data.body)) {
    throw new Error("식약처 API 응답 형식이 올바르지 않습니다(body 없음)");
  }

  const rawItems = data.body.items;
  if (rawItems === undefined || rawItems === null) return []; // 0건
  if (!Array.isArray(rawItems)) {
    throw new Error("식약처 API 응답 형식이 올바르지 않습니다(items가 배열이 아님)");
  }

  const q = normalize(query ?? "");
  const candidates: Candidate[] = [];

  rawItems.forEach((raw, index) => {
    if (!isRecord(raw)) return;

    const name = asTrimmedString(raw.FOOD_NM_KR);
    if (name.length === 0) return;

    const kcalPerBasis = parseNumber(raw.AMT_NUM1);
    if (kcalPerBasis === undefined || kcalPerBasis <= 0) return;

    const basisText = asTrimmedString(raw.SERVING_SIZE);
    const basisUnit = /ml/i.test(basisText) ? "mL" : "g";
    const parsedBasis = parseNumber(basisText);
    const basisGrams =
      parsedBasis !== undefined && parsedBasis > 0 ? parsedBasis : 100;

    const parsedServing = parseNumber(raw.Z10500);
    const hasServing = parsedServing !== undefined && parsedServing > 0;
    const servingGrams = hasServing ? parsedServing : basisGrams;
    const factor = servingGrams / basisGrams;

    const nutrient = (value: unknown): number => {
      const parsed = parseNumber(value);
      return parsed === undefined ? 0 : Math.max(0, parsed) * factor;
    };
    const sodiumPerBasis = parseNumber(raw.AMT_NUM13);
    const sodiumMg =
      sodiumPerBasis === undefined
        ? undefined
        : Math.round(Math.max(0, sodiumPerBasis) * factor);

    const code = asTrimmedString(raw.FOOD_CD);
    const category =
      asTrimmedString(raw.FOOD_CAT1_NM) ||
      asTrimmedString(raw.DB_GRP_NM) ||
      "기타";

    const food: FoodItem = {
      id: `mfds-${code || normalize(name)}`,
      name,
      category,
      servingLabel: hasServing
        ? `1회 제공량 ${formatAmount(servingGrams)}g`
        : `${formatAmount(basisGrams)}${basisUnit} 기준`,
      servingGrams: round1(servingGrams),
      kcal: Math.round(kcalPerBasis * factor),
      proteinG: round1(nutrient(raw.AMT_NUM3)),
      carbsG: round1(nutrient(raw.AMT_NUM6)),
      fatG: round1(nutrient(raw.AMT_NUM4)),
      ...(sodiumMg !== undefined ? { sodiumMg } : {}),
      source: MFDS_SOURCE,
    };

    const normalizedName = normalize(name);
    candidates.push({
      food,
      index,
      dedupeKey: [
        normalizedName,
        basisGrams,
        basisUnit,
        kcalPerBasis,
        servingGrams,
      ].join("\u0000"),
      nameRank:
        q.length === 0
          ? 2
          : normalizedName === q
            ? 0
            : normalizedName.startsWith(q)
              ? 1
              : 2,
      groupRank: asTrimmedString(raw.DB_GRP_NM) === "음식" ? 0 : 1,
      basisRank:
        basisUnit === "mL" ? 2 : basisGrams === 100 ? 0 : 1,
      sodiumRank: sodiumMg !== undefined ? 0 : 1,
    });
  });

  candidates.sort(
    (a, b) =>
      a.nameRank - b.nameRank ||
      a.groupRank - b.groupRank ||
      a.basisRank - b.basisRank ||
      a.food.name.length - b.food.name.length ||
      a.sodiumRank - b.sodiumRank ||
      a.index - b.index,
  );

  const seen = new Set<string>();
  const results: FoodItem[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.dedupeKey)) continue;
    seen.add(candidate.dedupeKey);
    results.push(candidate.food);
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}
