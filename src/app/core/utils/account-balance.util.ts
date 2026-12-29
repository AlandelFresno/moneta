import { Account, AccountTransfer } from '../types/account.types';
import { Budget } from '../types/budget.types';
import { Transaction } from '../types/transaction.types';
import { effectiveTransactions } from './transaction-nesting.util';

/** Only the fields that move money, so raw stored records qualify as well as parsed ones. */
type MovementTransaction = Pick<
  Transaction,
  'id' | 'type' | 'amount' | 'accountId' | 'parentId' | 'parentEffect' | 'nestedCounting'
> & { deletedAt?: Date | string };
type MovementTransfer = Pick<AccountTransfer, 'fromAccountId' | 'toAccountId' | 'amount'> & { deletedAt?: Date | string };
type MovementBudget = Pick<Budget, 'goalAllocations'>;

export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

function addTo(totals: Map<string, number>, accountId: string, amount: number): void {
  totals.set(accountId, (totals.get(accountId) ?? 0) + amount);
}

export function transactionImpact(transactions: MovementTransaction[]): Map<string, number> {
  const impact = new Map<string, number>();
  for (const txn of effectiveTransactions(transactions.filter((t) => !t.deletedAt))) {
    if (txn.accountId) addTo(impact, txn.accountId, txn.type === 'income' ? txn.amount : -txn.amount);
  }
  return impact;
}

export function hasSavedRollover(budget: MovementBudget): boolean {
  return budget.goalAllocations.some((allocation) => allocation.resolution === 'saved');
}

/** Net change per account from everything recorded. Deleted budgets count: deleting one does not refund its rollover. */
export function accountMovements(
  transactions: MovementTransaction[],
  transfers: MovementTransfer[],
  budgets: MovementBudget[]
): Map<string, number> {
  const movements = transactionImpact(transactions);

  for (const transfer of transfers.filter((t) => !t.deletedAt)) {
    addTo(movements, transfer.fromAccountId, -transfer.amount);
    addTo(movements, transfer.toAccountId, transfer.amount);
  }

  for (const allocation of budgets.flatMap((budget) => budget.goalAllocations)) {
    if (allocation.resolution === 'saved' && allocation.resolvedAccountId) {
      addTo(movements, allocation.resolvedAccountId, -allocation.amount);
    }
  }

  return movements;
}

export function withDerivedBalances<T extends { id: string; openingBalance: number; balance: number }>(
  accounts: T[],
  movements: Map<string, number>
): T[] {
  return accounts.map((account) => ({
    ...account,
    balance: roundCents(account.openingBalance + (movements.get(account.id) ?? 0))
  }));
}

/** One-time migration for accounts stored before `openingBalance` existed: their current balance is kept. */
export function withOpeningBalances<T extends { id: string; balance: number; openingBalance?: number }>(
  accounts: T[],
  movements: Map<string, number>
): (T & { openingBalance: number })[] {
  return accounts.map((account) => ({
    ...account,
    openingBalance: account.openingBalance ?? roundCents(account.balance - (movements.get(account.id) ?? 0))
  }));
}
