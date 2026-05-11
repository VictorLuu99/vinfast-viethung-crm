import { useQuery } from '@tanstack/react-query';
import { useTransfers } from '@/hooks/useInventory';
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

export function InventoryTransfersPage() {
  const { data, isLoading } = useTransfers({});
  const branchesQ = useBranches();
  const usersQ = useUsersBasic();

  const branchById = new Map((branchesQ.data?.branches ?? []).map((b) => [b.id, b]));
  const userById = new Map((usersQ.data?.users ?? []).map((u) => [u.id, u]));

  const transfers = data?.transfers ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-lg md:text-xl font-semibold">Phiếu chuyển kho</h1>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Thời gian</th>
              <th className="px-4 py-3 text-left font-medium">Từ CN</th>
              <th className="px-4 py-3 text-left font-medium">Đến CN</th>
              <th className="px-4 py-3 text-left font-medium">Loại</th>
              <th className="px-4 py-3 text-right font-medium">SL</th>
              <th className="px-4 py-3 text-left font-medium">Người tạo</th>
              <th className="px-4 py-3 text-left font-medium">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {transfers.map((t) => (
              <tr key={t.id} className="border-t hover:bg-muted/30">
                <td className="px-4 py-3 whitespace-nowrap">
                  {new Date(t.createdAt).toLocaleString('vi-VN')}
                </td>
                <td className="px-4 py-3">{branchById.get(t.fromBranchId)?.name ?? t.fromBranchId}</td>
                <td className="px-4 py-3">{branchById.get(t.toBranchId)?.name ?? t.toBranchId}</td>
                <td className="px-4 py-3">{t.itemType === 'vehicle_variant' ? 'Xe' : 'Phụ kiện'}</td>
                <td className="px-4 py-3 text-right font-medium">{t.quantity}</td>
                <td className="px-4 py-3">
                  {userById.get(t.createdBy)?.fullName ?? t.createdBy}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{t.note ?? '—'}</td>
              </tr>
            ))}
            {!isLoading && transfers.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                  Chưa có phiếu chuyển nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
