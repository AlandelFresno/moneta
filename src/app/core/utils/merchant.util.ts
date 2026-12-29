import { Transaction } from '../types/transaction.types';
import { isPlaceholderName } from './statement-category.util';
import { isReturnsTransaction } from './returns.util';

export interface MerchantTotal {
  name: string;
  total: number;
  count: number;
}

/** Expenses grouped by name, largest first. Filler bank names are left out: they are not a place. */
export function topMerchants(transactions: Transaction[], limit: number): MerchantTotal[] {
  const merchants = new Map<string, MerchantTotal>();
  for (const txn of transactions) {
    const name = txn.name.trim();
    if (txn.type !== 'expense' || !name || isPlaceholderName(name) || isReturnsTransaction(txn)) continue;

    const key = name.toLowerCase();
    const current = merchants.get(key) ?? { name, total: 0, count: 0 };
    merchants.set(key, { ...current, total: current.total + txn.amount, count: current.count + 1 });
  }
  return [...merchants.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}
