import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { CalculatorOperatorsComponent } from './calculator-operators.component';

describe('CalculatorOperatorsComponent', () => {
  it('inserts the operator at the cursor and notifies the input', () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const component = TestBed.createComponent(CalculatorOperatorsComponent).componentInstance;
    const input = document.createElement('input');
    input.value = '1020';
    input.setSelectionRange(2, 2);
    let notified = 0;
    input.addEventListener('input', () => notified++);
    component.target = input;

    component.insert('+');

    expect(input.value).toBe('10+20');
    expect(input.selectionStart).toBe(3);
    expect(notified).toBe(1);
  });
});
