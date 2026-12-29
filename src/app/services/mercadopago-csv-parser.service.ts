import { Injectable } from '@angular/core';
import { ParsedStatementRow, StatementParseResult } from '../core/types/statement-import.types';
import { parseCsvLine } from '../core/utils/csv-line.util';
import { generateStatementRowId } from '../core/utils/statement-row-id.util';
import { ReturnDay, sumReturnsByDay } from '../core/utils/returns.util';

const EXPECTED_HEADER = 'SOURCE_ID';

const PAYMENT_NAMES: Record<string, string> = {
  available_money: 'Pago desde MercadoPago',
  credit_card: 'Pago con tarjeta de crédito',
  debit_card: 'Pago con tarjeta de débito'
};

/** Placeholders Mercado Pago writes in SALE_DETAIL when it knows nothing about the purchase. */
const GENERIC_SALE_DETAILS = ['varios', 'bank transfer', 'producto', 'producto sin descripción', 'default item'];

/** SALE_DETAIL wraps each item name in quotes and appends `+ N Item adicional`; the first name can be empty. */
function cleanSaleDetail(value: string): string | undefined {
  const detail = value.replace(/"/g, '').trim();
  if (!detail || detail.startsWith('+') || GENERIC_SALE_DETAILS.includes(detail.toLowerCase())) return undefined;
  return detail;
}

@Injectable({
  providedIn: 'root'
})
export class MercadoPagoCsvParserService {
  parseLines(lines: string[]): StatementParseResult {
    const nonEmpty = lines.filter((line) => line.trim());
    if (nonEmpty.length === 0 || !nonEmpty[0].split(';').includes(EXPECTED_HEADER)) {
      throw new Error('El archivo no tiene el formato esperado de un CSV de MercadoPago.');
    }

    const header = nonEmpty[0].split(';');
    const idx = {
      sourceId: header.indexOf('SOURCE_ID'),
      paymentMethodType: header.indexOf('PAYMENT_METHOD_TYPE'),
      transactionType: header.indexOf('TRANSACTION_TYPE'),
      transactionAmount: header.indexOf('TRANSACTION_AMOUNT'),
      transactionDate: header.indexOf('TRANSACTION_DATE'),
      businessUnit: header.indexOf('BUSINESS_UNIT'),
      subUnit: header.indexOf('SUB_UNIT'),
      description: header.indexOf('DESCRIPTION'),
      saleDetail: header.indexOf('SALE_DETAIL'),
      payerName: header.indexOf('PAYER_NAME'),
      externalReference: header.indexOf('EXTERNAL_REFERENCE')
    };

    const rows: ParsedStatementRow[] = [];
    const errors: string[] = [];
    const returns: ReturnDay[] = [];

    for (const line of nonEmpty.slice(1)) {
      const cols = parseCsvLine(line, ';');
      const amount = parseFloat(cols[idx.transactionAmount]);
      const date = new Date(cols[idx.transactionDate]);

      if (Number.isNaN(amount) || amount === 0 || Number.isNaN(date.getTime())) {
        errors.push(`No se pudo interpretar: ${line}`);
        continue;
      }

      const paymentMethodType = cols[idx.paymentMethodType]?.trim();
      const businessUnit = cols[idx.businessUnit]?.trim();
      const subUnit = cols[idx.subUnit]?.trim();
      const transactionType = cols[idx.transactionType]?.trim() || 'SETTLEMENT';
      const sourceId = cols[idx.sourceId]?.trim() ?? '';

      // The export has no label for investment returns: they are the only credits with neither a
      // payment method nor a business unit.
      if (transactionType === 'SETTLEMENT' && amount > 0 && !paymentMethodType && !businessUnit) {
        returns.push({ date, amount });
        continue;
      }

      const detail = cols[idx.description]?.trim();
      const saleDetail = cleanSaleDetail(cols[idx.saleDetail] ?? '');
      // On debits the payer is the account owner, so the name only says something about credits.
      const payerName = amount > 0 ? cols[idx.payerName]?.trim() : undefined;

      let name: string;
      // Financed payments carry the literal INSTALLMENT in DESCRIPTION, which says nothing about the purchase.
      if (detail && detail !== 'INSTALLMENT') {
        name = detail;
      } else if (saleDetail) {
        name = saleDetail;
      } else if (payerName) {
        name = `Recibido de ${payerName}`;
      } else if (paymentMethodType === 'bank_transfer') {
        name = 'Transferencia recibida';
      } else if (amount < 0 && cols[idx.externalReference]?.startsWith('MP-QR')) {
        name = 'Pago con QR';
      } else if (amount < 0 && paymentMethodType) {
        name = PAYMENT_NAMES[paymentMethodType] ?? 'Pago con MercadoPago';
      } else if (paymentMethodType) {
        name = `MercadoPago (${paymentMethodType})`;
      } else if (businessUnit) {
        name = `MercadoPago (${businessUnit}${subUnit ? ' - ' + subUnit : ''})`;
      } else {
        name = `MercadoPago ${transactionType}`;
      }

      rows.push({
        rowId: generateStatementRowId(),
        date,
        name,
        description: `${transactionType} · ${sourceId}`,
        amount: Math.abs(amount),
        type: amount >= 0 ? 'income' : 'expense',
        categoryId: '',
        accountId: '',
        isDuplicate: false,
        include: true
      });
    }

    return { source: 'mercadopago', rows, errors, returns: sumReturnsByDay(returns) };
  }
}
