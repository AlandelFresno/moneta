import { Transaction } from '../types/transaction.types';
import { formatDateTime } from './date-display.util';

/** First day of the period containing `date`, given a period start day (1–28). Before `startDay` this month, the period started `startDay` of last month. */
export function periodStart(date: Date, startDay: number): Date {
  if (date.getDate() >= startDay) {
    return new Date(date.getFullYear(), date.getMonth(), startDay);
  }
  return new Date(date.getFullYear(), date.getMonth() - 1, startDay);
}

/**
 * Real start of the period containing `reference`. Falls back to the nominal `startDay`/`startHour` boundary,
 * unless a transaction was marked `isPeriodStart` and buckets (via the day-only `periodStart`) into the same
 * nominal period — that transaction's exact timestamp wins instead, since salary doesn't always land at the
 * same day/hour. Earliest wins if more than one marker somehow lands in the same bucket.
 */
export function actualPeriodStart(reference: Date, transactions: Transaction[], startDay: number, startHour: number): Date {
  const nominal = periodStart(reference, startDay);
  const marker = transactions
    .filter((txn) => txn.isPeriodStart && periodStart(txn.date, startDay).getTime() === nominal.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

  if (marker) return marker.date;
  return new Date(nominal.getFullYear(), nominal.getMonth(), nominal.getDate(), startHour);
}

/** Exact, gapless [start, end] range of the period containing `date` — `end` is the next period's `actualPeriodStart` minus 1ms. */
export function periodRange(date: Date, startDay: number, startHour: number, transactions: Transaction[]): { start: Date; end: Date } {
  const start = actualPeriodStart(date, transactions, startDay, startHour);
  const nominalNext = addMonths(periodStart(date, startDay), 1);
  const nextStart = actualPeriodStart(nominalNext, transactions, startDay, startHour);
  return { start, end: new Date(nextStart.getTime() - 1) };
}

/**
 * Range of the period still running at `now`. With marked transactions, the latest one's period stays open past the
 * nominal boundary until the next marker arrives; without any marker this is the nominal `periodRange`.
 */
export function openPeriodRange(now: Date, startDay: number, startHour: number, transactions: Transaction[]): { start: Date; end: Date } {
  const nominal = periodRange(now, startDay, startHour, transactions);
  const markers = transactions.filter((txn) => txn.isPeriodStart).sort((a, b) => a.date.getTime() - b.date.getTime());
  const latest = markers.filter((txn) => txn.date.getTime() <= now.getTime()).pop();
  if (!latest) return nominal;

  const next = markers.find((txn) => txn.date.getTime() > now.getTime());
  return {
    start: actualPeriodStart(latest.date, transactions, startDay, startHour),
    end: next ? new Date(next.date.getTime() - 1) : nominal.end
  };
}

/** Day-1-normalized calendar month used to label/key the period `date` falls in — e.g. startDay=6, Aug 3 → July 1 (that period is "July's"). Only for real dates, never for an already-normalized label (see BudgetService). Nominal/day-only on purpose — marker overrides only affect the real spend range, not the budget label. */
export function periodLabelMonth(date: Date, startDay: number): Date {
  const start = periodStart(date, startDay);
  return new Date(start.getFullYear(), start.getMonth(), 1);
}

/** The transaction marked `isPeriodStart` whose exact timestamp opens `occurrence`, if any — i.e. why this period doesn't start on the configured day/hour. */
export function periodMarkerTransaction(occurrence: PeriodOccurrence, transactions: Transaction[]): Transaction | undefined {
  return transactions.find((txn) => txn.isPeriodStart && txn.date.getTime() === occurrence.start.getTime());
}

/** Null when `occurrence` starts exactly on the configured day/hour (nothing to call out). Otherwise a short
 * note explaining that a marked transaction pushed this period's real start off the configured default —
 * so the UI can stop implying the default applies to a period it doesn't. */
export function periodOverrideNote(occurrence: PeriodOccurrence, startDay: number, startHour: number): string | null {
  const { start } = occurrence;
  const isNominal = start.getDate() === startDay && start.getHours() === startHour && start.getMinutes() === 0;
  if (isNominal) return null;

  const formatted = formatDateTime(start);
  return `Este período arrancó el ${formatted} por una transacción marcada, no el día ${startDay} configurado.`;
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, date.getDate());
}

/** One past or current period's real span — length varies once a marker transaction shifts a boundary off the nominal startDay. */
export interface PeriodOccurrence {
  start: Date;
  end: Date;
  days: number;
}

/** Every period's real [start, end, days] from the one containing `from` through the one containing `to` (inclusive), oldest first. */
export function periodHistory(from: Date, to: Date, startDay: number, startHour: number, transactions: Transaction[]): PeriodOccurrence[] {
  const occurrences: PeriodOccurrence[] = [];
  let bucket = periodStart(from, startDay);
  const lastBucket = periodStart(to, startDay);

  while (bucket.getTime() <= lastBucket.getTime()) {
    const { start, end } = periodRange(bucket, startDay, startHour, transactions);
    occurrences.push({ start, end, days: Math.round((end.getTime() - start.getTime() + 1) / 86400000) });
    bucket = addMonths(bucket, 1);
  }

  return occurrences;
}
