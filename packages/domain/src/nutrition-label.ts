/**
 * 영양성분표 환산.
 *
 * 포장 식품의 영양성분표는 "총 내용량"과 "1회 제공량" 기준이 섞여 있어
 * 그대로 기록하면 틀린다. 표에 적힌 기준량과 실제로 먹은 양의 비율로
 * 열량·영양소를 환산한다. 프레임워크·DB를 모르는 순수 함수다.
 */

export interface NutritionLabelInput {
  /** 표의 기준량(g 또는 ml). 예: 총 내용량 500, 1회 제공량 100 */
  basisAmount: number;
  /** 실제로 먹은 양(g 또는 ml). basisAmount와 같은 단위 */
  eatenAmount: number;
  /** 기준량당 열량(kcal) */
  kcal: number;
  /** 기준량당 단백질(g). 모르면 생략 */
  proteinG?: number;
  /** 기준량당 탄수화물(g). 모르면 생략 */
  carbsG?: number;
  /** 기준량당 지방(g). 모르면 생략 */
  fatG?: number;
  /** 기준량당 나트륨(mg). 모르면 생략 */
  sodiumMg?: number;
  /** 기준량당 당류(g). 모르면 생략 */
  sugarG?: number;
}

export interface NutritionLabelResult {
  /** 먹은 양 / 기준량 비율 */
  ratio: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sodiumMg: number;
  sugarG: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * 영양성분표 값을 먹은 양 기준으로 환산한다.
 * 입력이 유효하지 않으면(기준량·먹은 양·열량이 양수가 아님) null을 돌려준다.
 */
export function convertNutritionLabel(input: NutritionLabelInput): NutritionLabelResult | null {
  const { basisAmount, eatenAmount, kcal } = input;
  if (!(basisAmount > 0) || !(eatenAmount > 0) || !(kcal >= 0)) return null;
  const ratio = eatenAmount / basisAmount;
  return {
    ratio: Math.round(ratio * 1000) / 1000,
    kcal: Math.round(kcal * ratio),
    proteinG: round1((input.proteinG ?? 0) * ratio),
    carbsG: round1((input.carbsG ?? 0) * ratio),
    fatG: round1((input.fatG ?? 0) * ratio),
    sodiumMg: Math.round((input.sodiumMg ?? 0) * ratio),
    sugarG: round1((input.sugarG ?? 0) * ratio),
  };
}

/**
 * "총 내용량 500g, 1회 제공량 100g, 총 5회 제공"처럼 표에 회분 수가
 * 적힌 경우, 먹은 회분 수로 환산한다. 예: 2회분 먹음 → ratio 2.
 */
export function convertNutritionLabelServings(input: {
  /** 1회 제공량 기준 열량(kcal) */
  kcalPerServing: number;
  proteinGPerServing?: number;
  carbsGPerServing?: number;
  fatGPerServing?: number;
  sodiumMgPerServing?: number;
  sugarGPerServing?: number;
  /** 먹은 회분 수. 0.5회분처럼 소수 허용 */
  servingsEaten: number;
}): NutritionLabelResult | null {
  if (!(input.servingsEaten > 0) || !(input.kcalPerServing >= 0)) return null;
  return convertNutritionLabel({
    basisAmount: 1,
    eatenAmount: input.servingsEaten,
    kcal: input.kcalPerServing,
    proteinG: input.proteinGPerServing,
    carbsG: input.carbsGPerServing,
    fatG: input.fatGPerServing,
    sodiumMg: input.sodiumMgPerServing,
    sugarG: input.sugarGPerServing,
  });
}
