/**
 * 체중 추세 보정 게이트.
 *
 * 체중은 하루 ±0.5kg 출렁이는 게 정상이라 하루 값으로 목표를 바꾸지
 * 않는다. 기록이 충분히 쌓였을 때만 7~14일 추세로 판단하고, 조정폭은
 * 주당 100~150kcal 이내, 같은 방향 신호가 두 번 연속일 때만 적용한다.
 */

export interface WeightTrendInput {
  /** 최근 14일 중 기록 완성도가 높은 날 수. */
  completeRecordDaysLast14: number;
  /** 최근 14일 체중 측정 횟수(같은 조건 측정 기준). */
  weighInsLast14: number;
  /** 측정값(kg), 오래된 것부터. 최소 4개. */
  weightsKg: number[];
  /** 측정 간격(일). 기본 1. */
  intervalDays?: number;
}

export interface WeightTrend {
  /** 목표 보정을 적용해도 되는 상태인지. */
  eligible: boolean;
  /** eligible이 false인 이유. 화면 설명에 그대로 쓸 수 있는 문장. */
  reasons: string[];
  /** 주당 변화 추세(kg/주). 음수면 감소 추세. */
  trendKgPerWeek: number;
}

export function assessWeightTrend(input: WeightTrendInput): WeightTrend {
  const reasons: string[] = [];
  if (input.completeRecordDaysLast14 < 10) {
    reasons.push("최근 14일 중 기록이 충분한 날이 10일 이상 쌓이면 목표를 보정해요.");
  }
  if (input.weighInsLast14 < 8) {
    reasons.push("체중을 주 4회 이상 같은 조건에서 재면 추세를 볼 수 있어요.");
  }
  if (input.weightsKg.length < 4) {
    reasons.push("체중 기록이 4개 이상 쌓이면 추세를 계산해요.");
  }

  const interval = input.intervalDays ?? 1;
  const n = input.weightsKg.length;
  let trendKgPerWeek = 0;
  if (n >= 2) {
    const meanX = ((n - 1) * interval) / 2;
    const meanY = input.weightsKg.reduce((a, b) => a + b, 0) / n;
    let numerator = 0;
    let denominator = 0;
    input.weightsKg.forEach((y, i) => {
      const x = i * interval;
      numerator += (x - meanX) * (y - meanY);
      denominator += (x - meanX) ** 2;
    });
    trendKgPerWeek = denominator === 0 ? 0 : (numerator / denominator) * 7;
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    trendKgPerWeek: Math.round(trendKgPerWeek * 100) / 100,
  };
}

/**
 * 목표 칼로리 조정량. 같은 방향 신호가 두 번 연속일 때만 100~150kcal
 * 범위에서 조정하고, 그 외에는 0(유지)을 반환한다.
 */
export function targetAdjustmentKcal(input: {
  /** 원하는 조정 방향: -1 줄이기, 0 유지, 1 늘리기. */
  direction: -1 | 0 | 1;
  consecutiveSameDirection: number;
  /** 조정폭(kcal). 기본 125, 100~150으로 제한. */
  stepKcal?: number;
}): number {
  if (input.direction === 0 || input.consecutiveSameDirection < 2) return 0;
  const step = Math.min(150, Math.max(100, input.stepKcal ?? 125));
  return input.direction * step;
}
