import { Transaction } from '../types/transaction.types';

/** Mercado Pago imports store `TRANSACTION_TYPE · SOURCE_ID` as the description. The type is part of
 * the key because a refund can share its SOURCE_ID with the original payment. */
const STATEMENT_REFERENCE = /^[A-Z_]+ · \d+$/;

export function isStatementReference(description: string): boolean {
  return STATEMENT_REFERENCE.test(description);
}

type Movement = Pick<Transaction, 'type' | 'name' | 'description' | 'amount' | 'date'>;

/** Same statement reference, or same name + amount + calendar day. Two records carrying different
 * references are distinct movements even when everything else matches. */
export function isDuplicateTransaction(
  candidate: Pick<Transaction, 'name' | 'description' | 'amount' | 'date'>,
  existing: Pick<Transaction, 'name' | 'description' | 'amount' | 'date'>[]
): boolean {
  const hasReference = STATEMENT_REFERENCE.test(candidate.description);

  return existing.some((txn) => {
    if (hasReference && STATEMENT_REFERENCE.test(txn.description)) {
      return txn.description === candidate.description;
    }
    return txn.name === candidate.name && txn.amount === candidate.amount && isSameDay(txn.date, candidate.date);
  });
}

/** Bank statements never carry the name typed by hand, so a row also counts as already loaded when a
 * transaction of the same type and day has its amount (to within 1, for rounded entries). Each
 * transaction covers a single row, so two equal purchases are not both dropped because one was loaded. */
export function findStatementDuplicates(
  rows: Movement[],
  existing: Movement[]
): boolean[] {
  const unclaimed = [...existing];
  const duplicates = rows.map(() => false);

  const claim = (index: number, matches: (txn: Movement) => boolean): void => {
    if (duplicates[index]) return;
    const found = unclaimed.findIndex(matches);
    if (found === -1) return;
    unclaimed.splice(found, 1);
    duplicates[index] = true;
  };

  // Exact matches claim their transaction first, so a looser match cannot take it from them.
  rows.forEach((row, index) => claim(index, (txn) => isDuplicateTransaction(row, [txn])));
  rows.forEach((row, index) =>
    claim(
      index,
      (txn) =>
        txn.type === row.type &&
        Math.abs(txn.amount - row.amount) <= 1 &&
        isSameDay(txn.date, row.date) &&
        !(STATEMENT_REFERENCE.test(row.description) && STATEMENT_REFERENCE.test(txn.description))
    )
  );

  // Rows without an amount are foreign purchases loaded by hand in ARS: only day and merchant can match.
  rows.forEach((row, index) => {
    if (row.amount) return;
    claim(index, (txn) => txn.type === row.type && isSameDay(txn.date, row.date) && sharesWord(txn.name, row.name));
  });

  return duplicates;
}

/** Whether a word of 5+ letters in one name appears inside the other, ignoring spaces and punctuation
 * ("PepperBoxTV" and "PEPPERBOX* PEPPERBOX T"). */
function sharesWord(a: string, b: string): boolean {
  const words = (name: string): string[] => name.toLowerCase().match(/[a-z]{5,}/g) ?? [];
  const compact = (name: string): string => name.toLowerCase().replace(/[^a-z]/g, '');
  return words(a).some((word) => compact(b).includes(word)) || words(b).some((word) => compact(a).includes(word));
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
