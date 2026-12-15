import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NavigationService } from '../../services/navigation.service';

@Component({
  selector: 'app-section-tabs',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './section-tabs.component.html'
})
export class SectionTabsComponent {
  readonly navigation = inject(NavigationService);
}
