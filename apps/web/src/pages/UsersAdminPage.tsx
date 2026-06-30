import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Plus, RotateCcw, Archive, Pencil } from 'lucide-react';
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
  telegramChatId: string | null;
  active: boolean;
  mustChangePassword: boolean;
}

// Telegram is only used by marketing (sale no longer logs in / receives notifications).
function isMissingTelegram(u: Pick<UserRow, 'role' | 'telegramChatId'>) {
  return u.role === 'marketing' && !u.telegramChatId;
}

const DEFAULT_PASSWORD = '1111';

function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Array<{ id: string; code: string; name: string }> }>('/branches'),
  });
}

function UserMobileCard({
  u,
  onEdit,
  onToggleActive,
  onResetPw,
  onArchive,
}: {
  u: UserRow;
  onEdit: () => void;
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
          {u.active ? 'Hoạt động' : 'Tắt'}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="outline" className="text-xs">{u.role}</Badge>
        <span>{u.branchId?.toUpperCase() ?? '—'}</span>
        {isMissingTelegram(u) && (
          <Badge variant="warning" className="text-xs">⚠ Chưa có Telegram</Badge>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil className="mr-1 h-3 w-3" />
          Sửa
        </Button>
        <Button variant="outline" size="sm" onClick={onToggleActive}>
          {u.active ? 'Tắt' : 'Bật'}
        </Button>
        <Button variant="outline" size="sm" onClick={onResetPw}>
          <RotateCcw className="mr-1 h-3 w-3" />
          Reset MK
        </Button>
        {!u.active && (
          <Button variant="destructive" size="sm" onClick={onArchive}>
            <Archive className="mr-1 h-3 w-3" />
            Lưu trữ
          </Button>
        )}
      </div>
    </Card>
  );
}

type Branch = { id: string; code: string; name: string };

const ALL_ROLES = ['super_admin', 'admin', 'marketing', 'sale'];

// Edit dialog — CEO (super_admin) may edit anything except username; branch admins
// may edit name/telegram of their own sale users (role & branch locked server-side).
function EditUserDialog({
  u,
  branches,
  isSuperAdmin,
  onClose,
}: {
  u: UserRow;
  branches: Branch[];
  isSuperAdmin: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(u.fullName);
  const [displayName, setDisplayName] = useState(u.displayName);
  const [role, setRole] = useState(u.role);
  const [branchId, setBranchId] = useState(u.branchId ?? '');
  const [telegramChatId, setTelegramChatId] = useState(u.telegramChatId ?? '');
  const [error, setError] = useState<string | null>(null);

  const telegramTrim = telegramChatId.trim();
  const telegramValid = telegramTrim === '' ? true : /^\d{6,15}$/.test(telegramTrim);
  const telegramError = !telegramValid ? 'Chat ID phải là số từ 6 đến 15 chữ số' : null;
  const branchRequired = isSuperAdmin && (role === 'admin' || role === 'sale');
  const branchOk = !branchRequired || !!branchId;

  const mut = useMutation({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mutationFn: (data: any) => api.patch(`/users/${u.id}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      onClose();
    },
  });

  async function handleSave() {
    setError(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const patch: any = {
      fullName,
      displayName: displayName || fullName,
      telegramChatId: telegramTrim || null,
    };
    if (isSuperAdmin) {
      patch.role = role;
      patch.branchId = role === 'super_admin' || role === 'marketing' ? null : branchId || null;
    }
    try {
      await mut.mutateAsync(patch);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Sửa nhân sự</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Username</Label>
            <Input value={u.username} disabled className="font-mono" />
            <p className="mt-1 text-xs text-muted-foreground">Không thể đổi username</p>
          </div>
          <div><Label>Họ tên *</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
          <div><Label>Display name</Label><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Tự tạo nếu để trống" /></div>
          <div>
            <Label>Vai trò</Label>
            <select
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm disabled:opacity-60"
              value={role}
              disabled={!isSuperAdmin}
              onChange={(e) => setRole(e.target.value)}
            >
              {(isSuperAdmin ? ALL_ROLES : [role]).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          {(role === 'admin' || role === 'sale') && (
            <div>
              <Label>Cơ sở{branchRequired && <span className="text-destructive"> *</span>}</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm disabled:opacity-60"
                value={branchId}
                disabled={!isSuperAdmin}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">— Chọn cơ sở —</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <Label>Telegram Chat ID <span className="text-xs font-normal text-muted-foreground">(tuỳ chọn)</span></Label>
            <Input value={telegramChatId} onChange={(e) => setTelegramChatId(e.target.value)} placeholder="vd: 123456789" inputMode="numeric" />
            {telegramError && <p className="mt-1 text-sm text-destructive">{telegramError}</p>}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button
            onClick={handleSave}
            disabled={!fullName || !telegramValid || !branchOk || mut.isPending}
            className="w-full"
          >
            {mut.isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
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
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<string>('sale');
  const [branchId, setBranchId] = useState<string>('');
  const [telegramChatId, setTelegramChatId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Telegram is optional for everyone now; only validate format when a value is entered.
  const telegramChatIdTrim = telegramChatId.trim();
  const telegramChatIdValid =
    telegramChatIdTrim === '' ? true : /^\d{6,15}$/.test(telegramChatIdTrim);
  const telegramError = !telegramChatIdValid ? 'Chat ID phải là số từ 6 đến 15 chữ số' : null;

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
    setPassword(DEFAULT_PASSWORD);
    setFullName('');
    setDisplayName('');
    setRole('sale');
    setBranchId('');
    setTelegramChatId('');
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
        telegramChatId: telegramChatIdTrim || null,
      });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    }
  }

  const isSuperAdmin = me?.role === 'super_admin';
  const roleOptions = isSuperAdmin
    ? ['super_admin', 'admin', 'marketing', 'sale']
    : ['sale'];

  const users = usersData?.users ?? [];

  function handleResetPw(u: UserRow) {
    const pw = prompt('Mật khẩu mới:', DEFAULT_PASSWORD);
    if (pw && pw.length >= 4) resetPwMut.mutate({ id: u.id, newPassword: pw });
  }

  function handleArchive(u: UserRow) {
    if (confirm(`Lưu trữ user "${u.fullName}"? User sẽ không hiển thị nữa.`))
      archiveMut.mutate({ id: u.id });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-semibold">Quản lý nhân sự</h1>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="md:size-default">
              <Plus className="mr-1 h-4 w-4 md:mr-2" />
              <span className="hidden sm:inline">Thêm user</span>
              <span className="sm:hidden">Thêm</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Thêm nhân sự</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Họ tên *</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
              <div><Label>Username *</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="vd: linh.cs5" /></div>
              <div>
                <Label>Mật khẩu * <span className="text-xs font-normal text-muted-foreground">(mặc định 1111)</span></Label>
                <div className="relative">
                  <Input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="1111" />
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
              <div><Label>Display name</Label><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Tự tạo nếu để trống" /></div>
              <div>
                <Label>Vai trò</Label>
                <select className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
                  {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              {(role === 'admin' || role === 'sale') && (
                <div>
                  <Label>Cơ sở</Label>
                  <select className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                    <option value="">— Chọn cơ sở —</option>
                    {(branches.data?.branches ?? []).map(b => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <Label>
                  Telegram Chat ID <span className="text-xs font-normal text-muted-foreground">(tuỳ chọn)</span>
                </Label>
                <Input
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="vd: 123456789"
                  inputMode="numeric"
                />
                <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
                  <p className="font-medium">ℹ️ Cách lấy Chat ID:</p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                    <li>Nhân viên mở Telegram, tìm bot hoặc link t.me/[tên bot]</li>
                    <li>Bấm &quot;Start&quot; (hoặc gõ /start)</li>
                    <li>Bot reply số Chat ID — copy và dán vào ô này</li>
                  </ol>
                </div>
                {telegramError && (
                  <p className="mt-1 text-sm text-destructive">{telegramError}</p>
                )}
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button
                onClick={handleCreate}
                disabled={
                  !username ||
                  !password ||
                  !fullName ||
                  !telegramChatIdValid ||
                  createMut.isPending
                }
                className="w-full"
              >
                {createMut.isPending ? 'Đang tạo...' : 'Tạo nhân sự'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      {/* Mobile card view */}
      <div className="flex flex-col gap-3 md:hidden">
        {users.map((u) => (
          <UserMobileCard
            key={u.id}
            u={u}
            onEdit={() => setEditingUser(u)}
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
              <th className="px-4 py-3 font-medium">Họ tên</th>
              <th className="px-4 py-3 font-medium">Vai trò</th>
              <th className="px-4 py-3 font-medium">Cơ sở</th>
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="px-4 py-3 font-medium">Hành động</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t transition-colors hover:bg-muted/30">
                <td className="px-4 py-3 font-mono">{u.username}</td>
                <td className="px-4 py-3">{u.fullName}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="outline">{u.role}</Badge>
                    {isMissingTelegram(u) && (
                      <Badge variant="warning" className="text-xs">⚠ Chưa có Telegram</Badge>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3">{u.branchId?.toUpperCase() ?? '—'}</td>
                <td className="px-4 py-3">
                  <Badge variant={u.active ? 'success' : 'secondary'}>{u.active ? 'Hoạt động' : 'Tắt'}</Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setEditingUser(u)}>
                      <Pencil className="mr-1 h-3 w-3" />
                      Sửa
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleActiveMut.mutate({ id: u.id, active: !u.active })}
                    >
                      {u.active ? 'Tắt' : 'Bật'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleResetPw(u)}>
                      Reset MK
                    </Button>
                    {!u.active && (
                      <Button variant="destructive" size="sm" onClick={() => handleArchive(u)}>
                        Lưu trữ
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingUser && (
        <EditUserDialog
          key={editingUser.id}
          u={editingUser}
          branches={branches.data?.branches ?? []}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setEditingUser(null)}
        />
      )}
    </div>
  );
}
