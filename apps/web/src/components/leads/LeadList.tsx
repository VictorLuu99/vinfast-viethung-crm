import type { LeadListItem } from '@/hooks/useLeads';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS, STATUS_COLORS, PRIORITY_EMOJI } from './status';
import { cn } from '@/lib/utils';

interface Props {
  items: LeadListItem[];
  onOpen: (leadId: string) => void;
}

function daysSince(ts: number) {
  return Math.floor((Date.now() - ts) / 86400000);
}

export function LeadList({ items, onOpen }: Props) {
  if (items.length === 0) {
    return <div className="p-8 text-center text-muted-foreground">Chưa có lead nào.</div>;
  }
  return (
    <div className="overflow-x-auto rounded-md border bg-background">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Ưu tiên</th>
            <th className="px-3 py-2">Tên</th>
            <th className="px-3 py-2">SDT</th>
            <th className="px-3 py-2">Trạng thái</th>
            <th className="px-3 py-2">Ngày nhận</th>
            <th className="px-3 py-2">Tồn</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ lead, customer }) => {
            const d = daysSince(lead.lastStatusAt);
            return (
              <tr
                key={lead.id}
                onClick={() => onOpen(lead.id)}
                className="cursor-pointer border-t hover:bg-muted/30"
              >
                <td className="px-3 py-2">{PRIORITY_EMOJI[lead.priority]}</td>
                <td className="px-3 py-2">{customer.fullName ?? '—'}</td>
                <td className="px-3 py-2 font-mono">{customer.phone}</td>
                <td className="px-3 py-2">
                  <Badge className={cn(STATUS_COLORS[lead.status])}>
                    {STATUS_LABELS[lead.status] ?? lead.status}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {new Date(lead.receivedAt).toLocaleDateString('vi-VN')}
                </td>
                <td
                  className={cn(
                    'px-3 py-2',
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
  );
}
