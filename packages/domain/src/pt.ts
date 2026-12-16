/**
 * 인바디 기록 기반 운동 추천의 도메인 규칙.
 *
 * 공식 인바디 연동은 B2B 제휴형이라 초기에는 결과지 OCR·수동 입력으로
 * 받는다. 체성분은 하루 값이 아니라 4주 추세로만 해석한다.
 * 무게는 신체정보만으로 단정하지 않고 보정 세트(RPE/RIR)로 점진한다.
 */

export interface SegmentalMuscle {
  /** 부위별 근육량이 표준 대비 몇 %인지. 100이 표준. */
  leftArm: number;
  rightArm: number;
  trunk: number;
  leftLeg: number;
  rightLeg: number;
}

export type BodyRegion = keyof SegmentalMuscle;

export const REGION_LABELS: Record<BodyRegion, string> = {
  leftArm: "왼팔",
  rightArm: "오른팔",
  trunk: "몸통",
  leftLeg: "왼다리",
  rightLeg: "오른다리",
};

export interface ExerciseFocus {
  /** 표준의 95% 미만인 부위, 부족한 순. */
  weakRegions: { region: BodyRegion; label: string; percentOfStandard: number }[];
  /** 좌우 차이가 5%p 이상인 부위 쌍. */
  imbalances: { pair: string; differencePercent: number }[];
  /** 주간 운동에서 약한 부위 비중을 높이라는 제안 여부. */
  emphasizeWeakRegions: boolean;
}

export function exerciseFocus(segmental: SegmentalMuscle): ExerciseFocus {
  const entries = (Object.keys(REGION_LABELS) as BodyRegion[]).map((region) => ({
    region,
    label: REGION_LABELS[region],
    percentOfStandard: segmental[region],
  }));
  const weakRegions = entries
    .filter((e) => e.percentOfStandard < 95)
    .sort((a, b) => a.percentOfStandard - b.percentOfStandard);

  const imbalances: ExerciseFocus["imbalances"] = [];
  const armDiff = Math.abs(segmental.leftArm - segmental.rightArm);
  if (armDiff >= 5) imbalances.push({ pair: "팔 좌우", differencePercent: armDiff });
  const legDiff = Math.abs(segmental.leftLeg - segmental.rightLeg);
  if (legDiff >= 5) imbalances.push({ pair: "다리 좌우", differencePercent: legDiff });

  return { weakRegions, imbalances, emphasizeWeakRegions: weakRegions.length > 0 };
}

export interface WorkingWeightInput {
  lastWeightKg: number;
  repsDone: number;
  targetReps: number;
  /** RIR: 몇 개 더 할 수 있었는지. 0이면 실패 지점. */
  repsInReserve: number;
  /** 증량 단위(kg). 상체 2.5, 하체 5가 기본 관례. */
  incrementKg: number;
  painOrDizziness?: boolean;
}

export interface WorkingWeight {
  action: "increase" | "maintain" | "decrease" | "stop";
  nextWeightKg: number;
  reason: string;
}

/** 이중 점진: 목표 횟수를 RIR 2~3으로 채우면 증량, 실패 지점이면 감량. */
export function nextWorkingWeight(input: WorkingWeightInput): WorkingWeight {
  if (input.painOrDizziness) {
    return {
      action: "stop",
      nextWeightKg: input.lastWeightKg,
      reason: "통증이나 어지럼이 있으면 오늘은 중단하고 상태를 먼저 확인해요.",
    };
  }
  if (input.repsInReserve <= 0) {
    return {
      action: "decrease",
      nextWeightKg: Math.max(0, input.lastWeightKg - input.incrementKg),
      reason: "실패 지점까지 갔어요. 다음에는 한 단계 가볍게 시작해요.",
    };
  }
  if (input.repsDone >= input.targetReps && input.repsInReserve >= 3) {
    return {
      action: "increase",
      nextWeightKg: input.lastWeightKg + input.incrementKg,
      reason: "목표 횟수를 여유 있게 채웠어요. 다음에는 조금 올려요.",
    };
  }
  return {
    action: "maintain",
    nextWeightKg: input.lastWeightKg,
    reason: "같은 무게로 횟수를 먼저 채워요.",
  };
}
