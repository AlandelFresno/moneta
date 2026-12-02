import { Component, Input } from '@angular/core';

/** Operator keys for calculator inputs: the mobile decimal keyboard has none. */
@Component({
  selector: 'app-calculator-operators',
  standalone: true,
  templateUrl: './calculator-operators.component.html',
  styleUrl: './calculator-operators.component.scss'
})
export class CalculatorOperatorsComponent {
  @Input({ required: true }) target!: HTMLInputElement;

  readonly operators: { label: string; value: string }[] = [
    { label: '+', value: '+' },
    { label: '−', value: '-' },
    { label: '×', value: '*' },
    { label: '÷', value: '/' },
    { label: '(', value: '(' },
    { label: ')', value: ')' }
  ];

  insert(value: string): void {
    const start = this.target.selectionStart ?? this.target.value.length;
    const end = this.target.selectionEnd ?? start;
    this.target.setRangeText(value, start, end, 'end');
    this.target.dispatchEvent(new Event('input'));
    this.target.focus();
  }
}
