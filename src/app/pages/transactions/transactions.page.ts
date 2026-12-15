import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { ACCOUNTS_ENABLED } from '../../core/utils/features';
import { isStatementReference } from '../../core/utils/duplicate-transaction.util';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subject, takeUntil, combineLatest, debounceTime, distinctUntilChanged } from 'rxjs';
import { lastValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputGroupModule } from 'primeng/inputgroup';
import { InputGroupAddonModule } from 'primeng/inputgroupaddon';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ConfirmationService, MessageService } from 'primeng/api';

import { NestedCounting, NestedEffect, Transaction, TransactionType } from '../../core/types/transaction.types';
import { Category, CategoryType } from '../../core/types/category.types';
import { Bill } from '../../core/types/bill.types';
import { Account } from '../../core/types/account.types';
import { TransactionService, TransactionFormInput as TransactionForm, NestedChildInput } from '../../services/transaction.service';
import { TransactionCalculationService } from '../../services/transaction-calculation.service';
import { CategoryService } from '../../services/category.service';
import { CsvService, ParsedCsvRow, CsvImportPlan } from '../../services/csv.service';
import { BillService, BillDueStatus } from '../../services/bill.service';
import { AccountService } from '../../services/account.service';
import { BudgetService } from '../../services/budget.service';
import { PeriodSettingsService } from '../../services/period-settings.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { CategorySelectComponent } from '../../shared/category-select/category-select.component';
import { BudgetProgressComponent } from '../../shared/budget-progress/budget-progress.component';
import { PeriodOverrideNoticeComponent } from '../../shared/period-override-notice/period-override-notice.component';
import { TransactionWithCategory, withCategory } from '../../core/utils/transaction-display.util';
import { CATEGORY_ICON_OPTIONS } from '../../core/utils/category-icons.util';
import { CalculatorOperatorsComponent } from '../../shared/calculator-operators/calculator-operators.component';
import { evaluateCalculatorInput } from '../../core/utils/math-expression.util';
import { LineItem } from '../../core/types/line-item.types';
import { LineItemInput, emptyLineItemInput, toLineItemInputs, lineItemsTotal, lineItemNames } from '../../core/utils/line-items.util';
import { netAmount } from '../../core/utils/transaction-nesting.util';
import { splitLinesTotal, seedSplitLines, withoutSplitLine } from '../../core/utils/split-lines.util';
import { formatDate as formatDateDisplay, formatMonthLabel } from '../../core/utils/date-display.util';
import { periodHistory, periodOverrideNote, PeriodOccurrence } from '../../core/utils/period.util';
import { Budget, BudgetProgress } from '../../core/types/budget.types';
import { DecimalPointDirective } from '../../shared/decimal-point/decimal-point.directive';

interface TransactionListItem {
  key: string;
  isSplit: boolean;
  primary: TransactionWithCategory;
  lines: TransactionWithCategory[];
  children: TransactionWithCategory[];
  totalAmount: number;
}

interface TransactionGroup {
  key: string;
  label: string;
  items: TransactionListItem[];
}

function emptyForm(): TransactionForm {
  return {
    id: null,
    categoryId: '',
    accountId: null,
    type: 'expense',
    name: '',
    description: '',
    amount: null,
    date: new Date(),
    isSplit: false,
    splitGroupId: null,
    splitLines: [],
    calculatorExpression: null,
    isPeriodStart: false,
    items: [],
    nestedCounting: 'parent',
    children: []
  };
}

interface CategoryQuickForm {
  name: string;
  color: string;
  icon: string;
}

const EMPTY_CATEGORY_FORM: CategoryQuickForm = {
  name: '',
  color: '#3b82f6',
  icon: 'tag'
};

@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    DialogModule,
    InputTextModule,
    InputNumberModule,
    InputGroupModule,
    InputGroupAddonModule,
    SelectModule,
    DatePickerModule,
    ToggleSwitchModule,
    IconComponent,
    CategorySelectComponent,
    BudgetProgressComponent,
    PeriodOverrideNoticeComponent,
    CalculatorOperatorsComponent,
    DecimalPointDirective
  ],
  templateUrl: './transactions.page.html',
  styleUrl: './transactions.page.scss'
})
export class TransactionsPage implements OnInit, OnDestroy {
  readonly accountsEnabled = inject(ACCOUNTS_ENABLED);
  private readonly destroy$ = new Subject<void>();
  private readonly searchInput$ = new Subject<string>();

  transactions: TransactionWithCategory[] = [];
  private nestedChildren: TransactionWithCategory[] = [];
  private netById = new Map<string, number>();
  filteredTransactions: TransactionWithCategory[] = [];
  categories: Category[] = [];

  readonly typeOptions: { label: string; value: 'all' | TransactionType }[] = [
    { label: 'Todas', value: 'all' },
    { label: 'Ingresos', value: 'income' },
    { label: 'Gastos', value: 'expense' }
  ];

  filters = {
    type: 'all' as 'all' | TransactionType,
    categoryId: 'all',
    searchText: '',
    minAmount: null as number | null,
    maxAmount: null as number | null
  };

  stats = {
    totalIncome: 0,
    totalExpense: 0,
    balance: 0,
    count: 0
  };

  dialogVisible = false;
  form: TransactionForm = emptyForm();
  /** The bill this transaction is linked to as a payment (expense-only, not for splits) — editable in the dialog. */
  formBillId: string | null = null;
  /** `formBillId` as it was when the dialog opened, to diff against on save and only touch bill links that actually changed. */
  private originalFormBillId: string | null = null;
  private periodStartBeforeSplit = false;

  categoryDialogVisible = false;
  categoryForm: CategoryQuickForm = { ...EMPTY_CATEGORY_FORM };
  readonly categoryIconOptions = CATEGORY_ICON_OPTIONS;

  bills: Bill[] = [];
  dueBills: BillDueStatus[] = [];
  payDialogVisible = false;
  payingBill: BillDueStatus | null = null;
  payAmount: number | null = null;

  activeBudget: Budget | null = null;
  budgetProgress: BudgetProgress | null = null;
  private budgetTransactions: Transaction[] = [];

  accounts: Account[] = [];
  dateRange: { from: Date; to: Date } | null = null;

  selectedIds = new Set<string>();
  bulkRecategorizeDialogVisible = false;
  bulkRecategorizeCategoryId: string | null = null;

  expandedSplitGroups = new Set<string>();

  calculatorOpen = false;
  calculatorInput = '';
  calculatorPreview: number | null = null;
  calculatorError: string | null = null;

  private periodStartDay = 1;
  private periodStartHour = 0;
  private periodOccurrences: PeriodOccurrence[] = [];

  constructor(
    private readonly transactionService: TransactionService,
    private readonly transactionCalculationService: TransactionCalculationService,
    private readonly categoryService: CategoryService,
    private readonly csvService: CsvService,
    private readonly billService: BillService,
    private readonly budgetService: BudgetService,
    private readonly accountService: AccountService,
    private readonly periodSettingsService: PeriodSettingsService,
    private readonly confirmationService: ConfirmationService,
    private readonly messageService: MessageService,
    private readonly route: ActivatedRoute,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.readLinkedFilters();
    this.periodStartDay = this.periodSettingsService.getStartDay();
    this.periodStartHour = this.periodSettingsService.getStartHour();

    combineLatest([this.transactionService.getAllNested(), this.categoryService.getAll()])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([nested, categories]) => {
        this.categories = categories;
        const transactions = nested.filter((txn) => !txn.parentId);
        this.nestedChildren = nested.filter((txn) => txn.parentId).map((txn) => withCategory(txn, categories));
        this.netById = new Map(transactions.map((txn) => [txn.id, netAmount(txn, nested)]));
        this.transactions = transactions
          .map((txn) => withCategory(txn, categories))
          .sort((a, b) => b.date.getTime() - a.date.getTime());
        this.periodOccurrences = this.computePeriodOccurrences(transactions);
        this.applyFilters();
        this.cdr.markForCheck();
      });

    const queryType = this.route.snapshot.queryParamMap.get('type');
    if (queryType === 'income' || queryType === 'expense') {
      this.openCreateDialog(queryType);
    }

    this.billService
      .getAll()
      .pipe(takeUntil(this.destroy$))
      .subscribe((bills) => {
        this.bills = bills;
        this.dueBills = this.billService.dueStatuses(bills, new Date());
        this.cdr.markForCheck();
      });

    this.accountService
      .getAll()
      .pipe(takeUntil(this.destroy$))
      .subscribe((accounts) => {
        this.accounts = accounts;
        this.cdr.markForCheck();
      });

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe((text) => {
        this.filters.searchText = text;
        this.applyFilters();
        this.cdr.markForCheck();
      });

    combineLatest([this.budgetService.getCurrent(), this.transactionService.getAll()])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([budget, transactions]) => {
        this.activeBudget = budget;
        this.budgetTransactions = transactions;
        this.recomputeBudgetProgress();
        this.cdr.markForCheck();
      });
  }

  private recomputeBudgetProgress(): void {
    this.budgetProgress = this.budgetService.currentPeriodProgress(this.activeBudget, this.budgetTransactions);
  }

  /** Every real period touched by these transactions, through today — lengths vary once a marked transaction shifts a boundary. */
  private computePeriodOccurrences(transactions: Transaction[]): PeriodOccurrence[] {
    if (transactions.length === 0) return [];
    const earliest = transactions.reduce((min, txn) => (txn.date.getTime() < min.getTime() ? txn.date : min), transactions[0].date);
    return periodHistory(earliest, new Date(), this.periodStartDay, this.periodStartHour, transactions);
  }

  /** The real period `date` falls into, if any of the loaded transactions' periods cover it. */
  occurrenceFor(date: Date): PeriodOccurrence | undefined {
    return this.periodOccurrences.find((occurrence) => date >= occurrence.start && date <= occurrence.end);
  }

  /** Explains it when today's period was pushed off the configured day/hour by a marked transaction — null otherwise. */
  get currentPeriodOverrideNote(): string | null {
    const occurrence = this.occurrenceFor(new Date());
    return occurrence ? periodOverrideNote(occurrence, this.periodStartDay, this.periodStartHour) : null;
  }

  /** How marking (or not) this exact transaction as a period start would change that period's real length — null when it makes no difference. */
  get periodMarkerPreview(): { withMarker: number; withoutMarker: number } | null {
    if (this.form.type !== 'income' || this.form.isSplit || !this.form.date) return null;

    const reference = this.form.date;
    const others: Transaction[] = this.transactions.filter((txn) => txn.id !== this.form.id);
    const candidate: Transaction = {
      id: this.form.id ?? '__preview__',
      categoryId: this.form.categoryId,
      type: 'income',
      name: this.form.name,
      description: this.form.description,
      amount: this.form.amount ?? 0,
      date: reference,
      isPeriodStart: true,
      createdAt: reference,
      updatedAt: reference
    };

    const withMarker = periodHistory(reference, reference, this.periodStartDay, this.periodStartHour, [...others, candidate])[0]?.days ?? 0;
    const withoutMarker = periodHistory(reference, reference, this.periodStartDay, this.periodStartHour, others)[0]?.days ?? 0;

    return withMarker !== withoutMarker ? { withMarker, withoutMarker } : null;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onSearchInput(value: string): void {
    this.searchInput$.next(value);
  }

  applyFilters(): void {
    let filtered = [...this.transactions];

    if (this.dateRange) {
      const { from, to } = this.dateRange;
      filtered = filtered.filter((txn) => txn.date >= from && txn.date <= to);
    }

    if (this.filters.type !== 'all') {
      filtered = filtered.filter((txn) => txn.type === this.filters.type);
    }

    if (this.filters.categoryId !== 'all') {
      filtered = filtered.filter((txn) => txn.categoryId === this.filters.categoryId);
    }

    if (this.filters.searchText) {
      const search = this.filters.searchText.toLowerCase();
      filtered = filtered.filter(
        (txn) =>
          txn.name.toLowerCase().includes(search) ||
          txn.description.toLowerCase().includes(search) ||
          txn.categoryName.toLowerCase().includes(search)
      );
    }

    if (this.filters.minAmount !== null) {
      filtered = filtered.filter((txn) => this.netOf(txn) >= this.filters.minAmount!);
    }

    if (this.filters.maxAmount !== null) {
      filtered = filtered.filter((txn) => this.netOf(txn) <= this.filters.maxAmount!);
    }

    this.filteredTransactions = filtered;
    this.calculateStats();

    const visibleIds = new Set(this.filteredTransactions.map((txn) => txn.id));
    for (const id of this.selectedIds) {
      if (!visibleIds.has(id)) this.selectedIds.delete(id);
    }
  }

  private calculateStats(): void {
    const counted = this.filteredTransactions.filter((txn) => !txn.excluded);
    this.stats.totalIncome = counted
      .filter((txn) => txn.type === 'income')
      .reduce((sum, txn) => sum + this.netOf(txn), 0);
    this.stats.totalExpense = counted
      .filter((txn) => txn.type === 'expense')
      .reduce((sum, txn) => sum + this.netOf(txn), 0);
    this.stats.balance = this.stats.totalIncome - this.stats.totalExpense;
    this.stats.count = this.filteredTransactions.length;
  }

  clearDateRange(): void {
    this.dateRange = null;
    this.applyFilters();
  }

  /** Filters handed over by a tap on the home screen. */
  private readLinkedFilters(): void {
    const params = this.route.snapshot.queryParamMap;
    this.filters.categoryId = params.get('category') ?? this.filters.categoryId;
    this.filters.searchText = params.get('q') ?? this.filters.searchText;
    const from = params.get('from');
    const to = params.get('to');
    if (from && to) this.dateRange = { from: new Date(from), to: new Date(to) };
  }

  async toggleExcluded(txn: Transaction): Promise<void> {
    await lastValueFrom(this.transactionService.update(txn.id, { excluded: !txn.excluded }));
  }

  hasReference(description: string): boolean {
    return isStatementReference(description);
  }

  clearFilters(): void {
    this.dateRange = null;
    this.filters = { type: 'all', categoryId: 'all', searchText: '', minAmount: null, maxAmount: null };
    this.applyFilters();
  }

  /** Collapses sibling split-transaction lines into one composite item; full line data is read from `this.transactions` (unfiltered) so a partial filter match still shows every line. */
  get groupedTransactions(): TransactionGroup[] {
    const groups = new Map<string, TransactionGroup>();
    const seenSplitGroups = new Set<string>();

    for (const txn of this.filteredTransactions) {
      if (txn.splitGroupId && seenSplitGroups.has(txn.splitGroupId)) continue;

      const occurrence = this.occurrenceFor(txn.date);
      const key = occurrence ? String(occurrence.start.getTime()) : `${txn.date.getFullYear()}-${txn.date.getMonth()}`;
      let group = groups.get(key);
      if (!group) {
        group = { key, label: occurrence ? this.periodGroupLabel(occurrence) : this.monthYearLabel(txn.date), items: [] };
        groups.set(key, group);
      }

      if (txn.splitGroupId) {
        seenSplitGroups.add(txn.splitGroupId);
        const lines = this.transactions.filter((t) => t.splitGroupId === txn.splitGroupId);
        group.items.push({
          key: txn.splitGroupId,
          isSplit: true,
          primary: txn,
          lines,
          children: [],
          totalAmount: lines.reduce((sum, line) => sum + line.amount, 0)
        });
      } else {
        group.items.push({
          key: txn.id,
          isSplit: false,
          primary: txn,
          lines: [txn],
          children: this.nestedChildren.filter((child) => child.parentId === txn.id),
          totalAmount: this.netOf(txn)
        });
      }
    }

    return Array.from(groups.values());
  }

  private netOf(txn: Transaction): number {
    return this.netById.get(txn.id) ?? txn.amount;
  }

  isExpanded(key: string): boolean {
    return this.expandedSplitGroups.has(key);
  }

  toggleExpand(key: string): void {
    if (this.expandedSplitGroups.has(key)) this.expandedSplitGroups.delete(key);
    else this.expandedSplitGroups.add(key);
  }

  isGroupSelected(item: TransactionListItem): boolean {
    return item.lines.every((line) => this.selectedIds.has(line.id));
  }

  toggleSelectGroup(item: TransactionListItem): void {
    if (this.isGroupSelected(item)) {
      for (const line of item.lines) this.selectedIds.delete(line.id);
    } else {
      for (const line of item.lines) this.selectedIds.add(line.id);
    }
  }

  private monthYearLabel(date: Date): string {
    return formatMonthLabel(date);
  }

  /** Plain "Month Year" when both the period's real start and end are still the untouched calendar-month boundaries; the actual date range + day count once a marker has shifted either one (a later marker pulls the end into the next month). */
  private periodGroupLabel(occurrence: PeriodOccurrence): string {
    const nextStart = new Date(occurrence.end.getTime() + 1);
    const startsOnMonthBoundary = occurrence.start.getDate() === 1 && occurrence.start.getHours() === 0 && occurrence.start.getMinutes() === 0;
    const endsOnMonthBoundary = nextStart.getDate() === 1 && nextStart.getHours() === 0 && nextStart.getMinutes() === 0;
    const isPlainCalendarMonth = startsOnMonthBoundary && endsOnMonthBoundary;
    if (isPlainCalendarMonth) return formatMonthLabel(occurrence.start);
    return `${this.formatDate(occurrence.start)} – ${this.formatDate(occurrence.end)} · ${occurrence.days} días`;
  }

  exportToCsv(): void {
    this.csvService.exportToCsv(
      this.filteredTransactions.filter((txn) => !txn.excluded), this.categories, this.bills);
  }

  async onCsvFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    let plan: CsvImportPlan;
    try {
      plan = await this.csvService.prepareImport(file, this.categories, this.bills, this.transactions);
    } catch (error) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error al leer el CSV',
        detail: error instanceof Error ? error.message : 'Formato inválido'
      });
      return;
    }

    if (plan.rows.length === 0) {
      if (plan.createdBillsCount > 0 || plan.createdCategoriesCount > 0) {
        await this.finishCsvImport([], plan);
        return;
      }

      this.messageService.add({
        severity: 'warn',
        summary: 'Nada para importar',
        detail:
          plan.skippedUnknownCategory > 0
            ? `${plan.skippedUnknownCategory} filas omitidas por categoría desconocida`
            : 'El archivo no tiene filas válidas'
      });
      return;
    }

    const duplicates = plan.rows.filter((row) => row.isDuplicate);
    const unique = plan.rows.filter((row) => !row.isDuplicate);

    if (duplicates.length === 0) {
      await this.finishCsvImport(unique, plan);
      return;
    }

    this.confirmationService.confirm({
      header: 'Se encontraron duplicados',
      message: `${duplicates.length} de ${plan.rows.length} filas parecen ya existir (misma fecha, nombre y monto). ¿Importar solo las ${unique.length} filas nuevas, o importar todo igual?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Solo nuevas',
      rejectLabel: 'Importar todo',
      accept: async () => {
        await this.finishCsvImport(unique, plan);
      },
      reject: async () => {
        await this.finishCsvImport(plan.rows, plan);
      }
    });
  }

  private async finishCsvImport(rows: ParsedCsvRow[], plan: CsvImportPlan): Promise<void> {
    await this.csvService.createTransactions(rows);

    const detailParts: string[] = [];
    if (rows.length > 0) {
      detailParts.push(`${rows.length} transacciones importadas`);
    }
    if (plan.createdCategoriesCount > 0) {
      detailParts.push(`${plan.createdCategoriesCount} categorías nuevas creadas`);
    }
    if (plan.createdBillsCount > 0) {
      detailParts.push(`${plan.createdBillsCount} servicios nuevos creados`);
    }
    if (plan.skippedUnknownCategory > 0) {
      detailParts.push(`${plan.skippedUnknownCategory} transacciones omitidas por categoría desconocida`);
    }
    if (plan.skippedBillsUnknownCategory > 0) {
      detailParts.push(`${plan.skippedBillsUnknownCategory} servicios omitidos por categoría desconocida`);
    }

    this.messageService.add({
      severity: 'success',
      summary: 'Importación completada',
      detail: detailParts.join(', ')
    });
  }

  openCreateDialog(type: TransactionType = 'expense'): void {
    this.form = { ...emptyForm(), type };
    this.formBillId = null;
    this.originalFormBillId = null;
    this.resetCalculator();
    this.dialogVisible = true;
  }

  openEditDialog(txn: Transaction): void {
    this.form = {
      id: txn.id,
      categoryId: txn.categoryId,
      accountId: txn.accountId ?? null,
      type: txn.type,
      name: txn.name,
      description: txn.description,
      amount: txn.amount,
      date: txn.date,
      isSplit: false,
      splitGroupId: null,
      splitLines: [],
      calculatorExpression: null,
      isPeriodStart: txn.isPeriodStart ?? false,
      items: toLineItemInputs(txn.items),
      nestedCounting: txn.nestedCounting ?? 'parent',
      children: this.nestedChildren
        .filter((child) => child.parentId === txn.id)
        .map((child) => ({
          id: child.id,
          categoryId: child.categoryId,
          name: child.name,
          description: child.description,
          amount: child.amount,
          effect: child.parentEffect ?? 'add',
          date: child.date
        }))
    };
    this.formBillId = this.billService.findLinkedBillId(txn.id) ?? null;
    this.originalFormBillId = this.formBillId;
    this.resetCalculator();
    this.dialogVisible = true;
  }

  /** Active, non-finished bills a non-split expense transaction can be linked to as a payment. */
  billsForType(type: TransactionType): Bill[] {
    if (type !== 'expense') return [];
    const now = new Date();
    return this.bills.filter((bill) => bill.active && !this.billService.isFinished(bill, now));
  }

  /** Dispatches to the split or single edit flow depending on what the clicked list item represents. */
  editItem(item: TransactionListItem): void {
    if (!item.isSplit) {
      this.openEditDialog(item.primary);
      return;
    }

    this.form = {
      ...emptyForm(),
      id: null,
      splitGroupId: item.key,
      accountId: item.primary.accountId ?? null,
      type: item.primary.type,
      name: item.primary.name,
      description: item.primary.description,
      date: item.primary.date,
      isSplit: true,
      children: [],
      splitLines: item.lines.map((line) => ({ categoryId: line.categoryId, amount: line.amount }))
    };
    this.formBillId = null;
    this.originalFormBillId = null;
    this.resetCalculator();
    this.dialogVisible = true;
  }

  deleteItem(item: TransactionListItem): void {
    if (!item.isSplit) {
      this.deleteTransaction(item.primary);
      return;
    }

    const ids = item.lines.map((line) => line.id);
    this.confirmationService.confirm({
      header: `¿Eliminar transacción dividida (${ids.length} líneas)?`,
      message: 'Esta acción no se puede deshacer.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sí',
      rejectLabel: 'No',
      accept: async () => {
        await lastValueFrom(this.transactionService.deleteMany(ids));
        this.messageService.add({ severity: 'success', summary: 'Transacción eliminada' });
      }
    });
  }

  onTypeChange(type: TransactionType): void {
    this.form.type = type;
    this.form.categoryId = '';
    this.form.splitLines = this.form.splitLines.map((line) => ({ ...line, categoryId: '' }));
    if (type !== 'income') this.form.isPeriodStart = false;
    this.form.children = this.form.children.map((child) => ({ ...child, categoryId: '' }));
  }

  onSplitToggle(): void {
    if (this.form.isSplit) {
      this.periodStartBeforeSplit = this.form.isPeriodStart;
      this.form.isPeriodStart = false;
      if (this.form.splitLines.length < 2) {
        this.form.splitLines = seedSplitLines(this.form.categoryId || '', this.form.amount);
      }
    } else {
      this.form.amount = this.splitTotal || this.form.amount;
      this.form.isPeriodStart = this.periodStartBeforeSplit;
    }
  }

  addSplitLine(): void {
    this.form.splitLines.push({ categoryId: '', amount: null });
  }

  removeSplitLine(index: number): void {
    this.form.splitLines = withoutSplitLine(this.form.splitLines, index);
  }

  readonly nestedEffectOptions: { label: string; value: NestedEffect }[] = [
    { label: 'Sumar al total', value: 'add' },
    { label: 'Restar del total', value: 'subtract' }
  ];

  readonly nestedCountingOptions: { label: string; value: NestedCounting }[] = [
    { label: 'Solo el total del padre cuenta', value: 'parent' },
    { label: 'Cada sub-transacción cuenta por separado', value: 'separate' }
  ];

  itemNames(holder: { items?: LineItem[] }): string {
    return lineItemNames(holder);
  }

  addItem(): void {
    this.form.items.push(emptyLineItemInput());
  }

  removeItem(index: number): void {
    this.form.items = this.form.items.filter((_, i) => i !== index);
    this.syncAmountToItems();
  }

  syncAmountToItems(): void {
    const total = this.formItemsTotal;
    if (total <= 0) return;
    this.form.amount = Math.round(total * 100) / 100;
    this.form.calculatorExpression = null;
  }

  get formItemsTotal(): number {
    return lineItemsTotal(this.form.items);
  }

  addChild(): void {
    const child: NestedChildInput = {
      id: null,
      categoryId: '',
      name: '',
      description: '',
      amount: null,
      effect: 'add',
      date: this.form.date
    };
    this.form.children.push(child);
  }

  removeChild(index: number): void {
    this.form.children = this.form.children.filter((_, i) => i !== index);
  }

  get formNetTotal(): number {
    return this.form.children.reduce(
      (sum, child) => sum + (child.effect === 'subtract' ? -(child.amount ?? 0) : (child.amount ?? 0)),
      this.form.amount ?? 0
    );
  }

  get splitTotal(): number {
    return splitLinesTotal(this.form.splitLines);
  }

  private resetCalculator(): void {
    this.calculatorOpen = false;
    this.calculatorInput = '';
    this.calculatorPreview = null;
    this.calculatorError = null;
  }

  toggleCalculator(): void {
    this.calculatorOpen = !this.calculatorOpen;
    if (this.calculatorOpen) {
      this.calculatorInput = this.form.amount !== null ? String(this.form.amount) : '';
      this.onCalculatorInputChange();
    }
  }

  onCalculatorInputChange(): void {
    const { preview, error } = evaluateCalculatorInput(this.calculatorInput);
    this.calculatorPreview = preview;
    this.calculatorError = error;
  }

  applyCalculator(): void {
    if (this.calculatorPreview === null) return;
    this.form.amount = Math.round(this.calculatorPreview * 100) / 100;
    this.form.calculatorExpression = this.calculatorInput.trim();
    this.calculatorOpen = false;
  }

  onAmountManuallyChanged(): void {
    this.form.calculatorExpression = null;
  }

  categoriesForType(type: TransactionType): Category[] {
    return this.categories.filter((cat) => cat.type === type);
  }

  openCreateCategoryDialog(): void {
    this.categoryForm = { ...EMPTY_CATEGORY_FORM };
    this.categoryDialogVisible = true;
  }

  async saveQuickCategory(): Promise<void> {
    if (!this.categoryForm.name.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Falta el nombre', detail: 'Ingresá un nombre para la categoría' });
      return;
    }

    const type: CategoryType = this.form.type;
    const created = await lastValueFrom(
      this.categoryService.create({
        name: this.categoryForm.name.trim(),
        type,
        color: this.categoryForm.color,
        icon: this.categoryForm.icon
      })
    );

    this.form.categoryId = created.id;
    this.categoryDialogVisible = false;
    this.messageService.add({ severity: 'success', summary: 'Categoría creada' });
  }

  get categoryFilterOptions(): { label: string; value: string }[] {
    return [{ label: 'Todas las categorías', value: 'all' }, ...this.categories.map((cat) => ({ label: cat.name, value: cat.id }))];
  }

  async saveTransaction(): Promise<void> {
    const outcome = await this.transactionService.saveFromForm(this.form, this.periodSettingsService.getStartDay());

    if (outcome.status === 'invalid') {
      this.messageService.add({ severity: 'warn', summary: 'Datos incompletos', detail: outcome.detail });
      return;
    }

    if (!this.form.isSplit) {
      await this.syncBillLink(outcome.transactionId);
    }

    this.messageService.add({ severity: 'success', summary: outcome.summary });
    this.dialogVisible = false;
  }

  /** Applies any change to which bill (if any) this transaction is linked to as a payment,
   * touching only what actually changed since the dialog opened. */
  private async syncBillLink(transactionId: string): Promise<void> {
    if (this.originalFormBillId === this.formBillId) return;

    if (this.originalFormBillId) {
      await lastValueFrom(this.billService.unrecordPayment(this.originalFormBillId, transactionId));
    }
    if (this.formBillId) {
      await lastValueFrom(this.billService.recordPayment(this.formBillId, this.form.amount ?? 0, transactionId, this.form.date));
    }
  }

  deleteTransaction(txn: Transaction): void {
    this.confirmationService.confirm({
      header: '¿Eliminar transacción?',
      message: 'Esta acción no se puede deshacer.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sí',
      rejectLabel: 'No',
      accept: async () => {
        await lastValueFrom(this.transactionService.delete(txn.id));
        await lastValueFrom(this.transactionCalculationService.deleteForTransaction(txn.id));
        this.messageService.add({ severity: 'success', summary: 'Transacción eliminada' });
      }
    });
  }

  isSelected(id: string): boolean {
    return this.selectedIds.has(id);
  }

  toggleSelect(id: string): void {
    if (this.selectedIds.has(id)) this.selectedIds.delete(id);
    else this.selectedIds.add(id);
  }

  get allVisibleSelected(): boolean {
    return this.filteredTransactions.length > 0 && this.filteredTransactions.every((txn) => this.selectedIds.has(txn.id));
  }

  toggleSelectAllVisible(): void {
    if (this.allVisibleSelected) {
      for (const txn of this.filteredTransactions) this.selectedIds.delete(txn.id);
    } else {
      for (const txn of this.filteredTransactions) this.selectedIds.add(txn.id);
    }
  }

  clearSelection(): void {
    this.selectedIds.clear();
  }

  /** The type shared by every selected transaction, or null when the selection mixes income and expense. */
  get selectedCommonType(): TransactionType | null {
    const selected = this.filteredTransactions.filter((txn) => this.selectedIds.has(txn.id));
    if (selected.length === 0) return null;
    const first = selected[0].type;
    return selected.every((txn) => txn.type === first) ? first : null;
  }

  bulkDeleteSelected(): void {
    const count = this.selectedIds.size;
    this.confirmationService.confirm({
      header: `¿Eliminar ${count} ${count === 1 ? 'transacción' : 'transacciones'}?`,
      message: 'Esta acción no se puede deshacer.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sí',
      rejectLabel: 'No',
      accept: async () => {
        await lastValueFrom(this.transactionService.deleteMany([...this.selectedIds]));
        this.messageService.add({ severity: 'success', summary: 'Transacciones eliminadas' });
        this.clearSelection();
      }
    });
  }

  openBulkRecategorizeDialog(): void {
    this.bulkRecategorizeCategoryId = null;
    this.bulkRecategorizeDialogVisible = true;
  }

  async saveBulkRecategorize(): Promise<void> {
    if (!this.bulkRecategorizeCategoryId) {
      this.messageService.add({ severity: 'warn', summary: 'Elegí una categoría' });
      return;
    }

    await lastValueFrom(this.transactionService.updateCategoryMany([...this.selectedIds], this.bulkRecategorizeCategoryId));
    this.messageService.add({ severity: 'success', summary: 'Transacciones recategorizadas' });
    this.bulkRecategorizeDialogVisible = false;
    this.clearSelection();
  }

  formatDate(date: Date): string {
    return formatDateDisplay(date);
  }

  openPayBillDialog(status: BillDueStatus): void {
    this.payingBill = status;
    this.payAmount = status.bill.approxAmount;
    this.payDialogVisible = true;
  }

  async confirmBillPayment(): Promise<void> {
    if (!this.payingBill || this.payAmount === null || this.payAmount <= 0) {
      this.messageService.add({ severity: 'warn', summary: 'Ingresá un monto válido' });
      return;
    }

    await this.billService.payBill(this.payingBill.bill, this.payAmount, new Date());

    this.messageService.add({ severity: 'success', summary: 'Pago registrado', detail: 'Se creó la transacción correspondiente' });
    this.payDialogVisible = false;
    this.payingBill = null;
  }
}
