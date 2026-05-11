import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { unsubscribeFromPush } from '@/lib/push/subscription';

export interface AuthUser {
  id: string;
  username: string;
  role: 'super_admin' | 'admin' | 'marketing' | 'sale';
  branchId: string | null;
  fullName: string;
  displayName: string;
  mustChangePassword: boolean;
  telegramChatId: string | null;
  pushEnabled: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh(): Promise<AuthUser | null> {
    try {
      const body = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(body.user);
      return body.user;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUser(null);
      } else {
        console.error(e);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function login(username: string, password: string) {
    const body = await api.post<{ user: AuthUser }>('/auth/login', { username, password });
    setUser(body.user);
    return body.user;
  }

  async function logout() {
    // Best-effort push cleanup before clearing the session.
    await unsubscribeFromPush().catch((e) => console.error('push cleanup on logout failed', e));
    await api.post('/auth/logout', {});
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext must be used within AuthProvider');
  return ctx;
}
