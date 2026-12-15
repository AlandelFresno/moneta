import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { lastValueFrom } from 'rxjs';

import { DriveSyncService } from './drive-sync.service';
import { GoogleAuthService, GoogleAuthError } from './google-auth.service';
import { TransactionService } from './transaction.service';
import { CategoryService } from './category.service';
import { AccountService } from './account.service';
import { GoalService } from './goal.service';

const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

describe('DriveSyncService', () => {
  let service: DriveSyncService;
  let httpMock: HttpTestingController;
  let transactionService: TransactionService;
  let categoryService: CategoryService;
  let auth: { getAccessToken: jasmine.Spy; invalidateToken: jasmine.Spy };

  beforeEach(() => {
    localStorage.clear();
    auth = {
      getAccessToken: jasmine.createSpy('getAccessToken').and.resolveTo('fake-token'),
      invalidateToken: jasmine.createSpy('invalidateToken').and.resolveTo(undefined)
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GoogleAuthService, useValue: auth }
      ]
    });

    service = TestBed.inject(DriveSyncService);
    httpMock = TestBed.inject(HttpTestingController);
    transactionService = TestBed.inject(TransactionService);
    categoryService = TestBed.inject(CategoryService);
  });

  afterEach(() => {
    localStorage.clear();
    httpMock.verify();
  });

  /** No zone.js in this zoneless app means no fakeAsync/tick — poll with real macrotask yields until the service's chained awaits reach the next pending HTTP call. */
  async function expectAndFlush(
    matcher: (req: import('@angular/common/http').HttpRequest<unknown>) => boolean,
    body: unknown,
    opts?: { status: number; statusText: string }
  ): Promise<TestRequest> {
    for (let attempt = 0; attempt < 50; attempt++) {
      const matches = httpMock.match(matcher);
      if (matches.length > 0) {
        matches[0].flush(body as never, opts);
        return matches[0];
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    throw new Error('No matching HTTP request appeared in time');
  }

  const isFileList = (req: import('@angular/common/http').HttpRequest<unknown>) =>
    req.url === FILES_URL && req.method === 'GET' && !!req.params.get('q')?.includes('moneta-sync.json');
  const isDownload = (req: import('@angular/common/http').HttpRequest<unknown>) =>
    req.url === `${FILES_URL}/file-1` && req.method === 'GET';
  const isPatchUpload = (req: import('@angular/common/http').HttpRequest<unknown>) =>
    req.url === `${UPLOAD_URL}/file-1?uploadType=media` && req.method === 'PATCH';

  async function flushNoExistingSyncFile(): Promise<void> {
    await expectAndFlush(isFileList, { files: [] });
  }

  async function flushExistingSyncFile(remotePayload: object): Promise<void> {
    await expectAndFlush(isFileList, { files: [{ id: 'file-1' }] });
    await expectAndFlush(isDownload, remotePayload);
  }

  it('pull() with no remote file keeps local data and reports zero added/updated', async () => {
    await lastValueFrom(
      transactionService.create({
        categoryId: 'cat-1',
        type: 'expense',
        name: 'Supermercado',
        description: '',
        amount: 1000,
        date: new Date(2026, 0, 1)
      })
    );

    const resultPromise = service.pull();
    await flushNoExistingSyncFile();
    const result = await resultPromise;

    expect(result.transactions).toEqual({ added: 0, updated: 0 });
    expect(transactionService.getAllIncludingDeleted().length).toBe(1);
  });

  it('pull() defaults missing keys in an old remote payload to empty arrays instead of crashing', async () => {
    // Regression test: a sync file written before budgets/accounts/goals existed lacks those keys entirely.
    const legacyRemotePayload = {
      transactions: [],
      categories: []
      // bills/budgets/accounts/transfers/goals/goalContributions/transactionCalculations intentionally absent
    };

    const resultPromise = service.pull();
    await flushExistingSyncFile(legacyRemotePayload);
    const result = await resultPromise;

    expect(result.budgets).toEqual({ added: 0, updated: 0 });
    expect(result.goals).toEqual({ added: 0, updated: 0 });
    expect(result.transactionCalculations).toEqual({ added: 0, updated: 0 });
    expect(result.savingsPlans).toEqual({ added: 0, updated: 0 });
  });

  it('push() uploads the merged payload and patches the existing file', async () => {
    await lastValueFrom(categoryService.create({ name: 'Comida', type: 'expense', color: '#f00', icon: 'tag' }));

    const resultPromise = service.push();
    await flushExistingSyncFile({
      transactions: [],
      categories: [],
      bills: [],
      budgets: [],
      accounts: [],
      transfers: [],
      goals: [],
      goalContributions: [],
      transactionCalculations: [],
      savingsPlans: []
    });

    const upload = await expectAndFlush(isPatchUpload, { id: 'file-1' });
    const uploadedBody = JSON.parse(upload.request.body as string);
    // CategoryService seeds 2 default categories ("Salario", "Almacén") on first use, plus the one created above.
    expect(uploadedBody.categories.length).toBe(3);
    expect(uploadedBody.categories.some((cat: { name: string }) => cat.name === 'Comida')).toBeTrue();

    const result = await resultPromise;
    expect(result.categories).toEqual({ added: 0, updated: 0 });
  });

  it('exportToJson() serializes the current local data, deduped, in the same shape as a Drive backup', async () => {
    await lastValueFrom(categoryService.create({ name: 'Comida', type: 'expense', color: '#f00', icon: 'tag' }));

    const json = await service.exportToJson();
    const parsed = JSON.parse(json);

    expect(parsed.categories.some((cat: { name: string }) => cat.name === 'Comida')).toBeTrue();
    expect(parsed.transactions).toEqual([]);
  });

  it('importFromJson() merges the file into local storage without touching Google Drive', async () => {
    const backup = JSON.stringify({
      transactions: [],
      categories: [],
      bills: [],
      budgets: [],
      accounts: [],
      transfers: [],
      goals: [],
      goalContributions: [],
      transactionCalculations: [],
      savingsPlans: []
    });

    const result = await service.importFromJson(backup);

    expect(result.transactions).toEqual({ added: 0, updated: 0 });
    httpMock.expectNone(() => true);
  });

  it('importFromJson() rejects invalid JSON with a friendly error', async () => {
    await expectAsync(service.importFromJson('not json')).toBeRejectedWithError('El archivo no es un JSON válido.');
  });

  it('invalidates the token and throws a re-auth GoogleAuthError on a 401', async () => {
    const resultPromise = service.pull().catch((err) => err);

    await expectAndFlush(isFileList, { message: 'unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    const thrown = await resultPromise;

    expect(auth.invalidateToken).toHaveBeenCalled();
    expect(thrown).toBeInstanceOf(GoogleAuthError);
    expect((thrown as GoogleAuthError).requiresReauth).toBeTrue();
  });
});

describe('DriveSyncService goal amounts', () => {
  const stamp = (day: number): string => new Date(2026, 11, day).toISOString();
  const goal = { id: 'g', name: 'Viaje', targetAmount: 1000, color: '#000', icon: 'x', createdAt: stamp(1) };
  const contribution = (id: string, amount: number) => ({
    id, goalId: 'g', amount, date: stamp(1), description: '', createdAt: stamp(1), updatedAt: stamp(1)
  });

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('goals', JSON.stringify([{ ...goal, openingAmount: 20, currentAmount: 120, updatedAt: stamp(1) }]));
    localStorage.setItem('goal_contributions', JSON.stringify([contribution('phone', 100)]));
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });
  });

  afterEach(() => localStorage.clear());

  const merge = async (remoteGoal: Record<string, unknown>): Promise<number> => {
    await TestBed.inject(DriveSyncService).importFromJson(JSON.stringify({
      goals: [{ ...goal, updatedAt: stamp(2), ...remoteGoal }],
      goalContributions: [contribution('web', 50)]
    }));
    return TestBed.inject(GoalService).getAllIncludingDeleted()[0].currentAmount;
  };

  it('keeps the contributions of both devices', async () => {
    expect(await merge({ openingAmount: 20, currentAmount: 70 })).toBe(170);
  });

  it('opens a goal from an older backup using that backup contributions', async () => {
    expect(await merge({ currentAmount: 70 })).toBe(170);
  });
});

describe('DriveSyncService account balances', () => {
  const stamp = (day: number): string => new Date(2026, 11, day).toISOString();

  const expense = (id: string, amount: number) => ({
    id, categoryId: 'cat-1', accountId: 'acc-1', type: 'expense', name: id, description: '', amount,
    date: stamp(1), createdAt: stamp(1), updatedAt: stamp(1)
  });
  const account = { id: 'acc-1', name: 'Banco', type: 'bank', color: '#000', icon: 'wallet', createdAt: stamp(1) };

  let service: DriveSyncService;
  let accountService: AccountService;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('accounts', JSON.stringify([{ ...account, openingBalance: 1000, balance: 900, updatedAt: stamp(1) }]));
    localStorage.setItem('transactions', JSON.stringify([expense('phone', 100)]));
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(DriveSyncService);
    accountService = TestBed.inject(AccountService);
  });

  afterEach(() => localStorage.clear());

  const balance = (): number => accountService.getAllIncludingDeleted()[0].balance;

  it('keeps the movements of both devices', async () => {
    await service.importFromJson(JSON.stringify({
      accounts: [{ ...account, openingBalance: 1000, balance: 950, updatedAt: stamp(2) }],
      transactions: [expense('web', 50)]
    }));

    expect(balance()).toBe(850);
  });

  it('opens an account from an older backup using that backup movements', async () => {
    await service.importFromJson(JSON.stringify({
      accounts: [{ ...account, balance: 950, updatedAt: stamp(2) }],
      transactions: [expense('web', 50)]
    }));

    expect(accountService.getAllIncludingDeleted()[0].openingBalance).toBe(1000);
    expect(balance()).toBe(850);
  });

  it('keeps an old deleted budget that moved money into a goal', async () => {
    const budget = {
      id: 'b1', month: stamp(1), totalAmount: 500, allocations: [],
      goalAllocations: [{ goalId: 'g1', accountId: 'acc-1', amount: 200, resolution: 'saved', resolvedAccountId: 'acc-1' }],
      createdAt: new Date(2026, 0, 1).toISOString(), updatedAt: new Date(2026, 0, 2).toISOString(),
      deletedAt: new Date(2026, 0, 2).toISOString()
    };

    await service.importFromJson(JSON.stringify({ budgets: [budget] }));

    expect(balance()).toBe(700);
  });
});
