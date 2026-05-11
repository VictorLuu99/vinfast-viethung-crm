import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import {
  useInventoryList,
  useAdjustStock,
  useCreateTransfer,
  type InventoryItem,
} from '@/hooks/useInventory';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { Plus, Minus, ArrowRightLeft } from 'lucide-react';

interface Branch {
  id: string;
  code: string;
  name: string;
}

function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Branch[] }>('/branches'),
  });
}

const REASON_LABELS: Record<string, string> = {
  manual_in: 'Nhập về',
  manual_out: 'Xuất tay',
  adjustment: 'Điều chỉnh kiểm kê',
};

export function InventoryPage() {
  const { user } = useAuth();
  const isSuper = user?.role === 'super_admin';
  const canWrite = isSuper || user?.role === 'admin';

  const branchesQ = useBranches();
  const branches = branchesQ.data?.branches ?? [];
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const [branchId, setBranchId] = useState<string | undefined>(
    isSuper ? undefined : user?.branchId ?? undefined,
  );
  const [itemType, setItemType] = useState<string | undefined>(undefined);
  const [q, setQ] = useState('');
  const [lowStock, setLowStock] = useState(false);

  const list = useInventoryList({
    branchId,
    itemType,
    q: q || undefined,
    lowStockThreshold: lowStock ? 2 : undefined,
  });
  const adjust = useAdjustStock();
  const transfer = useCreateTransfer();

  // Adjust dialog state
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjItem, setAdjItem] = useState<InventoryItem | null>(null);
  const [delta, setDelta] = useState('0');
  const [reason, setReason] = useState<'manual_in' | 'manual_out' | 'adjustment'>('manual_in');
  const [adjNote, setAdjNote] = useState('');

  function openAdj(item: InventoryItem) {
    setAdjItem(item);
    setDelta('0');
    setReason('manual_in');
    setAdjNote('');
    setAdjOpen(true);
  }

  function submitAdj() {
    if (!adjItem) return;
    const d = parseInt(delta, 10);
    if (!d || isNaN(d)) return;
    if (reason === 'adjustment' && !adjNote.trim()) return;
    adjust.mutate(
      {
        itemType: adjItem.itemType,
        itemId: adjItem.itemId,
        branchId: adjItem.branchId,
        delta: d,
        reason,
        note: adjNote.trim() || undefined,
      },
      { onSuccess: () => setAdjOpen(false) },
    );
  }

  // Transfer dialog state
  const [xferOpen, setXferOpen] = useState(false);
  const [xferItem, setXferItem] = useState<InventoryItem | null>(null);
  const [toBranch, setToBranch] = useState('');
  const [xferQty, setXferQty] = useState('1');
  const [xferNote, setXferNote] = useState('');

  function openXfer(item: InventoryItem) {
    setXferItem(item);
    setToBranch('');
    setXferQty('1');
    setXferNote('');
    setXferOpen(true);
  }

  function submitXfer() {
    if (!xferItem || !toBranch) return;
    const qty = parseInt(xferQty, 10);
    if (!qty || qty <= 0 || qty > xferItem.quantity) return;
    transfer.mutate(
      {
        fromBranchId: xferItem.branchId,
        toBranchId: toBranch,
        itemType: xferItem.itemType,
        itemId: xferItem.itemId,
        quantity: qty,
        note: xferNote.trim() || undefined,
      },
      { onSuccess: () => setXferOpen(false) },
    );
  }

  const items = list.data?.items ?? [];
  const xferQtyNum = parseInt(xferQty, 10);
  const xferInvalid =
    !xferItem ||
    !toBranch ||
    !xferQtyNum ||
    xferQtyNum <= 0 ||
    xferQtyNum > (xferItem?.quantity ?? 0);

  function canWriteRow(item: InventoryItem): boolean {
    if (!canWrite) return false;
    if (isSuper) return true;
    return item.branchId === user?.branchId;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg md:text-xl font-semibold">Tồn kho</h1>

      <div className="flex flex-wrap items-center gap-2">
        {isSuper && (
          <select
            className="rounded-lg border bg-background px-3 py-2 text-sm"
            value={branchId ?? ''}
            onChange={(e) => setBranchId(e.target.value || undefined)}
          >
            <option value="">Tất cả CN</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={itemType ?? ''}
          onChange={(e) => setItemType(e.target.value || undefined)}
        >
          <option value="">Tất cả loại</option>
          <option value="vehicle_variant">Xe</option>
          <option value="accessory">Phụ kiện</option>
        </select>
        <Input
          placeholder="Tìm SKU/tên..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={lowStock}
            onChange={(e) => setLowStock(e.target.checked)}
          />
          Sắp hết (≤ 2)
        </label>
      </div>

      {list.isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">SKU</th>
              <th className="px-4 py-3 text-left font-medium">Tên</th>
              <th className="px-4 py-3 text-left font-medium">Loại</th>
              <th className="px-4 py-3 text-left font-medium">Chi nhánh</th>
              <th className="px-4 py-3 text-right font-medium">Tồn</th>
              <th className="px-4 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr
                key={`${it.itemType}-${it.itemId}-${it.branchId}`}
                className="border-t hover:bg-muted/30"
              >
                <td className="px-4 py-3 font-mono text-xs">{it.sku ?? '—'}</td>
                <td className="px-4 py-3">{it.name ?? '—'}</td>
                <td className="px-4 py-3">
                  {it.itemType === 'vehicle_variant' ? 'Xe' : 'Phụ kiện'}
                </td>
                <td className="px-4 py-3">
                  {branchById.get(it.branchId)?.name ?? it.branchId}
                </td>
                <td className="px-4 py-3 text-right">
                  {it.quantity}
                  {it.quantity <= 2 && (
                    <Badge variant="destructive" className="ml-2">
                      Sắp hết
                    </Badge>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {canWriteRow(it) && (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="outline" onClick={() => openAdj(it)}>
                        <Plus className="h-3 w-3 mr-0.5" />
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openXfer(it)}>
                        <ArrowRightLeft className="h-3 w-3 mr-1" />
                        Chuyển
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!list.isLoading && items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  Không có tồn kho nào khớp bộ lọc
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Adjust dialog */}
      <Dialog open={adjOpen} onOpenChange={setAdjOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Điều chỉnh tồn — {adjItem?.name} (
              {branchById.get(adjItem?.branchId ?? '')?.name ?? adjItem?.branchId})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Tồn hiện tại: {adjItem?.quantity ?? 0}</Label>
            </div>
            <div>
              <Label>Delta (số nguyên, dương = nhập, âm = xuất)</Label>
              <Input
                type="number"
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
              />
            </div>
            <div>
              <Label>Lý do</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={reason}
                onChange={(e) =>
                  setReason(e.target.value as 'manual_in' | 'manual_out' | 'adjustment')
                }
              >
                <option value="manual_in">{REASON_LABELS.manual_in}</option>
                <option value="manual_out">{REASON_LABELS.manual_out}</option>
                <option value="adjustment">{REASON_LABELS.adjustment}</option>
              </select>
            </div>
            <div>
              <Label>
                Ghi chú{' '}
                {reason === 'adjustment' && <span className="text-destructive">*</span>}
              </Label>
              <Input
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder={
                  reason === 'adjustment' ? 'Bắt buộc khi điều chỉnh kiểm kê' : 'Tùy chọn'
                }
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAdjOpen(false)}>
                Huỷ
              </Button>
              <Button
                onClick={submitAdj}
                disabled={
                  adjust.isPending ||
                  parseInt(delta, 10) === 0 ||
                  isNaN(parseInt(delta, 10)) ||
                  (reason === 'adjustment' && !adjNote.trim())
                }
              >
                {adjust.isPending ? 'Đang lưu...' : 'Lưu'}
              </Button>
            </div>
            {adjust.error && (
              <div className="text-destructive text-sm">{(adjust.error as Error).message}</div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Transfer dialog */}
      <Dialog open={xferOpen} onOpenChange={setXferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Chuyển kho — {xferItem?.name} (từ{' '}
              {branchById.get(xferItem?.branchId ?? '')?.name ?? xferItem?.branchId})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Tồn nguồn: {xferItem?.quantity ?? 0}</Label>
            </div>
            <div>
              <Label>Đến chi nhánh</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={toBranch}
                onChange={(e) => setToBranch(e.target.value)}
              >
                <option value="">-- Chọn chi nhánh --</option>
                {branches
                  .filter((b) => b.id !== xferItem?.branchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <Label>Số lượng (tối đa {xferItem?.quantity ?? 0})</Label>
              <Input
                type="number"
                value={xferQty}
                onChange={(e) => setXferQty(e.target.value)}
                min={1}
                max={xferItem?.quantity ?? 0}
              />
            </div>
            <div>
              <Label>Ghi chú</Label>
              <Input
                value={xferNote}
                onChange={(e) => setXferNote(e.target.value)}
                placeholder="Tùy chọn"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setXferOpen(false)}>
                Huỷ
              </Button>
              <Button onClick={submitXfer} disabled={xferInvalid || transfer.isPending}>
                {transfer.isPending ? 'Đang chuyển...' : 'Chuyển'}
              </Button>
            </div>
            {transfer.error && (
              <div className="text-destructive text-sm">{(transfer.error as Error).message}</div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
