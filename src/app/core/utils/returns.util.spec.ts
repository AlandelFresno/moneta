import { groupReturnsByPeriod, mergeReturnDays, returnItems, sumReturnsByDay } from './returns.util';

const day = (date: number, amount: number, month = 5): { date: Date; amount: number } => ({ date: new Date(2026, month, date, 1), amount });

describe('returns.util', () => {
  it('adds up the credits of one day', () => {
    expect(sumReturnsByDay([day(1, 0.1), day(1, 0.2), day(2, 5)]).map((d) => d.amount)).toEqual([0.3, 5]);
  });

  it('keeps the larger total when exports overlap', () => {
    expect(mergeReturnDays([day(1, 10)], [day(1, 12), day(2, 3)]).map((d) => d.amount)).toEqual([12, 3]);
  });

  it('groups days by the configured period start day', () => {
    const periods = groupReturnsByPeriod([day(4, 1), day(5, 2), day(6, 3)], [], 5, 0);

    expect(periods.map((p) => [p.key, p.total])).toEqual([['2026-05', 1], ['2026-06', 5]]);
  });

  it('identifies each item by its day', () => {
    expect(returnItems([day(4, 1)])[0].id).toBe('mp-return-2026-06-04');
  });
});
