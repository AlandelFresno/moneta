import { findStatementDuplicates, isDuplicateTransaction } from './duplicate-transaction.util';
import { Transaction } from '../types/transaction.types';

function txn(overrides: Partial<Transaction> & { id: string }): Transaction {
  return {
    categoryId: 'cat-1',
    type: 'expense',
    name: 'Supermercado',
    description: '',
    amount: 100,
    date: new Date(2026, 0, 15),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  };
}

describe('isDuplicateTransaction', () => {
  it('matches when name, amount, and calendar day all match', () => {
    const existing = [txn({ id: 't1' })];
    const candidate = { name: 'Supermercado', description: '', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeTrue();
  });

  it('ignores time-of-day — same calendar day still matches', () => {
    const existing = [txn({ id: 't1', date: new Date(2026, 0, 15, 23, 59) })];
    const candidate = { name: 'Supermercado', description: '', amount: 100, date: new Date(2026, 0, 15, 0, 1) };

    expect(isDuplicateTransaction(candidate, existing)).toBeTrue();
  });

  it('does not match when the amount differs', () => {
    const existing = [txn({ id: 't1' })];
    const candidate = { name: 'Supermercado', description: '', amount: 999, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeFalse();
  });

  it('does not match when the name differs', () => {
    const existing = [txn({ id: 't1' })];
    const candidate = { name: 'Otro', description: '', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeFalse();
  });

  it('does not match when the date is a different day', () => {
    const existing = [txn({ id: 't1' })];
    const candidate = { name: 'Supermercado', description: '', amount: 100, date: new Date(2026, 0, 16) };

    expect(isDuplicateTransaction(candidate, existing)).toBeFalse();
  });

  it('returns false against an empty history', () => {
    const candidate = { name: 'Supermercado', description: '', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, [])).toBeFalse();
  });

  it('matches a statement reference even after the transaction was renamed', () => {
    const existing = [txn({ id: 't1', name: 'Kiosco', description: 'SETTLEMENT · 123' })];
    const candidate = { name: 'MercadoPago (available_money)', description: 'SETTLEMENT · 123', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeTrue();
  });

  it('does not match two different statement references with the same name, amount, and day', () => {
    const existing = [txn({ id: 't1', description: 'SETTLEMENT · 123' })];
    const candidate = { name: 'Supermercado', description: 'SETTLEMENT · 456', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeFalse();
  });

  it('does not match a refund against the payment sharing its source id', () => {
    const existing = [txn({ id: 't1', description: 'SETTLEMENT · 123' })];
    const candidate = { name: 'Otro', description: 'REFUND · 123', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeFalse();
  });

  it('still matches a manually entered transaction by name, amount, and day', () => {
    const existing = [txn({ id: 't1' })];
    const candidate = { name: 'Supermercado', description: 'SETTLEMENT · 456', amount: 100, date: new Date(2026, 0, 15) };

    expect(isDuplicateTransaction(candidate, existing)).toBeTrue();
  });
});

describe('findStatementDuplicates', () => {
  const row = {
    type: 'expense' as const,
    name: 'MercadoPago (available_money)',
    description: 'SETTLEMENT · 456',
    amount: 100.4,
    date: new Date(2026, 0, 15)
  };

  it('matches a hand-typed transaction with another name and a rounded amount', () => {
    expect(findStatementDuplicates([row], [txn({ id: 't1' })])).toEqual([true]);
  });

  it('lets one transaction cover only one row', () => {
    const second = { ...row, description: 'SETTLEMENT · 789' };

    expect(findStatementDuplicates([row, second], [txn({ id: 't1' })])).toEqual([true, false]);
  });

  it('does not match across types', () => {
    expect(findStatementDuplicates([row], [txn({ id: 't1', type: 'income' })])).toEqual([false]);
  });

  it('matches a dollar row without amount by day and merchant', () => {
    const dollar = { ...row, name: 'PEPPERBOX* PEPPERBOX T (USD 8.23)', description: 'Compra con Tarjeta', amount: 0 };

    expect(findStatementDuplicates([dollar], [txn({ id: 't1', name: 'PepperBoxTV' })])).toEqual([true]);
    expect(findStatementDuplicates([dollar], [txn({ id: 't1', name: 'Supermercado' })])).toEqual([false]);
  });
});
