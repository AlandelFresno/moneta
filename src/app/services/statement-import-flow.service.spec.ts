import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { StatementImportService } from './statement-import.service';
import { TransactionService } from './transaction.service';
import { ParsedStatementRow } from '../core/types/statement-import.types';

describe('StatementImportService loading flow', () => {
  let service: StatementImportService;
  let transactions: TransactionService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    service = TestBed.inject(StatementImportService);
    transactions = TestBed.inject(TransactionService);
  });

  const days = (...amounts: number[]): { date: Date; amount: number }[] => amounts.map((amount, i) => ({ date: new Date(2026, 5, i + 1, 1), amount }));

  const row = (overrides: Partial<ParsedStatementRow>): ParsedStatementRow => ({
    rowId: 'r',
    date: new Date(2026, 5, 1),
    name: 'Pago con QR',
    description: 'SETTLEMENT · 1',
    amount: 100,
    type: 'expense',
    categoryId: '',
    accountId: '',
    isDuplicate: false,
    include: true,
    ...overrides
  });

  it('keeps one returns movement per period across re-imports', async () => {
    await service.commit(service.returnRows(days(10, 20), []));
    const first = await firstValueFrom(transactions.getAll());

    expect(service.returnRows(days(10, 20), first)).toEqual([]);
    await service.commit(service.returnRows(days(10, 25, 5), first));
    const second = await firstValueFrom(transactions.getAll());

    expect(second.length).toBe(1);
    expect(second[0].amount).toBe(40);
    expect(second[0].items?.length).toBe(3);
  });

  it('files a row without category under "Sin categoría"', async () => {
    await service.commit([row({})]);

    const stored = await firstValueFrom(transactions.getAll());
    expect(stored[0].categoryId).toBe('uncategorized-expense');
  });

  it('stores a "No contar" row without counting it', async () => {
    await service.commit([row({ excluded: true })]);

    expect((await firstValueFrom(transactions.getAllNested())).length).toBe(1);
    expect((await firstValueFrom(transactions.getAll())).length).toBe(0);
  });
});
