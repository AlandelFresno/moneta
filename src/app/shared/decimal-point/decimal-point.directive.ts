import { Directive, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';
import { InputNumber } from 'primeng/inputnumber';

/**
 * Treats a typed "." as the decimal comma. In comma-decimal locales p-inputnumber reads "." as the grouping
 * separator and drops it, so "12.57" would become 1.257. Pasted text is left alone.
 */
@Directive({
  selector: 'p-inputnumber[appDecimalPoint]',
  standalone: true
})
export class DecimalPointDirective implements OnInit, OnDestroy {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inputNumber = inject(InputNumber);

  // Physical and some soft keyboards send keypress; others only send beforeinput.
  private readonly onKeyPress = (event: KeyboardEvent): void => {
    if (event.key !== '.' || !this.usesDecimalComma()) return;

    event.preventDefault();
    event.stopPropagation();
    event.target?.dispatchEvent(new KeyboardEvent('keypress', { key: ',', keyCode: 44, bubbles: true, cancelable: true }));
  };

  private readonly onBeforeInput = (event: InputEvent): void => {
    if (event.inputType !== 'insertText' || event.data !== '.' || !this.usesDecimalComma()) return;

    event.preventDefault();
    const input = event.target as HTMLInputElement;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const comma = input.value.indexOf(',');

    if (comma !== -1 && (comma < start || comma >= end)) {
      if (comma === start) input.setSelectionRange(start + 1, start + 1);
      return;
    }

    input.setRangeText(',', start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // Capture phase, so these run before p-inputnumber's own listeners on the inner input.
  ngOnInit(): void {
    this.host.addEventListener('keypress', this.onKeyPress, true);
    this.host.addEventListener('beforeinput', this.onBeforeInput, true);
  }

  ngOnDestroy(): void {
    this.host.removeEventListener('keypress', this.onKeyPress, true);
    this.host.removeEventListener('beforeinput', this.onBeforeInput, true);
  }

  private usesDecimalComma(): boolean {
    return new Intl.NumberFormat(this.inputNumber.locale).format(1.1).includes(',');
  }
}
