import { Category, CategoryType } from '../types/category.types';

export type SystemCategory = Pick<Category, 'id' | 'name' | 'type' | 'color' | 'icon'>;

/** Fixed ids, so two devices create the same record and sync merges them. */
export const UNCATEGORIZED: Record<CategoryType, SystemCategory> = {
  income: { id: 'uncategorized-income', name: 'Sin categoría', type: 'income', color: '#6b7280', icon: 'tag' },
  expense: { id: 'uncategorized-expense', name: 'Sin categoría', type: 'expense', color: '#6b7280', icon: 'tag' }
};

export const RETURNS_CATEGORY: SystemCategory = { id: 'returns-income', name: 'Rendimientos', type: 'income', color: '#10b981', icon: 'percentage' };

export function isUncategorized(categoryId: string): boolean {
  return categoryId === UNCATEGORIZED.income.id || categoryId === UNCATEGORIZED.expense.id;
}
