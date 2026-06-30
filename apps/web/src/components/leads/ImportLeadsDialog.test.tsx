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

// Test seam: array-of-arrays the mocked xlsx.utils.sheet_to_json will return.
// parseFile reads with { header: 1 } and auto-detects the header row, so the first
// inner array is the header and the rest are data rows.
let mockSheetRows: unknown[][] = [];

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
      ['SĐT', 'Họ tên'],
      ['0901111111', 'Nguyen A'],
      ['0902222222', 'Nguyen B'],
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
      ['SĐT', 'Họ tên'],
      ['0901111111', ''],
      ['0902222222', ''],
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

  it('marketing user: re-uploading a file clears stale row sale picks', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [
      { id: 's-busy', displayName: 'Sale Busy', branchId: 'cs1', activeLeadCount: 10 },
      { id: 's-free', displayName: 'Sale Free', branchId: 'cs2', activeLeadCount: 1 },
    ];
    // First file: 5 rows
    mockSheetRows = [
      ['SĐT', 'Họ tên'],
      ['0901111111', ''],
      ['0902222222', ''],
      ['0903333333', ''],
      ['0904444444', ''],
      ['0905555555', ''],
    ];

    renderWithClient(<ImportLeadsDialog />);
    await userEvent.click(screen.getByRole('button', { name: /import excel/i }));
    await uploadFakeFile();

    // Auto-fill: every row defaults to least-loaded (s-free)
    const rowSelects = await screen.findAllByTestId(/row-sale-select-/);
    expect(rowSelects).toHaveLength(5);
    await waitFor(() => {
      expect((rowSelects[2] as HTMLSelectElement).value).toBe('s-free');
    });

    // User overrides row 2 to Sale Busy
    await userEvent.selectOptions(rowSelects[2]!, 's-busy');
    await waitFor(() => {
      expect((rowSelects[2] as HTMLSelectElement).value).toBe('s-busy');
    });

    // Now upload a *different* file with only 3 rows
    mockSheetRows = [
      ['SĐT', 'Họ tên'],
      ['0908888881', ''],
      ['0908888882', ''],
      ['0908888883', ''],
    ];
    await uploadFakeFile();

    // After re-upload, all rows should be auto-filled fresh with s-free.
    // Specifically row 2 must NOT inherit the stale s-busy pick from file A.
    await waitFor(() => {
      const after = screen.getAllByTestId(/row-sale-select-/);
      expect(after).toHaveLength(3);
      expect((after[0] as HTMLSelectElement).value).toBe('s-free');
      expect((after[1] as HTMLSelectElement).value).toBe('s-free');
      expect((after[2] as HTMLSelectElement).value).toBe('s-free');
    });

    // Bulk-fill select should also have been reset to ''
    const bulk = screen.getByTestId('bulk-sale-select') as HTMLSelectElement;
    expect(bulk.value).toBe('');
  });

  it('marketing user: no sales available → Import disabled', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    mockSales = [];
    mockSheetRows = [
      ['SĐT', 'Họ tên'],
      ['0901111111', ''],
    ];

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
