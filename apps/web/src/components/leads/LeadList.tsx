import type { LeadListItem } from '@/hooks/useLeads';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS, STATUS_COLORS, PRIORITY_EMOJI } from './status';
import { cn } from '@/lib/utils';
import { useMarketingUsers, useSalesWithLoad } from '@/hooks/useSales';

interface Props {
  items: LeadListItem[];
  onOpen: (leadId: string) => void;
}

function daysSince(ts: number) {
  return Math.floor((Date.now() - ts) / 86400000);
}

function shiftBadge(shift: 'day' | 'night') {
  return shift === 'night' ? '🌙' : '☀️';
}

function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('vi-VN');
}

function fmtDateTime(ts: number) {
  return new Date(ts).toLocaleString('vi-VN');
}

function MobileCard({
  lead,
  customer,
  mktName,
  saleName,
  onOpen,
}: LeadListItem & { mktName: string | null; saleName: string | null; onOpen: (id: string) => void }) {
  const d = daysSince(lead.lastStatusAt);
  return (
    <div
      onClick={() => onOpen(lead.id)}
      className="cursor-pointer rounded-xl border bg-card p-3 transition-colors hover:bg-accent/50 active:bg-accent/70"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-base">{PRIORITY_EMOJI[lead.priority]}</span>
            <span className="font-medium truncate">{customer.fullName ?? '—'}</span>
          </div>
          <div className="mt-0.5 font-mono text-sm text-muted-foreground">{customer.phone}</div>
        </div>
        <Badge className={cn('shrink-0', STATUS_COLORS[lead.status])}>
          {STATUS_LABELS[lead.status] ?? lead.status}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>{fmtDate(lead.receivedAt)}</span>
        <span className={cn(d > 1 ? 'font-semibold text-red-600' : '')}>Tồn {d}d</span>
        <span>{shiftBadge(lead.shift)}</span>
        <span>Sale: {saleName ?? 'Chưa gán'}</span>
        {mktName && <span>MKT: {mktName}</span>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>Nhập: {fmtDate(lead.createdAt)}</span>
        <span>Cập nhật: {fmtDate(lead.updatedAt)}</span>
      </div>
    </div>
  );
}

export function LeadList({ items, onOpen }: Props) {
  const marketing = useMarketingUsers();
  const mktById = new Map((marketing.data?.users ?? []).map((m) => [m.id, m.displayName]));
  const nameOf = (id: string | null) => (id ? (mktById.get(id) ?? null) : null);
  const sales = useSalesWithLoad();
  const saleById = new Map((sales.data?.sales ?? []).map((s) => [s.id, s.displayName]));
  const saleNameOf = (id: string | null) => (id ? (saleById.get(id) ?? null) : null);
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border bg-card p-12 text-center">
        <div className="text-3xl mb-2">📋</div>
        <p className="text-muted-foreground">Chưa có lead nào.</p>
      </div>
    );
  }

  return (
    <>
      {/* Mobile card view */}
      <div className="flex flex-col gap-2 md:hidden">
        {items.map(({ lead, customer }) => (
          <MobileCard
            key={lead.id}
            lead={lead}
            customer={customer}
            mktName={nameOf(lead.assignedMktId)}
            saleName={saleNameOf(lead.assignedSaleId)}
            onOpen={onOpen}
          />
        ))}
      </div>

      {/* Desktop table view */}
      <div className="hidden md:block overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-4 py-3 font-medium">Ưu tiên</th>
              <th className="px-4 py-3 font-medium">Tên</th>
              <th className="px-4 py-3 font-medium">SĐT</th>
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="px-4 py-3 font-medium">Sale</th>
              <th className="px-4 py-3 font-medium">MKT</th>
              <th className="px-4 py-3 font-medium">Ca</th>
              <th className="px-4 py-3 font-medium">Ngày nhận</th>
              <th className="px-4 py-3 font-medium">Ngày nhập</th>
              <th className="px-4 py-3 font-medium">Cập nhật</th>
              <th className="px-4 py-3 font-medium">Tồn</th>
            </tr>
          </thead>
          <tbody>
            {items.map(({ lead, customer }) => {
              const d = daysSince(lead.lastStatusAt);
              return (
                <tr
                  key={lead.id}
                  onClick={() => onOpen(lead.id)}
                  className="cursor-pointer border-t transition-colors hover:bg-muted/30"
                >
                  <td className="px-4 py-3">{PRIORITY_EMOJI[lead.priority]}</td>
                  <td className="px-4 py-3 font-medium">{customer.fullName ?? '—'}</td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">{customer.phone}</td>
                  <td className="px-4 py-3">
                    <Badge className={cn(STATUS_COLORS[lead.status])}>
                      {STATUS_LABELS[lead.status] ?? lead.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {saleNameOf(lead.assignedSaleId) ?? (
                      <span className="text-amber-600">Chưa gán</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {nameOf(lead.assignedMktId) ?? '—'}
                  </td>
                  <td className="px-4 py-3">{shiftBadge(lead.shift)}</td>
                  <td className="px-4 py-3 text-muted-foreground">{fmtDate(lead.receivedAt)}</td>
                  <td className="px-4 py-3 text-muted-foreground" title={fmtDateTime(lead.createdAt)}>
                    {fmtDate(lead.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground" title={fmtDateTime(lead.updatedAt)}>
                    {fmtDate(lead.updatedAt)}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-3',
                      d > 1 ? 'font-semibold text-red-600' : 'text-muted-foreground',
                    )}
                  >
                    {d}d
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
