import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { ACCOUNTS_ENABLED } from '../../core/utils/features';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil, combineLatest, lastValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageService } from 'primeng/api';
import { formatDate as formatDateDisplay } from '../../core/utils/date-display.util';

import { Account } from '../../core/types/account.types';
import { Category } from '../../core/types/category.types';
import { Transaction, TransactionType } from '../../core/types/transaction.types';
import { applyCategoryToSameName, applyCategoryToUncategorized } from '../../core/utils/statement-category.util';
import { Bill } from '../../core/types/bill.types';
import { ParsedStatementRow, StatementParseResult } from '../../core/types/statement-import.types';
import { AccountService } from '../../services/account.service';
import { CategoryService } from '../../services/category.service';
import { TransactionService } from '../../services/transaction.service';
import { BillService } from '../../services/bill.service';
import { StatementImportService } from '../../services/statement-import.service';
import { ReturnDay, mergeReturnDays } from '../../core/utils/returns.util';
import { isStatementReference } from '../../core/utils/duplicate-transaction.util';
import { UNCATEGORIZED } from '../../core/utils/system-categories.util';
import { DecimalPointDirective } from '../../shared/decimal-point/decimal-point.directive';

interface QuickEntry {
  type: TransactionType;
  amount: number | null;
  categoryId: string;
  name: string;
}

function emptyQuickEntry(): QuickEntry {
  return { type: 'expense', amount: null, categoryId: '', name: '' };
}

@Component({
  selector: 'app-import-statements',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    SelectModule,
    CheckboxModule,
    InputTextModule,
    InputNumberModule,
    DatePickerModule,
    DecimalPointDirective
  ],
  templateUrl: './import-statements.page.html',
  styleUrl: './import-statements.page.scss'
})
export class ImportStatementsPage implements OnInit, OnDestroy {
  readonly accountsEnabled = inject(ACCOUNTS_ENABLED);
  private readonly destroy$ = new Subject<void>();

  accounts: Account[] = [];
  categories: Category[] = [];
  bills: Bill[] = [];
  private transactions: Transaction[] = [];

  rows: ParsedStatementRow[] = [];
  parseErrors: string[] = [];
  isParsing = false;
  lastSources: string[] = [];
  private pendingReturns: ReturnDay[] = [];

  quick: QuickEntry = emptyQuickEntry();
  readonly quickTypes: { label: string; value: TransactionType }[] = [
    { label: 'Gasto', value: 'expense' },
    { label: 'Ingreso', value: 'income' }
  ];

  constructor(
    private readonly accountService: AccountService,
    private readonly categoryService: CategoryService,
    private readonly transactionService: TransactionService,
    private readonly billService: BillService,
    private readonly statementImportService: StatementImportService,
    private readonly messageService: MessageService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    combineLatest([
      this.accountService.getAll(),
      this.categoryService.getAll(),
      this.transactionService.getAllNested(),
      this.billService.getAll()
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([accounts, categories, transactions, bills]) => {
        this.accounts = accounts;
        this.categories = categories;
        this.transactions = transactions;
        this.bills = bills.filter((bill) => bill.active);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  async onFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;

    const defaultAccountId = (this.accountsEnabled && this.accounts[0]?.id) || '';
    this.isParsing = true;
    this.cdr.markForCheck();
    let totalParsedRows = 0;

    for (const file of files) {
      try {
        const result: StatementParseResult = await this.statementImportService.parseFile(file);
        totalParsedRows += result.rows.length + (result.returns?.length ?? 0);
        this.pendingReturns = mergeReturnDays(this.pendingReturns, result.returns ?? []);
        this.lastSources = [...new Set([...this.lastSources, result.source])];
        this.parseErrors = [...this.parseErrors, ...result.errors];
        this.rows = [
          ...this.rows,
          ...this.statementImportService.annotate(result, this.transactions, defaultAccountId, this.bills, this.rows)
        ];
      } catch (error) {
        this.messageService.add({
          severity: 'error',
          summary: `Error al leer ${file.name}`,
          detail: error instanceof Error ? error.message : 'Formato inválido'
        });
      }
      this.cdr.markForCheck();
    }

    this.rows = [
      ...this.statementImportService.returnRows(this.pendingReturns, this.transactions),
      ...this.rows.filter((row) => !row.returnsKey)
    ];
    this.isParsing = false;
    this.cdr.markForCheck();

    if (totalParsedRows === 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Nada para importar',
        detail: 'No se encontraron movimientos reconocibles en los archivos'
      });
    } else if (this.rows.length === 0) {
      this.messageService.add({ severity: 'info', summary: 'Sin novedades', detail: 'Todo ya estaba cargado' });
    }
  }

  categoriesForType(type: TransactionType): Category[] {
    return this.categories.filter((cat) => cat.type === type);
  }

  onRowCategoryChange(row: ParsedStatementRow): void {
    applyCategoryToSameName(this.rows, row);
  }

  fillUncategorized(type: TransactionType, categoryId: string): void {
    applyCategoryToUncategorized(this.rows, type, categoryId);
  }

  /** Bills are always expenses in this app's domain — nothing to link for an income row. */
  billsForRow(row: ParsedStatementRow): Bill[] {
    return row.type === 'expense' ? this.bills : [];
  }

  get readyCount(): number {
    return this.rows.filter((row) => row.include && row.amount).length;
  }

  selectAllNew(): void {
    this.rows = this.rows.map((row) => ({ ...row, include: !row.isDuplicate && row.amount > 0 }));
  }

  selectNone(): void {
    this.rows = this.rows.map((row) => ({ ...row, include: false }));
  }

  hasReference(row: ParsedStatementRow): boolean {
    return isStatementReference(row.description);
  }

  toggleExcluded(row: ParsedStatementRow): void {
    row.excluded = !row.excluded;
  }

  async saveQuickEntry(): Promise<void> {
    const { type, amount, categoryId, name } = this.quick;
    if (!amount) {
      this.messageService.add({ severity: 'warn', summary: 'Ingresá un monto' });
      return;
    }

    const category = this.categories.find((cat) => cat.id === categoryId) ?? this.categoryService.ensure(UNCATEGORIZED[type]);
    await lastValueFrom(
      this.transactionService.create({
        categoryId: category.id,
        type,
        name: name.trim() || category.name,
        description: '',
        amount,
        date: new Date()
      })
    );
    this.quick = { ...emptyQuickEntry(), type };
    this.messageService.add({ severity: 'success', summary: 'Movimiento guardado' });
    this.cdr.markForCheck();
  }

  setQuickType(type: TransactionType): void {
    this.quick = { ...this.quick, type, categoryId: '' };
  }

  removeRow(row: ParsedStatementRow): void {
    if (row.returnDays) this.pendingReturns = [];
    this.rows = this.rows.filter((r) => r.rowId !== row.rowId);
  }

  toggleType(row: ParsedStatementRow): void {
    row.type = row.type === 'income' ? 'expense' : 'income';
    if (!this.categoriesForType(row.type).some((cat) => cat.id === row.categoryId)) {
      row.categoryId = '';
    }
    if (row.type === 'income') {
      row.billId = undefined;
    }
  }

  /** Creates just this one row's transaction, independent of its checkbox/`include` state. */
  async acceptRow(row: ParsedStatementRow): Promise<void> {
    if (!row.amount) {
      this.messageService.add({ severity: 'warn', summary: 'Falta el monto' });
      return;
    }

    const created = await this.statementImportService.commitOne(row);
    if (created) {
      this.rows = this.rows.filter((r) => r.rowId !== row.rowId);
      this.messageService.add({ severity: 'success', summary: 'Transacción creada', detail: row.name });
    }
    this.cdr.markForCheck();
  }

  clearAll(): void {
    this.rows = [];
    this.parseErrors = [];
    this.lastSources = [];
    this.pendingReturns = [];
  }

  async importSelected(): Promise<void> {
    const count = await this.statementImportService.commit(this.rows);
    this.rows = this.rows.filter((row) => !row.include || !row.amount);
    this.pendingReturns = [];
    this.cdr.markForCheck();

    this.messageService.add({
      severity: 'success',
      summary: 'Importación completada',
      detail: `${count} transacciones creadas`
    });
  }

  formatDate(date: Date): string {
    return formatDateDisplay(date);
  }
}
