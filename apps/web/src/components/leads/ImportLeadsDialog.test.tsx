import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ImportLeadsDialog } from './ImportLeadsDialog';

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

// Test seam: rows that the mocked xlsx.utils.sheet_to_json will return
let mockSheetRows: Array<Record<string, unknown>> = [];

vi.mock('xlsx', () => ({
  read: vi.fn(() => ({
    SheetNames: ['Sheet1'],
    Sheets: { Sheet1: {} },
  })),
  utils: {
    sheet_to_json: vi.fn(() => mockSheetRows),
  },
}));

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
}));

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

async function uploadFakeFile() {
  const fileInput = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  expect(fileInput).toBeTruthy();
  // Create a minimal File whose ArrayBuffer triggers the parser (xlsx is mocked).
  const file = new File([new Uint8Array([1, 2, 3])], 'leads.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  await userEvent.upload(fileInput, file);
}

describe('ImportLeadsDialog', () => {
  beforeEach(() => {
    mockUser = null;
    mockSales = [];
    mockSheetRows = [];
  });

  it('marketing user: renders per-row Sale select; clearing one row disables Import', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [
      { id: 's-busy', displayName: 'Sale Busy', branchId: 'cs1', activeLeadCount: 10 },
      { id: 's-free', displayName: 'Sale Free', branchId: 'cs2', activeLeadCount: 1 },
    ];
    mockSheetRows = [
      { SDT: '0901111111', 'Họ tên': 'Nguyen A' },
      { SDT: '0902222222', 'Họ tên': 'Nguyen B' },
    ];

    renderWithClient(<ImportLeadsDialog />);
    await userEvent.click(screen.getByRole('button', { name: /import excel/i }));
    await uploadFakeFile();

    // Wait for rows to render (table appears)
    await waitFor(() => {
      expect(screen.getByText(/2 hợp lệ/)).toBeInTheDocument();
    });

    // Per-row Sale selects should be present (one per row)
    const rowSelects = await screen.findAllByTestId(/row-sale-select-/);
    expect(rowSelects).toHaveLength(2);

    // Both default to least-loaded (s-free)
    await waitFor(() => {
      expect((rowSelects[0] as HTMLSelectElement).value).toBe('s-free');
      expect((rowSelects[1] as HTMLSelectElement).value).toBe('s-free');
    });

    // Import button should be enabled now
    const importBtn = screen.getByRole('button', { name: /^Import 2 lead$/ }) as HTMLButtonElement;
    expect(importBtn.disabled).toBe(false);

    // Clear one row's sale → button should disable
    await userEvent.selectOptions(rowSelects[0]!, '');
    await waitFor(() => {
      expect((rowSelects[0] as HTMLSelectElement).value).toBe('');
    });

    const importBtnAfter = screen.getByRole('button', { name: /^Import 2 lead$/ }) as HTMLButtonElement;
    expect(importBtnAfter.disabled).toBe(true);
  });

  it('marketing user: bulk-fill select assigns all rows to chosen sale', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [
      { id: 's-busy', displayName: 'Sale Busy', branchId: 'cs1', activeLeadCount: 10 },
      { id: 's-free', displayName: 'Sale Free', branchId: 'cs2', activeLeadCount: 1 },
    ];
    mockSheetRows = [
      { SDT: '0901111111' },
      { SDT: '0902222222' },
    ];

    renderWithClient(<ImportLeadsDialog />);
    await userEvent.click(screen.getByRole('button', { name: /import excel/i }));
    await uploadFakeFile();

    const bulk = (await screen.findByTestId('bulk-sale-select')) as HTMLSelectElement;
    await userEvent.selectOptions(bulk, 's-busy');

    const rowSelects = await screen.findAllByTestId(/row-sale-select-/);
    await waitFor(() => {
      expect((rowSelects[0] as HTMLSelectElement).value).toBe('s-busy');
      expect((rowSelects[1] as HTMLSelectElement).value).toBe('s-busy');
    });
  });

  it('marketing user: no sales available → Import disabled', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [];
    mockSheetRows = [{ SDT: '0901111111' }];

    renderWithClient(<ImportLeadsDialog />);
    await userEvent.click(screen.getByRole('button', { name: /import excel/i }));
    await uploadFakeFile();

    await waitFor(() => {
      expect(screen.getByText(/1 hợp lệ/)).toBeInTheDocument();
    });

    const importBtn = screen.getByRole('button', { name: /^Import 1 lead$/ }) as HTMLButtonElement;
    expect(importBtn.disabled).toBe(true);
  });
});
