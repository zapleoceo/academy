import { cushionCalculator, goalCalculator, realReturnCalculator } from './savings';
import { feesCalculator, leverageCalculator, positionCalculator } from './trading';
import type { Calculator } from './types';

export const CALCULATORS: Calculator[] = [
  cushionCalculator,
  goalCalculator,
  realReturnCalculator,
  feesCalculator,
  positionCalculator,
  leverageCalculator,
];
