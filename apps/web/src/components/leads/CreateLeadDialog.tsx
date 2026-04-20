import { useEffect, useState, type FormEvent } from 'react';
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
import { useSalesWithLoad } from '@/hooks/useSales';
import { useLeadSources } from '@/hooks/useLeadSources';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';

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
  const [dupWarning, setDupWarning] = useState<{ leads: unknown[] } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sales = useSalesWithLoad();
  const sources = useLeadSources();
  const create = useCreateLead();

  const visibleSales = (sales.data?.sales ?? [])
    .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
    .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
  const defaultSaleId = visibleSales[0]?.id;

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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isSale && !assignToSaleId) {
      setError('Vui lòng chọn Sale phụ trách');
      return;
    }
    try {
      await create.mutateAsync({
        phone,
        fullName,
        area: area || null,
        sourceId,
        priority,
        assignToSaleId: assignToSaleId || null,
      });
      setOpen(false);
      // reset form
      setPhone('');
      setFullName('');
      setArea('');
      setAssignToSaleId('');
      setDupWarning(null);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>+ Thêm lead</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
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
                {visibleSales.length === 0 && (
                  <option value="">— Chưa có Sale active —</option>
                )}
                {visibleSales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} (đang chăm {s.activeLeadCount})
                  </option>
                ))}
              </select>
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
