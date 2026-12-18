/**
 * 한국 음식 영양 데이터셋 (로컬 추정치).
 *
 * 출처 표기 방식:
 * - 각 음식의 `source` 필드에 값의 출처를 그대로 적는다. 현재 모든 항목은
 *   "로컬 추정치(식약처 DB 연동 전)"이다.
 * - 값은 식품의약품안전처 식품영양성분DB와 농촌진흥청 국가표준식품성분표에
 *   실리는 일반적 수준을 참고해 1인분 기준으로 잡은 추정치이며, 특정 제품·
 *   식당의 실측값이 아니다.
 *
 * 한계:
 * - 조리법·재료·양념·브랜드에 따라 실제 값은 크게 달라질 수 있다. 특히
 *   국·찌개·면류의 나트륨은 국물을 얼마나 마시는지에 따라 달라진다.
 * - 술(소주·맥주·막걸리)의 칼로리는 대부분 알코올에서 오므로 탄수화물·
 *   단백질·지방 합산과 맞지 않는다.
 * - 식약처 식품영양성분DB API를 연동하면 이 파일의 값을 공식 데이터로
 *   교체하고 `source`도 실제 출처로 바꾼다. 그 전까지 화면에서는
 *   "추정치"임을 사용자에게 밝혀야 한다.
 */

export interface FoodItem {
  id: string;
  name: string;
  aliases?: string[];
  category: string;
  /** 1인분 표기. 예: "1공기", "1줄", "355ml" */
  servingLabel: string;
  servingGrams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** 나트륨mg. 식약처 DB에서 측정 안 한 항목은 undefined다(0과 다름). */
  sodiumMg?: number;
  source: string;
}

const LOCAL_SOURCE = "로컬 추정치(식약처 DB 연동 전)";

export const KOREAN_FOODS: FoodItem[] = [
  // 밥류
  { id: "white-rice", name: "흰쌀밥", aliases: ["쌀밥", "공기밥"], category: "밥류", servingLabel: "1공기", servingGrams: 210, kcal: 310, proteinG: 6, carbsG: 68, fatG: 0.7, sodiumMg: 5, source: LOCAL_SOURCE },
  { id: "brown-rice", name: "현미밥", category: "밥류", servingLabel: "1공기", servingGrams: 210, kcal: 315, proteinG: 6.5, carbsG: 65, fatG: 2.2, sodiumMg: 5, source: LOCAL_SOURCE },
  { id: "mixed-grain-rice", name: "잡곡밥", category: "밥류", servingLabel: "1공기", servingGrams: 210, kcal: 320, proteinG: 7, carbsG: 64, fatG: 2.5, sodiumMg: 8, source: LOCAL_SOURCE },
  { id: "kimchi-fried-rice", name: "김치볶음밥", category: "밥류", servingLabel: "1인분", servingGrams: 400, kcal: 560, proteinG: 11, carbsG: 78, fatG: 20, sodiumMg: 1350, source: LOCAL_SOURCE },
  { id: "bibimbap", name: "비빔밥", aliases: ["돌솥비빔밥"], category: "밥류", servingLabel: "1인분", servingGrams: 450, kcal: 600, proteinG: 16, carbsG: 88, fatG: 18, sodiumMg: 1100, source: LOCAL_SOURCE },
  { id: "jeyuk-rice-bowl", name: "제육덮밥", category: "밥류", servingLabel: "1인분", servingGrams: 500, kcal: 720, proteinG: 28, carbsG: 92, fatG: 24, sodiumMg: 1400, source: LOCAL_SOURCE },
  { id: "omurice", name: "오므라이스", category: "밥류", servingLabel: "1인분", servingGrams: 450, kcal: 640, proteinG: 18, carbsG: 82, fatG: 24, sodiumMg: 1200, source: LOCAL_SOURCE },
  { id: "curry-rice", name: "카레라이스", aliases: ["카레밥"], category: "밥류", servingLabel: "1인분", servingGrams: 500, kcal: 680, proteinG: 15, carbsG: 98, fatG: 22, sodiumMg: 1500, source: LOCAL_SOURCE },
  { id: "jjajang-rice", name: "짜장밥", category: "밥류", servingLabel: "1인분", servingGrams: 500, kcal: 700, proteinG: 16, carbsG: 105, fatG: 20, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "shrimp-fried-rice", name: "새우볶음밥", aliases: ["볶음밥"], category: "밥류", servingLabel: "1인분", servingGrams: 400, kcal: 580, proteinG: 14, carbsG: 80, fatG: 20, sodiumMg: 1250, source: LOCAL_SOURCE },
  { id: "bulgogi-rice-bowl", name: "불고기덮밥", category: "밥류", servingLabel: "1인분", servingGrams: 500, kcal: 710, proteinG: 26, carbsG: 95, fatG: 22, sodiumMg: 1350, source: LOCAL_SOURCE },
  { id: "chicken-mayo-rice-bowl", name: "치킨마요덮밥", category: "밥류", servingLabel: "1인분", servingGrams: 450, kcal: 780, proteinG: 24, carbsG: 88, fatG: 34, sodiumMg: 1450, source: LOCAL_SOURCE },
  { id: "abalone-porridge", name: "전복죽", aliases: ["죽"], category: "밥류", servingLabel: "1그릇", servingGrams: 350, kcal: 320, proteinG: 12, carbsG: 48, fatG: 8, sodiumMg: 900, source: LOCAL_SOURCE },
  { id: "chicken-porridge", name: "닭죽", category: "밥류", servingLabel: "1그릇", servingGrams: 350, kcal: 300, proteinG: 16, carbsG: 42, fatG: 6, sodiumMg: 850, source: LOCAL_SOURCE },
  { id: "yubu-chobap", name: "유부초밥", category: "밥류", servingLabel: "6개", servingGrams: 200, kcal: 380, proteinG: 9, carbsG: 62, fatG: 10, sodiumMg: 950, source: LOCAL_SOURCE },
  { id: "squid-rice-bowl", name: "오징어덮밥", category: "밥류", servingLabel: "1인분", servingGrams: 500, kcal: 680, proteinG: 24, carbsG: 96, fatG: 18, sodiumMg: 1500, source: LOCAL_SOURCE },
  { id: "albap", name: "알밥", category: "밥류", servingLabel: "1인분", servingGrams: 450, kcal: 620, proteinG: 18, carbsG: 85, fatG: 20, sodiumMg: 1300, source: LOCAL_SOURCE },

  // 국·찌개 (밥 제외, 국물 포함 1인분)
  { id: "kimchi-jjigae", name: "김치찌개", aliases: ["돼지김치찌개"], category: "국·찌개", servingLabel: "1인분", servingGrams: 400, kcal: 320, proteinG: 18, carbsG: 22, fatG: 17, sodiumMg: 1800, source: LOCAL_SOURCE },
  { id: "doenjang-jjigae", name: "된장찌개", category: "국·찌개", servingLabel: "1인분", servingGrams: 350, kcal: 180, proteinG: 12, carbsG: 20, fatG: 6, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "sundubu-jjigae", name: "순두부찌개", category: "국·찌개", servingLabel: "1인분", servingGrams: 400, kcal: 280, proteinG: 17, carbsG: 18, fatG: 15, sodiumMg: 1700, source: LOCAL_SOURCE },
  { id: "budae-jjigae", name: "부대찌개", category: "국·찌개", servingLabel: "1인분", servingGrams: 450, kcal: 560, proteinG: 24, carbsG: 38, fatG: 34, sodiumMg: 2200, source: LOCAL_SOURCE },
  { id: "miyeokguk", name: "미역국", aliases: ["소고기미역국"], category: "국·찌개", servingLabel: "1그릇", servingGrams: 350, kcal: 140, proteinG: 11, carbsG: 12, fatG: 5, sodiumMg: 1100, source: LOCAL_SOURCE },
  { id: "kongnamulguk", name: "콩나물국", category: "국·찌개", servingLabel: "1그릇", servingGrams: 350, kcal: 90, proteinG: 6, carbsG: 10, fatG: 3, sodiumMg: 1000, source: LOCAL_SOURCE },
  { id: "tteokguk", name: "떡국", category: "국·찌개", servingLabel: "1그릇", servingGrams: 500, kcal: 480, proteinG: 16, carbsG: 78, fatG: 10, sodiumMg: 1400, source: LOCAL_SOURCE },
  { id: "manduguk", name: "만둣국", aliases: ["떡만둣국"], category: "국·찌개", servingLabel: "1그릇", servingGrams: 500, kcal: 520, proteinG: 20, carbsG: 72, fatG: 16, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "galbitang", name: "갈비탕", category: "국·찌개", servingLabel: "1그릇", servingGrams: 600, kcal: 550, proteinG: 38, carbsG: 30, fatG: 30, sodiumMg: 1500, source: LOCAL_SOURCE },
  { id: "seolleongtang", name: "설렁탕", aliases: ["설농탕"], category: "국·찌개", servingLabel: "1그릇", servingGrams: 600, kcal: 480, proteinG: 34, carbsG: 28, fatG: 25, sodiumMg: 1300, source: LOCAL_SOURCE },
  { id: "samgyetang", name: "삼계탕", category: "국·찌개", servingLabel: "1그릇", servingGrams: 800, kcal: 800, proteinG: 55, carbsG: 45, fatG: 40, sodiumMg: 1400, source: LOCAL_SOURCE },
  { id: "gamjatang", name: "감자탕", aliases: ["뼈다귀해장국"], category: "국·찌개", servingLabel: "1인분", servingGrams: 700, kcal: 750, proteinG: 42, carbsG: 48, fatG: 42, sodiumMg: 2100, source: LOCAL_SOURCE },
  { id: "kongnamul-haejangguk", name: "콩나물해장국", aliases: ["해장국"], category: "국·찌개", servingLabel: "1그릇", servingGrams: 500, kcal: 380, proteinG: 22, carbsG: 35, fatG: 15, sodiumMg: 1900, source: LOCAL_SOURCE },
  { id: "yukgaejang", name: "육개장", category: "국·찌개", servingLabel: "1그릇", servingGrams: 500, kcal: 420, proteinG: 28, carbsG: 32, fatG: 20, sodiumMg: 1800, source: LOCAL_SOURCE },
  { id: "cheonggukjang-jjigae", name: "청국장찌개", aliases: ["청국장"], category: "국·찌개", servingLabel: "1인분", servingGrams: 350, kcal: 240, proteinG: 16, carbsG: 22, fatG: 9, sodiumMg: 1500, source: LOCAL_SOURCE },
  { id: "dongtae-jjigae", name: "동태찌개", aliases: ["동태탕"], category: "국·찌개", servingLabel: "1인분", servingGrams: 450, kcal: 300, proteinG: 28, carbsG: 20, fatG: 11, sodiumMg: 1700, source: LOCAL_SOURCE },
  { id: "sundaeguk", name: "순댓국", aliases: ["순대국"], category: "국·찌개", servingLabel: "1그릇", servingGrams: 600, kcal: 580, proteinG: 30, carbsG: 40, fatG: 32, sodiumMg: 2000, source: LOCAL_SOURCE },

  // 면류 (조리 후 1인분)
  { id: "ramyeon", name: "라면", aliases: ["봉지라면"], category: "면류", servingLabel: "1봉지(조리 후)", servingGrams: 550, kcal: 500, proteinG: 11, carbsG: 79, fatG: 16, sodiumMg: 1800, source: LOCAL_SOURCE },
  { id: "jjajangmyeon", name: "짜장면", aliases: ["자장면"], category: "면류", servingLabel: "1그릇", servingGrams: 650, kcal: 780, proteinG: 18, carbsG: 115, fatG: 26, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "jjamppong", name: "짬뽕", category: "면류", servingLabel: "1그릇", servingGrams: 800, kcal: 700, proteinG: 26, carbsG: 95, fatG: 22, sodiumMg: 2400, source: LOCAL_SOURCE },
  { id: "mul-naengmyeon", name: "물냉면", aliases: ["냉면"], category: "면류", servingLabel: "1그릇", servingGrams: 700, kcal: 480, proteinG: 15, carbsG: 88, fatG: 7, sodiumMg: 2200, source: LOCAL_SOURCE },
  { id: "bibim-naengmyeon", name: "비빔냉면", category: "면류", servingLabel: "1그릇", servingGrams: 600, kcal: 560, proteinG: 14, carbsG: 102, fatG: 9, sodiumMg: 1800, source: LOCAL_SOURCE },
  { id: "kalguksu", name: "칼국수", aliases: ["바지락칼국수"], category: "면류", servingLabel: "1그릇", servingGrams: 700, kcal: 560, proteinG: 18, carbsG: 98, fatG: 10, sodiumMg: 1900, source: LOCAL_SOURCE },
  { id: "janchi-guksu", name: "잔치국수", aliases: ["국수"], category: "면류", servingLabel: "1그릇", servingGrams: 600, kcal: 450, proteinG: 14, carbsG: 82, fatG: 7, sodiumMg: 1700, source: LOCAL_SOURCE },
  { id: "bibim-guksu", name: "비빔국수", category: "면류", servingLabel: "1그릇", servingGrams: 500, kcal: 580, proteinG: 13, carbsG: 98, fatG: 14, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "udon", name: "우동", category: "면류", servingLabel: "1그릇", servingGrams: 600, kcal: 480, proteinG: 13, carbsG: 88, fatG: 8, sodiumMg: 2100, source: LOCAL_SOURCE },
  { id: "tomato-spaghetti", name: "토마토스파게티", aliases: ["파스타", "스파게티"], category: "면류", servingLabel: "1인분", servingGrams: 450, kcal: 620, proteinG: 20, carbsG: 92, fatG: 18, sodiumMg: 1300, source: LOCAL_SOURCE },
  { id: "cream-pasta", name: "크림파스타", aliases: ["까르보나라"], category: "면류", servingLabel: "1인분", servingGrams: 450, kcal: 780, proteinG: 22, carbsG: 85, fatG: 38, sodiumMg: 1400, source: LOCAL_SOURCE },
  { id: "makguksu", name: "막국수", aliases: ["메밀막국수"], category: "면류", servingLabel: "1그릇", servingGrams: 600, kcal: 520, proteinG: 15, carbsG: 95, fatG: 8, sodiumMg: 1700, source: LOCAL_SOURCE },
  { id: "kongguksu", name: "콩국수", category: "면류", servingLabel: "1그릇", servingGrams: 650, kcal: 580, proteinG: 24, carbsG: 78, fatG: 19, sodiumMg: 900, source: LOCAL_SOURCE },
  { id: "jjolmyeon", name: "쫄면", category: "면류", servingLabel: "1그릇", servingGrams: 550, kcal: 600, proteinG: 14, carbsG: 105, fatG: 12, sodiumMg: 1700, source: LOCAL_SOURCE },
  { id: "rice-noodles", name: "쌀국수", aliases: ["베트남쌀국수"], category: "면류", servingLabel: "1그릇", servingGrams: 700, kcal: 520, proteinG: 24, carbsG: 82, fatG: 10, sodiumMg: 2300, source: LOCAL_SOURCE },

  // 고기·구이
  { id: "samgyeopsal", name: "삼겹살구이", aliases: ["삼겹살"], category: "고기·구이", servingLabel: "1인분(200g)", servingGrams: 200, kcal: 660, proteinG: 32, carbsG: 2, fatG: 58, sodiumMg: 180, source: LOCAL_SOURCE },
  { id: "pork-neck", name: "목살구이", aliases: ["돼지목살", "목살"], category: "고기·구이", servingLabel: "1인분(200g)", servingGrams: 200, kcal: 540, proteinG: 36, carbsG: 2, fatG: 42, sodiumMg: 170, source: LOCAL_SOURCE },
  { id: "beef-sirloin", name: "소고기등심구이", aliases: ["등심", "소고기"], category: "고기·구이", servingLabel: "1인분(200g)", servingGrams: 200, kcal: 480, proteinG: 40, carbsG: 1, fatG: 35, sodiumMg: 150, source: LOCAL_SOURCE },
  { id: "bulgogi", name: "불고기", aliases: ["소불고기"], category: "고기·구이", servingLabel: "1인분", servingGrams: 250, kcal: 450, proteinG: 32, carbsG: 28, fatG: 22, sodiumMg: 1200, source: LOCAL_SOURCE },
  { id: "jeyuk-bokkeum", name: "제육볶음", aliases: ["제육"], category: "고기·구이", servingLabel: "1인분", servingGrams: 300, kcal: 580, proteinG: 34, carbsG: 30, fatG: 36, sodiumMg: 1400, source: LOCAL_SOURCE },
  { id: "dakgalbi", name: "닭갈비", category: "고기·구이", servingLabel: "1인분", servingGrams: 350, kcal: 620, proteinG: 38, carbsG: 42, fatG: 32, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "fried-chicken", name: "후라이드치킨", aliases: ["치킨", "프라이드치킨"], category: "고기·구이", servingLabel: "3조각", servingGrams: 350, kcal: 850, proteinG: 45, carbsG: 28, fatG: 60, sodiumMg: 1500, source: LOCAL_SOURCE },
  { id: "yangnyeom-chicken", name: "양념치킨", category: "고기·구이", servingLabel: "3조각", servingGrams: 350, kcal: 920, proteinG: 42, carbsG: 48, fatG: 58, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "jokbal", name: "족발", category: "고기·구이", servingLabel: "1인분", servingGrams: 300, kcal: 700, proteinG: 48, carbsG: 18, fatG: 48, sodiumMg: 1300, source: LOCAL_SOURCE },
  { id: "bossam", name: "보쌈", aliases: ["수육"], category: "고기·구이", servingLabel: "1인분", servingGrams: 300, kcal: 650, proteinG: 45, carbsG: 12, fatG: 46, sodiumMg: 1100, source: LOCAL_SOURCE },
  { id: "pork-galbi", name: "돼지갈비", aliases: ["갈비"], category: "고기·구이", servingLabel: "1인분", servingGrams: 300, kcal: 720, proteinG: 40, carbsG: 26, fatG: 50, sodiumMg: 1400, source: LOCAL_SOURCE },
  { id: "galbijjim", name: "소갈비찜", aliases: ["갈비찜"], category: "고기·구이", servingLabel: "1인분", servingGrams: 400, kcal: 780, proteinG: 44, carbsG: 38, fatG: 48, sodiumMg: 1500, source: LOCAL_SOURCE },
  { id: "dakbokkeumtang", name: "닭볶음탕", aliases: ["닭도리탕"], category: "고기·구이", servingLabel: "1인분", servingGrams: 500, kcal: 720, proteinG: 48, carbsG: 45, fatG: 38, sodiumMg: 1700, source: LOCAL_SOURCE },
  { id: "smoked-duck", name: "훈제오리", aliases: ["오리고기"], category: "고기·구이", servingLabel: "1인분(200g)", servingGrams: 200, kcal: 520, proteinG: 32, carbsG: 4, fatG: 42, sodiumMg: 900, source: LOCAL_SOURCE },
  { id: "gopchang", name: "곱창구이", aliases: ["곱창", "소곱창"], category: "고기·구이", servingLabel: "1인분", servingGrams: 250, kcal: 680, proteinG: 30, carbsG: 8, fatG: 58, sodiumMg: 700, source: LOCAL_SOURCE },
  { id: "steak", name: "스테이크", aliases: ["소고기스테이크"], category: "고기·구이", servingLabel: "1인분(250g)", servingGrams: 250, kcal: 620, proteinG: 48, carbsG: 4, fatG: 45, sodiumMg: 600, source: LOCAL_SOURCE },

  // 분식
  { id: "tteokbokki", name: "떡볶이", category: "분식", servingLabel: "1인분", servingGrams: 350, kcal: 550, proteinG: 10, carbsG: 95, fatG: 12, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "gimbap", name: "김밥", aliases: ["야채김밥"], category: "분식", servingLabel: "1줄", servingGrams: 250, kcal: 480, proteinG: 11, carbsG: 78, fatG: 13, sodiumMg: 1100, source: LOCAL_SOURCE },
  { id: "tuna-gimbap", name: "참치김밥", category: "분식", servingLabel: "1줄", servingGrams: 270, kcal: 540, proteinG: 15, carbsG: 76, fatG: 18, sodiumMg: 1200, source: LOCAL_SOURCE },
  { id: "sundae", name: "순대", aliases: ["찰순대"], category: "분식", servingLabel: "1인분", servingGrams: 300, kcal: 460, proteinG: 16, carbsG: 62, fatG: 16, sodiumMg: 900, source: LOCAL_SOURCE },
  { id: "assorted-fritters", name: "모둠튀김", aliases: ["튀김"], category: "분식", servingLabel: "1인분", servingGrams: 250, kcal: 650, proteinG: 12, carbsG: 58, fatG: 40, sodiumMg: 800, source: LOCAL_SOURCE },
  { id: "eomuk", name: "어묵", aliases: ["오뎅", "어묵꼬치"], category: "분식", servingLabel: "꼬치 3개", servingGrams: 200, kcal: 280, proteinG: 14, carbsG: 28, fatG: 12, sodiumMg: 1200, source: LOCAL_SOURCE },
  { id: "rabokki", name: "라볶이", category: "분식", servingLabel: "1인분", servingGrams: 450, kcal: 680, proteinG: 14, carbsG: 112, fatG: 16, sodiumMg: 1900, source: LOCAL_SOURCE },
  { id: "kimchi-jeon", name: "김치전", category: "분식", servingLabel: "1장", servingGrams: 250, kcal: 450, proteinG: 10, carbsG: 52, fatG: 22, sodiumMg: 1000, source: LOCAL_SOURCE },
  { id: "haemul-pajeon", name: "해물파전", aliases: ["파전"], category: "분식", servingLabel: "1장", servingGrams: 300, kcal: 520, proteinG: 16, carbsG: 55, fatG: 25, sodiumMg: 1100, source: LOCAL_SOURCE },
  { id: "steamed-mandu", name: "찐만두", aliases: ["만두", "고기만두"], category: "분식", servingLabel: "6개", servingGrams: 250, kcal: 420, proteinG: 14, carbsG: 52, fatG: 17, sodiumMg: 950, source: LOCAL_SOURCE },
  { id: "fried-mandu", name: "군만두", category: "분식", servingLabel: "6개", servingGrams: 200, kcal: 480, proteinG: 12, carbsG: 46, fatG: 27, sodiumMg: 900, source: LOCAL_SOURCE },
  { id: "hotdog", name: "핫도그", aliases: ["콘도그"], category: "분식", servingLabel: "1개", servingGrams: 120, kcal: 320, proteinG: 8, carbsG: 34, fatG: 17, sodiumMg: 650, source: LOCAL_SOURCE },
  { id: "bungeoppang", name: "붕어빵", category: "분식", servingLabel: "2개", servingGrams: 150, kcal: 380, proteinG: 7, carbsG: 66, fatG: 10, sodiumMg: 350, source: LOCAL_SOURCE },
  { id: "hotteok", name: "호떡", category: "분식", servingLabel: "1개", servingGrams: 120, kcal: 330, proteinG: 5, carbsG: 52, fatG: 12, sodiumMg: 300, source: LOCAL_SOURCE },
  { id: "egg-bread", name: "계란빵", category: "분식", servingLabel: "1개", servingGrams: 100, kcal: 260, proteinG: 8, carbsG: 34, fatG: 10, sodiumMg: 380, source: LOCAL_SOURCE },
  { id: "street-toast", name: "길거리토스트", aliases: ["토스트"], category: "분식", servingLabel: "1개", servingGrams: 200, kcal: 480, proteinG: 14, carbsG: 52, fatG: 23, sodiumMg: 850, source: LOCAL_SOURCE },

  // 빵·간식
  { id: "croissant", name: "크루아상", category: "빵·간식", servingLabel: "1개", servingGrams: 70, kcal: 290, proteinG: 6, carbsG: 32, fatG: 16, sodiumMg: 320, source: LOCAL_SOURCE },
  { id: "white-bread", name: "식빵", aliases: ["우유식빵"], category: "빵·간식", servingLabel: "2장", servingGrams: 70, kcal: 190, proteinG: 6, carbsG: 36, fatG: 2.5, sodiumMg: 320, source: LOCAL_SOURCE },
  { id: "red-bean-bread", name: "단팥빵", aliases: ["팥빵"], category: "빵·간식", servingLabel: "1개", servingGrams: 110, kcal: 320, proteinG: 7, carbsG: 58, fatG: 6, sodiumMg: 280, source: LOCAL_SOURCE },
  { id: "soboro-bread", name: "소보로빵", aliases: ["소보루빵"], category: "빵·간식", servingLabel: "1개", servingGrams: 100, kcal: 380, proteinG: 7, carbsG: 56, fatG: 14, sodiumMg: 300, source: LOCAL_SOURCE },
  { id: "bagel", name: "베이글", category: "빵·간식", servingLabel: "1개", servingGrams: 110, kcal: 280, proteinG: 10, carbsG: 54, fatG: 2, sodiumMg: 450, source: LOCAL_SOURCE },
  { id: "glazed-donut", name: "글레이즈드도넛", aliases: ["도넛", "도너츠"], category: "빵·간식", servingLabel: "1개", servingGrams: 70, kcal: 290, proteinG: 4, carbsG: 36, fatG: 14, sodiumMg: 240, source: LOCAL_SOURCE },
  { id: "cake-slice", name: "조각케이크", aliases: ["케이크", "생크림케이크"], category: "빵·간식", servingLabel: "1조각", servingGrams: 120, kcal: 380, proteinG: 5, carbsG: 48, fatG: 19, sodiumMg: 220, source: LOCAL_SOURCE },
  { id: "chocochip-cookie", name: "초코칩쿠키", aliases: ["쿠키"], category: "빵·간식", servingLabel: "1봉지", servingGrams: 60, kcal: 300, proteinG: 4, carbsG: 40, fatG: 14, sodiumMg: 200, source: LOCAL_SOURCE },
  { id: "chocolate", name: "초콜릿", aliases: ["초코"], category: "빵·간식", servingLabel: "1개(50g)", servingGrams: 50, kcal: 270, proteinG: 3, carbsG: 30, fatG: 15, sodiumMg: 40, source: LOCAL_SOURCE },
  { id: "potato-chips", name: "감자칩", aliases: ["포테이토칩"], category: "빵·간식", servingLabel: "1봉지", servingGrams: 60, kcal: 330, proteinG: 4, carbsG: 32, fatG: 21, sodiumMg: 380, source: LOCAL_SOURCE },
  { id: "shrimp-snack", name: "새우과자", aliases: ["새우깡"], category: "빵·간식", servingLabel: "1봉지", servingGrams: 90, kcal: 450, proteinG: 6, carbsG: 58, fatG: 21, sodiumMg: 650, source: LOCAL_SOURCE },
  { id: "vanilla-ice-cream", name: "바닐라아이스크림", aliases: ["아이스크림"], category: "빵·간식", servingLabel: "1개", servingGrams: 150, kcal: 220, proteinG: 4, carbsG: 28, fatG: 10, sodiumMg: 90, source: LOCAL_SOURCE },
  { id: "injeolmi", name: "인절미", aliases: ["떡"], category: "빵·간식", servingLabel: "1인분", servingGrams: 150, kcal: 340, proteinG: 7, carbsG: 68, fatG: 4, sodiumMg: 200, source: LOCAL_SOURCE },
  { id: "yakgwa", name: "약과", category: "빵·간식", servingLabel: "2개", servingGrams: 60, kcal: 260, proteinG: 3, carbsG: 38, fatG: 11, sodiumMg: 60, source: LOCAL_SOURCE },
  { id: "mixed-nuts", name: "믹스넛", aliases: ["견과류"], category: "빵·간식", servingLabel: "1봉지(30g)", servingGrams: 30, kcal: 180, proteinG: 6, carbsG: 6, fatG: 15, sodiumMg: 60, source: LOCAL_SOURCE },
  { id: "almond", name: "아몬드", category: "빵·간식", servingLabel: "30g", servingGrams: 30, kcal: 170, proteinG: 6, carbsG: 6, fatG: 15, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "castella", name: "카스테라", category: "빵·간식", servingLabel: "1조각", servingGrams: 100, kcal: 320, proteinG: 7, carbsG: 52, fatG: 9, sodiumMg: 180, source: LOCAL_SOURCE },

  // 음료
  { id: "americano", name: "아메리카노", aliases: ["커피", "블랙커피"], category: "음료", servingLabel: "355ml", servingGrams: 355, kcal: 10, proteinG: 0.5, carbsG: 1.5, fatG: 0.2, sodiumMg: 10, source: LOCAL_SOURCE },
  { id: "cafe-latte", name: "카페라테", aliases: ["라떼", "카페라떼"], category: "음료", servingLabel: "355ml", servingGrams: 355, kcal: 150, proteinG: 8, carbsG: 14, fatG: 7, sodiumMg: 110, source: LOCAL_SOURCE },
  { id: "vanilla-latte", name: "바닐라라테", aliases: ["바닐라라떼"], category: "음료", servingLabel: "355ml", servingGrams: 355, kcal: 250, proteinG: 8, carbsG: 38, fatG: 7, sodiumMg: 120, source: LOCAL_SOURCE },
  { id: "cola", name: "콜라", aliases: ["탄산음료"], category: "음료", servingLabel: "355ml", servingGrams: 355, kcal: 150, proteinG: 0.1, carbsG: 39, fatG: 0.1, sodiumMg: 15, source: LOCAL_SOURCE },
  { id: "cider", name: "사이다", category: "음료", servingLabel: "355ml", servingGrams: 355, kcal: 140, proteinG: 0.1, carbsG: 36, fatG: 0.1, sodiumMg: 20, source: LOCAL_SOURCE },
  { id: "orange-juice", name: "오렌지주스", aliases: ["주스", "오렌지쥬스"], category: "음료", servingLabel: "250ml", servingGrams: 250, kcal: 115, proteinG: 1.5, carbsG: 26, fatG: 0.5, sodiumMg: 5, source: LOCAL_SOURCE },
  { id: "milk", name: "우유", aliases: ["흰우유"], category: "음료", servingLabel: "200ml", servingGrams: 200, kcal: 130, proteinG: 6.5, carbsG: 9.5, fatG: 7, sodiumMg: 100, source: LOCAL_SOURCE },
  { id: "soy-milk", name: "두유", category: "음료", servingLabel: "190ml", servingGrams: 190, kcal: 120, proteinG: 7, carbsG: 10, fatG: 5, sodiumMg: 160, source: LOCAL_SOURCE },
  { id: "yogurt-drink", name: "요구르트", aliases: ["요쿠르트", "야쿠르트"], category: "음료", servingLabel: "150ml", servingGrams: 150, kcal: 110, proteinG: 2.5, carbsG: 21, fatG: 1.5, sodiumMg: 60, source: LOCAL_SOURCE },
  { id: "sikhye", name: "식혜", category: "음료", servingLabel: "250ml", servingGrams: 250, kcal: 130, proteinG: 1, carbsG: 31, fatG: 0.3, sodiumMg: 30, source: LOCAL_SOURCE },
  { id: "beer", name: "맥주", aliases: ["생맥주"], category: "음료", servingLabel: "500ml", servingGrams: 500, kcal: 215, proteinG: 2, carbsG: 18, fatG: 0.2, sodiumMg: 20, source: LOCAL_SOURCE },
  { id: "soju", name: "소주", category: "음료", servingLabel: "1병(360ml)", servingGrams: 360, kcal: 400, proteinG: 0.1, carbsG: 1, fatG: 0.1, sodiumMg: 10, source: LOCAL_SOURCE },
  { id: "makgeolli", name: "막걸리", category: "음료", servingLabel: "300ml", servingGrams: 300, kcal: 180, proteinG: 3, carbsG: 24, fatG: 0.5, sodiumMg: 30, source: LOCAL_SOURCE },
  { id: "matcha-latte", name: "말차라테", aliases: ["녹차라떼", "말차라떼"], category: "음료", servingLabel: "355ml", servingGrams: 355, kcal: 280, proteinG: 8, carbsG: 42, fatG: 8, sodiumMg: 130, source: LOCAL_SOURCE },
  { id: "brown-sugar-bubble-tea", name: "흑당버블티", aliases: ["버블티", "밀크티"], category: "음료", servingLabel: "500ml", servingGrams: 500, kcal: 480, proteinG: 6, carbsG: 82, fatG: 14, sodiumMg: 180, source: LOCAL_SOURCE },
  { id: "sports-drink", name: "이온음료", aliases: ["스포츠음료"], category: "음료", servingLabel: "500ml", servingGrams: 500, kcal: 110, proteinG: 0.1, carbsG: 28, fatG: 0.1, sodiumMg: 230, source: LOCAL_SOURCE },

  // 과일
  { id: "apple", name: "사과", category: "과일", servingLabel: "1개", servingGrams: 200, kcal: 115, proteinG: 0.6, carbsG: 30, fatG: 0.4, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "banana", name: "바나나", category: "과일", servingLabel: "1개", servingGrams: 120, kcal: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4, sodiumMg: 1, source: LOCAL_SOURCE },
  { id: "tangerine", name: "귤", aliases: ["감귤"], category: "과일", servingLabel: "2개", servingGrams: 150, kcal: 70, proteinG: 1, carbsG: 17, fatG: 0.3, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "orange", name: "오렌지", category: "과일", servingLabel: "1개", servingGrams: 180, kcal: 85, proteinG: 1.7, carbsG: 21, fatG: 0.2, sodiumMg: 0, source: LOCAL_SOURCE },
  { id: "grape", name: "포도", aliases: ["샤인머스캣"], category: "과일", servingLabel: "1송이", servingGrams: 200, kcal: 140, proteinG: 1.4, carbsG: 36, fatG: 0.4, sodiumMg: 4, source: LOCAL_SOURCE },
  { id: "watermelon", name: "수박", category: "과일", servingLabel: "1조각", servingGrams: 300, kcal: 95, proteinG: 1.8, carbsG: 24, fatG: 0.5, sodiumMg: 3, source: LOCAL_SOURCE },
  { id: "strawberry", name: "딸기", category: "과일", servingLabel: "10개", servingGrams: 200, kcal: 65, proteinG: 1.4, carbsG: 15, fatG: 0.6, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "pear", name: "배", aliases: ["신고배"], category: "과일", servingLabel: "1개", servingGrams: 250, kcal: 115, proteinG: 0.8, carbsG: 29, fatG: 0.3, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "peach", name: "복숭아", category: "과일", servingLabel: "1개", servingGrams: 200, kcal: 95, proteinG: 1.8, carbsG: 22, fatG: 0.5, sodiumMg: 0, source: LOCAL_SOURCE },
  { id: "kiwi", name: "키위", aliases: ["참다래"], category: "과일", servingLabel: "1개", servingGrams: 100, kcal: 60, proteinG: 1.1, carbsG: 14, fatG: 0.5, sodiumMg: 3, source: LOCAL_SOURCE },
  { id: "mango", name: "망고", category: "과일", servingLabel: "1개", servingGrams: 200, kcal: 120, proteinG: 1.6, carbsG: 30, fatG: 0.8, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "blueberry", name: "블루베리", category: "과일", servingLabel: "100g", servingGrams: 100, kcal: 57, proteinG: 0.7, carbsG: 14, fatG: 0.3, sodiumMg: 1, source: LOCAL_SOURCE },
  { id: "persimmon", name: "단감", aliases: ["감"], category: "과일", servingLabel: "1개", servingGrams: 180, kcal: 110, proteinG: 1, carbsG: 28, fatG: 0.3, sodiumMg: 2, source: LOCAL_SOURCE },
  { id: "avocado", name: "아보카도", category: "과일", servingLabel: "1개", servingGrams: 150, kcal: 240, proteinG: 3, carbsG: 13, fatG: 22, sodiumMg: 10, source: LOCAL_SOURCE },

  // 편의점·다이어트
  { id: "tuna-mayo-triangle-gimbap", name: "참치마요삼각김밥", aliases: ["삼각김밥"], category: "편의점·다이어트", servingLabel: "1개", servingGrams: 110, kcal: 210, proteinG: 5, carbsG: 32, fatG: 7, sodiumMg: 480, source: LOCAL_SOURCE },
  { id: "convenience-lunchbox", name: "편의점도시락", aliases: ["도시락"], category: "편의점·다이어트", servingLabel: "1개", servingGrams: 450, kcal: 750, proteinG: 26, carbsG: 95, fatG: 28, sodiumMg: 1600, source: LOCAL_SOURCE },
  { id: "cup-ramyeon", name: "컵라면", aliases: ["사발면"], category: "편의점·다이어트", servingLabel: "1개(조리 후)", servingGrams: 400, kcal: 480, proteinG: 10, carbsG: 72, fatG: 17, sodiumMg: 1900, source: LOCAL_SOURCE },
  { id: "chicken-breast", name: "닭가슴살", aliases: ["닭가슴살팩"], category: "편의점·다이어트", servingLabel: "1팩(100g)", servingGrams: 100, kcal: 120, proteinG: 24, carbsG: 0.5, fatG: 2, sodiumMg: 70, source: LOCAL_SOURCE },
  { id: "boiled-eggs", name: "삶은달걀", aliases: ["계란", "달걀", "삶은계란"], category: "편의점·다이어트", servingLabel: "2개", servingGrams: 100, kcal: 155, proteinG: 13, carbsG: 1.1, fatG: 11, sodiumMg: 125, source: LOCAL_SOURCE },
  { id: "greek-yogurt", name: "그릭요거트", aliases: ["요거트", "그릭요구르트"], category: "편의점·다이어트", servingLabel: "1개", servingGrams: 150, kcal: 140, proteinG: 14, carbsG: 8, fatG: 5, sodiumMg: 60, source: LOCAL_SOURCE },
  { id: "protein-shake", name: "단백질쉐이크", aliases: ["프로틴쉐이크", "단백질음료"], category: "편의점·다이어트", servingLabel: "1병(330ml)", servingGrams: 330, kcal: 210, proteinG: 25, carbsG: 18, fatG: 3.5, sodiumMg: 280, source: LOCAL_SOURCE },
  { id: "protein-bar", name: "프로틴바", aliases: ["단백질바"], category: "편의점·다이어트", servingLabel: "1개", servingGrams: 60, kcal: 220, proteinG: 20, carbsG: 20, fatG: 7, sodiumMg: 220, source: LOCAL_SOURCE },
  { id: "canned-tuna", name: "참치캔", aliases: ["캔참치", "참치"], category: "편의점·다이어트", servingLabel: "1캔(100g)", servingGrams: 100, kcal: 190, proteinG: 26, carbsG: 0.5, fatG: 9, sodiumMg: 380, source: LOCAL_SOURCE },
  { id: "tofu", name: "두부", category: "편의점·다이어트", servingLabel: "반 모", servingGrams: 150, kcal: 120, proteinG: 12, carbsG: 3, fatG: 6.5, sodiumMg: 15, source: LOCAL_SOURCE },
  { id: "steamed-sweet-potato", name: "찐고구마", aliases: ["고구마", "군고구마"], category: "편의점·다이어트", servingLabel: "1개", servingGrams: 200, kcal: 230, proteinG: 3.5, carbsG: 54, fatG: 0.4, sodiumMg: 90, source: LOCAL_SOURCE },
  { id: "oatmeal", name: "오트밀", aliases: ["오트"], category: "편의점·다이어트", servingLabel: "50g", servingGrams: 50, kcal: 190, proteinG: 6.5, carbsG: 33, fatG: 3.5, sodiumMg: 5, source: LOCAL_SOURCE },
  { id: "chicken-breast-salad", name: "닭가슴살샐러드", aliases: ["샐러드"], category: "편의점·다이어트", servingLabel: "1팩", servingGrams: 300, kcal: 280, proteinG: 28, carbsG: 22, fatG: 8, sodiumMg: 650, source: LOCAL_SOURCE },
  { id: "konjac-jelly", name: "곤약젤리", aliases: ["곤약"], category: "편의점·다이어트", servingLabel: "1개", servingGrams: 150, kcal: 15, proteinG: 0.5, carbsG: 4, fatG: 0.1, sodiumMg: 40, source: LOCAL_SOURCE },
  { id: "chicken-breast-sausage", name: "닭가슴살소시지", aliases: ["닭가슴살소세지"], category: "편의점·다이어트", servingLabel: "1개(100g)", servingGrams: 100, kcal: 130, proteinG: 18, carbsG: 6, fatG: 3.5, sodiumMg: 520, source: LOCAL_SOURCE },
  { id: "low-fat-milk", name: "저지방우유", aliases: ["저지방"], category: "편의점·다이어트", servingLabel: "200ml", servingGrams: 200, kcal: 90, proteinG: 7, carbsG: 10, fatG: 2, sodiumMg: 105, source: LOCAL_SOURCE },
  { id: "cherry-tomato", name: "방울토마토", aliases: ["토마토"], category: "편의점·다이어트", servingLabel: "200g", servingGrams: 200, kcal: 35, proteinG: 1.8, carbsG: 7, fatG: 0.4, sodiumMg: 10, source: LOCAL_SOURCE },
  { id: "konjac-rice", name: "현미곤약밥", aliases: ["곤약밥"], category: "편의점·다이어트", servingLabel: "1팩", servingGrams: 150, kcal: 160, proteinG: 3, carbsG: 36, fatG: 1, sodiumMg: 10, source: LOCAL_SOURCE },
  { id: "spam", name: "스팸", aliases: ["런천미트"], category: "편의점·다이어트", servingLabel: "100g", servingGrams: 100, kcal: 310, proteinG: 13, carbsG: 2, fatG: 28, sodiumMg: 1000, source: LOCAL_SOURCE },
];

function normalize(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

/**
 * 검색 인덱스: 모듈 로드 시 정규화된 이름·별칭을 미리 계산해 둔다.
 * searchFoods가 호출마다 전체 목록을 다시 정규화하지 않는다.
 */
const FOOD_SEARCH_INDEX = KOREAN_FOODS.map((food, index) => ({
  food,
  index,
  name: normalize(food.name),
  aliases: (food.aliases ?? []).map(normalize),
}));

/**
 * 이름·별칭 부분일치 검색. 공백은 무시하고, 앞부분 일치가 부분 일치보다
 * 먼저 온다. 빈 쿼리(공백만 포함)는 빈 배열을 돌려준다.
 */
export function searchFoods(query: string, limit = 8): FoodItem[] {
  const q = normalize(query);
  if (q.length === 0 || limit <= 0) return [];

  const scored: { food: FoodItem; score: number; index: number }[] = [];
  for (const { food, index, name, aliases } of FOOD_SEARCH_INDEX) {
    let score: number | null = null;
    if (name.startsWith(q)) score = 0;
    else if (aliases.some((a) => a.startsWith(q))) score = 1;
    else if (name.includes(q)) score = 2;
    else if (aliases.some((a) => a.includes(q))) score = 3;
    if (score !== null) scored.push({ food, score, index });
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.food.name.length - b.food.name.length ||
      a.index - b.index,
  );
  return scored.slice(0, limit).map((s) => s.food);
}

export interface ScaledNutrition {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** 원본 음식의 나트륨이 측정 안 된 값이면 undefined로 전파된다. */
  sodiumMg?: number;
}

/**
 * 1인분 기준값에 배율(예: 0.5 = 반 인분, 1.5 = 1.5인분)을 적용한다.
 * 칼로리·나트륨은 정수, 단백질·탄수화물·지방은 소수 첫째 자리로 반올림한다.
 * 나트륨이 없는(undefined) 음식은 결과에서도 undefined다.
 */
export function scaleFood(food: FoodItem, factor: number): ScaledNutrition {
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return {
    kcal: Math.round(food.kcal * factor),
    proteinG: round1(food.proteinG * factor),
    carbsG: round1(food.carbsG * factor),
    fatG: round1(food.fatG * factor),
    ...(food.sodiumMg !== undefined
      ? { sodiumMg: Math.round(food.sodiumMg * factor) }
      : {}),
  };
}

/** 자주/최근 음식 랭킹의 입력: 기록 한 건에서 필요한 값만 추린 형태. */
export interface FrequentFoodRecord {
  name: string;
  kcal: number;
  proteinG: number;
  /** 기록 시각(epoch ms). */
  createdAt: number;
}

export interface FrequentFood {
  name: string;
  /** 기록 횟수. */
  count: number;
  /** 가장 최근 기록의 kcal. */
  kcal: number;
  /** 가장 최근 기록의 단백질g. */
  proteinG: number;
  /** 마지막 기록 시각(epoch ms). */
  lastRecordedAt: number;
}

/**
 * 기록에서 자주 먹은 음식을 뽑는다. 이름별 횟수 내림차순, 동률이면
 * 마지막 기록이 최근인 순이다. kcal·proteinG는 가장 최근 기록의 값을 쓴다.
 *
 * 이름은 공백을 제거하고 비교하므로 "김치 찌개"와 "김치찌개"는 같은
 * 음식으로 묶이고, 표시 이름은 가장 최근 기록의 이름을 쓴다.
 * 빈 이름 기록은 무시하고, limit이 0 이하면 빈 배열이다.
 */
export function rankFrequentFoods(
  records: Array<{
    name: string;
    kcal: number;
    proteinG: number;
    createdAt: number;
  }>,
  limit = 8,
): FrequentFood[] {
  if (limit <= 0) return [];

  const byName = new Map<string, FrequentFood>();
  for (const record of records) {
    const name = record.name.trim();
    if (name.length === 0) continue;
    const key = normalize(name);
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, {
        name,
        count: 1,
        kcal: record.kcal,
        proteinG: record.proteinG,
        lastRecordedAt: record.createdAt,
      });
    } else {
      existing.count += 1;
      // 같은 시각이면 뒤에 온 기록을 최근으로 본다(기록은 시간순으로 쌓인다).
      if (record.createdAt >= existing.lastRecordedAt) {
        existing.name = name;
        existing.kcal = record.kcal;
        existing.proteinG = record.proteinG;
        existing.lastRecordedAt = record.createdAt;
      }
    }
  }

  return [...byName.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lastRecordedAt - a.lastRecordedAt ||
        a.name.localeCompare(b.name, "ko"),
    )
    .slice(0, limit);
}
