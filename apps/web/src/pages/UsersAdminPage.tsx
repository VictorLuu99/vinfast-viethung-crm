import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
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
      else setError('Lỗi không xác định');
    }
  }

  const isSuperAdmin = me?.role === 'super_admin';
  const roleOptions = isSuperAdmin
    ? ['super_admin', 'admin', 'marketing', 'sale']
    : ['sale']; // admin can only create sale

  const users = usersData?.users ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Quản lý nhân sự</h1>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button>+ Thêm user</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Thêm nhân sự</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Họ tên *</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
              <div><Label>Username *</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="vd: linh.cs5" /></div>
              <div>
                <Label>Mật khẩu *</Label>
                <div className="relative">
                  <Input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="viethung2026" />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div><Label>Display name</Label><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Tự tạo nếu để trống" /></div>
              <div>
                <Label>Vai trò</Label>
                <select className="w-full rounded-md border px-3 py-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
                  {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              {(role === 'admin' || role === 'sale') && (
                <div>
                  <Label>Cơ sở</Label>
                  <select className="w-full rounded-md border px-3 py-2 text-sm" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                    <option value="">— Chọn cơ sở —</option>
                    {(branches.data?.branches ?? []).map(b => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}
                  </select>
                </div>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button onClick={handleCreate} disabled={!username || !password || !fullName || createMut.isPending} className="w-full">
                {createMut.isPending ? 'Đang tạo…' : 'Tạo nhân sự'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading && <p>Đang tải…</p>}
      <div className="overflow-x-auto rounded-md border bg-background">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2">Username</th>
              <th className="px-3 py-2">Họ tên</th>
              <th className="px-3 py-2">Vai trò</th>
              <th className="px-3 py-2">Cơ sở</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2">Hành động</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="px-3 py-2 font-mono">{u.username}</td>
                <td className="px-3 py-2">{u.fullName}</td>
                <td className="px-3 py-2"><Badge variant="outline">{u.role}</Badge></td>
                <td className="px-3 py-2">{u.branchId?.toUpperCase() ?? '—'}</td>
                <td className="px-3 py-2">
                  <Badge variant={u.active ? 'default' : 'secondary'}>{u.active ? 'Active' : 'Inactive'}</Badge>
                </td>
                <td className="px-3 py-2 flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleActiveMut.mutate({ id: u.id, active: !u.active })}
                  >
                    {u.active ? 'Tắt' : 'Bật'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const pw = prompt('Mật khẩu mới:');
                      if (pw && pw.length >= 6) resetPwMut.mutate({ id: u.id, newPassword: pw });
                    }}
                  >
                    Reset PW
                  </Button>
                  {!u.active && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        if (confirm(`Lưu trữ user "${u.fullName}"? User sẽ không hiển thị nữa.`))
                          archiveMut.mutate({ id: u.id });
                      }}
                    >
                      Lưu trữ
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
