import { applyCategoryToSameName, applyCategoryToUncategorized } from './statement-category.util';
import { ParsedStatementRow } from '../types/statement-import.types';

function row(overrides: Partial<ParsedStatementRow> = {}): ParsedStatementRow {
  return {
    rowId: 'row',
    date: new Date(2026, 5, 15),
    name: 'Uber',
    description: '',
    amount: 100,
    type: 'expense',
    categoryId: '',
    accountId: '',
    isDuplicate: false,
    include: true,
    ...overrides
  };
}

describe('statement category utils', () => {
  it('copies a category to uncategorized rows with the same name and type only', () => {
    const rows = [row(), row({ categoryId: 'kept' }), row({ type: 'income' }), row({ name: 'SUBE' })];

    applyCategoryToSameName(rows, row({ categoryId: 'transport' }));

    expect(rows.map((r) => r.categoryId)).toEqual(['transport', 'kept', '', '']);
  });

  it('does not copy a category across placeholder names', () => {
    const rows = [row({ name: 'MercadoPago (available_money)' })];

    applyCategoryToSameName(rows, row({ name: 'MercadoPago (available_money)', categoryId: 'transport' }));

    expect(rows[0].categoryId).toBe('');
  });

  it('fills only included, uncategorized rows of the given type', () => {
    const rows = [row(), row({ include: false }), row({ categoryId: 'kept' }), row({ type: 'income' })];

    applyCategoryToUncategorized(rows, 'expense', 'other');

    expect(rows.map((r) => r.categoryId)).toEqual(['other', '', 'kept', '']);
  });
});
