import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckSquare, Plus, Pencil, CheckCircle, XCircle, Trash2, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import {
  useTasks,
  useCreateTask,
  useUpdateTask,
  useCompleteTask,
  useCancelTask,
  useDeleteTask,
  type Task,
  type TaskType,
  type TaskStatus,
  type TaskListFilter,
} from '@/hooks/useTasks';

interface SaleUser {
  id: string;
  displayName: string;
  branchId: string | null;
  role: string;
}

function useUsers() {
  return useQuery({
    queryKey: ['users', 'all'],
    queryFn: () => api.get<{ users: SaleUser[] }>('/users'),
  });
}

const TYPE_LABEL: Record<TaskType, string> = {
  call: 'Gọi điện',
  test_drive: 'Lái thử',
  delivery: 'Giao xe',
  follow_up: 'Chăm sóc',
  other: 'Khác',
};

const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: 'Chờ',
  done: 'Hoàn tất',
  overdue: 'Quá hạn',
  cancelled: 'Đã huỷ',
};

const STATUS_COLOR: Record<TaskStatus, string> = {
  pending: 'bg-blue-100 text-blue-800',
  done: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-100 text-gray-600',
};

const FILTER_CHIPS: { value: TaskListFilter; label: string }[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'overdue', label: 'Quá hạn' },
  { value: 'upcoming', label: 'Sắp tới' },
  { value: 'all', label: 'Tất cả' },
];

function formatDateTime(ts: number) {
  return new Date(ts).toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function formatRelative(ts: number) {
  const diff = ts - Date.now();
  const abs = Math.abs(diff);
  if (abs < 60_000) return 'Vừa xong';
  if (abs < 3_600_000) return `${Math.round(abs / 60_000)} phút`;
  if (abs < 86_400_000) return `${Math.round(abs / 3_600_000)} giờ`;
  return `${Math.round(abs / 86_400_000)} ngày`;
}

function toLocalDatetimeValue(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type DialogMode =
  | null
  | { type: 'create' }
  | { type: 'edit'; task: Task }
  | { type: 'view'; task: Task };

export function TasksPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const canWrite = user?.role !== 'marketing';

  // Filter state
  const [activeFilter, setActiveFilter] = useState<TaskListFilter>('today');
  const [filterType, setFilterType] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterAssignee, setFilterAssignee] = useState<string>('');

  const queryFilter = useMemo(
    () => ({
      filter: activeFilter,
      type: filterType || undefined,
      status: filterStatus || undefined,
      assignedTo: filterAssignee || undefined,
    }),
    [activeFilter, filterType, filterStatus, filterAssignee],
  );

  const { data, isLoading } = useTasks(queryFilter);
  const usersQ = useUsers();
  const taskList = data?.tasks ?? [];
  const allUsers = usersQ.data?.users ?? [];
  const userById = new Map(allUsers.map((u) => [u.id, u]));

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const completeTask = useCompleteTask();
  const cancelTask = useCancelTask();
  const deleteTask = useDeleteTask();

  // Dialog state
  const [dialog, setDialog] = useState<DialogMode>(null);

  // Form state
  const [formType, setFormType] = useState<TaskType>('call');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formDueAt, setFormDueAt] = useState('');
  const [formAssignedTo, setFormAssignedTo] = useState('');
  const [formLeadId, setFormLeadId] = useState('');
  const [formOrderId, setFormOrderId] = useState('');

  function openCreate() {
    setFormType('call');
    setFormTitle('');
    setFormDescription('');
    setFormDueAt('');
    setFormAssignedTo('');
    setFormLeadId('');
    setFormOrderId('');
    setDialog({ type: 'create' });
  }

  function openEdit(task: Task) {
    setFormType(task.type);
    setFormTitle(task.title);
    setFormDescription(task.description ?? '');
    setFormDueAt(toLocalDatetimeValue(task.dueAt));
    setFormAssignedTo(task.assignedTo);
    setFormLeadId(task.relatedLeadId ?? '');
    setFormOrderId(task.relatedOrderId ?? '');
    setDialog({ type: 'edit', task });
  }

  function submitCreate() {
    if (!formTitle.trim() || !formDueAt) return;
    const dueAt = new Date(formDueAt).getTime();
    if (isNaN(dueAt)) return;

    createTask.mutate(
      {
        type: formType,
        title: formTitle.trim(),
        description: formDescription.trim() || null,
        dueAt,
        assignedTo: formAssignedTo || undefined,
        relatedLeadId: formLeadId.trim() || null,
        relatedOrderId: formOrderId.trim() || null,
      },
      { onSuccess: () => setDialog(null) },
    );
  }

  function submitEdit() {
    if (dialog?.type !== 'edit') return;
    if (!formTitle.trim() || !formDueAt) return;
    const dueAt = new Date(formDueAt).getTime();
    if (isNaN(dueAt)) return;

    updateTask.mutate(
      {
        id: dialog.task.id,
        type: formType,
        title: formTitle.trim(),
        description: formDescription.trim() || null,
        dueAt,
        relatedLeadId: formLeadId.trim() || null,
        relatedOrderId: formOrderId.trim() || null,
      },
      { onSuccess: () => setDialog(null) },
    );
  }

  function handleComplete(task: Task) {
    if (window.confirm(`Đánh dấu hoàn tất: "${task.title}"?`)) {
      completeTask.mutate(task.id);
    }
  }

  function handleCancel(task: Task) {
    if (window.confirm(`Huỷ hoạt động: "${task.title}"?`)) {
      cancelTask.mutate(task.id);
    }
  }

  function handleDelete(task: Task) {
    if (window.confirm(`Xoá hoạt động: "${task.title}"?`)) {
      deleteTask.mutate(task.id);
    }
  }

  const isTerminal = (status: TaskStatus) => status === 'done' || status === 'cancelled';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight flex items-center gap-2">
          <CheckSquare className="h-5 w-5" /> Hoạt động
        </h1>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />
            Tạo hoạt động
          </Button>
        )}
      </div>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-2">
        {FILTER_CHIPS.map((chip) => (
          <button
            key={chip.value}
            onClick={() => setActiveFilter(chip.value)}
            className={[
              'rounded-full px-4 py-1.5 text-sm font-medium press',
              'transition-all duration-fast ease-ios-out',
              activeFilter === chip.value
                ? 'bg-primary text-primary-foreground shadow-sm scale-105'
                : 'bg-muted text-muted-foreground hover:bg-muted/80',
            ].join(' ')}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Secondary filters */}
      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
        >
          <option value="">Tất cả loại</option>
          {(Object.keys(TYPE_LABEL) as TaskType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>

        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
        >
          <option value="">Tất cả trạng thái</option>
          {(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>

        {isAdmin && (
          <select
            className="rounded-lg border bg-background px-3 py-2 text-sm"
            value={filterAssignee}
            onChange={(e) => setFilterAssignee(e.target.value)}
          >
            <option value="">Tất cả nhân viên</option>
            {allUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
          </select>
        )}
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-xl border bg-card p-4 animate-pulse">
              <div className="h-9 w-9 shrink-0 rounded-lg bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-3/5 rounded bg-muted" />
                <div className="h-3 w-2/5 rounded bg-muted" />
              </div>
              <div className="h-6 w-14 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-3 py-3 text-left font-medium">Tiêu đề</th>
              <th className="px-3 py-3 text-left font-medium">Loại</th>
              <th className="px-3 py-3 text-left font-medium">Đến hạn</th>
              <th className="px-3 py-3 text-left font-medium">Phụ trách</th>
              <th className="px-3 py-3 text-center font-medium">Trạng thái</th>
              <th className="px-3 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {taskList.map((task) => (
              <tr key={task.id} className="border-t hover:bg-muted/30">
                <td className="px-3 py-3 max-w-[200px]">
                  <div className="truncate font-medium">{task.title}</div>
                  {task.description && (
                    <div className="truncate text-xs text-muted-foreground">{task.description}</div>
                  )}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <span className="text-xs bg-muted px-2 py-0.5 rounded">
                    {TYPE_LABEL[task.type]}
                  </span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <div className="text-xs">{formatDateTime(task.dueAt)}</div>
                  <div className={`text-xs ${task.status === 'overdue' ? 'text-red-600' : 'text-muted-foreground'}`}>
                    {task.status === 'overdue' ? '−' : ''}{formatRelative(task.dueAt)}
                  </div>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {userById.get(task.assignedTo)?.displayName ?? task.assignedTo}
                </td>
                <td className="px-3 py-3 text-center">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLOR[task.status]}`}
                  >
                    {STATUS_LABEL[task.status]}
                  </span>
                </td>
                <td className="px-3 py-3 text-right space-x-1 whitespace-nowrap">
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Xem"
                    onClick={() => setDialog({ type: 'view', task })}
                  >
                    <Eye className="h-3 w-3" />
                  </Button>

                  {!isTerminal(task.status) && canWrite && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Hoàn tất"
                        onClick={() => handleComplete(task)}
                      >
                        <CheckCircle className="h-3 w-3 text-emerald-600" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Sửa"
                        onClick={() => openEdit(task)}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Huỷ"
                        className="text-destructive hover:text-destructive"
                        onClick={() => handleCancel(task)}
                      >
                        <XCircle className="h-3 w-3" />
                      </Button>
                      {task.status === 'pending' && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Xoá"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDelete(task)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!isLoading && taskList.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  Không có hoạt động nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create dialog */}
      <Dialog open={dialog?.type === 'create'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tạo hoạt động mới</DialogTitle>
          </DialogHeader>
          <TaskForm
            formType={formType}
            setFormType={setFormType}
            formTitle={formTitle}
            setFormTitle={setFormTitle}
            formDescription={formDescription}
            setFormDescription={setFormDescription}
            formDueAt={formDueAt}
            setFormDueAt={setFormDueAt}
            formAssignedTo={formAssignedTo}
            setFormAssignedTo={setFormAssignedTo}
            formLeadId={formLeadId}
            setFormLeadId={setFormLeadId}
            formOrderId={formOrderId}
            setFormOrderId={setFormOrderId}
            isAdmin={isAdmin}
            users={allUsers}
            onSubmit={submitCreate}
            onCancel={() => setDialog(null)}
            isPending={createTask.isPending}
            error={createTask.error as Error | null}
            submitLabel="Tạo"
          />
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={dialog?.type === 'edit'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Sửa hoạt động</DialogTitle>
          </DialogHeader>
          <TaskForm
            formType={formType}
            setFormType={setFormType}
            formTitle={formTitle}
            setFormTitle={setFormTitle}
            formDescription={formDescription}
            setFormDescription={setFormDescription}
            formDueAt={formDueAt}
            setFormDueAt={setFormDueAt}
            formAssignedTo={formAssignedTo}
            setFormAssignedTo={setFormAssignedTo}
            formLeadId={formLeadId}
            setFormLeadId={setFormLeadId}
            formOrderId={formOrderId}
            setFormOrderId={setFormOrderId}
            isAdmin={isAdmin}
            users={allUsers}
            onSubmit={submitEdit}
            onCancel={() => setDialog(null)}
            isPending={updateTask.isPending}
            error={updateTask.error as Error | null}
            submitLabel="Lưu"
            hideAssignee // can't re-assign on edit
          />
        </DialogContent>
      </Dialog>

      {/* View dialog */}
      <Dialog open={dialog?.type === 'view'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Chi tiết hoạt động</DialogTitle>
          </DialogHeader>
          {dialog?.type === 'view' && (
            <div className="space-y-2 text-sm">
              <div>
                <strong>Tiêu đề:</strong> {dialog.task.title}
              </div>
              <div>
                <strong>Loại:</strong> {TYPE_LABEL[dialog.task.type]}
              </div>
              <div>
                <strong>Đến hạn:</strong> {formatDateTime(dialog.task.dueAt)}
              </div>
              <div>
                <strong>Trạng thái:</strong>{' '}
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLOR[dialog.task.status]}`}
                >
                  {STATUS_LABEL[dialog.task.status]}
                </span>
              </div>
              <div>
                <strong>Phụ trách:</strong>{' '}
                {userById.get(dialog.task.assignedTo)?.displayName ?? dialog.task.assignedTo}
              </div>
              {dialog.task.description && (
                <div>
                  <strong>Mô tả:</strong>
                  <p className="text-muted-foreground mt-1">{dialog.task.description}</p>
                </div>
              )}
              {dialog.task.relatedLeadId && (
                <div>
                  <strong>Lead:</strong>{' '}
                  <span className="font-mono text-xs">{dialog.task.relatedLeadId}</span>
                </div>
              )}
              {dialog.task.relatedOrderId && (
                <div>
                  <strong>Đơn hàng:</strong>{' '}
                  <span className="font-mono text-xs">{dialog.task.relatedOrderId}</span>
                </div>
              )}
              {dialog.task.doneAt && (
                <div className="text-emerald-700">
                  <strong>Hoàn tất lúc:</strong> {formatDateTime(dialog.task.doneAt)}
                </div>
              )}
              {dialog.task.cancelledAt && (
                <div className="text-gray-500">
                  <strong>Đã huỷ lúc:</strong> {formatDateTime(dialog.task.cancelledAt)}
                </div>
              )}
              <div className="text-xs text-muted-foreground pt-2 border-t">
                Tạo: {new Date(dialog.task.createdAt).toLocaleString('vi-VN')}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface TaskFormProps {
  formType: TaskType;
  setFormType: (v: TaskType) => void;
  formTitle: string;
  setFormTitle: (v: string) => void;
  formDescription: string;
  setFormDescription: (v: string) => void;
  formDueAt: string;
  setFormDueAt: (v: string) => void;
  formAssignedTo: string;
  setFormAssignedTo: (v: string) => void;
  formLeadId: string;
  setFormLeadId: (v: string) => void;
  formOrderId: string;
  setFormOrderId: (v: string) => void;
  isAdmin: boolean;
  users: SaleUser[];
  onSubmit: () => void;
  onCancel: () => void;
  isPending: boolean;
  error: Error | null;
  submitLabel: string;
  hideAssignee?: boolean;
}

function TaskForm({
  formType,
  setFormType,
  formTitle,
  setFormTitle,
  formDescription,
  setFormDescription,
  formDueAt,
  setFormDueAt,
  formAssignedTo,
  setFormAssignedTo,
  formLeadId,
  setFormLeadId,
  formOrderId,
  setFormOrderId,
  isAdmin,
  users,
  onSubmit,
  onCancel,
  isPending,
  error,
  submitLabel,
  hideAssignee = false,
}: TaskFormProps) {
  return (
    <div className="space-y-3">
      <div>
        <Label>Loại *</Label>
        <select
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          value={formType}
          onChange={(e) => setFormType(e.target.value as TaskType)}
        >
          {(Object.keys(TYPE_LABEL) as TaskType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <Label>Tiêu đề *</Label>
        <Input
          value={formTitle}
          onChange={(e) => setFormTitle(e.target.value)}
          placeholder="Nhập tiêu đề hoạt động..."
          maxLength={200}
        />
      </div>

      <div>
        <Label>Mô tả</Label>
        <textarea
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[80px] resize-y"
          value={formDescription}
          onChange={(e) => setFormDescription(e.target.value)}
          placeholder="Mô tả chi tiết (tuỳ chọn)..."
          maxLength={2000}
        />
      </div>

      <div>
        <Label>Thời hạn *</Label>
        <Input
          type="datetime-local"
          value={formDueAt}
          onChange={(e) => setFormDueAt(e.target.value)}
        />
      </div>

      {isAdmin && !hideAssignee && (
        <div>
          <Label>Phân công</Label>
          <select
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            value={formAssignedTo}
            onChange={(e) => setFormAssignedTo(e.target.value)}
          >
            <option value="">-- Tự gán --</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <Label>Lead ID (tuỳ chọn)</Label>
        <Input
          value={formLeadId}
          onChange={(e) => setFormLeadId(e.target.value)}
          placeholder="Nhập Lead ID..."
        />
      </div>

      <div>
        <Label>Đơn hàng ID (tuỳ chọn)</Label>
        <Input
          value={formOrderId}
          onChange={(e) => setFormOrderId(e.target.value)}
          placeholder="Nhập Order ID..."
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button onClick={onSubmit} disabled={!formTitle.trim() || !formDueAt || isPending}>
          {isPending ? 'Đang lưu...' : submitLabel}
        </Button>
      </div>

      {error && (
        <div className="text-destructive text-sm">{error.message}</div>
      )}
    </div>
  );
}
