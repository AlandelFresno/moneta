import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject, combineLatest, takeUntil } from 'rxjs';
import { BillService } from '../../services/bill.service';
import { BudgetService } from '../../services/budget.service';
import { GoalService } from '../../services/goal.service';
import { SavingsPlanService } from '../../services/savings-plan.service';
import { TransactionService } from '../../services/transaction.service';

interface PlanCard {
  label: string;
  icon: string;
  route: string;
  value: string;
}

const UPCOMING_DAYS = 14;

@Component({
  selector: 'app-plan',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './plan.page.html'
})
export class PlanPage implements OnInit, OnDestroy {
  private readonly budgetService = inject(BudgetService);
  private readonly billService = inject(BillService);
  private readonly goalService = inject(GoalService);
  private readonly savingsPlanService = inject(SavingsPlanService);
  private readonly transactionService = inject(TransactionService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy$ = new Subject<void>();

  cards: PlanCard[] = [];

  ngOnInit(): void {
    combineLatest([
      this.budgetService.getCurrent(),
      this.billService.getAll(),
      this.goalService.getAll(),
      this.savingsPlanService.getPlan(),
      this.transactionService.getAll()
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([budget, bills, goals, plan, transactions]) => {
        const progress = this.budgetService.currentPeriodProgress(budget, transactions);
        const due = this.billService.upcomingBills(bills, new Date(), UPCOMING_DAYS).length;
        const target = goals.reduce((sum, goal) => sum + goal.targetAmount, 0);
        const saved = goals.reduce((sum, goal) => sum + goal.currentAmount, 0);
        const summary = plan ? this.savingsPlanService.summarize(plan, transactions, budget, new Date()) : null;

        this.cards = [
          {
            label: 'Presupuesto',
            icon: 'wallet',
            route: '/budgets',
            value: progress?.totalPct == null ? 'Sin armar' : `${Math.round(progress.totalPct)}% usado`
          },
          {
            label: 'Servicios',
            icon: 'calendar-clock',
            route: '/bills',
            value: due === 0 ? 'Nada por vencer' : `${due} por vencer`
          },
          {
            label: 'Metas',
            icon: 'flag',
            route: '/goals',
            value: target > 0 ? `${Math.round((saved / target) * 100)}% juntado` : 'Sin metas'
          },
          {
            label: 'Ahorro',
            icon: 'percentage',
            route: '/savings-plan',
            value: summary?.savedPct == null ? 'Sin plan' : `${Math.round(summary.savedPct)}% de ${summary.targetPct}%`
          }
        ];
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
