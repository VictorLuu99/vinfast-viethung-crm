import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useMovements } from '@/hooks/useInventory';
import { api } from '@/lib/api';

interface Branch {
  id: string;
  code: string;
  name: string;
}

interface User {
  id: string;
  username: string;
  fullName: string;
}

function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Branch[] }>('/branches'),
  });
}

function useUsersBasic() {
  return useQuery({
    queryKey: ['users-basic'],
    queryFn: () => api.get<{ users: User[] }>('/users'),
  });
}

const REASON_LABELS: Record<string, string> = {
  manual_in: 'Nhập về',
  manual_out: 'Xuất tay',
  transfer_in: 'Chuyển đến',
  transfer_out: 'Chuyển đi',
  sale: 'Bán hàng',
  adjustment: 'Điều chỉnh',
};

export function InventoryMovementsPage() {
  const [reason, setReason] = useState<string | undefined>(undefined);
  const { data, isLoading } = useMovements({ reason });
  const branchesQ = useBranches();
  const usersQ = useUsersBasic();

  const branchById = new Map((branchesQ.data?.branches ?? []).map((b) => [b.id, b]));
  const userById = new Map((usersQ.data?.users ?? []).map((u) => [u.id, u]));

  const movements = data?.movements ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-lg md:text-xl font-semibold">Lịch sử kho</h1>

      <div className="flex flex-wrap items-center gap-2">
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={reason ?? ''}
          onChange={(e) => setReason(e.target.value || undefined)}
        >
          <option value="">Tất cả lý do</option>
          {Object.entries(REASON_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Thời gian</th>
              <th className="px-4 py-3 text-left font-medium">Loại</th>
              <th className="px-4 py-3 text-left font-medium">Item</th>
              <th className="px-4 py-3 text-left font-medium">CN</th>
              <th className="px-4 py-3 text-right font-medium">Delta</th>
              <th className="px-4 py-3 text-left font-medium">Lý do</th>
              <th className="px-4 py-3 text-left font-medium">Tham chiếu</th>
              <th className="px-4 py-3 text-left font-medium">Người</th>
              <th className="px-4 py-3 text-left font-medium">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <tr key={m.id} className="border-t hover:bg-muted/30">
                <td className="px-4 py-3 whitespace-nowrap">
                  {new Date(m.createdAt).toLocaleString('vi-VN')}
                </td>
                <td className="px-4 py-3">{m.itemType === 'vehicle_variant' ? 'Xe' : 'Phụ kiện'}</td>
                <td className="px-4 py-3 font-mono text-xs">{m.itemId.slice(0, 8)}…</td>
                <td className="px-4 py-3">{branchById.get(m.branchId)?.name ?? m.branchId}</td>
                <td
                  className={`px-4 py-3 text-right font-medium ${m.delta < 0 ? 'text-destructive' : 'text-emerald-600'}`}
                >
                  {m.delta > 0 ? `+${m.delta}` : m.delta}
                </td>
                <td className="px-4 py-3">{REASON_LABELS[m.reason] ?? m.reason}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {m.refType ? `${m.refType}:${m.refId?.slice(0, 8) ?? ''}…` : '—'}
                </td>
                <td className="px-4 py-3">{userById.get(m.userId)?.fullName ?? m.userId}</td>
                <td className="px-4 py-3 text-muted-foreground">{m.note ?? '—'}</td>
              </tr>
            ))}
            {!isLoading && movements.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-muted-foreground">
                  Chưa có biến động nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
