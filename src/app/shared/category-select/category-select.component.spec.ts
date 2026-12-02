import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { CategorySelectComponent } from './category-select.component';
import { Category } from '../../core/types/category.types';

function makeCategory(id: string, name: string): Category {
  return { id, name, type: 'expense', color: '#000000', icon: 'tag', createdAt: new Date(), updatedAt: new Date() };
}

describe('CategorySelectComponent', () => {
  const categories = [makeCategory('1', 'Comida'), makeCategory('2', 'Educación')];
  let component: CategorySelectComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    component = TestBed.createComponent(CategorySelectComponent).componentInstance;
    component.options = categories;
  });

  it('filters ignoring case and accents', () => {
    component.search({ originalEvent: new Event('input'), query: 'educacion' });

    expect(component.suggestions).toEqual([categories[1]]);
  });

  it('keeps the filtered suggestions when the parent passes an equal options array again', () => {
    component.search({ originalEvent: new Event('input'), query: 'com' });
    component.options = [...categories];

    expect(component.suggestions).toEqual([categories[0]]);
  });

  it('refreshes the suggestions when the options really change', () => {
    component.options = [categories[1]];

    expect(component.suggestions).toEqual([categories[1]]);
  });
});
