import { sectionForUrl } from './navigation.util';

describe('sectionForUrl', () => {
  it('finds the section that owns a tab route', () => {
    expect(sectionForUrl('/bills')?.label).toBe('Planificar');
    expect(sectionForUrl('/categories')?.label).toBe('Ajustes');
  });

  it('ignores query parameters', () => {
    expect(sectionForUrl('/transactions?type=income')?.label).toBe('Movimientos');
  });

  it('returns nothing for a route outside the menu', () => {
    expect(sectionForUrl('/welcome')).toBeUndefined();
  });
});
