import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { ACCOUNTS_ENABLED } from './core/utils/features';
import { LayoutComponent } from './shared/layout/layout.component';

export const routes: Routes = [
  {
    path: 'welcome',
    loadComponent: () => import('./pages/welcome/welcome.page').then((m) => m.WelcomePage)
  },
  {
    path: 'oauth2redirect',
    loadComponent: () => import('./pages/oauth-redirect/oauth-redirect.page').then((m) => m.OauthRedirectPage)
  },
  {
    path: '',
    component: LayoutComponent,
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full'
      },
      {
        path: 'dashboard',
        data: { view: 'summary' },
        loadComponent: () => import('./pages/dashboard/dashboard.page').then((m) => m.DashboardPage)
      },
      {
        path: 'analysis',
        data: { view: 'analysis' },
        loadComponent: () => import('./pages/dashboard/dashboard.page').then((m) => m.DashboardPage)
      },
      {
        path: 'plan',
        loadComponent: () => import('./pages/plan/plan.page').then((m) => m.PlanPage)
      },
      {
        path: 'accounts',
        canMatch: [() => inject(ACCOUNTS_ENABLED)],
        loadComponent: () => import('./pages/accounts/accounts.page').then((m) => m.AccountsPage)
      },
      {
        path: 'accounts',
        redirectTo: 'dashboard'
      },
      {
        path: 'transactions',
        loadComponent: () => import('./pages/transactions/transactions.page').then((m) => m.TransactionsPage)
      },
      {
        path: 'categories',
        loadComponent: () => import('./pages/categories/categories.page').then((m) => m.CategoriesPage)
      },
      {
        path: 'bills',
        loadComponent: () => import('./pages/bills/bills.page').then((m) => m.BillsPage)
      },
      {
        path: 'budgets',
        loadComponent: () => import('./pages/budgets/budgets.page').then((m) => m.BudgetsPage)
      },
      {
        path: 'savings-plan',
        loadComponent: () => import('./pages/savings-plan/savings-plan.page').then((m) => m.SavingsPlanPage)
      },
      {
        path: 'goals',
        loadComponent: () => import('./pages/goals/goals.page').then((m) => m.GoalsPage)
      },
      {
        path: 'import-statements',
        loadComponent: () => import('./pages/import-statements/import-statements.page').then((m) => m.ImportStatementsPage)
      },
      {
        path: 'settings',
        loadComponent: () => import('./pages/settings/settings.page').then((m) => m.SettingsPage)
      },
      {
        path: 'sync',
        loadComponent: () => import('./pages/sync/sync.page').then((m) => m.SyncPage)
      }
    ]
  }
];
