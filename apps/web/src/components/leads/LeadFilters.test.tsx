import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LeadFilters } from './LeadFilters';

vi.mock('@/hooks/useSales', () => ({
  useMarketingUsers: () => ({ data: { users: [] }, isLoading: false }),
  useSalesWithLoad: () => ({
    data: { sales: [{ id: 'sale-1', displayName: 'Sale Mot', branchId: null, activeLeadCount: 0 }] },
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useLeadSources', () => ({
  useLeadSources: () => ({ data: [{ id: 'fb_ads', name: 'FB Ads', icon: null, sortOrder: 1, active: true }] }),
}));

describe('LeadFilters', () => {
  it('applies unassigned filter via the dialog Sale select', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{}} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }));
    const saleSelect = screen.getByDisplayValue('Tất cả Sale');
    await userEvent.selectOptions(saleSelect, 'unassigned');
    await userEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ unassigned: true }));
  });

  it('applies a specific sale filter via the dialog', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{}} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }));
    await userEvent.selectOptions(screen.getByDisplayValue('Tất cả Sale'), 'sale-1');
    await userEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ saleId: 'sale-1' }));
  });

  it('shows a chip for active filters and clears it on X', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{ unassigned: true }} onChange={onChange} />);
    expect(screen.getByText('Sale: Chưa gán')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Bỏ lọc Sale: Chưa gán' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ unassigned: undefined }));
  });

  it('clears every filter except nothing with Xoá tất cả', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{ status: 'contacted', q: 'abc' }} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Xoá tất cả' }));
    expect(onChange).toHaveBeenCalledWith({});
  });

  it('updates q from the quick search input', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{}} onChange={onChange} />);
    await userEvent.type(screen.getByPlaceholderText('Tìm SĐT/tên...'), 'a');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ q: 'a' }));
  });
});
