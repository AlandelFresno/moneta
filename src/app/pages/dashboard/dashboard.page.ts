import { Component, OnInit, OnDestroy, AfterViewInit, ViewChild, ElementRef, ChangeDetectorRef, effect, inject } from '@angular/core';
import { ACCOUNTS_ENABLED } from '../../core/utils/features';
import { ActivatedRoute } from '@angular/router';
import { MerchantTotal, topMerchants } from '../../core/utils/merchant.util';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, takeUntil, combineLatest } from 'rxjs';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import Chart from 'chart.js/auto';

import { TransactionService } from '../../services/transaction.service';
import { CategoryService } from '../../services/category.service';
import { BillService } from '../../services/bill.service';
import { BudgetService } from '../../services/budget.service';
import { AccountService } from '../../services/account.service';
import { BudgetProgressComponent } from '../../shared/budget-progress/budget-progress.component';
import { PeriodOverrideNoticeComponent } from '../../shared/period-override-notice/period-override-notice.component';
import { Budget, BudgetProgress } from '../../core/types/budget.types';
import { Account } from '../../core/types/account.types';
import {
  DashboardService,
  CategoryBreakdownEntry,
  DateRange,
  HeatmapDay,
  PeriodStats,
  PeriodComparison,
  RangePreset
} from '../../services/dashboard.service';
import { ReportExportService } from '../../services/report-export.service';
import { PeriodSettingsService } from '../../services/period-settings.service';
import { ThemeService } from '../../services/theme.service';
import { Transaction } from '../../core/types/transaction.types';
import { Category } from '../../core/types/category.types';
import { Bill } from '../../core/types/bill.types';
import { TransactionWithCategory, withCategory } from '../../core/utils/transaction-display.util';
import { formatDate as formatDateDisplay } from '../../core/utils/date-display.util';
import { periodHistory, periodOverrideNote, PeriodOccurrence } from '../../core/utils/period.util';
import {
  renderTrendChart as buildTrendChart,
  renderNetWorthChart as buildNetWorthChart,
  renderCategoryBreakdownChart as buildCategoryBreakdownChart,
  renderCategoryTrendChart as buildCategoryTrendChart,
  renderWeekdayChart as buildWeekdayChart
} from '../../core/utils/dashboard-charts.util';
import { palette } from '../../theme.tokens';

export interface UpcomingBillDisplay {
  billId: string;
  name: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  amount: number;
  dueDate: Date;
  isOverdue: boolean;
}

const EMPTY_STATS: PeriodStats = {
  income: 0,
  expense: 0,
  balance: 0,
  transactionCount: 0,
  avgTransaction: 0,
  savingsRate: null,
  biggestExpense: null,
  biggestIncome: null
};

const EMPTY_COMPARISON: PeriodComparison = {
  incomeChangePct: null,
  expenseChangePct: null,
  balanceChangePct: null
};

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, SelectModule, DatePickerModule, ToggleSwitchModule, BudgetProgressComponent, PeriodOverrideNoticeComponent],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss'
})
export class DashboardPage implements OnInit, AfterViewInit, OnDestroy {
  readonly accountsEnabled = inject(ACCOUNTS_ENABLED);
  readonly view: 'summary' | 'analysis' = inject(ActivatedRoute, { optional: true })?.snapshot.data['view'] ?? 'summary';
  merchants: MerchantTotal[] = [];
  private readonly destroy$ = new Subject<void>();

  @ViewChild('trendCanvas') trendCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('netWorthCanvas') netWorthCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('expenseBreakdownCanvas') expenseBreakdownCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('incomeBreakdownCanvas') incomeBreakdownCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('categoryTrendCanvas') categoryTrendCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('weekdayCanvas') weekdayCanvasRef!: ElementRef<HTMLCanvasElement>;

  private trendChart: Chart | null = null;
  private netWorthChart: Chart | null = null;
  private expenseBreakdownChart: Chart | null = null;
  private incomeBreakdownChart: Chart | null = null;
  private categoryTrendChart: Chart | null = null;
  private weekdayChart: Chart | null = null;
  private viewReady = false;

  private allTransactions: Transaction[] = [];
  private scopedTransactions: Transaction[] = [];
  categories: Category[] = [];
  private allBills: Bill[] = [];

  accounts: Account[] = [];
  selectedAccountId: string | null = null;

  readonly presetOptions: { label: string; value: RangePreset | 'periodHistory' }[] = [
    { label: 'Este mes', value: 'thisMonth' },
    { label: 'Últimos 3 meses', value: 'last3' },
    { label: 'Últimos 6 meses', value: 'last6' },
    { label: 'Últimos 12 meses', value: 'last12' },
    { label: 'Este año', value: 'thisYear' },
    { label: 'Todo', value: 'allTime' },
    { label: 'Rango personalizado', value: 'custom' },
    { label: 'Período específico', value: 'periodHistory' }
  ];

  rangePreset: RangePreset | 'periodHistory' = 'thisMonth';
  customRangeDates: Date[] | null = null;
  currentRange: DateRange | null = null;
  currentRangeDays: number | null = null;

  periodHistoryOptions: { label: string; value: number }[] = [];
  selectedPeriodKey: number | null = null;
  private periodOccurrences: PeriodOccurrence[] = [];

  compareEnabled = false;
  compareOffset: number | 'custom' = 1;
  compareRangeDates: Date[] | null = null;
  compareRange: DateRange | null = null;
  compareStats: PeriodStats = EMPTY_STATS;

  stats: PeriodStats = EMPTY_STATS;
  comparison: PeriodComparison = EMPTY_COMPARISON;

  expenseBreakdown: CategoryBreakdownEntry[] = [];
  incomeBreakdown: CategoryBreakdownEntry[] = [];
  hasExpenseBreakdown = false;
  hasIncomeBreakdown = false;

  topIncomes: TransactionWithCategory[] = [];
  topExpenses: TransactionWithCategory[] = [];
  upcomingBills: UpcomingBillDisplay[] = [];
  hasCategoryTrend = false;

  breakdownChartHeight(count: number): number {
    return Math.max(256, count * 30 + 50);
  }

  activeBudget: Budget | null = null;
  budgetProgress: BudgetProgress | null = null;
  private budgetTransactions: Transaction[] = [];

  heatmapWeeks: HeatmapDay[][] = [];
  heatmapMonthLabels: { label: string; weekIndex: number }[] = [];
  heatmapMax = 0;
  readonly heatmapWeekdayLabels = ['Lun', '', 'Mié', '', 'Vie', '', 'Dom'];

  constructor(
    private readonly transactionService: TransactionService,
    private readonly categoryService: CategoryService,
    private readonly billService: BillService,
    private readonly budgetService: BudgetService,
    private readonly accountService: AccountService,
    private readonly dashboardService: DashboardService,
    private readonly reportExportService: ReportExportService,
    private readonly periodSettingsService: PeriodSettingsService,
    private readonly themeService: ThemeService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef
  ) {
    effect(() => {
      this.themeService.theme();
      if (this.viewReady) {
        this.renderCharts();
      }
    });
  }

  ngOnInit(): void {
    combineLatest([
      this.transactionService.getAll(),
      this.categoryService.getAll(),
      this.billService.getAll(),
      this.accountService.getAll()
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([transactions, categories, bills, accounts]) => {
        this.allTransactions = transactions;
        this.categories = categories;
        this.allBills = bills;
        this.accounts = [...accounts].sort((a, b) => a.name.localeCompare(b.name));
        this.computePeriodOccurrences();
        this.recompute();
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

  onPeriodHistorySelectionChange(): void {
    this.recompute();
  }

  /** Every real period touched by the loaded transactions, through today — used for both the "specific period" picker and the current period's real day count. */
  private computePeriodOccurrences(): void {
    if (this.allTransactions.length === 0) {
      this.periodOccurrences = [];
      this.periodHistoryOptions = [];
      return;
    }

    const earliest = this.allTransactions.reduce(
      (min, txn) => (txn.date.getTime() < min.getTime() ? txn.date : min),
      this.allTransactions[0].date
    );
    this.periodOccurrences = periodHistory(
      earliest,
      new Date(),
      this.periodSettingsService.getStartDay(),
      this.periodSettingsService.getStartHour(),
      this.allTransactions
    ).reverse();

    this.periodHistoryOptions = this.periodOccurrences.map((occurrence) => ({
      label: `${this.formatDate(occurrence.start)} – ${this.formatDate(occurrence.end)} (${occurrence.days} días)`,
      value: occurrence.start.getTime()
    }));

    if (this.selectedPeriodKey === null || !this.periodOccurrences.some((o) => o.start.getTime() === this.selectedPeriodKey)) {
      this.selectedPeriodKey = this.periodOccurrences[0]?.start.getTime() ?? null;
    }
  }

  private selectedPeriodOccurrence(): PeriodOccurrence | undefined {
    return this.periodOccurrences.find((occurrence) => occurrence.start.getTime() === this.selectedPeriodKey) ?? this.periodOccurrences[0];
  }

  /** Explains it when today's period was pushed off the configured day/hour by a marked transaction — null otherwise.
   * `periodOccurrences[0]` is the most recent one (the array is reversed, newest first), i.e. today's. */
  get currentPeriodOverrideNote(): string | null {
    const occurrence = this.periodOccurrences[0];
    if (!occurrence) return null;
    return periodOverrideNote(occurrence, this.periodSettingsService.getStartDay(), this.periodSettingsService.getStartHour());
  }

  private periodDaysAt(reference: Date): number {
    return (
      periodHistory(
        reference,
        reference,
        this.periodSettingsService.getStartDay(),
        this.periodSettingsService.getStartHour(),
        this.allTransactions
      )[0]?.days ?? 0
    );
  }

  private recomputeBudgetProgress(): void {
    this.budgetProgress = this.budgetService.currentPeriodProgress(this.activeBudget, this.budgetTransactions);
  }

  /** Exact matching for boundaries that may carry real hour precision from a marker transaction; whole-day matching for calendar-picker ranges. */
  private matchRange(transactions: Transaction[], range: DateRange, precise: boolean): Transaction[] {
    return precise
      ? this.dashboardService.transactionsInPeriod(transactions, range)
      : this.dashboardService.transactionsInRange(transactions, range);
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.renderCharts();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.trendChart?.destroy();
    this.netWorthChart?.destroy();
    this.expenseBreakdownChart?.destroy();
    this.incomeBreakdownChart?.destroy();
    this.categoryTrendChart?.destroy();
    this.weekdayChart?.destroy();
  }

  onPresetChange(): void {
    if (this.rangePreset !== 'custom') {
      this.recompute();
      return;
    }
    if (this.customRangeDates?.length === 2 && this.customRangeDates[1]) {
      this.recompute();
    }
  }

  onCustomRangeChange(): void {
    if (this.customRangeDates?.length === 2 && this.customRangeDates[1]) {
      this.recompute();
    }
  }

  onCompareToggle(): void {
    this.recompute();
  }

  onAccountFilterChange(): void {
    this.recompute();
  }

  onCompareOffsetChange(): void {
    if (this.compareOffset !== 'custom') {
      this.recompute();
      return;
    }
    if (this.compareRangeDates?.length === 2 && this.compareRangeDates[1]) {
      this.recompute();
    }
  }

  onCompareRangeChange(): void {
    if (this.compareRangeDates?.length === 2 && this.compareRangeDates[1]) {
      this.recompute();
    }
  }

  formatPct(pct: number | null): string {
    if (pct === null) return '—';
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct.toFixed(1)}%`;
  }

  deltaClass(pct: number | null, invert: boolean): string {
    if (pct === null || pct === 0) return 'text-text-secondary';
    const positive = invert ? pct < 0 : pct > 0;
    return positive ? 'text-income' : 'text-expense';
  }

  formatDate(date: Date): string {
    return formatDateDisplay(date);
  }

  formatRange(range: DateRange | null): string {
    if (!range) return '—';
    return `${this.formatDate(range.start)} – ${this.formatDate(range.end)}`;
  }

  compareLabel(): string {
    return this.compareEnabled ? `vs. ${this.formatRange(this.compareRange)}` : 'vs. período anterior';
  }

  compareOffsetOptions(): { label: string; value: number | 'custom' }[] {
    const offsetLabels: Record<number, string> = { 1: 'Período anterior', 2: '2 períodos atrás', 3: '3 períodos atrás', 4: '4 períodos atrás' };
    const options = [1, 2, 3, 4].map((offset) => ({
      label: this.currentRange
        ? `${offsetLabels[offset]} (${this.formatRange(this.dashboardService.previousRange(this.currentRange, offset))})`
        : offsetLabels[offset],
      value: offset as number | 'custom'
    }));
    options.push({ label: 'Personalizado', value: 'custom' });
    return options;
  }

  newTransaction(type: 'income' | 'expense'): void {
    void this.router.navigate(['/transactions'], { queryParams: { type } });
  }

  openCategory(categoryId: string): void {
    this.openMovements({ category: categoryId });
  }

  openMerchant(name: string): void {
    this.openMovements({ q: name });
  }

  private openMovements(filter: Record<string, string>): void {
    if (!this.currentRange) return;
    const { start, end } = this.currentRange;
    void this.router.navigate(['/transactions'], { queryParams: { ...filter, from: start.toISOString(), to: end.toISOString() } });
  }

  private recompute(): void {
    const reference = new Date();
    const custom =
      this.customRangeDates?.length === 2 && this.customRangeDates[1]
        ? { start: this.customRangeDates[0], end: this.customRangeDates[1] }
        : null;

    if (this.rangePreset === 'custom' && !custom) {
      return;
    }

    if (this.rangePreset === 'periodHistory') {
      const occurrence = this.selectedPeriodOccurrence();
      if (!occurrence) return;
      this.currentRange = { start: occurrence.start, end: occurrence.end };
      this.currentRangeDays = occurrence.days;
    } else {
      this.currentRange = this.dashboardService.rangeForPreset(
        this.rangePreset,
        reference,
        this.allTransactions,
        custom,
        this.periodSettingsService.getStartDay(),
        this.periodSettingsService.getStartHour()
      );
      this.currentRangeDays = this.rangePreset === 'thisMonth' ? this.periodDaysAt(reference) : null;
    }

    this.scopedTransactions = this.selectedAccountId
      ? this.allTransactions.filter((t) => t.accountId === this.selectedAccountId)
      : this.allTransactions;
    const isThisMonth = this.rangePreset === 'thisMonth' || this.rangePreset === 'periodHistory';
    const inRange = this.matchRange(this.scopedTransactions, this.currentRange, isThisMonth);

    this.stats = this.dashboardService.periodStats(inRange);

    let compareIsCustom = false;
    if (this.compareEnabled) {
      if (this.compareOffset === 'custom') {
        compareIsCustom = true;
        const compareCustom =
          this.compareRangeDates?.length === 2 && this.compareRangeDates[1]
            ? { start: this.compareRangeDates[0], end: this.compareRangeDates[1] }
            : null;
        if (compareCustom) {
          this.compareRange = compareCustom;
        }
      } else {
        this.compareRange = this.dashboardService.previousRange(this.currentRange, this.compareOffset);
      }
    } else {
      this.compareRange = this.dashboardService.previousRange(this.currentRange);
    }

    const inCompareRange = this.compareRange
      ? this.matchRange(this.scopedTransactions, this.compareRange, isThisMonth && !compareIsCustom)
      : [];
    this.compareStats = this.dashboardService.periodStats(inCompareRange);
    this.comparison = this.dashboardService.comparePeriods(this.stats, this.compareStats);

    this.expenseBreakdown = this.dashboardService.categoryBreakdown(inRange, this.categories, 'expense');
    this.incomeBreakdown = this.dashboardService.categoryBreakdown(inRange, this.categories, 'income');
    this.hasExpenseBreakdown = this.expenseBreakdown.length > 0;
    this.hasIncomeBreakdown = this.incomeBreakdown.length > 0;

    this.topIncomes = this.dashboardService
      .topTransactionsByAmount(inRange.filter((txn) => txn.type === 'income'), 10)
      .map((txn) => withCategory(txn, this.categories));
    this.topExpenses = this.dashboardService
      .topTransactionsByAmount(inRange.filter((txn) => txn.type === 'expense'), 10)
      .map((txn) => withCategory(txn, this.categories));

    this.hasCategoryTrend = this.dashboardService.categoryBreakdown(inRange, this.categories, 'expense').length > 0;

    this.upcomingBills = this.billService.upcomingBills(this.allBills, reference, 14).map((status) => {
      const category = this.categories.find((cat) => cat.id === status.bill.categoryId);
      return {
        billId: status.bill.id,
        name: status.bill.name,
        categoryName: category?.name ?? 'Sin categoría',
        categoryColor: category?.color ?? '#6b7280',
        categoryIcon: category?.icon ?? 'tag',
        amount: status.bill.approxAmount,
        dueDate: status.periodDueDate,
        isOverdue: status.isOverdue
      };
    });

    this.merchants = topMerchants(inRange, 8);
    this.buildHeatmap();

    this.cdr.detectChanges();
    this.renderCharts();
  }

  private buildHeatmap(): void {
    const days = this.dashboardService.dailyHeatmap(this.scopedTransactions, new Date());
    this.heatmapMax = Math.max(0, ...days.filter((d) => !d.isFuture).map((d) => d.total));

    const weeks: HeatmapDay[][] = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7));
    }
    this.heatmapWeeks = weeks;

    const labels: { label: string; weekIndex: number }[] = [];
    let lastMonth = -1;
    weeks.forEach((week, weekIndex) => {
      const month = week[0].date.getMonth();
      if (month !== lastMonth) {
        labels.push({ label: new Intl.DateTimeFormat('es-AR', { month: 'short' }).format(week[0].date), weekIndex });
        lastMonth = month;
      }
    });
    this.heatmapMonthLabels = labels;
  }

  heatmapLevel(day: HeatmapDay): number {
    if (day.isFuture) return -1;
    if (day.total <= 0 || this.heatmapMax <= 0) return 0;
    const ratio = day.total / this.heatmapMax;
    if (ratio > 0.75) return 4;
    if (ratio > 0.5) return 3;
    if (ratio > 0.25) return 2;
    return 1;
  }

  heatmapTooltip(day: HeatmapDay): string {
    if (day.isFuture) return '';
    return `${this.formatDate(day.date)}: ${day.total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  async exportPdf(): Promise<void> {
    if (!this.currentRange) return;

    const inRange = this.matchRange(
      this.scopedTransactions,
      this.currentRange,
      this.rangePreset === 'thisMonth' || this.rangePreset === 'periodHistory'
    );
    const topTransactions = this.dashboardService.topTransactionsByAmount(inRange, 10);

    await this.reportExportService.exportMonthlyReport({
      range: this.currentRange,
      stats: this.stats,
      comparison: this.comparison,
      expenseBreakdown: this.expenseBreakdown,
      incomeBreakdown: this.incomeBreakdown,
      topTransactions,
      categories: this.categories,
      trendChartImage: this.trendChart ? this.trendChart.toBase64Image() : null
    });
  }

  private renderCharts(): void {
    if (!this.viewReady || !this.currentRange) return;
    this.renderTrendChart(this.currentRange);
    if (this.accountsEnabled) this.renderNetWorthChart(this.currentRange);
    this.renderBreakdownCharts();
    this.renderCategoryTrendChart(this.currentRange);
    this.renderWeekdayChart(this.currentRange);
  }

  private renderTrendChart(range: DateRange): void {
    if (!this.trendCanvasRef) return;
    const today = new Date();
    const trendRange: DateRange = { start: range.start, end: range.end > today ? today : range.end };
    const trend = this.dashboardService.trendInRange(this.scopedTransactions, trendRange);
    const colors = palette[this.themeService.theme()];

    this.trendChart?.destroy();
    this.trendChart = buildTrendChart(this.trendCanvasRef.nativeElement, trend, colors);
  }

  /** Always whole-portfolio, ignoring the account filter — net worth is a total, not a per-account figure. */
  private renderNetWorthChart(range: DateRange): void {
    if (!this.netWorthCanvasRef) return;
    const today = new Date();
    const trendRange: DateRange = { start: range.start, end: range.end > today ? today : range.end };
    const trend = this.dashboardService.netWorthTrendInRange(this.allTransactions, this.accounts, trendRange);
    const colors = palette[this.themeService.theme()];

    this.netWorthChart?.destroy();
    this.netWorthChart = buildNetWorthChart(this.netWorthCanvasRef.nativeElement, trend, colors);
  }

  private renderBreakdownCharts(): void {
    const colors = palette[this.themeService.theme()];

    this.expenseBreakdownChart?.destroy();
    this.expenseBreakdownChart = this.hasExpenseBreakdown && this.expenseBreakdownCanvasRef
      ? buildCategoryBreakdownChart(this.expenseBreakdownCanvasRef.nativeElement, this.expenseBreakdown, colors)
      : null;

    this.incomeBreakdownChart?.destroy();
    this.incomeBreakdownChart = this.hasIncomeBreakdown && this.incomeBreakdownCanvasRef
      ? buildCategoryBreakdownChart(this.incomeBreakdownCanvasRef.nativeElement, this.incomeBreakdown, colors)
      : null;
  }

  private renderCategoryTrendChart(range: DateRange): void {
    if (!this.categoryTrendCanvasRef) return;
    this.categoryTrendChart?.destroy();
    if (!this.hasCategoryTrend) {
      this.categoryTrendChart = null;
      return;
    }

    const today = new Date();
    const trendRange: DateRange = { start: range.start, end: range.end > today ? today : range.end };
    const trend = this.dashboardService.categoryTrendInRange(this.scopedTransactions, this.categories, trendRange, 5);
    const colors = palette[this.themeService.theme()];

    this.categoryTrendChart = buildCategoryTrendChart(this.categoryTrendCanvasRef.nativeElement, trend, colors);
  }

  private renderWeekdayChart(range: DateRange): void {
    if (!this.weekdayCanvasRef) return;
    const inRange = this.matchRange(this.scopedTransactions, range, this.rangePreset === 'thisMonth' || this.rangePreset === 'periodHistory');
    const weekdaySpend = this.dashboardService.weekdaySpendInRange(inRange);
    const colors = palette[this.themeService.theme()];

    this.weekdayChart?.destroy();
    this.weekdayChart = buildWeekdayChart(this.weekdayCanvasRef.nativeElement, weekdaySpend, colors);
  }
}
