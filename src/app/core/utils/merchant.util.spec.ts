import { Transaction } from '../types/transaction.types';
import { topMerchants } from './merchant.util';

const txn = (name: string, amount: number, type: Transaction['type'] = 'expense'): Transaction => ({
  id: name + amount,
  categoryId: 'c',
  type,
  name,
  description: '',
  amount,
  date: new Date(2026, 0, 1),
  createdAt: new Date(),
  updatedAt: new Date()
});

describe('topMerchants', () => {
  it('adds up expenses with the same name, ignoring case', () => {
    expect(topMerchants([txn('Uber', 10), txn('UBER', 5), txn('Coto', 12)], 5)).toEqual([
      { name: 'Uber', total: 15, count: 2 },
      { name: 'Coto', total: 12, count: 1 }
    ]);
  });

  it('leaves out income and filler names', () => {
    expect(topMerchants([txn('Pago con QR', 10), txn('Sueldo', 5, 'income')], 5)).toEqual([]);
  });
});
