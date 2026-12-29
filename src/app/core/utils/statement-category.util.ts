import { ParsedStatementRow } from '../types/statement-import.types';
import { TransactionType } from '../types/transaction.types';

/** Placeholder names cover unrelated movements, so a category chosen for one says nothing about the rest. */
const PLACEHOLDER_NAME = /^(MercadoPago\b|Pago (con|desde)\b|Transferencia recibida$)/;

export function isPlaceholderName(name: string): boolean {
  return PLACEHOLDER_NAME.test(name);
}

export function applyCategoryToSameName(rows: ParsedStatementRow[], source: ParsedStatementRow): void {
  if (isPlaceholderName(source.name)) return;

  for (const row of rows) {
    if (!row.categoryId && row.type === source.type && row.name === source.name) {
      row.categoryId = source.categoryId;
    }
  }
}

export function applyCategoryToUncategorized(rows: ParsedStatementRow[], type: TransactionType, categoryId: string): void {
  for (const row of rows) {
    if (row.include && !row.categoryId && row.type === type) {
      row.categoryId = categoryId;
    }
  }
}
