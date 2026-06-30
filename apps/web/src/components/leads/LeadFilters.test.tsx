import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LeadFilters } from './LeadFilters';

vi.mock('@/hooks/useSales', () => ({
  useMarketingUsers: () => ({ data: { users: [] }, isLoading: false }),
}));

describe('LeadFilters', () => {
  it('toggles unassigned filter via the Sale select', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{}} onChange={onChange} />);
    const saleSelect = screen.getByDisplayValue('Tất cả Sale');
    await userEvent.selectOptions(saleSelect, 'unassigned');
    expect(onChange).toHaveBeenCalledWith({ unassigned: true });
  });

  it('renders the unassigned option as selected when value is true', () => {
    render(<LeadFilters value={{ unassigned: true }} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('Chưa gán')).toBeInTheDocument();
  });

  it('clears unassigned to undefined when reverting to "Tất cả Sale"', async () => {
    const onChange = vi.fn();
    render(<LeadFilters value={{ unassigned: true }} onChange={onChange} />);
    const saleSelect = screen.getByDisplayValue('Chưa gán');
    await userEvent.selectOptions(saleSelect, '');
    expect(onChange).toHaveBeenCalledWith({ unassigned: undefined });
  });
});
