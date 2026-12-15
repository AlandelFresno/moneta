import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { ACCOUNTS_ENABLED } from '../../core/utils/features';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, takeUntil, combineLatest, lastValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmationService, MessageService } from 'primeng/api';

import { Budget, BudgetProgress, BudgetSuggestMethod, GoalAllocationResolution, PendingGoalRollover } from '../../core/types/budget.types';
import { Category } from '../../core/types/category.types';
import { Transaction } from '../../core/types/transaction.types';
import { Goal } from '../../core/types/goal.types';
import { Account } from '../../core/types/account.types';
import { BudgetService, BudgetFormRow, BudgetFormGoalRow, RolloverForm } from '../../services/budget.service';
import { CategoryService } from '../../services/category.service';
import { TransactionService } from '../../services/transaction.service';
import { GoalService } from '../../services/goal.service';
import { AccountService } from '../../services/account.service';
import { SavingsPlanService } from '../../services/savings-plan.service';
import { SavingsPlanSummary } from '../../core/types/savings-plan.types';
import { PeriodSettingsService } from '../../services/period-settings.service';
import { periodLabelMonth, periodRange, periodHistory, periodOverrideNote, addMonths, PeriodOccurrence } from '../../core/utils/period.util';
import { formatDate as formatDateDisplay, formatMonthLabel as formatMonthLabelDisplay } from '../../core/utils/date-display.util';
import { IconComponent } from '../../shared/icon/icon.component';
import { BudgetProgressComponent } from '../../shared/budget-progress/budget-progress.component';
import { PeriodOverrideNoticeComponent } from '../../shared/period-override-notice/period-override-notice.component';
import { DecimalPointDirective } from '../../shared/decimal-point/decimal-point.directive';

const EMPTY_ROLLOVER_FORM: RolloverForm = {
  action: 'saved',
  sourceAccountId: null,
  destinationAccountId: null
};

@Component({
  selector: 'app-budgets',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ButtonModule,
    DialogModule,
    InputNumberModule,
    SelectModule,
    CheckboxModule,
    IconComponent,
    BudgetProgressComponent,
    PeriodOverrideNoticeComponent,
    DecimalPointDirective
  ],
  templateUrl: './budgets.page.html',
  styleUrl: './budgets.page.scss'
})
export class BudgetsPage implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private budgets: Budget[] = [];

  categories: Category[] = [];
  expenseCategories: Category[] = [];
  allTransactions: Transaction[] = [];
  goals: Goal[] = [];
  accounts: Account[] = [];

  current: Budget | null = null;
  upcoming: Budget | null = null;
  progress: BudgetProgress | null = null;
  savingsSummary: SavingsPlanSummary | null = null;
  history: Budget[] = [];
  historyPanelOpen = false;
  pendingRollovers: PendingGoalRollover[] = [];

  readonly suggestMethodOptions: { label: string; value: BudgetSuggestMethod }[] = [
    { label: 'Mes pasado', value: 'lastMonth' },
    { label: 'Promedio 3 meses', value: 'avg3' },
    { label: 'Promedio histórico', value: 'avgAll' },
    { label: 'Mediana 6 meses', value: 'median6' }
  ];

  dialogVisible = false;
  targetMonth: Date = new Date();
  targetMonthOptions: { label: string; value: Date }[] = [];
  totalAmount: number | null = null;
  suggestMethod: BudgetSuggestMethod = 'avg3';
  minSpendFilter: number | null = 0;
  rows: BudgetFormRow[] = [];
  goalRows: BudgetFormGoalRow[] = [];

  rolloverDialogVisible = false;
  resolvingRollover: PendingGoalRollover | null = null;
  rolloverForm: RolloverForm = { ...EMPTY_ROLLOVER_FORM };

  readonly accountsEnabled = inject(ACCOUNTS_ENABLED);

  readonly rolloverActionOptions: { label: string; value: GoalAllocationResolution }[] = this.accountsEnabled
    ? [
        { label: 'Dejar en la cuenta', value: 'kept' },
        { label: 'Mover a otra cuenta', value: 'transferred' },
        { label: 'Ahorrar en la meta', value: 'saved' }
      ]
    : [
        { label: 'No ahorrarlo', value: 'kept' },
        { label: 'Ahorrar en la meta', value: 'saved' }
      ];

  periodStartDay = 1;
  periodStartHour = 0;
  currentPeriodRange: { start: Date; end: Date } | null = null;
  periodHistoryList: PeriodOccurrence[] = [];
  periodHistoryPanelOpen = false;

  constructor(
    private readonly budgetService: BudgetService,
    private readonly categoryService: CategoryService,
    private readonly transactionService: TransactionService,
    private readonly goalService: GoalService,
    private readonly accountService: AccountService,
    private readonly periodSettingsService: PeriodSettingsService,
    private readonly savingsPlanService: SavingsPlanService,
    private readonly confirmationService: ConfirmationService,
    private readonly messageService: MessageService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.periodStartDay = this.periodSettingsService.getStartDay();
    this.periodStartHour = this.periodSettingsService.getStartHour();

    combineLatest([
      this.budgetService.getAll(),
      this.transactionService.getAll(),
      this.categoryService.getAll(),
      this.goalService.getAll(),
      this.accountService.getAll(),
      this.savingsPlanService.getPlan()
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([budgets, transactions, categories, goals, accounts, savingsPlan]) => {
        const reference = new Date();
        this.budgets = budgets;
        this.categories = categories;
        this.expenseCategories = categories.filter((cat) => cat.type === 'expense');
        this.allTransactions = transactions;
        this.goals = goals;
        this.accounts = accounts;
        this.current = this.budgetService.currentBudget(budgets, reference);
        this.upcoming = this.budgetService.upcomingBudget(budgets, reference);
        this.history = this.budgetService.historyBudgets(budgets, reference);
        this.pendingRollovers = this.budgetService.pendingGoalRollovers(budgets, reference);
        this.currentPeriodRange = periodRange(reference, this.periodStartDay, this.periodStartHour, transactions);
        this.periodHistoryList = this.computePeriodHistory(transactions, reference);
        this.progress = this.budgetService.currentPeriodProgress(this.current, transactions);
        this.savingsSummary = savingsPlan ? this.savingsPlanService.summarize(savingsPlan, transactions, this.current, reference) : null;

        this.cdr.markForCheck();
      });
  }

  /** Explains it when today's period was pushed off the configured day/hour by a marked transaction — null otherwise. `periodHistoryList[0]` is today's period (newest first). */
  get currentPeriodOverrideNote(): string | null {
    const occurrence = this.periodHistoryList[0];
    return occurrence ? periodOverrideNote(occurrence, this.periodStartDay, this.periodStartHour) : null;
  }

  /** Every period's real span up to now, most recent first — lengths vary once a marked transaction shifts a boundary off the nominal startDay. */
  private computePeriodHistory(transactions: Transaction[], reference: Date): PeriodOccurrence[] {
    const earliest = this.budgets.reduce<Date | null>(
      (min, budget) => (min === null || budget.month.getTime() < min.getTime() ? budget.month : min),
      transactions.reduce<Date | null>((min, txn) => (min === null || txn.date.getTime() < min.getTime() ? txn.date : min), null)
    );
    if (!earliest) return [];

    return periodHistory(earliest, reference, this.periodStartDay, this.periodStartHour, transactions).reverse();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get visibleRows(): BudgetFormRow[] {
    const min = this.minSpendFilter ?? 0;
    return this.rows.filter((row) => row.included || row.historicalTotal >= min);
  }

  get allocatedSum(): number {
    const categorySum = this.rows.filter((row) => row.included).reduce((sum, row) => sum + (row.amount ?? 0), 0);
    const goalSum = this.goalRows.filter((row) => row.included).reduce((sum, row) => sum + (row.amount ?? 0), 0);
    return categorySum + goalSum;
  }

  get remaining(): number {
    return (this.totalAmount ?? 0) - this.allocatedSum;
  }

  private currentMonthStart(): Date {
    return periodLabelMonth(new Date(), this.periodStartDay);
  }

  private nextMonthStart(): Date {
    return addMonths(this.currentMonthStart(), 1);
  }

  openPlanNextMonthDialog(): void {
    this.openFormDialog(this.upcoming ? this.upcoming.month : this.nextMonthStart(), this.upcoming);
  }

  openEditCurrentDialog(): void {
    if (!this.current) return;
    this.openFormDialog(this.current.month, this.current);
  }

  cancelUpcoming(): void {
    if (!this.upcoming) return;
    this.confirmationService.confirm({
      header: '¿Cancelar el próximo presupuesto?',
      message: 'Se va a eliminar el plan que armaste para el mes que viene.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sí, cancelar',
      rejectLabel: 'Volver',
      accept: async () => {
        await lastValueFrom(this.budgetService.delete(this.upcoming!.id));
        this.messageService.add({ severity: 'success', summary: 'Presupuesto del próximo mes cancelado' });
      }
    });
  }

  deactivateCurrent(): void {
    if (!this.current) return;
    this.confirmationService.confirm({
      header: '¿Desactivar presupuesto?',
      message: 'Dejará de aplicarse este mes. Queda guardado en el historial y podés crear uno nuevo cuando quieras.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sí, desactivar',
      rejectLabel: 'Cancelar',
      accept: async () => {
        await lastValueFrom(this.budgetService.delete(this.current!.id));
        this.messageService.add({ severity: 'success', summary: 'Presupuesto desactivado' });
      }
    });
  }

  autoFillSelected(): void {
    const reference = new Date();
    for (const row of this.rows) {
      if (!row.included) continue;
      row.amount = this.budgetService.suggestMonthlyLimit(this.allTransactions, row.categoryId, this.suggestMethod, reference);
    }
    this.totalAmount = this.allocatedSum;
  }

  async saveBudget(): Promise<void> {
    const outcome = await this.budgetService.saveFromRows(this.targetMonth, this.totalAmount, this.rows, this.goalRows);

    if (outcome.status === 'invalid') {
      this.messageService.add({ severity: 'warn', summary: outcome.summary, detail: outcome.detail });
      return;
    }

    this.messageService.add({ severity: 'success', summary: 'Presupuesto guardado' });
    this.dialogVisible = false;
  }

  formatMonthLabel(date: Date): string {
    return formatMonthLabelDisplay(date);
  }

  formatDate(date: Date): string {
    return formatDateDisplay(date);
  }

  private openFormDialog(targetMonth: Date, source: Budget | null): void {
    this.targetMonthOptions = this.buildTargetMonthOptions(targetMonth);
    this.targetMonth = this.targetMonthOptions.find((opt) => opt.value.getTime() === targetMonth.getTime())!.value;
    this.totalAmount = source?.totalAmount ?? null;
    this.minSpendFilter = 0;
    this.suggestMethod = 'avg3';
    this.rows = this.budgetService.buildAllocationRows(this.expenseCategories, this.allTransactions, source?.allocations ?? []);
    this.goalRows = this.budgetService.buildGoalRows(this.goals, source?.goalAllocations ?? []);
    this.dialogVisible = true;
  }

  private buildTargetMonthOptions(preferred: Date): { label: string; value: Date }[] {
    return this.budgetService.buildTargetMonthOptions(preferred);
  }

  private goalName(goalId: string): string {
    return this.goals.find((goal) => goal.id === goalId)?.name ?? 'Meta eliminada';
  }

  private accountName(accountId: string): string {
    return this.accounts.find((account) => account.id === accountId)?.name ?? 'Cuenta eliminada';
  }

  rolloverSummary(item: PendingGoalRollover): string {
    return `${this.formatMonthLabel(item.budget.month)}: ${item.allocation.amount.toLocaleString('es-AR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })} planeados para "${this.goalName(item.allocation.goalId)}"${
      this.accountsEnabled ? ` desde "${this.accountName(item.allocation.accountId)}"` : ''
    }`;
  }

  get rolloverDestinationOptions(): Account[] {
    return this.accounts.filter((account) => account.id !== this.rolloverForm.sourceAccountId);
  }

  openRolloverDialog(item: PendingGoalRollover): void {
    this.resolvingRollover = item;
    const originalStillExists = this.accounts.some((account) => account.id === item.allocation.accountId);
    this.rolloverForm = {
      action: 'saved',
      sourceAccountId: originalStillExists ? item.allocation.accountId : null,
      destinationAccountId: null
    };
    this.rolloverDialogVisible = true;
  }

  async saveRolloverResolution(): Promise<void> {
    if (!this.resolvingRollover) return;

    const outcome = await this.budgetService.resolveRollover(this.resolvingRollover, this.rolloverForm);

    if (outcome.status === 'invalid') {
      this.messageService.add({ severity: 'warn', summary: outcome.summary });
      return;
    }

    this.messageService.add({ severity: 'success', summary: 'Rollover resuelto' });
    this.rolloverDialogVisible = false;
    this.resolvingRollover = null;
  }
}
