import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuthContext } from './AuthContext';

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async () => ({
      user: {
        id: 'u1',
        username: 'ceo',
        role: 'super_admin',
        branchId: null,
        fullName: 'CEO',
        displayName: 'CEO',
        mustChangePassword: false,
        telegramChatId: null,
      },
    })),
    post: vi.fn(),
  },
  ApiError: class extends Error {
    constructor(
      public status: number,
      public code: string,
      m: string,
    ) {
      super(m);
    }
  },
}));

function Peek() {
  const { user, loading } = useAuthContext();
  if (loading) return <div>loading</div>;
  return <div>{user?.username ?? 'anon'}</div>;
}

describe('AuthProvider', () => {
  it('loads /me on mount and exposes user', async () => {
    render(
      <AuthProvider>
        <Peek />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByText('ceo')).toBeInTheDocument());
  });
});
