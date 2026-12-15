import { InjectionToken } from '@angular/core';

/** Account balances are hidden while the app only tracks money in and out. Stored accounts are kept. */
export const ACCOUNTS_ENABLED = new InjectionToken<boolean>('ACCOUNTS_ENABLED', { providedIn: 'root', factory: () => false });
