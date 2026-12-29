import { GoalContribution } from '../types/goal.types';
import { roundCents } from './account-balance.util';

/** Only the fields that add up, so raw stored records qualify as well as parsed ones. */
type CountedContribution = Pick<GoalContribution, 'goalId' | 'amount'> & { deletedAt?: Date | string };

export function contributionTotals(contributions: CountedContribution[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { goalId, amount } of contributions.filter((c) => !c.deletedAt)) {
    totals.set(goalId, (totals.get(goalId) ?? 0) + amount);
  }
  return totals;
}

export function withDerivedAmounts<T extends { id: string; openingAmount: number; currentAmount: number }>(
  goals: T[],
  totals: Map<string, number>
): T[] {
  return goals.map((goal) => ({ ...goal, currentAmount: roundCents(goal.openingAmount + (totals.get(goal.id) ?? 0)) }));
}

/** One-time migration for goals stored before `openingAmount` existed: their current amount is kept. */
export function withOpeningAmounts<T extends { id: string; currentAmount: number; openingAmount?: number }>(
  goals: T[],
  totals: Map<string, number>
): (T & { openingAmount: number })[] {
  return goals.map((goal) => ({
    ...goal,
    openingAmount: goal.openingAmount ?? roundCents(goal.currentAmount - (totals.get(goal.id) ?? 0))
  }));
}
