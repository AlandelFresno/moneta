import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NAV_SECTIONS } from '../../core/utils/navigation.util';
import { NavigationService } from '../../services/navigation.service';

@Component({
  selector: 'app-bottom-nav',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './bottom-nav.component.html'
})
export class BottomNavComponent {
  readonly navigation = inject(NavigationService);
  readonly sections = NAV_SECTIONS;
}
