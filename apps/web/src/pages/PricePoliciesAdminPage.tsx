import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import {
  usePricePolicies,
  usePricePolicy,
  useCreatePolicy,
  useUpdatePolicy,
  useDeletePolicy,
  parsePayload,
  type PolicyKind,
  type PricePolicy,
  type CreatePolicyBody,
  type DiscountPayload,
  type GiftBundlePayload,
  type TradeInPayload,
} from '@/hooks/usePricePolicies';
import { useModelsWithVariants, useAccessories } from '@/hooks/useCatalog';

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

const KIND_LABEL: Record<PolicyKind, string> = {
  discount: 'Giảm giá',
  gift_bundle: 'Quà tặng kèm',
  trade_in: 'Trade-in',
};

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('vi-VN');
}

function formatVND(n: number) {
  return n.toLocaleString('vi-VN') + ' đ';
}

/** datetime-local string ⇄ ms epoch */
function tsToInput(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function inputToTs(s: string): number {
  return new Date(s + 'T00:00:00').getTime();
}

interface FormState {
  name: string;
  description: string;
  kind: PolicyKind;
  startAt: string; // YYYY-MM-DD
  endAt: string;
  branchId: string; // '' = null/global
  active: boolean;
  // discount
  discountType: 'percent' | 'amount';
  discountValue: string;
  // gift bundle
  giftItems: { accessoryId: string; qty: string }[];
  // trade-in
  tradeMin: string;
  tradeMax: string;
  tradeNotes: string;
  // targets
  targetModelIds: string[];
  targetVariantIds: string[];
}

const TODAY = new Date();
const DEFAULT_START = tsToInput(TODAY.getTime());
const DEFAULT_END = tsToInput(TODAY.getTime() + 86400_000 * 30);

function emptyForm(): FormState {
  return {
    name: '',
    description: '',
    kind: 'discount',
    startAt: DEFAULT_START,
    endAt: DEFAULT_END,
    branchId: '',
    active: true,
    discountType: 'percent',
    discountValue: '5',
    giftItems: [{ accessoryId: '', qty: '1' }],
    tradeMin: '0',
    tradeMax: '0',
    tradeNotes: '',
    targetModelIds: [],
    targetVariantIds: [],
  };
}

export function PricePoliciesAdminPage() {
  const { user } = useAuth();
  const isSuper = user?.role === 'super_admin';

  const [filterKind, setFilterKind] = useState<string | undefined>(undefined);
  const [filterActive, setFilterActive] = useState<string | undefined>(undefined);

  const { data, isLoading } = usePricePolicies({ kind: filterKind, active: filterActive });
  const branchesQ = useBranches();
  const modelsQ = useModelsWithVariants();
  const accessoriesQ = useAccessories();

  const create = useCreatePolicy();
  const update = useUpdatePolicy();
  const remove = useDeletePolicy();

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingDetail = usePricePolicy(editingId);
  const [form, setForm] = useState<FormState>(emptyForm());

  const branches = branchesQ.data?.branches ?? [];
  const models = modelsQ.data?.models ?? [];
  const accessories = accessoriesQ.data?.accessories ?? [];
  const allVariants = useMemo(
    () => models.flatMap((m) => m.variants.map((v) => ({ ...v, modelName: m.name }))),
    [models],
  );

  function openCreate() {
    setEditingId(null);
    setForm({ ...emptyForm(), branchId: isSuper ? '' : user?.branchId ?? '' });
    setOpen(true);
  }

  function openEdit(p: PricePolicy) {
    setEditingId(p.id);
    setOpen(true);
  }

  // Hydrate form when editing detail arrives
  useEffect(() => {
    if (!editingId || !editingDetail.data) return;
    const p = editingDetail.data.policy;
    const payload = parsePayload(p);
    const targetModels = p.targets.filter((t) => t.itemType === 'vehicle_model').map((t) => t.itemId);
    const targetVariants = p.targets.filter((t) => t.itemType === 'vehicle_variant').map((t) => t.itemId);
    setForm({
      name: p.name,
      description: p.description ?? '',
      kind: p.kind,
      startAt: tsToInput(p.startAt),
      endAt: tsToInput(p.endAt),
      branchId: p.branchId ?? '',
      active: p.active,
      discountType: p.kind === 'discount' ? (payload as DiscountPayload).discountType : 'percent',
      discountValue: p.kind === 'discount' ? String((payload as DiscountPayload).discountValue) : '5',
      giftItems:
        p.kind === 'gift_bundle'
          ? (payload as GiftBundlePayload).items.map((i) => ({ accessoryId: i.accessoryId, qty: String(i.qty) }))
          : [{ accessoryId: '', qty: '1' }],
      tradeMin: p.kind === 'trade_in' ? String((payload as TradeInPayload).minDeduction) : '0',
      tradeMax: p.kind === 'trade_in' ? String((payload as TradeInPayload).maxDeduction) : '0',
      tradeNotes: p.kind === 'trade_in' ? (payload as TradeInPayload).notes ?? '' : '',
      targetModelIds: targetModels,
      targetVariantIds: targetVariants,
    });
  }, [editingId, editingDetail.data]);

  function buildPayload(): CreatePolicyBody['payload'] | null {
    if (form.kind === 'discount') {
      const v = parseInt(form.discountValue, 10);
      if (isNaN(v) || v <= 0) return null;
      return { discountType: form.discountType, discountValue: v };
    }
    if (form.kind === 'gift_bundle') {
      const items = form.giftItems
        .map((i) => ({ accessoryId: i.accessoryId, qty: parseInt(i.qty, 10) }))
        .filter((i) => i.accessoryId && !isNaN(i.qty) && i.qty > 0);
      if (!items.length) return null;
      return { items };
    }
    const minD = parseInt(form.tradeMin, 10);
    const maxD = parseInt(form.tradeMax, 10);
    if (isNaN(minD) || isNaN(maxD) || maxD < minD) return null;
    return { minDeduction: minD, maxDeduction: maxD, notes: form.tradeNotes || null };
  }

  function submit() {
    const payload = buildPayload();
    if (!payload) return;
    if (!form.name.trim()) return;
    if (form.targetModelIds.length === 0 && form.targetVariantIds.length === 0) return;

    const body: CreatePolicyBody = {
      name: form.name,
      description: form.description || null,
      kind: form.kind,
      payload,
      startAt: inputToTs(form.startAt),
      endAt: inputToTs(form.endAt),
      branchId: form.branchId || null,
      active: form.active,
      targets: [
        ...form.targetModelIds.map((id) => ({ itemType: 'vehicle_model' as const, itemId: id })),
        ...form.targetVariantIds.map((id) => ({ itemType: 'vehicle_variant' as const, itemId: id })),
      ],
    };

    if (editingId) {
      update.mutate({ id: editingId, ...body }, { onSuccess: () => setOpen(false) });
    } else {
      create.mutate(body, { onSuccess: () => setOpen(false) });
    }
  }

  function onDelete(p: PricePolicy) {
    if (!window.confirm(`Xóa chính sách "${p.name}"?`)) return;
    remove.mutate(p.id);
  }

  function toggleModel(id: string) {
    setForm((f) =>
      f.targetModelIds.includes(id)
        ? { ...f, targetModelIds: f.targetModelIds.filter((x) => x !== id) }
        : { ...f, targetModelIds: [...f.targetModelIds, id] },
    );
  }
  function toggleVariant(id: string) {
    setForm((f) =>
      f.targetVariantIds.includes(id)
        ? { ...f, targetVariantIds: f.targetVariantIds.filter((x) => x !== id) }
        : { ...f, targetVariantIds: [...f.targetVariantIds, id] },
    );
  }

  function addGiftItem() {
    setForm((f) => ({ ...f, giftItems: [...f.giftItems, { accessoryId: '', qty: '1' }] }));
  }
  function removeGiftItem(i: number) {
    setForm((f) => ({ ...f, giftItems: f.giftItems.filter((_, idx) => idx !== i) }));
  }

  const policies = data?.policies ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-semibold flex items-center gap-2">
          <Tag className="h-5 w-5" />
          Chính sách giá
        </h1>
        <Button onClick={openCreate}>
          <Plus className="mr-1 h-4 w-4" />
          Thêm chính sách
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterKind ?? ''}
          onChange={(e) => setFilterKind(e.target.value || undefined)}
        >
          <option value="">Tất cả loại</option>
          <option value="discount">Giảm giá</option>
          <option value="gift_bundle">Quà tặng kèm</option>
          <option value="trade_in">Trade-in</option>
        </select>
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterActive ?? ''}
          onChange={(e) => setFilterActive(e.target.value || undefined)}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="true">Đang chạy</option>
          <option value="false">Đã dừng</option>
        </select>
      </div>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Tên</th>
              <th className="px-4 py-3 text-left font-medium">Loại</th>
              <th className="px-4 py-3 text-left font-medium">Thời gian</th>
              <th className="px-4 py-3 text-left font-medium">CN</th>
              <th className="px-4 py-3 text-center font-medium">Trạng thái</th>
              <th className="px-4 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => (
              <tr key={p.id} className="border-t hover:bg-muted/30">
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3">{KIND_LABEL[p.kind]}</td>
                <td className="px-4 py-3 text-xs whitespace-nowrap">
                  {formatDate(p.startAt)} → {formatDate(p.endAt)}
                </td>
                <td className="px-4 py-3">
                  {p.branchId ? branches.find((b) => b.id === p.branchId)?.name ?? p.branchId : 'Toàn hệ thống'}
                </td>
                <td className="px-4 py-3 text-center">
                  {p.active ? <Badge>Đang chạy</Badge> : <Badge variant="secondary">Đã dừng</Badge>}
                </td>
                <td className="px-4 py-3 text-right space-x-1">
                  <Button size="icon" variant="ghost" onClick={() => openEdit(p)}>
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => onDelete(p)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </td>
              </tr>
            ))}
            {!isLoading && policies.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  Chưa có chính sách nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Sửa chính sách' : 'Thêm chính sách'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <Label>Tên</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="VD: KM Tết 2026"
              />
            </div>
            <div>
              <Label>Mô tả</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Bắt đầu</Label>
                <Input
                  type="date"
                  value={form.startAt}
                  onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                />
              </div>
              <div>
                <Label>Kết thúc</Label>
                <Input
                  type="date"
                  value={form.endAt}
                  onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Loại</Label>
                <select
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value as PolicyKind })}
                  disabled={!!editingId}
                >
                  <option value="discount">Giảm giá</option>
                  <option value="gift_bundle">Quà tặng kèm</option>
                  <option value="trade_in">Trade-in</option>
                </select>
              </div>
              <div>
                <Label>Phạm vi CN</Label>
                <select
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  value={form.branchId}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  disabled={!isSuper}
                >
                  {isSuper && <option value="">Toàn hệ thống</option>}
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Kind-specific subforms */}
            {form.kind === 'discount' && (
              <div className="rounded-lg border p-3 space-y-2">
                <Label className="font-semibold">Giảm giá</Label>
                <div className="flex gap-2">
                  <select
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                    value={form.discountType}
                    onChange={(e) =>
                      setForm({ ...form, discountType: e.target.value as 'percent' | 'amount' })
                    }
                  >
                    <option value="percent">Phần trăm (%)</option>
                    <option value="amount">Số tiền (VND)</option>
                  </select>
                  <Input
                    type="number"
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                  />
                </div>
              </div>
            )}

            {form.kind === 'gift_bundle' && (
              <div className="rounded-lg border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="font-semibold">Phụ kiện tặng kèm</Label>
                  <Button size="sm" variant="outline" onClick={addGiftItem} type="button">
                    <Plus className="h-3 w-3 mr-1" />
                    Thêm dòng
                  </Button>
                </div>
                {form.giftItems.map((item, i) => (
                  <div key={i} className="flex gap-2 items-end">
                    <select
                      className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm"
                      value={item.accessoryId}
                      onChange={(e) => {
                        const newItems = [...form.giftItems];
                        newItems[i] = { ...newItems[i]!, accessoryId: e.target.value };
                        setForm({ ...form, giftItems: newItems });
                      }}
                    >
                      <option value="">-- Chọn phụ kiện --</option>
                      {accessories.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.sku}) - {formatVND(a.basePrice)}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      value={item.qty}
                      onChange={(e) => {
                        const newItems = [...form.giftItems];
                        newItems[i] = { ...newItems[i]!, qty: e.target.value };
                        setForm({ ...form, giftItems: newItems });
                      }}
                      className="w-20"
                      min={1}
                    />
                    {form.giftItems.length > 1 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        type="button"
                        onClick={() => removeGiftItem(i)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {form.kind === 'trade_in' && (
              <div className="rounded-lg border p-3 space-y-2">
                <Label className="font-semibold">Trade-in (đổi xe cũ)</Label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Tối thiểu (VND)</Label>
                    <Input
                      type="number"
                      value={form.tradeMin}
                      onChange={(e) => setForm({ ...form, tradeMin: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Tối đa (VND)</Label>
                    <Input
                      type="number"
                      value={form.tradeMax}
                      onChange={(e) => setForm({ ...form, tradeMax: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Ghi chú</Label>
                  <Input
                    value={form.tradeNotes}
                    onChange={(e) => setForm({ ...form, tradeNotes: e.target.value })}
                    placeholder="Điều kiện áp dụng..."
                  />
                </div>
              </div>
            )}

            {/* Targets */}
            <div className="rounded-lg border p-3 space-y-2">
              <Label className="font-semibold">Áp dụng cho</Label>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                <div className="text-xs text-muted-foreground">Theo mẫu xe (áp cho mọi biến thể):</div>
                {models.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.targetModelIds.includes(m.id)}
                      onChange={() => toggleModel(m.id)}
                    />
                    {m.name}
                  </label>
                ))}
                {allVariants.length > 0 && (
                  <>
                    <div className="text-xs text-muted-foreground mt-2">Theo biến thể cụ thể:</div>
                    {allVariants.map((v) => (
                      <label key={v.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={form.targetVariantIds.includes(v.id)}
                          onChange={() => toggleVariant(v.id)}
                        />
                        {v.modelName} - {v.color} ({v.sku})
                      </label>
                    ))}
                  </>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Đang chạy
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                Huỷ
              </Button>
              <Button onClick={submit} disabled={create.isPending || update.isPending}>
                {create.isPending || update.isPending ? 'Đang lưu...' : editingId ? 'Lưu' : 'Thêm'}
              </Button>
            </div>
            {(create.error || update.error) && (
              <div className="text-destructive text-sm">
                {((create.error || update.error) as Error).message}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
