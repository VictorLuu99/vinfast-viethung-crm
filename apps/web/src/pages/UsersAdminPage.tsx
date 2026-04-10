import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Plus, RotateCcw, Archive } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  displayName: string;
  role: string;
  branchId: string | null;
  active: boolean;
  mustChangePassword: boolean;
}

function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Array<{ id: string; code: string; name: string }> }>('/branches'),
  });
}

function UserMobileCard({
  u,
  onToggleActive,
  onResetPw,
  onArchive,
}: {
  u: UserRow;
  onToggleActive: () => void;
  onResetPw: () => void;
  onArchive: () => void;
}) {
  return (
    <Card className={`p-4 ${!u.active ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-medium">{u.fullName}</div>
          <div className="font-mono text-sm text-muted-foreground">{u.username}</div>
        </div>
        <Badge variant={u.active ? 'success' : 'secondary'}>
          {u.active ? 'Active' : 'Inactive'}
        </Badge>
      </div>
      <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="outline" className="text-xs">{u.role}</Badge>
        <span>{u.branchId?.toUpperCase() ?? '—'}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onToggleActive}>
          {u.active ? 'Tat' : 'Bat'}
        </Button>
        <Button variant="outline" size="sm" onClick={onResetPw}>
          <RotateCcw className="mr-1 h-3 w-3" />
          Reset PW
        </Button>
        {!u.active && (
          <Button variant="destructive" size="sm" onClick={onArchive}>
            <Archive className="mr-1 h-3 w-3" />
            Luu tru
          </Button>
        )}
      </div>
    </Card>
  );
}

export function UsersAdminPage() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const { data: usersData, isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.get<{ users: UserRow[] }>('/users'),
  });
  const branches = useBranches();

  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<string>('sale');
  const [branchId, setBranchId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const createMut = useMutation({
    mutationFn: (data: any) => api.post('/users', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setCreateOpen(false);
      resetForm();
    },
  });

  const toggleActiveMut = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.patch(`/users/${id}`, { active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const resetPwMut = useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      api.post(`/users/${id}/reset-password`, { newPassword }),
  });

  const archiveMut = useMutation({
    mutationFn: ({ id }: { id: string }) =>
      api.patch(`/users/${id}`, { isShow: false }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  function resetForm() {
    setUsername('');
    setPassword('');
    setFullName('');
    setDisplayName('');
    setRole('sale');
    setBranchId('');
    setError(null);
    setShowPassword(false);
  }

  async function handleCreate() {
    setError(null);
    try {
      await createMut.mutateAsync({
        username,
        password,
        fullName,
        displayName: displayName || `${fullName}${branchId ? ` - ${branchId.toUpperCase()}` : ''}`,
        role,
        branchId: role === 'super_admin' || role === 'marketing' ? null : branchId || null,
      });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Loi khong xac dinh');
    }
  }

  const isSuperAdmin = me?.role === 'super_admin';
  const roleOptions = isSuperAdmin
    ? ['super_admin', 'admin', 'marketing', 'sale']
    : ['sale'];

  const users = usersData?.users ?? [];

  function handleResetPw(u: UserRow) {
    const pw = prompt('Mat khau moi:');
    if (pw && pw.length >= 6) resetPwMut.mutate({ id: u.id, newPassword: pw });
  }

  function handleArchive(u: UserRow) {
    if (confirm(`Luu tru user "${u.fullName}"? User se khong hien thi nua.`))
      archiveMut.mutate({ id: u.id });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-semibold">Quan ly nhan su</h1>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="md:size-default">
              <Plus className="mr-1 h-4 w-4 md:mr-2" />
              <span className="hidden sm:inline">Them user</span>
              <span className="sm:hidden">Them</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Them nhan su</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Ho ten *</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
              <div><Label>Username *</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="vd: linh.cs5" /></div>
              <div>
                <Label>Mat khau *</Label>
                <div className="relative">
                  <Input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="viethung2026" />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div><Label>Display name</Label><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Tu tao neu de trong" /></div>
              <div>
                <Label>Vai tro</Label>
                <select className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
                  {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              {(role === 'admin' || role === 'sale') && (
                <div>
                  <Label>Co so</Label>
                  <select className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                    <option value="">— Chon co so —</option>
                    {(branches.data?.branches ?? []).map(b => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}
                  </select>
                </div>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button onClick={handleCreate} disabled={!username || !password || !fullName || createMut.isPending} className="w-full">
                {createMut.isPending ? 'Dang tao...' : 'Tao nhan su'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading && <p className="text-muted-foreground">Dang tai...</p>}

      {/* Mobile card view */}
      <div className="flex flex-col gap-3 md:hidden">
        {users.map((u) => (
          <UserMobileCard
            key={u.id}
            u={u}
            onToggleActive={() => toggleActiveMut.mutate({ id: u.id, active: !u.active })}
            onResetPw={() => handleResetPw(u)}
            onArchive={() => handleArchive(u)}
          />
        ))}
      </div>

      {/* Desktop table view */}
      <div className="hidden md:block overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-4 py-3 font-medium">Username</th>
              <th className="px-4 py-3 font-medium">Ho ten</th>
              <th className="px-4 py-3 font-medium">Vai tro</th>
              <th className="px-4 py-3 font-medium">Co so</th>
              <th className="px-4 py-3 font-medium">Trang thai</th>
              <th className="px-4 py-3 font-medium">Hanh dong</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t transition-colors hover:bg-muted/30">
                <td className="px-4 py-3 font-mono">{u.username}</td>
                <td className="px-4 py-3">{u.fullName}</td>
                <td className="px-4 py-3"><Badge variant="outline">{u.role}</Badge></td>
                <td className="px-4 py-3">{u.branchId?.toUpperCase() ?? '—'}</td>
                <td className="px-4 py-3">
                  <Badge variant={u.active ? 'success' : 'secondary'}>{u.active ? 'Active' : 'Inactive'}</Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleActiveMut.mutate({ id: u.id, active: !u.active })}
                    >
                      {u.active ? 'Tat' : 'Bat'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleResetPw(u)}>
                      Reset PW
                    </Button>
                    {!u.active && (
                      <Button variant="destructive" size="sm" onClick={() => handleArchive(u)}>
                        Luu tru
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
