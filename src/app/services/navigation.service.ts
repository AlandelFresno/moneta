import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { NavSection, sectionForUrl } from '../core/utils/navigation.util';

@Injectable({
  providedIn: 'root'
})
export class NavigationService {
  private readonly router = inject(Router);
  private readonly activeSection = signal<NavSection | undefined>(sectionForUrl(this.router.url));

  readonly section = this.activeSection.asReadonly();

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) this.activeSection.set(sectionForUrl(event.urlAfterRedirects));
    });
  }
}
