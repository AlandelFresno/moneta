import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BillService } from './bill.service';
import { TransactionService } from './transaction.service';
import { AccountService } from './account.service';
import { TransactionCalculationService } from './transaction-calculation.service';
import { Bill } from '../core/types/bill.types';

function makeBill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: 'b1',
    name: 'Internet',
    description: '',
    categoryId: 'cat-1',
    approxAmount: 5000,
    period: 'monthly',
    dueDate: new Date(2026, 0, 10),
    active: true,
    payments: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  };
}

describe('BillService', () => {
  let service: BillService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    service = TestBed.inject(BillService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('currentPeriodDueDate — monthly', () => {
    it('uses the same day-of-month in the current month', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 10) });
      const result = service.currentPeriodDueDate(bill, new Date(2026, 2, 15));
      expect(result).toEqual(new Date(2026, 2, 10));
    });

    it('clamps to the last day of a shorter month (e.g. due-day 31 in February)', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 31) });
      const result = service.currentPeriodDueDate(bill, new Date(2026, 1, 15));
      expect(result).toEqual(new Date(2026, 1, 28));
    });
  });

  describe('currentPeriodDueDate — yearly', () => {
    it('uses the same month+day in the current year', () => {
      const bill = makeBill({ period: 'yearly', dueDate: new Date(2020, 2, 15) });
      const result = service.currentPeriodDueDate(bill, new Date(2026, 5, 1));
      expect(result).toEqual(new Date(2026, 2, 15));
    });
  });

  describe('currentPeriodDueDate — weekly', () => {
    it('finds the most recent occurrence of the due day-of-week, not future', () => {
      // dueDate is a Tuesday (day 2); "now" is a Friday
      const dueDate = new Date(2026, 0, 6); // Tuesday
      expect(dueDate.getDay()).toBe(2);
      const bill = makeBill({ period: 'weekly', dueDate });

      const now = new Date(2026, 0, 9); // Friday
      expect(now.getDay()).toBe(5);

      const result = service.currentPeriodDueDate(bill, now);
      expect(result).toEqual(new Date(2026, 0, 6));
    });
  });

  describe('isPaidForPeriod — weekly', () => {
    // Due on Mondays; 2026-12-14 is a Monday.
    const paidOn = (day: number) =>
      makeBill({ period: 'weekly', dueDate: new Date(2026, 11, 7), payments: [{ id: 'p1', paidDate: new Date(2026, 11, day), amount: 100 }] });

    it('counts a payment made later in the same Sunday-to-Saturday week', () => {
      expect(service.isPaidForPeriod(paidOn(18), new Date(2026, 11, 14))).toBeTrue();
    });

    it('does not count a payment from the previous week', () => {
      expect(service.isPaidForPeriod(paidOn(11), new Date(2026, 11, 14))).toBeFalse();
    });
  });

  describe('isPaidForPeriod', () => {
    it('monthly: a payment anywhere in the same month counts as paid', () => {
      const bill = makeBill({
        period: 'monthly',
        payments: [{ id: 'p1', paidDate: new Date(2026, 2, 28), amount: 5000, transactionId: 't1' }]
      });
      const periodDue = new Date(2026, 2, 10);
      expect(service.isPaidForPeriod(bill, periodDue)).toBeTrue();
    });

    it('monthly: a payment in a different month does not count', () => {
      const bill = makeBill({
        period: 'monthly',
        payments: [{ id: 'p1', paidDate: new Date(2026, 1, 28), amount: 5000, transactionId: 't1' }]
      });
      const periodDue = new Date(2026, 2, 10);
      expect(service.isPaidForPeriod(bill, periodDue)).toBeFalse();
    });

    it('yearly: a payment anywhere in the same year counts as paid', () => {
      const bill = makeBill({
        period: 'yearly',
        payments: [{ id: 'p1', paidDate: new Date(2026, 8, 1), amount: 5000, transactionId: 't1' }]
      });
      const periodDue = new Date(2026, 2, 15);
      expect(service.isPaidForPeriod(bill, periodDue)).toBeTrue();
    });
  });

  describe('overduePeriodsCount', () => {
    it('counts each consecutive unpaid monthly period back to the bill anchor', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 10), payments: [] });
      expect(service.overduePeriodsCount(bill, new Date(2026, 2, 15))).toBe(3); // Jan, Feb, Mar all unpaid
    });

    it('is 0 once the current period is paid', () => {
      const bill = makeBill({
        period: 'monthly',
        dueDate: new Date(2026, 0, 10),
        payments: [{ id: 'p1', paidDate: new Date(2026, 2, 12), amount: 5000, transactionId: 't1' }]
      });
      expect(service.overduePeriodsCount(bill, new Date(2026, 2, 15))).toBe(0);
    });

    it('stops counting at the most recent paid period, ignoring older unpaid ones before it', () => {
      const bill = makeBill({
        period: 'monthly',
        dueDate: new Date(2026, 0, 10),
        payments: [{ id: 'p1', paidDate: new Date(2026, 1, 20), amount: 5000, transactionId: 't1' }] // Feb paid
      });
      expect(service.overduePeriodsCount(bill, new Date(2026, 2, 15))).toBe(1); // only Mar counts
    });

    it('is 0 before the bill\'s anchor date has even arrived', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 5, 10), payments: [] });
      expect(service.overduePeriodsCount(bill, new Date(2026, 2, 15))).toBe(0);
    });
  });

  describe('isFinished', () => {
    it('is false when there is no end date or installment cap', () => {
      const bill = makeBill({ period: 'monthly' });
      expect(service.isFinished(bill, new Date(2026, 5, 1))).toBeFalse();
    });

    it('is true once now is past the end date', () => {
      const bill = makeBill({ endDate: new Date(2026, 2, 1) });
      expect(service.isFinished(bill, new Date(2026, 2, 2))).toBeTrue();
      expect(service.isFinished(bill, new Date(2026, 1, 28))).toBeFalse();
    });

    it('is true once payments.length reaches totalInstallments', () => {
      const bill = makeBill({
        totalInstallments: 2,
        payments: [{ id: 'p1', paidDate: new Date(2026, 0, 1), amount: 100, transactionId: 't1' }]
      });
      expect(service.isFinished(bill, new Date(2026, 1, 1))).toBeFalse();

      const paidBill = { ...bill, payments: [...bill.payments, { id: 'p2', paidDate: new Date(2026, 1, 1), amount: 100, transactionId: 't2' }] };
      expect(service.isFinished(paidBill, new Date(2026, 1, 2))).toBeTrue();
    });
  });

  describe('dueStatuses / upcomingBills exclude finished bills', () => {
    it('excludes a bill whose end date has passed even though it is still active', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 5), endDate: new Date(2026, 1, 1), active: true });
      const now = new Date(2026, 2, 20);

      expect(service.dueStatuses([bill], now)).toEqual([]);
      expect(service.upcomingBills([bill], now, 30)).toEqual([]);
    });

    it('excludes a bill whose installments are all paid even though it is still active', () => {
      const bill = makeBill({
        period: 'monthly',
        dueDate: new Date(2026, 0, 5),
        totalInstallments: 1,
        active: true,
        payments: [{ id: 'p1', paidDate: new Date(2026, 0, 6), amount: 5000, transactionId: 't1' }]
      });
      const now = new Date(2026, 2, 20);

      expect(service.dueStatuses([bill], now)).toEqual([]);
      expect(service.upcomingBills([bill], now, 60)).toEqual([]);
    });
  });

  describe('dueStatuses', () => {
    it('includes a bill whose period due date has passed and is unpaid', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 5) });
      const now = new Date(2026, 2, 20);

      const statuses = service.dueStatuses([bill], now);
      expect(statuses.length).toBe(1);
      expect(statuses[0].isOverdue).toBeTrue();
    });

    it('excludes a bill already paid for the current period', () => {
      const bill = makeBill({
        period: 'monthly',
        dueDate: new Date(2026, 0, 5),
        payments: [{ id: 'p1', paidDate: new Date(2026, 2, 6), amount: 5000, transactionId: 't1' }]
      });
      const now = new Date(2026, 2, 20);

      const statuses = service.dueStatuses([bill], now);
      expect(statuses.length).toBe(0);
    });

    it('excludes an inactive bill', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 5), active: false });
      const now = new Date(2026, 2, 20);

      const statuses = service.dueStatuses([bill], now);
      expect(statuses.length).toBe(0);
    });

    it('excludes a bill whose due date has not arrived yet this period', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 25) });
      const now = new Date(2026, 2, 10); // due date this month is the 25th, not reached yet

      const statuses = service.dueStatuses([bill], now);
      expect(statuses.length).toBe(0);
    });

    it('marks isOverdue false when due exactly today', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 0, 10) });
      const now = new Date(2026, 2, 10);

      const statuses = service.dueStatuses([bill], now);
      expect(statuses.length).toBe(1);
      expect(statuses[0].isOverdue).toBeFalse();
    });

    it('excludes a bill whose anchor due date was just moved to the future, even if the day-of-month has already passed this month', () => {
      // regression: editing a bill from a past due-day to a future one must not
      // still read as overdue via "same day-of-month, current month" recurrence
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 7, 5) });
      const now = new Date(2026, 6, 10); // July 10 — day 5 already passed in July, but anchor is August 5

      const statuses = service.dueStatuses([bill], now);
      expect(statuses.length).toBe(0);
    });

    it('currentPeriodDueDate returns the anchor itself when it has not happened yet', () => {
      const bill = makeBill({ period: 'monthly', dueDate: new Date(2026, 7, 5) });
      const now = new Date(2026, 6, 10);

      const result = service.currentPeriodDueDate(bill, now);
      expect(result).toEqual(new Date(2026, 7, 5));
    });
  });

  describe('CRUD + persistence', () => {
    it('creates a bill with generated id and empty payments', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Alquiler',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 100000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );

      expect(created.id).toBeTruthy();
      expect(created.payments).toEqual([]);
    });

    it('records a payment, appending to the payments array without touching earlier entries', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Alquiler',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 100000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );

      await firstValueFrom(service.recordPayment(created.id, 100000, 'txn-1', new Date(2026, 0, 6)));
      await firstValueFrom(service.recordPayment(created.id, 105000, 'txn-2', new Date(2026, 1, 6)));

      const all = await firstValueFrom(service.getAll());
      const bill = all.find((b) => b.id === created.id)!;
      expect(bill.payments.length).toBe(2);
      expect(bill.payments[0].amount).toBe(100000);
      expect(bill.payments[1].amount).toBe(105000);
    });

    it('changing dueDate does not alter existing payment history', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Alquiler',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 100000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );

      await firstValueFrom(service.recordPayment(created.id, 100000, 'txn-1', new Date(2026, 0, 6)));
      await firstValueFrom(service.update(created.id, { dueDate: new Date(2026, 0, 15) }));

      const all = await firstValueFrom(service.getAll());
      const bill = all.find((b) => b.id === created.id)!;
      expect(bill.payments.length).toBe(1);
      expect(bill.payments[0].paidDate).toEqual(new Date(2026, 0, 6));
      expect(bill.dueDate).toEqual(new Date(2026, 0, 15));
    });

    it('persists across service instances via localStorage', async () => {
      await firstValueFrom(
        service.create({
          name: 'Persistente',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 1000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );

      const fresh = new BillService(new TransactionService(new AccountService(), new TransactionCalculationService()), new TransactionCalculationService());
      const all = await firstValueFrom(fresh.getAll());
      expect(all.some((b) => b.name === 'Persistente')).toBeTrue();
    });

    it('soft-deletes a bill, removing it from getAll but keeping it in storage', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Temporal',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 1000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );

      await firstValueFrom(service.delete(created.id));

      const all = await firstValueFrom(service.getAll());
      expect(all.find((b) => b.id === created.id)).toBeUndefined();

      const raw = JSON.parse(localStorage.getItem('bills')!);
      const stored = raw.find((b: { id: string }) => b.id === created.id);
      expect(stored.deletedAt).toBeTruthy();
    });

    it('keeps a soft-deleted tombstone in storage after a subsequent create (regression)', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Temporal',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 1000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );
      await firstValueFrom(service.delete(created.id));

      await firstValueFrom(
        service.create({
          name: 'Otra',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 2000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );

      const raw = JSON.parse(localStorage.getItem('bills')!);
      const tombstone = raw.find((b: { id: string }) => b.id === created.id);
      expect(tombstone).toBeTruthy();
      expect(tombstone.deletedAt).toBeTruthy();
    });

    it('exposes tombstones via getAllIncludingDeleted but not via getAll', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Temporal',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 1000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );
      await firstValueFrom(service.delete(created.id));

      const active = await firstValueFrom(service.getAll());
      expect(active.find((b) => b.id === created.id)).toBeUndefined();

      const all = service.getAllIncludingDeleted();
      const tombstone = all.find((b) => b.id === created.id);
      expect(tombstone?.deletedAt).toEqual(jasmine.any(Date));
    });

    it('replaceAll persists and emits exactly what is passed', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Original',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 1000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 5),
          active: true
        })
      );
      const replacement: Bill = { ...created, name: 'Reemplazado' };

      service.replaceAll([replacement]);

      const all = await firstValueFrom(service.getAll());
      expect(all.length).toBe(1);
      expect(all[0].name).toBe('Reemplazado');

      const raw = JSON.parse(localStorage.getItem('bills')!);
      expect(raw.length).toBe(1);
      expect(raw[0].name).toBe('Reemplazado');
    });
  });

  describe('payBill', () => {
    it('creates an expense transaction for the bill and links it via recordPayment', async () => {
      const transactionService = TestBed.inject(TransactionService);
      const created = await firstValueFrom(
        service.create({
          name: 'Internet',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 5000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 10),
          active: true
        })
      );

      const paidDate = new Date(2026, 0, 9);
      const transaction = await service.payBill(created, 4800, paidDate);

      expect(transaction.type).toBe('expense');
      expect(transaction.categoryId).toBe('cat-1');
      expect(transaction.amount).toBe(4800);

      const allTransactions = await firstValueFrom(transactionService.getAll());
      expect(allTransactions.some((t) => t.id === transaction.id)).toBeTrue();

      const bill = (await firstValueFrom(service.getAll())).find((b) => b.id === created.id)!;
      expect(bill.payments.length).toBe(1);
      expect(bill.payments[0].transactionId).toBe(transaction.id);
      expect(bill.payments[0].amount).toBe(4800);
    });

    it('falls back to a generic description when the bill has none', async () => {
      const created = await firstValueFrom(
        service.create({
          name: 'Netflix',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 3000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 10),
          active: true
        })
      );

      const transaction = await service.payBill(created, 3000, new Date());
      expect(transaction.description).toBe('Pago de servicio: Netflix');
    });
  });

  describe('payPeriods / payablePeriods', () => {
    const create = () =>
      firstValueFrom(
        service.create({
          name: 'Internet',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 5000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 10),
          active: true
        })
      );

    it('lists unpaid due periods oldest first', async () => {
      const bill = await create();
      const dates = service.payablePeriods(bill, new Date(2026, 3, 15));
      expect(dates.map((d) => d.getMonth())).toEqual([0, 1, 2, 3]);
    });

    it('marks several periods paid with one transaction, splitting the amount', async () => {
      const bill = await create();
      const now = new Date(2026, 3, 15);
      const periods = service.payablePeriods(bill, now).slice(0, 3);

      const transaction = await service.payPeriods(bill, periods, 15000, now, true);

      const saved = (await firstValueFrom(service.getAll())).find((b) => b.id === bill.id)!;
      expect(saved.payments.length).toBe(3);
      expect(saved.payments.every((p) => p.transactionId === transaction!.id && p.amount === 5000)).toBeTrue();
      expect(service.overduePeriodsCount(saved, now)).toBe(1);
      expect(service.isPaidForPeriod(saved, new Date(2026, 1, 10))).toBeTrue();
    });

    it('marks a period paid without creating a transaction when someone else paid', async () => {
      const bill = await create();
      const now = new Date(2026, 0, 20);

      const transaction = await service.payPeriods(bill, service.payablePeriods(bill, now), 5000, now, false);

      expect(transaction).toBeNull();
      const saved = (await firstValueFrom(service.getAll())).find((b) => b.id === bill.id)!;
      expect(saved.payments[0].transactionId).toBeUndefined();
      expect(service.isPaidForPeriod(saved, new Date(2026, 0, 10))).toBeTrue();

      await firstValueFrom(service.removePayment(bill.id, saved.payments[0].id));
      const undone = (await firstValueFrom(service.getAll())).find((b) => b.id === bill.id)!;
      expect(undone.payments.length).toBe(0);
    });
  });

  describe('recordPayment / unrecordPayment / findLinkedBillId', () => {
    it('findLinkedBillId finds the bill a transaction is recorded against', async () => {
      const bill = await firstValueFrom(
        service.create({
          name: 'Internet',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 5000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 10),
          active: true
        })
      );

      expect(service.findLinkedBillId('txn-1')).toBeUndefined();

      await firstValueFrom(service.recordPayment(bill.id, 5000, 'txn-1', new Date(2026, 0, 9)));
      expect(service.findLinkedBillId('txn-1')).toBe(bill.id);
    });

    it('unrecordPayment removes the link so the transaction is no longer found', async () => {
      const bill = await firstValueFrom(
        service.create({
          name: 'Internet',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 5000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 10),
          active: true
        })
      );
      await firstValueFrom(service.recordPayment(bill.id, 5000, 'txn-1', new Date(2026, 0, 9)));

      await firstValueFrom(service.unrecordPayment(bill.id, 'txn-1'));

      expect(service.findLinkedBillId('txn-1')).toBeUndefined();
      const updated = (await firstValueFrom(service.getAll())).find((b) => b.id === bill.id)!;
      expect(updated.payments.length).toBe(0);
    });

    it('unrecordPayment only removes the matching transaction, keeping other payments intact', async () => {
      const bill = await firstValueFrom(
        service.create({
          name: 'Internet',
          description: '',
          categoryId: 'cat-1',
          approxAmount: 5000,
          period: 'monthly',
          dueDate: new Date(2026, 0, 10),
          active: true
        })
      );
      await firstValueFrom(service.recordPayment(bill.id, 5000, 'txn-1', new Date(2026, 0, 9)));
      await firstValueFrom(service.recordPayment(bill.id, 5000, 'txn-2', new Date(2026, 1, 9)));

      await firstValueFrom(service.unrecordPayment(bill.id, 'txn-1'));

      const updated = (await firstValueFrom(service.getAll())).find((b) => b.id === bill.id)!;
      expect(updated.payments.map((p) => p.transactionId)).toEqual(['txn-2']);
    });
  });

  it('keeps periods paid before the anchor in the history after the due date moves forward', () => {
    const bill = makeBill({
      dueDate: new Date(2026, 5, 10),
      payments: [{ id: 'p1', amount: 5000, paidDate: new Date(2026, 2, 20), periodDueDate: new Date(2026, 2, 20) }]
    });

    const history = service.periodHistory(bill, new Date(2026, 5, 15));

    expect(history.map((entry) => [entry.periodDueDate.getMonth(), entry.paid])).toEqual([
      [5, false],
      [2, true]
    ]);
  });
});
