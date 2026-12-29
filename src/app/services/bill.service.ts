import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, map, lastValueFrom } from 'rxjs';
import { Bill, BillPayment, BillPeriod } from '../core/types/bill.types';
import { Transaction } from '../core/types/transaction.types';
import { LineItem } from '../core/types/line-item.types';
import { TransactionService } from './transaction.service';
import { TransactionCalculationService } from './transaction-calculation.service';

interface StoredBillPayment extends Omit<BillPayment, 'paidDate' | 'periodDueDate'> {
  paidDate: string;
  periodDueDate?: string;
}

export interface StoredBill extends Omit<Bill, 'dueDate' | 'endDate' | 'payments' | 'createdAt' | 'updatedAt' | 'deletedAt'> {
  dueDate: string;
  endDate?: string;
  payments: StoredBillPayment[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export function toBill(stored: StoredBill): Bill {
  return {
    ...stored,
    dueDate: new Date(stored.dueDate),
    endDate: stored.endDate ? new Date(stored.endDate) : undefined,
    payments: stored.payments.map((p) => ({ ...p, paidDate: new Date(p.paidDate), periodDueDate: p.periodDueDate ? new Date(p.periodDueDate) : undefined })),
    createdAt: new Date(stored.createdAt),
    updatedAt: new Date(stored.updatedAt),
    deletedAt: stored.deletedAt ? new Date(stored.deletedAt) : undefined
  };
}

export function fromBill(bill: Bill): StoredBill {
  return {
    ...bill,
    dueDate: bill.dueDate.toISOString(),
    endDate: bill.endDate ? bill.endDate.toISOString() : undefined,
    payments: bill.payments.map((p) => ({ ...p, paidDate: p.paidDate.toISOString(), periodDueDate: p.periodDueDate ? p.periodDueDate.toISOString() : undefined })),
    createdAt: bill.createdAt.toISOString(),
    updatedAt: bill.updatedAt.toISOString(),
    deletedAt: bill.deletedAt ? bill.deletedAt.toISOString() : undefined
  };
}

export interface BillDueStatus {
  bill: Bill;
  periodDueDate: Date;
  isOverdue: boolean;
}

export interface BillHistoryEntry {
  bill: Bill;
  periodDueDate: Date;
  paid: boolean;
  paidDate?: Date;
  amount: number;
  paymentId?: string;
  /** True when the payment was marked without a transaction (someone else paid). */
  external?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class BillService {
  private readonly storageKey = 'bills';
  private readonly allSubject = new BehaviorSubject<Bill[]>(this.loadAll());
  readonly bills$: Observable<Bill[]> = this.allSubject.pipe(map((bills) => bills.filter((bill) => !bill.deletedAt)));

  constructor(
    private readonly transactionService: TransactionService,
    private readonly transactionCalculationService: TransactionCalculationService
  ) {}

  private loadAll(): Bill[] {
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) return [];

    const stored: StoredBill[] = JSON.parse(raw);
    return stored.map((bill) => toBill(bill));
  }

  private persist(bills: Bill[]): void {
    localStorage.setItem(this.storageKey, JSON.stringify(bills.map((bill) => fromBill(bill))));
  }

  getAll(): Observable<Bill[]> {
    return this.bills$;
  }

  getAllIncludingDeleted(): Bill[] {
    return this.allSubject.value;
  }

  replaceAll(bills: Bill[]): void {
    this.persist(bills);
    this.allSubject.next(bills);
  }

  create(bill: Omit<Bill, 'id' | 'payments' | 'createdAt' | 'updatedAt'>): Observable<Bill> {
    const now = new Date();
    const newBill: Bill = {
      ...bill,
      id: this.generateId(),
      payments: [],
      createdAt: now,
      updatedAt: now
    };

    const bills = [...this.allSubject.value, newBill];
    this.persist(bills);
    this.allSubject.next(bills);

    return new Observable((subscriber) => {
      subscriber.next(newBill);
      subscriber.complete();
    });
  }

  update(id: string, updates: Partial<Omit<Bill, 'id' | 'payments' | 'createdAt'>>): Observable<void> {
    const bills = this.allSubject.value.map((bill) =>
      bill.id === id ? { ...bill, ...updates, updatedAt: new Date() } : bill
    );
    this.persist(bills);
    this.allSubject.next(bills);

    return new Observable((subscriber) => {
      subscriber.next();
      subscriber.complete();
    });
  }

  delete(id: string): Observable<void> {
    const now = new Date();
    const bills = this.allSubject.value.map((bill) =>
      bill.id === id ? { ...bill, deletedAt: now, updatedAt: now } : bill
    );
    this.persist(bills);
    this.allSubject.next(bills);

    return new Observable((subscriber) => {
      subscriber.next();
      subscriber.complete();
    });
  }

  recordPayment(id: string, amount: number, transactionId: string, paidDate: Date, periodDueDate?: Date): Observable<void> {
    return this.recordPayments(id, [{ amount, transactionId, paidDate, periodDueDate }]);
  }

  private recordPayments(id: string, entries: Omit<BillPayment, 'id'>[]): Observable<void> {
    const payments: BillPayment[] = entries.map((entry) => ({ ...entry, id: this.generateId() }));

    const bills = this.allSubject.value.map((bill) =>
      bill.id === id ? { ...bill, payments: [...bill.payments, ...payments], updatedAt: new Date() } : bill
    );
    this.persist(bills);
    this.allSubject.next(bills);

    return new Observable((subscriber) => {
      subscriber.next();
      subscriber.complete();
    });
  }

  /** Removes the payment entry linking `transactionId` to `id`, if one exists. Used when
   * re-linking an existing transaction to a different bill, or unlinking it entirely. */
  unrecordPayment(id: string, transactionId: string): Observable<void> {
    const bills = this.allSubject.value.map((bill) =>
      bill.id === id
        ? { ...bill, payments: bill.payments.filter((p) => p.transactionId !== transactionId), updatedAt: new Date() }
        : bill
    );
    this.persist(bills);
    this.allSubject.next(bills);

    return new Observable((subscriber) => {
      subscriber.next();
      subscriber.complete();
    });
  }

  /** The id of the bill `transactionId` is currently recorded as a payment for, if any. */
  findLinkedBillId(transactionId: string): string | undefined {
    return this.allSubject.value.find((bill) => bill.payments.some((p) => p.transactionId === transactionId))?.id;
  }

  /** Records a bill payment as an expense transaction, then links that transaction to the bill. The one payment workflow, used from both the Bills and Transactions pages. */
  async payBill(bill: Bill, amount: number, paidDate: Date): Promise<Transaction> {
    const transaction = await lastValueFrom(
      this.transactionService.create({
        categoryId: bill.categoryId,
        type: 'expense',
        name: bill.name,
        description: bill.description || `Pago de servicio: ${bill.name}`,
        amount,
        date: paidDate,
        items: bill.items
      })
    );

    await lastValueFrom(this.recordPayment(bill.id, amount, transaction.id, paidDate));
    return transaction;
  }

  /** Removes one payment entry by id. Used to undo a payment marked without a transaction; never touches transactions. */
  removePayment(id: string, paymentId: string): Observable<void> {
    const bills = this.allSubject.value.map((bill) =>
      bill.id === id ? { ...bill, payments: bill.payments.filter((p) => p.id !== paymentId), updatedAt: new Date() } : bill
    );
    this.persist(bills);
    this.allSubject.next(bills);

    return new Observable((subscriber) => {
      subscriber.next();
      subscriber.complete();
    });
  }

  /** Unpaid periods due today or earlier (consecutive, oldest first). When the bill isn't overdue, just the next upcoming period. */
  payablePeriods(bill: Bill, now: Date): Date[] {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const anchor = new Date(bill.dueDate.getFullYear(), bill.dueDate.getMonth(), bill.dueDate.getDate());
    const dates: Date[] = [];

    let date = this.currentPeriodDueDate(bill, now);
    while (date.getTime() <= today.getTime() && date.getTime() >= anchor.getTime()) {
      if (this.isPaidForPeriod(bill, date)) break;
      dates.unshift(date);
      date = this.previousPeriod(bill, date);
    }

    return dates.length > 0 ? dates : [this.nextDueDate(bill, now)];
  }

  /**
   * Marks `periods` paid. With `createTransaction`, `amount` is the total of one expense transaction shared by
   * every period (each payment records its equal share). Without it nothing is added to the ledger — for when
   * someone else paid, or the money moved outside this account.
   */
  async payPeriods(
    bill: Bill,
    periods: Date[],
    amount: number,
    paidDate: Date,
    createTransaction: boolean,
    details: { items: LineItem[]; calculatorExpression: string | null } = { items: bill.items ?? [], calculatorExpression: null }
  ): Promise<Transaction | null> {
    const transaction = createTransaction
      ? await lastValueFrom(
          this.transactionService.create({
            categoryId: bill.categoryId,
            type: 'expense',
            name: bill.name,
            description: bill.description || `Pago de servicio: ${bill.name}`,
            amount,
            date: paidDate,
            items: details.items.length > 0 ? details.items : undefined
          })
        )
      : null;

    if (transaction && details.calculatorExpression) {
      await lastValueFrom(
        this.transactionCalculationService.create({ transactionId: transaction.id, expression: details.calculatorExpression, result: amount })
      );
    }

    const share = amount / periods.length;
    await lastValueFrom(
      this.recordPayments(
        bill.id,
        periods.map((periodDueDate) => ({ amount: share, transactionId: transaction?.id, paidDate, periodDueDate }))
      )
    );
    return transaction;
  }

  /**
   * The due date for the period containing `now`, derived from the bill's anchor `dueDate`.
   * If the anchor's first occurrence hasn't happened yet (anchor is still in the future),
   * that first occurrence is returned as-is — recurrence only starts once it's passed.
   */
  currentPeriodDueDate(bill: Bill, now: Date): Date {
    const anchor = new Date(bill.dueDate.getFullYear(), bill.dueDate.getMonth(), bill.dueDate.getDate());
    if (anchor.getTime() > now.getTime()) {
      return anchor;
    }

    if (bill.period === 'weekly') {
      const targetDay = bill.dueDate.getDay();
      const diff = now.getDay() - targetDay;
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff);
      date.setHours(0, 0, 0, 0);
      return date;
    }

    if (bill.period === 'monthly') {
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const day = Math.min(bill.dueDate.getDate(), daysInMonth);
      return new Date(now.getFullYear(), now.getMonth(), day);
    }

    // yearly: same month+day, this year
    return new Date(now.getFullYear(), bill.dueDate.getMonth(), bill.dueDate.getDate());
  }

  /** Next unpaid due date at or after `now` — the current period's date if still unpaid, otherwise the following period. */
  nextDueDate(bill: Bill, now: Date): Date {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const current = this.currentPeriodDueDate(bill, now);

    if (current.getTime() >= today.getTime() && !this.isPaidForPeriod(bill, current)) {
      return current;
    }
    if (!this.isPaidForPeriod(bill, current) && current.getTime() < today.getTime()) {
      return current;
    }

    return this.advancePeriod(bill, current);
  }

  private advancePeriod(bill: Bill, from: Date): Date {
    if (bill.period === 'weekly') {
      return new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
    }
    if (bill.period === 'monthly') {
      const daysInNextMonth = new Date(from.getFullYear(), from.getMonth() + 2, 0).getDate();
      const day = Math.min(bill.dueDate.getDate(), daysInNextMonth);
      return new Date(from.getFullYear(), from.getMonth() + 1, day);
    }
    return new Date(from.getFullYear() + 1, from.getMonth(), from.getDate());
  }

  private previousPeriod(bill: Bill, from: Date): Date {
    if (bill.period === 'weekly') {
      return new Date(from.getFullYear(), from.getMonth(), from.getDate() - 7);
    }
    if (bill.period === 'monthly') {
      const daysInPrevMonth = new Date(from.getFullYear(), from.getMonth(), 0).getDate();
      const day = Math.min(bill.dueDate.getDate(), daysInPrevMonth);
      return new Date(from.getFullYear(), from.getMonth() - 1, day);
    }
    return new Date(from.getFullYear() - 1, from.getMonth(), from.getDate());
  }

  /** How many consecutive periods — counting back from the current one — are due today and still
   * unpaid. Stops at the first paid period found, or at the bill's own anchor date (never counts
   * periods before the bill existed). 0 means fully caught up. */
  overduePeriodsCount(bill: Bill, now: Date): number {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const anchor = new Date(bill.dueDate.getFullYear(), bill.dueDate.getMonth(), bill.dueDate.getDate());

    let date = this.currentPeriodDueDate(bill, now);
    let count = 0;

    while (date.getTime() <= today.getTime() && date.getTime() >= anchor.getTime()) {
      if (this.isPaidForPeriod(bill, date)) break;
      count++;
      date = this.previousPeriod(bill, date);
    }

    return count;
  }

  isPaidForPeriod(bill: Bill, periodDueDate: Date): boolean {
    return bill.payments.some((payment) => this.isSamePeriod(bill.period, payment.periodDueDate ?? payment.paidDate, periodDueDate));
  }

  private isSamePeriod(period: BillPeriod, a: Date, b: Date): boolean {
    if (period === 'yearly') {
      return a.getFullYear() === b.getFullYear();
    }
    if (period === 'monthly') {
      return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
    }
    // Sunday to Saturday, matching how currentPeriodDueDate places the weekly due date.
    const weekStart = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime();
    return weekStart(a) === weekStart(b);
  }

  /** True once a bill's end date has passed or all its installments have been paid. */
  isFinished(bill: Bill, now: Date): boolean {
    if (bill.endDate !== undefined && now.getTime() > bill.endDate.getTime()) return true;
    if (bill.totalInstallments !== undefined && bill.payments.length >= bill.totalInstallments) return true;
    return false;
  }

  /** Every period from the bill's anchor up to the current one (never past `endDate`), paid or not, plus periods
   * paid before the anchor (it moves when the due date is edited), newest first. */
  periodHistory(bill: Bill, now: Date): BillHistoryEntry[] {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const anchor = new Date(bill.dueDate.getFullYear(), bill.dueDate.getMonth(), bill.dueDate.getDate());
    const entries: BillHistoryEntry[] = [];

    const coveredDate = (p: BillPayment): Date => p.periodDueDate ?? p.paidDate;
    const hasPaymentUpTo = (date: Date): boolean =>
      bill.payments.some((p) => coveredDate(p).getTime() <= date.getTime() || this.isSamePeriod(bill.period, coveredDate(p), date));

    let date = this.currentPeriodDueDate(bill, now);
    while (date.getTime() >= anchor.getTime() || hasPaymentUpTo(date)) {
      const payment = bill.payments.find((p) => this.isSamePeriod(bill.period, coveredDate(p), date));
      const withinRange =
        date.getTime() <= today.getTime() &&
        (bill.endDate === undefined || date.getTime() <= bill.endDate.getTime()) &&
        (date.getTime() >= anchor.getTime() || payment !== undefined);
      if (withinRange) {
        entries.push({
          bill,
          periodDueDate: date,
          paid: payment !== undefined,
          paidDate: payment?.paidDate,
          amount: payment?.amount ?? bill.approxAmount,
          paymentId: payment?.id,
          external: payment !== undefined && !payment.transactionId
        });
      }
      date = this.previousPeriod(bill, date);
    }

    return entries;
  }

  /** Active, not-finished bills whose current period is due (today or earlier) and not yet paid this period. */
  dueStatuses(bills: Bill[], now: Date): BillDueStatus[] {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

    return bills
      .filter((bill) => bill.active && !this.isFinished(bill, now))
      // Anchor date itself hasn't arrived yet — don't apply the recurring day-of-month/week/year
      // pattern retroactively to periods before the bill's own first occurrence existed.
      .filter((bill) => startOfDay(bill.dueDate).getTime() <= today.getTime())
      .map((bill) => {
        const periodDueDate = this.currentPeriodDueDate(bill, now);
        return { bill, periodDueDate };
      })
      .filter(({ bill, periodDueDate }) => periodDueDate.getTime() <= today.getTime() && !this.isPaidForPeriod(bill, periodDueDate))
      .map(({ bill, periodDueDate }) => ({
        bill,
        periodDueDate,
        isOverdue: periodDueDate.getTime() < today.getTime()
      }));
  }

  /** Active, not-finished bills with a next unpaid due date within `days` from now (inclusive), soonest first. */
  upcomingBills(bills: Bill[], now: Date, days: number): BillDueStatus[] {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const horizon = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);

    return bills
      .filter((bill) => bill.active && !this.isFinished(bill, now))
      .map((bill) => ({ bill, periodDueDate: this.nextDueDate(bill, now) }))
      .filter(({ periodDueDate }) => periodDueDate.getTime() <= horizon.getTime())
      .map(({ bill, periodDueDate }) => ({
        bill,
        periodDueDate,
        isOverdue: periodDueDate.getTime() < today.getTime()
      }))
      .sort((a, b) => a.periodDueDate.getTime() - b.periodDueDate.getTime());
  }

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }
}
