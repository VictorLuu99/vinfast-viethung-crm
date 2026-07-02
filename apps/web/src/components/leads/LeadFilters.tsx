import { useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { STATUS_LABELS } from './status';
import { useMarketingUsers, useSalesWithLoad } from '@/hooks/useSales';
import { useLeadSources } from '@/hooks/useLeadSources';

export interface LeadFilterValues {
  status?: string;
  priority?: string;
  q?: string;
  unassigned?: boolean;
  saleId?: string;
  mktId?: string;
  shift?: string;
  sourceId?: string;
  dateFrom?: number;
  dateTo?: number;
}

interface Props {
  value: LeadFilterValues;
  onChange: (v: LeadFilterValues) => void;
}

const PRIORITY_LABELS: Record<string, string> = { hot: 'Nóng', warm: 'Ấm', cold: 'Lạnh' };
const SHIFT_LABELS: Record<string, string> = { day: 'Ca ngày', night: 'Ca tối' };

function toDateInput(ms: number | undefined) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromDateInput(s: string, endOfDay: boolean): number | undefined {
  if (!s) return undefined;
  const [y = 0, m = 1, d = 1] = s.split('-').map(Number);
  if (!y) return undefined;
  const ms = new Date(y, m - 1, d).getTime();
  return endOfDay ? ms + 86_399_999 : ms;
}

const selectClass = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';

export function LeadFilters({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LeadFilterValues>(value);
  const marketing = useMarketingUsers();
  const sales = useSalesWithLoad();
  const sources = useLeadSources();

  const saleName = (id: string) =>
    (sales.data?.sales ?? []).find((s) => s.id === id)?.displayName ?? id;
  const mktName = (id: string) =>
    (marketing.data?.users ?? []).find((m) => m.id === id)?.displayName ?? id;
  const sourceName = (id: string) => (sources.data ?? []).find((s) => s.id === id)?.name ?? id;

  const dateRangeLabel = () => {
    const from = value.dateFrom ? new Date(value.dateFrom).toLocaleDateString('vi-VN') : null;
    const to = value.dateTo ? new Date(value.dateTo).toLocaleDateString('vi-VN') : null;
    if (from && to) return `${from} – ${to}`;
    if (from) return `Từ ${from}`;
    return `Đến ${to}`;
  };

  // Active filter chips — q is shown by the search input itself, not as a chip.
  const chips: { key: string; label: string; clear: () => void }[] = [];
  const set = (patch: Partial<LeadFilterValues>) => onChange({ ...value, ...patch });
  if (value.status)
    chips.push({
      key: 'status',
      label: `Trạng thái: ${STATUS_LABELS[value.status] ?? value.status}`,
      clear: () => set({ status: undefined }),
    });
  if (value.priority)
    chips.push({
      key: 'priority',
      label: `Ưu tiên: ${PRIORITY_LABELS[value.priority] ?? value.priority}`,
      clear: () => set({ priority: undefined }),
    });
  if (value.unassigned)
    chips.push({
      key: 'unassigned',
      label: 'Sale: Chưa gán',
      clear: () => set({ unassigned: undefined }),
    });
  else if (value.saleId)
    chips.push({
      key: 'saleId',
      label: `Sale: ${saleName(value.saleId)}`,
      clear: () => set({ saleId: undefined }),
    });
  if (value.mktId)
    chips.push({
      key: 'mktId',
      label: `MKT: ${mktName(value.mktId)}`,
      clear: () => set({ mktId: undefined }),
    });
  if (value.shift)
    chips.push({
      key: 'shift',
      label: SHIFT_LABELS[value.shift] ?? value.shift,
      clear: () => set({ shift: undefined }),
    });
  if (value.sourceId)
    chips.push({
      key: 'sourceId',
      label: `Nguồn: ${sourceName(value.sourceId)}`,
      clear: () => set({ sourceId: undefined }),
    });
  if (value.dateFrom || value.dateTo)
    chips.push({
      key: 'date',
      label: `Ngày nhận: ${dateRangeLabel()}`,
      clear: () => set({ dateFrom: undefined, dateTo: undefined }),
    });

  const openDialog = () => {
    setDraft(value);
    setOpen(true);
  };
  const apply = () => {
    onChange(draft);
    setOpen(false);
  };
  const clearAll = () => {
    onChange({});
    setOpen(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Tìm SĐT/tên..."
            value={value.q ?? ''}
            onChange={(e) => set({ q: e.target.value || undefined })}
            className="pl-9"
          />
        </div>
        <Button variant="outline" size="sm" onClick={openDialog} className="sm:h-10">
          <SlidersHorizontal className="mr-1.5 h-4 w-4" />
          Bộ lọc
          {chips.length > 0 && (
            <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
              {chips.length}
            </span>
          )}
        </Button>
        {chips.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange({ q: value.q })}
            className="text-muted-foreground sm:h-10"
          >
            Xoá lọc
          </Button>
        )}
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <span
              key={c.key}
              className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-1 pl-3 pr-1.5 text-xs"
            >
              {c.label}
              <button
                onClick={c.clear}
                className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Bỏ lọc ${c.label}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bộ lọc lead</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Tên / SĐT khách hàng</Label>
              <Input
                placeholder="Nhập tên hoặc số điện thoại..."
                value={draft.q ?? ''}
                onChange={(e) => setDraft({ ...draft, q: e.target.value || undefined })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Trạng thái</Label>
              <select
                className={selectClass}
                value={draft.status ?? ''}
                onChange={(e) => setDraft({ ...draft, status: e.target.value || undefined })}
              >
                <option value="">Tất cả trạng thái</option>
                {Object.entries(STATUS_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Ưu tiên</Label>
              <select
                className={selectClass}
                value={draft.priority ?? ''}
                onChange={(e) => setDraft({ ...draft, priority: e.target.value || undefined })}
              >
                <option value="">Tất cả ưu tiên</option>
                {Object.entries(PRIORITY_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Sale phụ trách</Label>
              <select
                className={selectClass}
                value={draft.unassigned ? 'unassigned' : (draft.saleId ?? '')}
                onChange={(e) => {
                  const v = e.target.value;
                  setDraft({
                    ...draft,
                    unassigned: v === 'unassigned' || undefined,
                    saleId: v && v !== 'unassigned' ? v : undefined,
                  });
                }}
              >
                <option value="">Tất cả Sale</option>
                <option value="unassigned">Chưa gán</option>
                {(sales.data?.sales ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>MKT phụ trách</Label>
              <select
                className={selectClass}
                value={draft.mktId ?? ''}
                onChange={(e) => setDraft({ ...draft, mktId: e.target.value || undefined })}
              >
                <option value="">Tất cả MKT</option>
                {(marketing.data?.users ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Ca</Label>
              <select
                className={selectClass}
                value={draft.shift ?? ''}
                onChange={(e) => setDraft({ ...draft, shift: e.target.value || undefined })}
              >
                <option value="">Tất cả ca</option>
                <option value="day">Ca ngày</option>
                <option value="night">Ca tối</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Nguồn</Label>
              <select
                className={selectClass}
                value={draft.sourceId ?? ''}
                onChange={(e) => setDraft({ ...draft, sourceId: e.target.value || undefined })}
              >
                <option value="">Tất cả nguồn</option>
                {(sources.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Ngày nhận từ</Label>
              <Input
                type="date"
                value={toDateInput(draft.dateFrom)}
                onChange={(e) =>
                  setDraft({ ...draft, dateFrom: fromDateInput(e.target.value, false) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Ngày nhận đến</Label>
              <Input
                type="date"
                value={toDateInput(draft.dateTo)}
                onChange={(e) =>
                  setDraft({ ...draft, dateTo: fromDateInput(e.target.value, true) })
                }
              />
            </div>
          </div>
          <DialogFooter className="mt-5">
            <Button variant="ghost" onClick={clearAll}>
              Xoá tất cả
            </Button>
            <Button onClick={apply}>Áp dụng</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
