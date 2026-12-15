import { LineItem } from '../types/line-item.types';
import { Transaction } from '../types/transaction.types';
import { actualPeriodStart, addMonths, periodStart } from './period.util';

export interface ReturnDay {
  date: Date;
  amount: number;
}

export interface ReturnPeriod {
  /** `YYYY-MM` of the budgeting period. */
  key: string;
  days: ReturnDay[];
  total: number;
}

const TRANSACTION_ID_PREFIX = 'mp-returns-';
const ITEM_ID_PREFIX = 'mp-return-';

export function returnsTransactionId(periodKey: string): string {
  return `${TRANSACTION_ID_PREFIX}${periodKey}`;
}

export function isReturnsTransaction(txn: Pick<Transaction, 'id'>): boolean {
  return txn.id.startsWith(TRANSACTION_ID_PREFIX);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function cents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function byDay(days: ReturnDay[], combine: (a: number, b: number) => number): ReturnDay[] {
  const result = new Map<string, ReturnDay>();
  for (const day of days) {
    const key = dayKey(day.date);
    const current = result.get(key);
    result.set(key, current ? { date: current.date, amount: cents(combine(current.amount, day.amount)) } : { ...day });
  }
  return [...result.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Adds up the several credits of one day within a single export. */
export function sumReturnsByDay(days: ReturnDay[]): ReturnDay[] {
  return byDay(days, (a, b) => a + b);
}

/** Combines overlapping exports: the same day keeps its largest total, since a day only grows. */
export function mergeReturnDays(a: ReturnDay[], b: ReturnDay[]): ReturnDay[] {
  return byDay([...a, ...b], Math.max);
}

export function returnItems(days: ReturnDay[]): LineItem[] {
  return days.map((day) => ({ id: `${ITEM_ID_PREFIX}${dayKey(day.date)}`, name: day.date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }), amount: day.amount }));
}

export function storedReturnDays(transactions: Transaction[]): ReturnDay[] {
  return transactions
    .filter((txn) => !txn.deletedAt && isReturnsTransaction(txn))
    .flatMap((txn) => txn.items ?? [])
    .map((item) => {
      const [year, month, day] = item.id.slice(ITEM_ID_PREFIX.length).split('-').map(Number);
      return { date: new Date(year, month - 1, day, 12), amount: item.amount };
    });
}

export function groupReturnsByPeriod(days: ReturnDay[], transactions: Transaction[], startDay: number, startHour: number): ReturnPeriod[] {
  const periods = new Map<string, ReturnDay[]>();
  for (const day of days) {
    let bucket = periodStart(day.date, startDay);
    if (day.date < actualPeriodStart(bucket, transactions, startDay, startHour)) bucket = addMonths(bucket, -1);
    const key = `${bucket.getFullYear()}-${pad(bucket.getMonth() + 1)}`;
    periods.set(key, [...(periods.get(key) ?? []), day]);
  }
  return [...periods.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => ({ key, days: list, total: cents(list.reduce((sum, day) => sum + day.amount, 0)) }));
}
