import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ShoppingCart,
  Plus,
  Eye,
  Pencil,
  Banknote,
  Truck,
  CheckCircle,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import {
  useOrders,
  useCreateOrder,
  useUpdateOrder,
  useDepositOrder,
  useDeliverOrder,
  useCompleteOrder,
  useCancelOrder,
  type Order,
  type OrderStatus,
} from '@/hooks/useOrders';
import { useModelsWithVariants } from '@/hooks/useCatalog';
import { useInventoryList } from '@/hooks/useInventory';

interface Branch {
  id: string;
  code: string;
  name: string;
}

interface Lead {
  id: string;
  customerId: string;
  branchId: string | null;
  assignedSaleId: string | null;
  status: string;
  customer?: Customer | null;
}

interface Customer {
  id: string;
  phone: string;
  fullName: string | null;
}

interface SaleUser {
  id: string;
  displayName: string;
  branchId: string | null;
}

interface PolicyApplicable {
  id: string;
  name: string;
  kind: 'discount' | 'gift_bundle' | 'trade_in';
  payload: string;
}

function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Branch[] }>('/branches'),
  });
}

function useLeads() {
  return useQuery({
    queryKey: ['leads', 'all-for-orders'],
    queryFn: async () => {
      // API returns { leads: [{ lead, customer }] } — flatten with customer attached.
      const res = await api.get<{ leads: Array<{ lead: Lead; customer: Customer | null }> }>('/leads');
      return { leads: res.leads.map((r) => ({ ...r.lead, customer: r.customer })) };
    },
  });
}

function useCustomers() {
  return useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ customers: Customer[] }>('/customers'),
  });
}

function useUsers() {
  return useQuery({
    queryKey: ['users', 'all'],
    queryFn: () => api.get<{ users: SaleUser[] }>('/users'),
  });
}

function useApplicablePolicies(variantId: string | null, branchId: string | null) {
  return useQuery({
    queryKey: ['policies', 'applicable', variantId, branchId],
    enabled: !!variantId && !!branchId,
    queryFn: () =>
      api.get<{ policies: PolicyApplicable[] }>(
        `/price-policies/applicable?variantId=${variantId}&branchId=${branchId}`,
      ),
  });
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: 'Nháp',
  deposited: 'Đã cọc',
  delivered: 'Đã giao',
  completed: 'Hoàn tất',
  cancelled: 'Đã huỷ',
};

const STATUS_VARIANT: Record<
  OrderStatus,
  'default' | 'secondary' | 'destructive' | 'success' | 'outline'
> = {
  draft: 'secondary',
  deposited: 'default',
  delivered: 'success' as any,
  completed: 'success' as any,
  cancelled: 'destructive',
};

const KIND_LABEL: Record<string, string> = {
  discount: 'Giảm giá',
  gift_bundle: 'Quà tặng',
  trade_in: 'Trade-in',
};

const PAYMENT_METHOD_LABEL: Record<string, string> = {
  cash: 'Tiền mặt',
  transfer: 'Chuyển khoản',
  installment: 'Trả góp',
};

function formatVND(n: number) {
  return n.toLocaleString('vi-VN') + ' đ';
}

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('vi-VN');
}

function formatPolicyValue(kind: string, payload: any): string {
  if (kind === 'discount') {
    return payload.discountType === 'percent'
      ? `Giảm ${payload.discountValue}%`
      : `Giảm ${formatVND(payload.discountValue)}`;
  }
  if (kind === 'gift_bundle') {
    return `Tặng ${payload.items?.length ?? 0} món`;
  }
  if (kind === 'trade_in') {
    return `Trade-in ${formatVND(payload.minDeduction)} – ${formatVND(payload.maxDeduction)}`;
  }
  return '';
}

type DialogMode =
  | null
  | { type: 'create' }
  | { type: 'edit'; order: Order }
  | { type: 'deposit'; order: Order }
  | { type: 'deliver'; order: Order }
  | { type: 'cancel'; order: Order }
  | { type: 'view'; order: Order };

export function OrdersPage() {
  const { user } = useAuth();
  const isSuper = user?.role === 'super_admin';
  const isAdmin = user?.role === 'admin';
  const canWrite = isSuper || isAdmin || user?.role === 'sale';

  const [filterStatus, setFilterStatus] = useState<string | undefined>(undefined);
  const [filterBranch, setFilterBranch] = useState<string | undefined>(undefined);
  const [filterSale, setFilterSale] = useState<string | undefined>(undefined);
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');

  const filter = useMemo(
    () => ({
      status: filterStatus,
      branchId: filterBranch,
      saleId: filterSale,
      dateFrom: filterDateFrom || undefined,
      dateTo: filterDateTo || undefined,
    }),
    [filterStatus, filterBranch, filterSale, filterDateFrom, filterDateTo],
  );

  const { data, isLoading } = useOrders(filter);
  const branchesQ = useBranches();
  const leadsQ = useLeads();
  const customersQ = useCustomers();
  const usersQ = useUsers();
  const modelsQ = useModelsWithVariants();

  const createOrder = useCreateOrder();
  const updateOrder = useUpdateOrder();
  const depositOrder = useDepositOrder();
  const deliverOrder = useDeliverOrder();
  const completeOrder = useCompleteOrder();
  const cancelOrder = useCancelOrder();

  const branches = branchesQ.data?.branches ?? [];
  const branchById = new Map(branches.map((b) => [b.id, b]));
  const leads = leadsQ.data?.leads ?? [];
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const customers = customersQ.data?.customers ?? [];
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const users = usersQ.data?.users ?? [];
  const userById = new Map(users.map((u) => [u.id, u]));
  const models = modelsQ.data?.models ?? [];
  const allVariants = useMemo(
    () =>
      models.flatMap((m) =>
        m.variants.map((v) => ({ ...v, modelName: m.name, basePrice: m.basePrice })),
      ),
    [models],
  );
  const variantById = new Map(allVariants.map((v) => [v.id, v]));

  const orders = data?.orders ?? [];

  // Dialog state
  const [dialog, setDialog] = useState<DialogMode>(null);

  // ----- Create / Edit form state -----
  const [leadId, setLeadId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [pickedPolicyIds, setPickedPolicyIds] = useState<string[]>([]);
  const [tradeInValue, setTradeInValue] = useState('0');
  const [depositAmount, setDepositAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [notes, setNotes] = useState('');

  // ----- Deposit dialog state -----
  const [depositAmt, setDepositAmt] = useState('');
  const [depositPM, setDepositPM] = useState('');

  // ----- Deliver dialog state -----
  const [vin, setVin] = useState('');

  // ----- Cancel dialog state -----
  const [cancelReason, setCancelReason] = useState('');

  const selectedLead = leadById.get(leadId);
  const selectedVariant = variantById.get(variantId);
  const branchIdForApplicable = selectedLead?.branchId ?? null;
  const applicableQ = useApplicablePolicies(variantId || null, branchIdForApplicable);
  const applicable = applicableQ.data?.policies ?? [];

  // Inventory check for deliver dialog
  const deliverOrder_ = dialog?.type === 'deliver' ? dialog.order : null;
  const invCheckQ = useInventoryList(
    deliverOrder_
      ? { branchId: deliverOrder_.branchId, itemType: 'vehicle_variant' }
      : {},
  );
  const variantStock = useMemo(() => {
    if (!deliverOrder_) return null;
    const item = (invCheckQ.data?.items ?? []).find(
      (i) => i.itemId === deliverOrder_.variantId,
    );
    return item?.quantity ?? 0;
  }, [deliverOrder_, invCheckQ.data]);

  // Reset variant+policies on lead change
  useEffect(() => {
    setVariantId('');
    setPickedPolicyIds([]);
  }, [leadId]);
  useEffect(() => {
    setPickedPolicyIds([]);
  }, [variantId]);

  function openCreate() {
    setLeadId('');
    setVariantId('');
    setPickedPolicyIds([]);
    setTradeInValue('0');
    setDepositAmount('0');
    setPaymentMethod('');
    setNotes('');
    setDialog({ type: 'create' });
  }

  function openEdit(order: Order) {
    setDepositAmount(String(order.depositAmount));
    setPaymentMethod(order.paymentMethod ?? '');
    setNotes(order.notes ?? '');
    setDialog({ type: 'edit', order });
  }

  function openDeposit(order: Order) {
    setDepositAmt('');
    setDepositPM('');
    setDialog({ type: 'deposit', order });
  }

  function openDeliver(order: Order) {
    setVin('');
    setDialog({ type: 'deliver', order });
  }

  function openCancel(order: Order) {
    setCancelReason('');
    setDialog({ type: 'cancel', order });
  }

  function togglePolicy(id: string) {
    setPickedPolicyIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  // Live preview pricing for create form
  const preview = useMemo(() => {
    if (!selectedVariant) return null;
    const basePrice = selectedVariant.priceOverride ?? selectedVariant.basePrice ?? 0;
    let totalDiscount = 0;
    const giftItems: any[] = [];
    for (const id of pickedPolicyIds) {
      const p = applicable.find((x) => x.id === id);
      if (!p) continue;
      const payload = JSON.parse(p.payload);
      if (p.kind === 'discount') {
        totalDiscount +=
          payload.discountType === 'percent'
            ? Math.round((basePrice * payload.discountValue) / 100)
            : payload.discountValue;
      }
      if (p.kind === 'gift_bundle') {
        for (const it of payload.items ?? []) giftItems.push(it);
      }
    }
    const ti = parseInt(tradeInValue, 10);
    const tradeIn = isNaN(ti) ? 0 : ti;
    const finalPrice = Math.max(0, basePrice - totalDiscount - tradeIn);
    const dep = parseInt(depositAmount, 10);
    const deposit = isNaN(dep) ? 0 : dep;
    const remaining = Math.max(0, finalPrice - deposit);
    return { basePrice, totalDiscount, tradeIn, finalPrice, deposit, remaining, giftItems };
  }, [selectedVariant, pickedPolicyIds, applicable, tradeInValue, depositAmount]);

  function submitCreate() {
    if (!leadId || !variantId) return;
    const ti = parseInt(tradeInValue, 10);
    const dep = parseInt(depositAmount, 10);
    createOrder.mutate(
      {
        leadId,
        variantId,
        policyIds: pickedPolicyIds,
        tradeInValue: isNaN(ti) ? 0 : ti,
        depositAmount: isNaN(dep) ? 0 : dep,
        paymentMethod: paymentMethod || null,
        notes: notes || null,
      },
      { onSuccess: () => setDialog(null) },
    );
  }

  function submitEdit() {
    if (dialog?.type !== 'edit') return;
    const dep = parseInt(depositAmount, 10);
    updateOrder.mutate(
      {
        id: dialog.order.id,
        depositAmount: isNaN(dep) ? undefined : dep,
        paymentMethod: paymentMethod || null,
        notes: notes || null,
      },
      { onSuccess: () => setDialog(null) },
    );
  }

  function submitDeposit() {
    if (dialog?.type !== 'deposit') return;
    const amt = parseInt(depositAmt, 10);
    if (isNaN(amt) || amt <= 0) return;
    depositOrder.mutate(
      { id: dialog.order.id, depositAmount: amt, paymentMethod: depositPM || undefined },
      { onSuccess: () => setDialog(null) },
    );
  }

  function submitDeliver() {
    if (dialog?.type !== 'deliver') return;
    if (!vin.trim()) return;
    deliverOrder.mutate(
      { id: dialog.order.id, vin: vin.trim() },
      { onSuccess: () => setDialog(null) },
    );
  }

  function submitCancel() {
    if (dialog?.type !== 'cancel') return;
    cancelOrder.mutate(
      { id: dialog.order.id, reason: cancelReason || undefined },
      { onSuccess: () => setDialog(null) },
    );
  }

  function leadLabel(l: Lead): string {
    const c = l.customer ?? customerById.get(l.customerId);
    return c ? `${c.fullName ?? c.phone} (${c.phone})` : l.id;
  }

  function orderCustomerLabel(o: Order): string {
    const lead = leadById.get(o.leadId);
    if (!lead) return '—';
    const c = customerById.get(lead.customerId);
    return c ? `${c.fullName ?? c.phone} — ${c.phone}` : '—';
  }

  function orderVariantLabel(o: Order): string {
    const v = variantById.get(o.variantId);
    return v ? `${v.modelName} – ${v.color}` : '—';
  }

  function saleLabel(saleId: string): string {
    return userById.get(saleId)?.displayName ?? saleId;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight flex items-center gap-2">
          <ShoppingCart className="h-5 w-5" /> Đơn hàng
        </h1>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />
            Tạo đơn hàng
          </Button>
        )}
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterStatus ?? ''}
          onChange={(e) => setFilterStatus(e.target.value || undefined)}
        >
          <option value="">Tất cả trạng thái</option>
          {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>

        {isSuper && (
          <select
            className="rounded-lg border bg-background px-3 py-2 text-sm"
            value={filterBranch ?? ''}
            onChange={(e) => setFilterBranch(e.target.value || undefined)}
          >
            <option value="">Tất cả CN</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}

        {(isSuper || isAdmin) && (
          <select
            className="rounded-lg border bg-background px-3 py-2 text-sm"
            value={filterSale ?? ''}
            onChange={(e) => setFilterSale(e.target.value || undefined)}
          >
            <option value="">Tất cả sale</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
          </select>
        )}

        <input
          type="date"
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterDateFrom}
          onChange={(e) => setFilterDateFrom(e.target.value)}
          placeholder="Từ ngày"
          title="Từ ngày"
        />
        <input
          type="date"
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterDateTo}
          onChange={(e) => setFilterDateTo(e.target.value)}
          placeholder="Đến ngày"
          title="Đến ngày"
        />
      </div>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-3 py-3 text-left font-medium">Mã</th>
              <th className="px-3 py-3 text-left font-medium">KH</th>
              <th className="px-3 py-3 text-left font-medium">Xe</th>
              <th className="px-3 py-3 text-right font-medium">Giá cuối</th>
              <th className="px-3 py-3 text-right font-medium">Cọc</th>
              <th className="px-3 py-3 text-center font-medium">Trạng thái</th>
              <th className="px-3 py-3 text-left font-medium">Sale</th>
              <th className="px-3 py-3 text-left font-medium">Ngày tạo</th>
              <th className="px-3 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="border-t hover:bg-muted/30">
                <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">{o.code}</td>
                <td className="px-3 py-3 max-w-[160px]">
                  <div className="truncate">{orderCustomerLabel(o)}</div>
                </td>
                <td className="px-3 py-3 max-w-[160px]">
                  <div className="truncate">{orderVariantLabel(o)}</div>
                </td>
                <td className="px-3 py-3 text-right font-medium whitespace-nowrap">
                  {formatVND(o.finalPrice)}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">
                  {o.depositAmount > 0 ? formatVND(o.depositAmount) : '—'}
                </td>
                <td className="px-3 py-3 text-center">
                  <Badge variant={STATUS_VARIANT[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{saleLabel(o.assignedSaleId)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{formatDate(o.createdAt)}</td>
                <td className="px-3 py-3 text-right space-x-1 whitespace-nowrap">
                  {/* View — always */}
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setDialog({ type: 'view', order: o })}
                    title="Xem"
                  >
                    <Eye className="h-3 w-3" />
                  </Button>

                  {o.status === 'draft' && canWrite && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openEdit(o)}
                        title="Sửa"
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openDeposit(o)}
                        title="Nhận cọc"
                      >
                        <Banknote className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openCancel(o)}
                        title="Huỷ"
                        className="text-destructive hover:text-destructive"
                      >
                        <XCircle className="h-3 w-3" />
                      </Button>
                    </>
                  )}

                  {o.status === 'deposited' && canWrite && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openDeliver(o)}
                        title="Giao xe"
                      >
                        <Truck className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openCancel(o)}
                        title="Huỷ"
                        className="text-destructive hover:text-destructive"
                      >
                        <XCircle className="h-3 w-3" />
                      </Button>
                    </>
                  )}

                  {o.status === 'delivered' && canWrite && (
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`Hoàn tất đơn hàng ${o.code}?`)) {
                          completeOrder.mutate(o.id);
                        }
                      }}
                      title="Hoàn tất"
                    >
                      <CheckCircle className="h-3 w-3 text-emerald-600" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {!isLoading && orders.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">
                  Chưa có đơn hàng nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create dialog */}
      <Dialog open={dialog?.type === 'create'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tạo đơn hàng mới</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Lead / KH</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                <option value="">-- Chọn lead --</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {leadLabel(l)} [{l.status}]
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label>Mẫu xe / biến thể</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
                disabled={!leadId}
              >
                <option value="">-- Chọn xe --</option>
                {allVariants
                  .filter((v) => v.active)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.modelName} - {v.color} ({v.sku})
                    </option>
                  ))}
              </select>
            </div>

            {selectedVariant && (
              <div className="rounded-lg border p-3 space-y-2">
                <Label className="font-semibold">Chính sách áp dụng</Label>
                {applicableQ.isLoading ? (
                  <div className="text-muted-foreground text-xs">Đang tải...</div>
                ) : applicable.length === 0 ? (
                  <div className="text-muted-foreground text-xs">
                    Không có chính sách nào áp dụng cho xe này
                  </div>
                ) : (
                  applicable.map((p) => {
                    const payload = JSON.parse(p.payload);
                    return (
                      <label key={p.id} className="flex items-center gap-2 text-sm border-t pt-2">
                        <input
                          type="checkbox"
                          checked={pickedPolicyIds.includes(p.id)}
                          onChange={() => togglePolicy(p.id)}
                        />
                        <div className="flex-1">
                          <div className="font-medium">{p.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {KIND_LABEL[p.kind]} • {formatPolicyValue(p.kind, payload)}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Trade-in (VND)</Label>
                <Input
                  type="number"
                  value={tradeInValue}
                  onChange={(e) => setTradeInValue(e.target.value)}
                />
              </div>
              <div>
                <Label>Đặt cọc (VND)</Label>
                <Input
                  type="number"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label>Phương thức thanh toán</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option value="">-- Chọn --</option>
                <option value="cash">Tiền mặt</option>
                <option value="transfer">Chuyển khoản</option>
                <option value="installment">Trả góp</option>
              </select>
            </div>

            <div>
              <Label>Ghi chú</Label>
              <textarea
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[80px] resize-y"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú cho đơn hàng..."
              />
            </div>

            {preview && (
              <div className="rounded-lg border-2 border-primary/30 p-3 space-y-1 bg-primary/5">
                <Label className="font-semibold">Xem trước giá</Label>
                <div className="text-sm">Giá xe: {formatVND(preview.basePrice)}</div>
                {preview.totalDiscount > 0 && (
                  <div className="text-sm text-emerald-700">
                    Giảm giá: −{formatVND(preview.totalDiscount)}
                  </div>
                )}
                {preview.tradeIn > 0 && (
                  <div className="text-sm text-emerald-700">
                    Trade-in: −{formatVND(preview.tradeIn)}
                  </div>
                )}
                {preview.giftItems.length > 0 && (
                  <div className="text-sm">Quà tặng: {preview.giftItems.length} món</div>
                )}
                <div className="text-base font-bold pt-1 border-t">
                  Giá cuối: {formatVND(preview.finalPrice)}
                </div>
                {preview.deposit > 0 && (
                  <>
                    <div className="text-sm text-blue-700">
                      Đặt cọc: {formatVND(preview.deposit)}
                    </div>
                    <div className="text-sm font-semibold">
                      Còn lại: {formatVND(preview.remaining)}
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialog(null)}>
                Huỷ
              </Button>
              <Button
                onClick={submitCreate}
                disabled={!leadId || !variantId || createOrder.isPending}
              >
                {createOrder.isPending ? 'Đang lưu...' : 'Tạo'}
              </Button>
            </div>
            {createOrder.error && (
              <div className="text-destructive text-sm">
                {(createOrder.error as Error).message}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={dialog?.type === 'edit'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Sửa đơn hàng {dialog?.type === 'edit' ? dialog.order.code : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Số tiền cọc (VND)</Label>
              <Input
                type="number"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>Phương thức thanh toán</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option value="">-- Chọn --</option>
                <option value="cash">Tiền mặt</option>
                <option value="transfer">Chuyển khoản</option>
                <option value="installment">Trả góp</option>
              </select>
            </div>
            <div>
              <Label>Ghi chú</Label>
              <textarea
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[80px] resize-y"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialog(null)}>
                Huỷ
              </Button>
              <Button onClick={submitEdit} disabled={updateOrder.isPending}>
                {updateOrder.isPending ? 'Đang lưu...' : 'Lưu'}
              </Button>
            </div>
            {updateOrder.error && (
              <div className="text-destructive text-sm">
                {(updateOrder.error as Error).message}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Deposit dialog */}
      <Dialog open={dialog?.type === 'deposit'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Nhận cọc — {dialog?.type === 'deposit' ? dialog.order.code : ''}
            </DialogTitle>
          </DialogHeader>
          {dialog?.type === 'deposit' && (
            <div className="space-y-3">
              <div className="text-sm text-muted-foreground">
                Giá cuối: <strong>{formatVND(dialog.order.finalPrice)}</strong>
              </div>
              <div>
                <Label>Số tiền cọc (VND) *</Label>
                <Input
                  type="number"
                  value={depositAmt}
                  onChange={(e) => setDepositAmt(e.target.value)}
                  placeholder={`Tối đa ${formatVND(dialog.order.finalPrice)}`}
                />
              </div>
              <div>
                <Label>Phương thức</Label>
                <select
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  value={depositPM}
                  onChange={(e) => setDepositPM(e.target.value)}
                >
                  <option value="">-- Chọn --</option>
                  <option value="cash">Tiền mặt</option>
                  <option value="transfer">Chuyển khoản</option>
                  <option value="installment">Trả góp</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDialog(null)}>
                  Huỷ
                </Button>
                <Button
                  onClick={submitDeposit}
                  disabled={!depositAmt || depositOrder.isPending}
                >
                  {depositOrder.isPending ? 'Đang lưu...' : 'Xác nhận cọc'}
                </Button>
              </div>
              {depositOrder.error && (
                <div className="text-destructive text-sm">
                  {(depositOrder.error as Error).message}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Deliver dialog */}
      <Dialog open={dialog?.type === 'deliver'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Giao xe — {dialog?.type === 'deliver' ? dialog.order.code : ''}
            </DialogTitle>
          </DialogHeader>
          {dialog?.type === 'deliver' && (
            <div className="space-y-3">
              {variantStock !== null && variantStock <= 0 && (
                <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                  Cảnh báo: Tồn kho biến thể xe này tại chi nhánh hiện bằng 0. Vui lòng kiểm tra
                  kho trước khi giao xe.
                </div>
              )}
              <div>
                <Label>VIN (số khung xe) *</Label>
                <Input
                  value={vin}
                  onChange={(e) => setVin(e.target.value)}
                  placeholder="Nhập số VIN..."
                  maxLength={50}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDialog(null)}>
                  Huỷ
                </Button>
                <Button
                  onClick={submitDeliver}
                  disabled={!vin.trim() || deliverOrder.isPending}
                >
                  {deliverOrder.isPending ? 'Đang xử lý...' : 'Xác nhận giao xe'}
                </Button>
              </div>
              {deliverOrder.error && (
                <div className="text-destructive text-sm">
                  {(deliverOrder.error as Error).message}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Cancel dialog */}
      <Dialog open={dialog?.type === 'cancel'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Huỷ đơn hàng — {dialog?.type === 'cancel' ? dialog.order.code : ''}
            </DialogTitle>
          </DialogHeader>
          {dialog?.type === 'cancel' && (
            <div className="space-y-3">
              <div>
                <Label>Lý do huỷ (tuỳ chọn)</Label>
                <textarea
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[80px] resize-y"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Nhập lý do huỷ..."
                  maxLength={500}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDialog(null)}>
                  Không
                </Button>
                <Button
                  variant="destructive"
                  onClick={submitCancel}
                  disabled={cancelOrder.isPending}
                >
                  {cancelOrder.isPending ? 'Đang xử lý...' : 'Huỷ đơn hàng'}
                </Button>
              </div>
              {cancelOrder.error && (
                <div className="text-destructive text-sm">
                  {(cancelOrder.error as Error).message}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* View / Detail dialog */}
      <Dialog open={dialog?.type === 'view'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Chi tiết đơn hàng{' '}
              {dialog?.type === 'view' ? dialog.order.code : ''}
            </DialogTitle>
          </DialogHeader>
          {dialog?.type === 'view' && (
            <OrderDetailView
              order={dialog.order}
              branchById={branchById}
              orderCustomerLabel={orderCustomerLabel}
              orderVariantLabel={orderVariantLabel}
              saleLabel={saleLabel}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface OrderDetailViewProps {
  order: Order;
  branchById: Map<string, Branch>;
  orderCustomerLabel: (o: Order) => string;
  orderVariantLabel: (o: Order) => string;
  saleLabel: (id: string) => string;
}

function OrderDetailView({
  order,
  branchById,
  orderCustomerLabel,
  orderVariantLabel,
  saleLabel,
}: OrderDetailViewProps) {
  const giftItems = useMemo(() => {
    if (!order.giftItems) return [];
    try {
      return JSON.parse(order.giftItems) as any[];
    } catch {
      return [];
    }
  }, [order.giftItems]);

  const appliedPolicies = useMemo(() => {
    if (!order.appliedPolicies) return [];
    try {
      return JSON.parse(order.appliedPolicies) as any[];
    } catch {
      return [];
    }
  }, [order.appliedPolicies]);

  return (
    <div className="space-y-2 text-sm">
      <div>
        <strong>KH:</strong> {orderCustomerLabel(order)}
      </div>
      <div>
        <strong>Xe:</strong> {orderVariantLabel(order)}
      </div>
      <div>
        <strong>CN:</strong> {branchById.get(order.branchId)?.name ?? order.branchId}
      </div>
      <div>
        <strong>Sale:</strong> {saleLabel(order.assignedSaleId)}
      </div>
      <div>
        <strong>Trạng thái:</strong>{' '}
        <Badge variant={STATUS_VARIANT[order.status]}>{STATUS_LABEL[order.status]}</Badge>
      </div>
      {order.vin && (
        <div>
          <strong>VIN:</strong> <span className="font-mono">{order.vin}</span>
        </div>
      )}
      {order.paymentMethod && (
        <div>
          <strong>Thanh toán:</strong>{' '}
          {PAYMENT_METHOD_LABEL[order.paymentMethod] ?? order.paymentMethod}
        </div>
      )}

      <div className="pt-2 border-t space-y-1">
        <div>Giá xe: {formatVND(order.basePrice)}</div>
        {order.totalDiscount > 0 && (
          <div className="text-emerald-700">Giảm giá: −{formatVND(order.totalDiscount)}</div>
        )}
        {order.tradeInValue > 0 && (
          <div className="text-emerald-700">Trade-in: −{formatVND(order.tradeInValue)}</div>
        )}
        <div className="font-bold text-base pt-1">Giá cuối: {formatVND(order.finalPrice)}</div>
        {order.depositAmount > 0 && (
          <>
            <div className="text-blue-700">Đã cọc: {formatVND(order.depositAmount)}</div>
            <div className="font-semibold">Còn lại: {formatVND(order.remainingAmount)}</div>
          </>
        )}
      </div>

      {giftItems.length > 0 && (
        <div className="pt-2 border-t">
          <div className="font-semibold">Quà tặng kèm:</div>
          <ul className="list-disc list-inside">
            {giftItems.map((g: any, i: number) => (
              <li key={i}>
                {g.name} ({g.sku}) × {g.qty}
              </li>
            ))}
          </ul>
        </div>
      )}

      {appliedPolicies.length > 0 && (
        <div className="pt-2 border-t">
          <div className="font-semibold">Chính sách áp dụng:</div>
          <ul className="list-disc list-inside text-xs">
            {appliedPolicies.map((p: any) => (
              <li key={p.policyId}>
                {p.name} ({KIND_LABEL[p.kind] ?? p.kind}) —{' '}
                {formatPolicyValue(p.kind, p.payload)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {order.notes && (
        <div className="pt-2 border-t">
          <div className="font-semibold">Ghi chú:</div>
          <div className="text-muted-foreground">{order.notes}</div>
        </div>
      )}

      {order.cancelReason && (
        <div className="pt-2 border-t">
          <div className="font-semibold text-destructive">Lý do huỷ:</div>
          <div className="text-muted-foreground">{order.cancelReason}</div>
        </div>
      )}

      <div className="pt-2 border-t text-xs text-muted-foreground space-y-1">
        <div>Tạo: {new Date(order.createdAt).toLocaleString('vi-VN')}</div>
        {order.depositedAt && (
          <div>Nhận cọc: {new Date(order.depositedAt).toLocaleString('vi-VN')}</div>
        )}
        {order.deliveredAt && (
          <div>Giao xe: {new Date(order.deliveredAt).toLocaleString('vi-VN')}</div>
        )}
        {order.completedAt && (
          <div>Hoàn tất: {new Date(order.completedAt).toLocaleString('vi-VN')}</div>
        )}
        {order.cancelledAt && (
          <div>Huỷ: {new Date(order.cancelledAt).toLocaleString('vi-VN')}</div>
        )}
      </div>
    </div>
  );
}
