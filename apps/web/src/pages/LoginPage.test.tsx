import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginPage } from './LoginPage';

const loginMock = vi.fn(async () => ({
  id: 'u1',
  username: 'ceo',
  role: 'super_admin' as const,
  branchId: null,
  fullName: 'CEO',
  displayName: 'CEO',
  mustChangePassword: false,
  telegramChatId: null,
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
    user: null,
    loading: false,
    login: loginMock,
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useSearch: () => ({}),
}));

describe('LoginPage', () => {
  it('submits username and password', async () => {
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText('Tên đăng nhập'), 'ceo');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'ChangeMe123');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));
    expect(loginMock).toHaveBeenCalledWith('ceo', 'ChangeMe123');
  });
});
