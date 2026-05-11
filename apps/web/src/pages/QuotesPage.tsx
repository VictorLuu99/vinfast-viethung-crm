import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Plus, FileText, Send, Check, X, Trash2, Eye, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import {
  useQuotes,
  useCreateQuote,
  useTransitionQuote,
  useDeleteQuote,
  type Quote,
  type QuoteStatus,
} from '@/hooks/useQuotes';
import { useConvertQuoteToOrder } from '@/hooks/useOrders';
import { useModelsWithVariants } from '@/hooks/useCatalog';

interface Branch { id: string; code: string; name: string }
interface Customer {
  id: string;
  phone: string;
  fullName: string | null;
}
interface Lead {
  id: string;
  customerId: string;
  branchId: string | null;
  assignedSaleId: string | null;
  status: string;
  customer?: Customer | null;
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
    queryKey: ['leads', 'all-for-quotes'],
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

const STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: 'Nháp',
  sent: 'Đã gửi',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã từ chối',
  expired: 'Hết hạn',
};

const STATUS_VARIANT: Record<QuoteStatus, 'default' | 'secondary' | 'destructive' | 'success'> = {
  draft: 'secondary',
  sent: 'default',
  accepted: 'success' as any,
  rejected: 'destructive',
  expired: 'secondary',
};

const KIND_LABEL: Record<string, string> = {
  discount: 'Giảm giá',
  gift_bundle: 'Quà tặng',
  trade_in: 'Trade-in',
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

export function QuotesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isSuper = user?.role === 'super_admin';
  const canWrite = isSuper || user?.role === 'admin' || user?.role === 'sale';

  const [filterStatus, setFilterStatus] = useState<string | undefined>(undefined);
  const [filterBranch, setFilterBranch] = useState<string | undefined>(undefined);

  const { data, isLoading } = useQuotes({ status: filterStatus, branchId: filterBranch });
  const branchesQ = useBranches();
  const leadsQ = useLeads();
  const customersQ = useCustomers();
  const modelsQ = useModelsWithVariants();

  const send = useTransitionQuote('send');
  const accept = useTransitionQuote('accept');
  const reject = useTransitionQuote('reject');
  const remove = useDeleteQuote();
  const convertToOrder = useConvertQuoteToOrder();

  const branches = branchesQ.data?.branches ?? [];
  const branchById = new Map(branches.map((b) => [b.id, b]));
  const leads = leadsQ.data?.leads ?? [];
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const customers = customersQ.data?.customers ?? [];
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const models = modelsQ.data?.models ?? [];
  const allVariants = useMemo(
    () =>
      models.flatMap((m) =>
        m.variants.map((v) => ({ ...v, modelName: m.name, basePrice: m.basePrice })),
      ),
    [models],
  );
  const variantById = new Map(allVariants.map((v) => [v.id, v]));

  // Create dialog state
  const [open, setOpen] = useState(false);
  const [leadId, setLeadId] = useState<string>('');
  const [variantId, setVariantId] = useState<string>('');
  const [pickedPolicyIds, setPickedPolicyIds] = useState<string[]>([]);
  const [tradeInValue, setTradeInValue] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [validUntilDays, setValidUntilDays] = useState<string>('7');

  const create = useCreateQuote();

  // Detail dialog state
  const [detailQuote, setDetailQuote] = useState<Quote | null>(null);

  const selectedLead = leadById.get(leadId);
  const selectedVariant = variantById.get(variantId);
  const branchIdForApplicable = selectedLead?.branchId ?? null;
  const applicableQ = useApplicablePolicies(variantId || null, branchIdForApplicable);
  const applicable = applicableQ.data?.policies ?? [];

  // Reset variant + policies when lead changes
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
    setNotes('');
    setValidUntilDays('7');
    setOpen(true);
  }

  function togglePolicy(id: string) {
    setPickedPolicyIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  // Live preview pricing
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
    return { basePrice, totalDiscount, tradeIn, finalPrice, giftItems };
  }, [selectedVariant, pickedPolicyIds, applicable, tradeInValue]);

  function submit() {
    if (!leadId || !variantId) return;
    const ti = parseInt(tradeInValue, 10);
    const days = parseInt(validUntilDays, 10);
    create.mutate(
      {
        leadId,
        variantId,
        policyIds: pickedPolicyIds,
        tradeInValue: isNaN(ti) ? 0 : ti,
        notes: notes || null,
        validUntilDays: isNaN(days) ? 7 : days,
      },
      { onSuccess: () => setOpen(false) },
    );
  }

  function leadLabel(l: Lead): string {
    const c = l.customer ?? customerById.get(l.customerId);
    return c ? `${c.fullName ?? c.phone} (${c.phone})` : l.id;
  }

  function quoteCustomerLabel(q: Quote): string {
    const lead = leadById.get(q.leadId);
    if (!lead) return '—';
    return leadLabel(lead);
  }

  function variantLabel(q: Quote): string {
    const v = variantById.get(q.variantId);
    return v ? `${v.modelName} - ${v.color}` : '—';
  }

  const quotes = data?.quotes ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight flex items-center gap-2">
          <FileText className="h-5 w-5" /> Báo giá
        </h1>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />
            Tạo báo giá
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={filterStatus ?? ''}
          onChange={(e) => setFilterStatus(e.target.value || undefined)}
        >
          <option value="">Tất cả trạng thái</option>
          {(Object.keys(STATUS_LABEL) as QuoteStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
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
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
      </div>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-3 py-3 text-left font-medium">Mã</th>
              <th className="px-3 py-3 text-left font-medium">KH</th>
              <th className="px-3 py-3 text-left font-medium">Xe</th>
              <th className="px-3 py-3 text-right font-medium">Giá cuối</th>
              <th className="px-3 py-3 text-center font-medium">Trạng thái</th>
              <th className="px-3 py-3 text-left font-medium">Hết hạn</th>
              <th className="px-3 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => (
              <tr key={q.id} className="border-t hover:bg-muted/30">
                <td className="px-3 py-3 font-mono text-xs">{q.code}</td>
                <td className="px-3 py-3">{quoteCustomerLabel(q)}</td>
                <td className="px-3 py-3">{variantLabel(q)}</td>
                <td className="px-3 py-3 text-right font-medium">{formatVND(q.finalPrice)}</td>
                <td className="px-3 py-3 text-center">
                  <Badge variant={STATUS_VARIANT[q.status]}>{STATUS_LABEL[q.status]}</Badge>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{formatDate(q.validUntil)}</td>
                <td className="px-3 py-3 text-right space-x-1">
                  <Button size="icon" variant="ghost" onClick={() => setDetailQuote(q)}>
                    <Eye className="h-3 w-3" />
                  </Button>
                  {q.status === 'draft' && (
                    <>
                      <Button size="icon" variant="ghost" onClick={() => send.mutate(q.id)} title="Gửi">
                        <Send className="h-3 w-3" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => {
                        if (window.confirm(`Xoá báo giá ${q.code}?`)) remove.mutate(q.id);
                      }}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </>
                  )}
                  {q.status === 'sent' && (
                    <>
                      <Button size="icon" variant="ghost" onClick={() => accept.mutate(q.id)} title="Chấp nhận">
                        <Check className="h-3 w-3" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => reject.mutate(q.id)} title="Từ chối">
                        <X className="h-3 w-3" />
                      </Button>
                    </>
                  )}
                  {q.status === 'accepted' && canWrite && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={convertToOrder.isPending}
                      onClick={() =>
                        convertToOrder.mutate(q.id, {
                          onSuccess: () => navigate({ to: '/orders' }),
                        })
                      }
                      title="Tạo đơn hàng từ báo giá này"
                    >
                      <ShoppingCart className="h-3 w-3 mr-1" />
                      Tạo đơn hàng
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {!isLoading && quotes.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                  Chưa có báo giá nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tạo báo giá mới</DialogTitle>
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
                {allVariants.filter((v) => v.active).map((v) => (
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
                  <div className="text-muted-foreground text-xs">Không có chính sách nào áp dụng cho xe này</div>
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
                <Label>Hiệu lực (ngày)</Label>
                <Input
                  type="number"
                  value={validUntilDays}
                  onChange={(e) => setValidUntilDays(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label>Ghi chú</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú cho KH..."
              />
            </div>

            {preview && (
              <div className="rounded-lg border-2 border-primary/30 p-3 space-y-1 bg-primary/5">
                <Label className="font-semibold">Xem trước</Label>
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
                  <div className="text-sm">
                    Quà tặng: {preview.giftItems.length} món
                  </div>
                )}
                <div className="text-base font-bold pt-1 border-t">
                  Giá cuối: {formatVND(preview.finalPrice)}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Huỷ</Button>
              <Button
                onClick={submit}
                disabled={!leadId || !variantId || create.isPending}
              >
                {create.isPending ? 'Đang lưu...' : 'Tạo'}
              </Button>
            </div>
            {create.error && (
              <div className="text-destructive text-sm">{(create.error as Error).message}</div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Detail dialog */}
      <Dialog open={!!detailQuote} onOpenChange={(o) => !o && setDetailQuote(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chi tiết báo giá {detailQuote?.code}</DialogTitle>
          </DialogHeader>
          {detailQuote && (
            <div className="space-y-2 text-sm">
              <div><strong>KH:</strong> {quoteCustomerLabel(detailQuote)}</div>
              <div><strong>Xe:</strong> {variantLabel(detailQuote)}</div>
              <div><strong>CN:</strong> {branchById.get(detailQuote.branchId)?.name ?? detailQuote.branchId}</div>
              <div>
                <strong>Trạng thái:</strong>{' '}
                <Badge variant={STATUS_VARIANT[detailQuote.status]}>
                  {STATUS_LABEL[detailQuote.status]}
                </Badge>
              </div>
              <div className="pt-2 border-t">
                <div>Giá xe: {formatVND(detailQuote.basePrice)}</div>
                {detailQuote.totalDiscount > 0 && (
                  <div className="text-emerald-700">Giảm giá: −{formatVND(detailQuote.totalDiscount)}</div>
                )}
                {detailQuote.tradeInValue > 0 && (
                  <div className="text-emerald-700">Trade-in: −{formatVND(detailQuote.tradeInValue)}</div>
                )}
                <div className="font-bold text-base pt-1">
                  Giá cuối: {formatVND(detailQuote.finalPrice)}
                </div>
              </div>
              {detailQuote.giftItems && (
                <div className="pt-2 border-t">
                  <div className="font-semibold">Quà tặng kèm:</div>
                  <ul className="list-disc list-inside">
                    {(JSON.parse(detailQuote.giftItems) as any[]).map((g, i) => (
                      <li key={i}>{g.name} ({g.sku}) × {g.qty}</li>
                    ))}
                  </ul>
                </div>
              )}
              {detailQuote.appliedPolicies && (
                <div className="pt-2 border-t">
                  <div className="font-semibold">Chính sách áp dụng:</div>
                  <ul className="list-disc list-inside text-xs">
                    {(JSON.parse(detailQuote.appliedPolicies) as any[]).map((p) => (
                      <li key={p.policyId}>
                        {p.name} ({KIND_LABEL[p.kind]}) — {formatPolicyValue(p.kind, p.payload)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {detailQuote.notes && (
                <div className="pt-2 border-t">
                  <div className="font-semibold">Ghi chú:</div>
                  <div className="text-muted-foreground">{detailQuote.notes}</div>
                </div>
              )}
              <div className="pt-2 border-t text-xs text-muted-foreground space-y-1">
                <div>Tạo: {new Date(detailQuote.createdAt).toLocaleString('vi-VN')}</div>
                {detailQuote.sentAt && (
                  <div>Gửi: {new Date(detailQuote.sentAt).toLocaleString('vi-VN')}</div>
                )}
                {detailQuote.decidedAt && (
                  <div>Quyết định: {new Date(detailQuote.decidedAt).toLocaleString('vi-VN')}</div>
                )}
                <div>Hết hạn: {formatDate(detailQuote.validUntil)}</div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
