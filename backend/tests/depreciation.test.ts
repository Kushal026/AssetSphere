import { describe, expect, it } from 'vitest';
import { calculateStraightLineDepreciation } from '../src/services/depreciation';

describe('calculateStraightLineDepreciation', () => {
  it('computes accurate straight-line depreciation and book value mid-lifecycle', () => {
    const result = calculateStraightLineDepreciation({
      purchaseCost: 2400,
      residualValue: 400,
      usefulLifeYears: 4,
      purchaseDate: '2024-01-01',
      asOfDate: new Date('2026-01-01T00:00:00Z'),
    });

    expect(result.depreciableBase).toBe(2000);
    expect(result.annualDepreciation).toBe(500);
    expect(result.monthlyDepreciation).toBe(41.67);
    expect(result.elapsedYears).toBeCloseTo(2, 1);
    // 2024 is a leap year (731 days / 365.25 = 2.00137 yrs) -> $1,399.32
    expect(result.currentBookValue).toBeCloseTo(1399.32, 2);
    expect(result.isFullyDepreciated).toBe(false);
    expect(result.schedule).toHaveLength(4);
    expect(result.schedule[3].endingValue).toBe(400);
  });

  it('caps depreciation at residual value after useful life expires', () => {
    const result = calculateStraightLineDepreciation({
      purchaseCost: 5000,
      residualValue: 500,
      usefulLifeYears: 3,
      purchaseDate: '2020-01-01',
      asOfDate: new Date('2026-12-01T00:00:00Z'),
    });

    expect(result.accumulatedDepreciation).toBe(4500);
    expect(result.currentBookValue).toBe(500);
    expect(result.depreciationPercent).toBe(100);
    expect(result.isFullyDepreciated).toBe(true);
  });

  it('handles future purchase dates without negative depreciation', () => {
    const result = calculateStraightLineDepreciation({
      purchaseCost: 1000,
      residualValue: 100,
      usefulLifeYears: 5,
      purchaseDate: '2028-01-01',
      asOfDate: new Date('2026-12-01T00:00:00Z'),
    });

    expect(result.elapsedYears).toBe(0);
    expect(result.accumulatedDepreciation).toBe(0);
    expect(result.currentBookValue).toBe(1000);
  });
});
