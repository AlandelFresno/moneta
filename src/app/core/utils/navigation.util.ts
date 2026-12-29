export interface NavTab {
  label: string;
  route: string;
}

export interface NavSection {
  label: string;
  icon: string;
  route: string;
  tabs: NavTab[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Inicio',
    icon: 'home',
    route: '/dashboard',
    tabs: [
      { label: 'Resumen', route: '/dashboard' },
      { label: 'Análisis', route: '/analysis' }
    ]
  },
  { label: 'Movimientos', icon: 'list', route: '/transactions', tabs: [] },
  { label: 'Cargar', icon: 'plus-circle', route: '/import-statements', tabs: [] },
  {
    label: 'Planificar',
    icon: 'calendar',
    route: '/plan',
    tabs: [
      { label: 'Resumen', route: '/plan' },
      { label: 'Presupuesto', route: '/budgets' },
      { label: 'Servicios', route: '/bills' },
      { label: 'Metas', route: '/goals' },
      { label: 'Ahorro', route: '/savings-plan' }
    ]
  },
  {
    label: 'Ajustes',
    icon: 'cog',
    route: '/settings',
    tabs: [
      { label: 'General', route: '/settings' },
      { label: 'Categorías', route: '/categories' },
      { label: 'Sincronización', route: '/sync' }
    ]
  }
];

export function sectionForUrl(url: string): NavSection | undefined {
  const path = url.split(/[?#]/)[0];
  return NAV_SECTIONS.find((section) => section.route === path || section.tabs.some((tab) => tab.route === path));
}
