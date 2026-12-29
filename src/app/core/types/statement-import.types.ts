import { TransactionType } from './transaction.types';
import { ReturnDay } from '../utils/returns.util';

export type StatementSource = 'santander' | 'lemon' | 'mercadopago';

export interface ParsedStatementRow {
  rowId: string;
  date: Date;
  name: string;
  description: string;
  amount: number;
  type: TransactionType;
  suggestedCategoryId?: string;
  categoryId: string;
  accountId: string;
  billId?: string;
  isDuplicate: boolean;
  include: boolean;
  /** Imported as "No contar": stored but left out of every total. */
  excluded?: boolean;
  /** Set on the row that holds one period's investment returns. */
  returnsKey?: string;
  returnDays?: ReturnDay[];
}

export interface StatementParseResult {
  source: StatementSource;
  rows: ParsedStatementRow[];
  errors: string[];
  /** Investment returns found in the file, one entry per day. */
  returns?: ReturnDay[];
}
