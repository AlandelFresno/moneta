import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { SectionTabsComponent } from '../section-tabs/section-tabs.component';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { ThemeService } from '../../services/theme.service';
import { BudgetAlertService } from '../../services/budget-alert.service';
import { BillNotificationService } from '../../services/bill-notification.service';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, SectionTabsComponent, BottomNavComponent],
  templateUrl: './layout.component.html',
  styleUrl: './layout.component.scss'
})
export class LayoutComponent {
  private readonly collapsedKey = 'sidebar_collapsed';
  readonly sidebarCollapsed = signal(localStorage.getItem(this.collapsedKey) === 'true');

  toggleCollapsed(): void {
    const next = !this.sidebarCollapsed();
    this.sidebarCollapsed.set(next);
    localStorage.setItem(this.collapsedKey, String(next));
  }

  /** Injected only to instantiate the app-wide budget threshold and bill-reminder watchers. */
  constructor(
    readonly themeService: ThemeService,
    private readonly budgetAlertService: BudgetAlertService,
    private readonly billNotificationService: BillNotificationService
  ) {}
}
