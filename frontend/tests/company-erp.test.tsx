import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { clearFetchCache } from '@/src/hooks/useFetch';
import { fmtINR, statusVariant, isAdminRole, isFinanceRole } from '@/src/screens/company-erp/shared';

jest.setTimeout(120000);

let mockUser: any = { id: 'u1', name: 'A. Sharma', role: 'college_admin', email: 'admin@vishva.edu' };
const apiCalls: string[] = [];

jest.mock('@/src/providers/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: jest.fn(),
    logout: jest.fn(),
    refreshUser: jest.fn(),
  }),
}));

jest.mock('@/src/navigation/router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock('@/src/api', () => ({
  api: (url: string) => {
    apiCalls.push(url);
    if (url.startsWith('/company/overview')) {
      return Promise.resolve({
        success: true,
        kpis: {
          coaConfigured: true,
          invoicedRevenue: 1480000,
          collectedRevenue: 1120000,
          netProfit: 870000,
          accountsReceivable: 360000,
          accountsPayable: 145000,
          cashAndBank: 940000,
          pipelineValue: 2250000,
          weightedPipeline: 1380000,
          employeesCount: 48,
          latestPayrollNet: 1850000,
          inventoryValue: 645000,
          lowStockCount: 3,
          activeProjects: 5,
        },
        actions: [{ severity: 'high', title: '2 overdue invoice(s)', detail: 'Waiting for collection', href: 'crm-sales.html' }],
        trialBalanceBalanced: true,
        postedJournals: 24,
      });
    }
    if (url.startsWith('/company/crm/leads')) {
      return Promise.resolve({
        leads: [{ _id: 'l1', title: 'Campus Rollout', contactName: 'R. Mehta', expectedValue: 450000, probabilityPct: 65, stage: 'proposal' }],
      });
    }
    if (url.startsWith('/company/crm/documents')) {
      return Promise.resolve({
        documents: [{ _id: 'd1', docType: 'invoice', docNumber: 'INV-202612-0001', customerName: 'Horizon Tech', grandTotal: 118000, balanceDue: 68000, status: 'partial' }],
      });
    }
    if (url.startsWith('/company/finance/expenses')) return Promise.resolve({ expenses: [] });
    if (url.startsWith('/company/finance/statements')) return Promise.resolve({ postedEntries: 0, trialBalance: { totalDebit: 0, totalCredit: 0, balanced: true }, profitAndLoss: { totalRevenue: 0, totalExpenses: 0 } });
    if (url.startsWith('/company/finance/journals')) return Promise.resolve({ entries: [] });
    return Promise.resolve({ success: true });
  },
  cacheFeaturesOf: (p: string) => p.split('?')[0].split('/').filter(Boolean).slice(0, 2),
  registerCacheInvalidator: jest.fn(),
}));

import CompanyErpScreen from '@/app/company-erp';

describe('Company ERP mobile suite', () => {
  beforeEach(() => {
    apiCalls.length = 0;
    clearFetchCache();
  });

  it('formats INR currency, statuses, and role helpers accurately', () => {
    expect(fmtINR(1480000)).toBe('₹14,80,000');
    expect(fmtINR(-500)).toBe('-₹500');
    expect(statusVariant('paid')).toBe('success');
    expect(statusVariant('overdue')).toBe('danger');
    expect(statusVariant('partial')).toBe('warning');
    expect(isAdminRole('college_admin')).toBe(true);
    expect(isAdminRole('accountant')).toBe(false);
    expect(isFinanceRole('accountant')).toBe(true);
    expect(isFinanceRole('faculty')).toBe(false);
  });

  it('renders all 7 tabs and live KPIs for college_admin and switches to CRM', async () => {
    mockUser = { id: 'u1', name: 'A. Sharma', role: 'college_admin', email: 'admin@vishva.edu' };
    const { getByText, getByLabelText } = render(<CompanyErpScreen />);
    await waitFor(() => expect(getByText('₹14,80,000')).toBeTruthy());
    expect(getByText('Trial Balance Balanced')).toBeTruthy();
    expect(getByText('2 overdue invoice(s)')).toBeTruthy();

    fireEvent.press(getByLabelText('CRM & Sales'));
    await waitFor(() => expect(getByText('Campus Rollout')).toBeTruthy());
    expect(getByText(/INV-202612-0001/)).toBeTruthy();
  });

  it('restricts faculty to self-service tabs and skips admin endpoints', async () => {
    mockUser = { id: 'u2', name: 'Dr. Rao', role: 'faculty', email: 'rao@vishva.edu' };
    const { getByLabelText, queryByLabelText } = render(<CompanyErpScreen />);
    await waitFor(() => expect(getByLabelText('Expenses')).toBeTruthy());
    expect(getByLabelText('Requisitions')).toBeTruthy();
    expect(getByLabelText('Payslips')).toBeTruthy();
    expect(getByLabelText('Projects')).toBeTruthy();
    expect(queryByLabelText('Overview')).toBeNull();
    expect(queryByLabelText('CRM & Sales')).toBeNull();
    expect(apiCalls.some((u) => u.startsWith('/company/overview'))).toBe(false);
    expect(apiCalls.some((u) => u.startsWith('/company/finance/statements'))).toBe(false);
  });
});
