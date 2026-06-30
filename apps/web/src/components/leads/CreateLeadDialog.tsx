import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateLead } from '@/hooks/useLeads';
import { useSalesWithLoad, useMarketingUsers } from '@/hooks/useSales';
import { useLeadSources } from '@/hooks/useLeadSources';
import { useVehicleModels } from '@/hooks/useVehicleModels';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { STATUS_LABELS } from './status';

// Statuses an importer/MKT can set at creation time (terminal closed states stay out of the
// manual form to avoid accidental closed leads; use the close-purchase / lost flows for those).
const CREATE_STATUSES = [
  'uncontacted',
  'new',
  'no_answer',
  'considering',
  'visited',
  'closing',
  'installment',
  'deposit',
  'waiting_stock',
] as const;

function todayInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function CreateLeadDialog() {
  const { user } = useAuth();
  const isSale = user?.role === 'sale';
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [area, setArea] = useState('');
  const [sourceId, setSourceId] = useState('fb_ads');
  const [priority, setPriority] = useState<'hot' | 'warm' | 'cold'>('warm');
  const [assignToSaleId, setAssignToSaleId] = useState<string>('');
  const [assignedMktId, setAssignedMktId] = useState<string>('');
  const [shift, setShift] = useState<'day' | 'night'>('day');
  const [status, setStatus] = useState<string>('uncontacted');
  const [receivedAt, setReceivedAt] = useState<string>(todayInput());
  const [vehicleModelIds, setVehicleModelIds] = useState<string[]>([]);
  const [vehicleNote, setVehicleNote] = useState('');
  const [coordinatorName, setCoordinatorName] = useState('');
  const [saleNote, setSaleNote] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [dupWarning, setDupWarning] = useState<{ leads: unknown[] } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sales = useSalesWithLoad();
  const marketing = useMarketingUsers();
  const sources = useLeadSources();
  const vehicleModels = useVehicleModels();
  const create = useCreateLead();

  const visibleSales = (sales.data?.sales ?? [])
    .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
    .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
  const defaultSaleId = visibleSales[0]?.id;

  const activeModels = useMemo(
    () => (vehicleModels.data ?? []).filter((m) => m.active),
    [vehicleModels.data],
  );

  // Auto-default assignToSaleId after sales loaded (for non-sale roles)
  useEffect(() => {
    if (!isSale && !assignToSaleId && defaultSaleId) {
      setAssignToSaleId(defaultSaleId);
    }
  }, [isSale, assignToSaleId, defaultSaleId]);

  // Debounced duplicate check on phone
  useEffect(() => {
    if (!phone || phone.length < 9) {
      setDupWarning(null);
      return;
    }
    const timer = setTimeout(async () => {
      setChecking(true);
      try {
        const body = await api.get<{ customer: unknown; leads: unknown[] }>(
          `/customers/by-phone?phone=${encodeURIComponent(phone)}`,
        );
        if (body.customer) {
          setDupWarning({ leads: body.leads });
        } else {
          setDupWarning(null);
        }
      } catch {
        // ignore — server may 400 on bad phone
      } finally {
        setChecking(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [phone]);

  function resetForm() {
    setPhone('');
    setFullName('');
    setArea('');
    setSourceId('fb_ads');
    setPriority('warm');
    setAssignToSaleId('');
    setAssignedMktId('');
    setShift('day');
    setStatus('uncontacted');
    setReceivedAt(todayInput());
    setVehicleModelIds([]);
    setVehicleNote('');
    setCoordinatorName('');
    setSaleNote('');
    setAdminNote('');
    setShowMore(false);
    setDupWarning(null);
  }

  function toggleVehicle(id: string) {
    setVehicleModelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isSale && !assignToSaleId) {
      setError('Vui lòng chọn Sale phụ trách');
      return;
    }
    // Date string → ms epoch (local midnight). Empty → omit (server defaults to now).
    const receivedAtMs = receivedAt ? new Date(`${receivedAt}T00:00:00`).getTime() : undefined;
    try {
      await create.mutateAsync({
        phone,
        fullName,
        area: area || null,
        sourceId,
        priority,
        status,
        receivedAt: receivedAtMs && !Number.isNaN(receivedAtMs) ? receivedAtMs : undefined,
        vehicleModelIds,
        vehicleNote: vehicleNote.trim() || null,
        coordinatorName: coordinatorName.trim() || null,
        saleNote: saleNote.trim() || null,
        adminNote: adminNote.trim() || null,
        assignToSaleId: assignToSaleId || null,
        assignedMktId: assignedMktId || null,
        shift,
      });
      setOpen(false);
      resetForm();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) resetForm();
      }}
    >
      <DialogTrigger asChild>
        <Button>+ Thêm lead</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Thêm lead mới</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="phone">SDT *</Label>
            <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            {checking && <p className="text-xs text-muted-foreground">Đang kiểm tra trùng…</p>}
            {dupWarning && (
              <div className="mt-2 rounded-md border border-yellow-300 bg-yellow-50 p-2 text-xs text-yellow-900">
                ⚠️ SDT này đã có {dupWarning.leads.length} lead trước đó.
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="fullName">Họ tên *</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="area">Khu vực</Label>
            <Input id="area" value={area} onChange={(e) => setArea(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="source">Nguồn</Label>
            <select
              id="source"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
            >
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="priority">Ưu tiên</Label>
            <select
              id="priority"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'hot' | 'warm' | 'cold')}
            >
              <option value="hot">🔴 Nóng</option>
              <option value="warm">🟡 Ấm</option>
              <option value="cold">🔵 Lạnh</option>
            </select>
          </div>
          {!isSale && (
            <div>
              <Label htmlFor="sale">Sale phụ trách *</Label>
              <select
                id="sale"
                required
                className="w-full rounded-md border px-3 py-2 text-sm"
                value={assignToSaleId}
                onChange={(e) => setAssignToSaleId(e.target.value)}
              >
                {visibleSales.length === 0 && <option value="">— Chưa có Sale active —</option>}
                {visibleSales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} (đang chăm {s.activeLeadCount})
                  </option>
                ))}
              </select>
            </div>
          )}

          {!isSale && (
            <div>
              <Label htmlFor="mkt">MKT phụ trách</Label>
              <select
                id="mkt"
                className="w-full rounded-md border px-3 py-2 text-sm"
                value={assignedMktId}
                onChange={(e) => setAssignedMktId(e.target.value)}
              >
                <option value="">— Không gán —</option>
                {(marketing.data?.users ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <Label htmlFor="shift">Ca</Label>
            <select
              id="shift"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={shift}
              onChange={(e) => setShift(e.target.value as 'day' | 'night')}
            >
              <option value="day">☀️ Ca ngày</option>
              <option value="night">🌙 Ca tối</option>
            </select>
          </div>

          {/* Xe quan tâm — multi-select from catalog + free-text remainder */}
          <div>
            <Label>Xe quan tâm</Label>
            <div className="mt-1 max-h-28 overflow-y-auto rounded-md border p-2">
              {activeModels.length === 0 ? (
                <p className="text-xs text-muted-foreground">Chưa có danh mục xe.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {activeModels.map((m) => {
                    const selected = vehicleModelIds.includes(m.id);
                    return (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() => toggleVehicle(m.id)}
                        className={`rounded-full border px-2 py-0.5 text-xs transition-colors ${
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input bg-background hover:bg-accent'
                        }`}
                      >
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <Input
              className="mt-1.5"
              placeholder="Xe khác / ghi chú (vd: Trả góp, Xe học sinh)"
              value={vehicleNote}
              onChange={(e) => setVehicleNote(e.target.value)}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="text-xs font-medium text-primary"
          >
            {showMore ? '− Ẩn bớt' : '+ Thêm thông tin (trạng thái, ngày nhận, ghi chú…)'}
          </button>

          {showMore && (
            <div className="space-y-3 rounded-md border bg-muted/30 p-3">
              <div>
                <Label htmlFor="status">Trạng thái</Label>
                <select
                  id="status"
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {CREATE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s] ?? s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="receivedAt">Ngày nhận</Label>
                <Input
                  id="receivedAt"
                  type="date"
                  value={receivedAt}
                  onChange={(e) => setReceivedAt(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="coordinator">Phân công (người điều phối)</Label>
                <Input
                  id="coordinator"
                  value={coordinatorName}
                  onChange={(e) => setCoordinatorName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="saleNote">Ghi chú sale</Label>
                <textarea
                  id="saleNote"
                  rows={2}
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={saleNote}
                  onChange={(e) => setSaleNote(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="adminNote">Ghi chú admin</Label>
                <textarea
                  id="adminNote"
                  rows={2}
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                />
              </div>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button
            type="submit"
            className="w-full"
            disabled={create.isPending || (!isSale && visibleSales.length === 0)}
          >
            {create.isPending ? 'Đang tạo…' : 'Tạo lead'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
