import { DepreciationSchedulePoint, DepreciationSummary } from '../types';

export interface DepreciationInput {
  purchaseCost: number;
  residualValue: number;
  usefulLifeYears: number;
  purchaseDate: string | Date;
  asOfDate?: Date;
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes straight-line asset depreciation, current book value,
 * and a year-by-year depreciation schedule.
 */
export function calculateStraightLineDepreciation(input: DepreciationInput): DepreciationSummary {
  const purchaseCost = Math.max(0, Number(input.purchaseCost) || 0);
  const residualValue = Math.min(purchaseCost, Math.max(0, Number(input.residualValue) || 0));
  const usefulLifeYears = Math.max(1, Math.floor(Number(input.usefulLifeYears) || 1));

  const purchase = input.purchaseDate instanceof Date ? input.purchaseDate : new Date(input.purchaseDate);
  const asOf = input.asOfDate ?? new Date();

  const depreciableBase = roundCurrency(Math.max(0, purchaseCost - residualValue));
  const annualDepreciation = roundCurrency(depreciableBase / usefulLifeYears);
  const monthlyDepreciation = roundCurrency(annualDepreciation / 12);

  const msPerYear = 365.25 * 24 * 60 * 60 * 1000;
  const rawElapsedYears = Number.isNaN(purchase.getTime())
    ? 0
    : Math.max(0, (asOf.getTime() - purchase.getTime()) / msPerYear);

  const elapsedYears = Math.round(rawElapsedYears * 100) / 100;
  const effectiveYears = Math.min(usefulLifeYears, rawElapsedYears);

  const accumulatedDepreciation = roundCurrency(
    Math.min(depreciableBase, (depreciableBase / usefulLifeYears) * effectiveYears)
  );
  const currentBookValue = roundCurrency(Math.max(residualValue, purchaseCost - accumulatedDepreciation));
  const depreciationPercent =
    depreciableBase > 0 ? Math.min(100, Math.round((accumulatedDepreciation / depreciableBase) * 1000) / 10) : 0;

  const schedule: DepreciationSchedulePoint[] = [];
  let runningBookValue = purchaseCost;
  let runningAccumulated = 0;

  for (let year = 1; year <= usefulLifeYears; year++) {
    const beginningValue = roundCurrency(runningBookValue);
    const isFinalYear = year === usefulLifeYears;
    const yearlyDep = isFinalYear
      ? roundCurrency(Math.max(0, depreciableBase - runningAccumulated))
      : annualDepreciation;

    runningAccumulated = roundCurrency(runningAccumulated + yearlyDep);
    runningBookValue = roundCurrency(Math.max(residualValue, purchaseCost - runningAccumulated));

    schedule.push({
      year,
      beginningValue,
      annualDepreciation: yearlyDep,
      accumulatedDepreciation: runningAccumulated,
      endingValue: runningBookValue,
    });
  }

  return {
    purchaseCost: roundCurrency(purchaseCost),
    residualValue: roundCurrency(residualValue),
    usefulLifeYears,
    depreciableBase,
    annualDepreciation,
    monthlyDepreciation,
    elapsedYears,
    accumulatedDepreciation,
    currentBookValue,
    depreciationPercent,
    isFullyDepreciated: currentBookValue <= residualValue || rawElapsedYears >= usefulLifeYears,
    schedule,
  };
}
