import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { InputNumberModule } from 'primeng/inputnumber';
import { DecimalPointDirective } from './decimal-point.directive';

@Component({
  standalone: true,
  imports: [FormsModule, InputNumberModule, DecimalPointDirective],
  template: `<p-inputnumber appDecimalPoint [locale]="locale" mode="decimal" [maxFractionDigits]="2" [(ngModel)]="amount" />`
})
class HostComponent {
  locale = 'es-AR';
  amount: number | null = null;
}

describe('DecimalPointDirective', () => {
  async function setup(locale: string): Promise<{ host: HostComponent; input: HTMLInputElement }> {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.locale = locale;
    await fixture.whenStable();
    return { host: fixture.componentInstance, input: fixture.nativeElement.querySelector('input') };
  }

  function press(input: HTMLInputElement, text: string): void {
    for (const key of text) {
      input.dispatchEvent(new KeyboardEvent('keypress', { key, keyCode: key.charCodeAt(0), bubbles: true, cancelable: true }));
    }
  }

  function beforeInput(input: HTMLInputElement, data: string): boolean {
    return input.dispatchEvent(new InputEvent('beforeinput', { data, inputType: 'insertText', bubbles: true, cancelable: true }));
  }

  it('reads a typed point as the decimal comma', async () => {
    const { host, input } = await setup('es-AR');

    press(input, '12.57');

    expect(input.value).toBe('12,57');
    expect(host.amount).toBe(12.57);
  });

  it('inserts a comma for keyboards that only send beforeinput', async () => {
    const { input } = await setup('es-AR');
    input.value = '12';
    input.setSelectionRange(2, 2);

    expect(beforeInput(input, '.')).toBeFalse();
    expect(input.value).toBe('12,');
  });

  it('never adds a second comma', async () => {
    const { input } = await setup('es-AR');
    input.value = '12,5';
    input.setSelectionRange(4, 4);

    beforeInput(input, '.');

    expect(input.value).toBe('12,5');
  });

  it('leaves the point alone where it already is the decimal sign', async () => {
    const { host, input } = await setup('en-US');

    expect(beforeInput(input, '.')).toBeTrue();
    press(input, '12.57');

    expect(host.amount).toBe(12.57);
  });
});
