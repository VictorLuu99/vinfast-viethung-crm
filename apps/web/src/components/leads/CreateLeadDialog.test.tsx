import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreateLeadDialog } from './CreateLeadDialog';

const mutateAsyncMock = vi.fn(async () => ({ lead: { id: 'l1' }, duplicateWarning: null }));

let mockUser: {
  id: string;
  role: 'super_admin' | 'admin' | 'marketing' | 'sale';
  branchId: string | null;
} | null = null;

let mockSales: Array<{
  id: string;
  displayName: string;
  branchId: string | null;
  activeLeadCount: number;
}> = [];

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      m: string,
    ) {
      super(m);
    }
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/hooks/useSales', () => ({
  useSalesWithLoad: () => ({
    data: { sales: mockSales },
    isLoading: false,
  }),
  useMarketingUsers: () => ({
    data: { users: [] },
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useLeads', () => ({
  useCreateLead: () => ({
    mutateAsync: mutateAsyncMock,
    isPending: false,
  }),
}));

vi.mock('@/hooks/useLeadSources', () => ({
  useLeadSources: () => ({
    data: [
      { id: 'fb_ads', name: 'Facebook Ads', icon: null, sortOrder: 1, active: true },
      { id: 'walk_in', name: 'Walk-in', icon: null, sortOrder: 2, active: true },
    ],
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useVehicleModels', () => ({
  useVehicleModels: () => ({
    data: [
      {
        id: 'evo-grand',
        name: 'Evo Grand',
        category: null,
        basePrice: null,
        active: true,
        sortOrder: 1,
      },
      {
        id: 'feliz-2025',
        name: 'Feliz 2025',
        category: null,
        basePrice: null,
        active: true,
        sortOrder: 2,
      },
    ],
    isLoading: false,
  }),
}));

describe('CreateLeadDialog', () => {
  beforeEach(() => {
    mutateAsyncMock.mockClear();
    mockUser = null;
    mockSales = [];
  });

  it('marketing user: renders required Sale select with no "Chưa gán" option and defaults to least-loaded sale', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [
      { id: 's-busy', displayName: 'Sale Busy', branchId: 'cs1', activeLeadCount: 10 },
      { id: 's-free', displayName: 'Sale Free', branchId: 'cs2', activeLeadCount: 1 },
      { id: 's-mid', displayName: 'Sale Mid', branchId: 'cs1', activeLeadCount: 5 },
    ];

    render(<CreateLeadDialog />);
    await userEvent.click(screen.getByRole('button', { name: /thêm lead/i }));

    const label = await screen.findByText(/Sale phụ trách \*/);
    expect(label).toBeInTheDocument();

    const select = screen.getByLabelText(/Sale phụ trách \*/) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent ?? '');
    expect(optionTexts.some((t) => t.includes('Chưa gán'))).toBe(false);

    // Default selected = least-loaded sale across all branches (since marketing has no branch)
    await waitFor(() => {
      expect(select.value).toBe('s-free');
    });
  });

  it('marketing user with no sales available: submit button disabled, guard prevents mutation', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [];

    render(<CreateLeadDialog />);
    await userEvent.click(screen.getByRole('button', { name: /thêm lead/i }));

    await screen.findByLabelText(/Sale phụ trách \*/);

    await userEvent.type(screen.getByLabelText(/SDT/), '0901234567');
    await userEvent.type(screen.getByLabelText(/Họ tên/), 'Nguyen Van A');

    const submitBtn = screen.getByRole('button', { name: /tạo lead/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    // Force-submit the form bypassing the disabled button to verify the guard
    const form = submitBtn.closest('form')!;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Vui lòng chọn Sale phụ trách/)).toBeInTheDocument();
    });
    expect(mutateAsyncMock).not.toHaveBeenCalled();
  });

  it('admin user: only sees sales from their own branch', async () => {
    mockUser = { id: 'u-adm', role: 'admin', branchId: 'cs1' };
    mockSales = [
      { id: 's-cs1-a', displayName: 'CS1 Sale A', branchId: 'cs1', activeLeadCount: 3 },
      { id: 's-cs2-a', displayName: 'CS2 Sale A', branchId: 'cs2', activeLeadCount: 1 },
      { id: 's-cs1-b', displayName: 'CS1 Sale B', branchId: 'cs1', activeLeadCount: 7 },
      { id: 's-cs3-a', displayName: 'CS3 Sale A', branchId: 'cs3', activeLeadCount: 0 },
    ];

    render(<CreateLeadDialog />);
    await userEvent.click(screen.getByRole('button', { name: /thêm lead/i }));

    const select = (await screen.findByLabelText(/Sale phụ trách \*/)) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent ?? '');

    expect(optionTexts.some((t) => t.includes('CS1 Sale A'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('CS1 Sale B'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('CS2 Sale A'))).toBe(false);
    expect(optionTexts.some((t) => t.includes('CS3 Sale A'))).toBe(false);
    expect(optionTexts.some((t) => t.includes('Chưa gán'))).toBe(false);

    // Default = least-loaded within branch cs1 → s-cs1-a (3 < 7)
    await waitFor(() => {
      expect(select.value).toBe('s-cs1-a');
    });
  });
});
