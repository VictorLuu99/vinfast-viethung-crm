import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { STATUS_LABELS } from './status';
import { useMarketingUsers } from '@/hooks/useSales';

interface Props {
  value: {
    status?: string;
    priority?: string;
    q?: string;
    unassigned?: boolean;
    mktId?: string;
    shift?: string;
  };
  onChange: (v: Props['value']) => void;
}

export function LeadFilters({ value, onChange }: Props) {
  const marketing = useMarketingUsers();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="flex gap-2 flex-1 min-w-0">
        <select
          className="flex-1 sm:flex-none sm:w-auto rounded-lg border bg-background px-3 py-2 text-sm"
          value={value.status ?? ''}
          onChange={(e) => onChange({ ...value, status: e.target.value || undefined })}
        >
          <option value="">Tất cả trạng thái</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          className="flex-1 sm:flex-none sm:w-auto rounded-lg border bg-background px-3 py-2 text-sm"
          value={value.priority ?? ''}
          onChange={(e) => onChange({ ...value, priority: e.target.value || undefined })}
        >
          <option value="">Tất cả ưu tiên</option>
          <option value="hot">Nóng</option>
          <option value="warm">Ấm</option>
          <option value="cold">Lạnh</option>
        </select>
        <select
          className="flex-1 sm:flex-none sm:w-auto rounded-lg border bg-background px-3 py-2 text-sm"
          value={value.unassigned ? 'unassigned' : ''}
          onChange={(e) =>
            onChange({ ...value, unassigned: e.target.value === 'unassigned' || undefined })
          }
        >
          <option value="">Tất cả Sale</option>
          <option value="unassigned">Chưa gán</option>
        </select>
        <select
          className="flex-1 sm:flex-none sm:w-auto rounded-lg border bg-background px-3 py-2 text-sm"
          value={value.mktId ?? ''}
          onChange={(e) => onChange({ ...value, mktId: e.target.value || undefined })}
        >
          <option value="">Tất cả MKT</option>
          {(marketing.data?.users ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.displayName}
            </option>
          ))}
        </select>
        <select
          className="flex-1 sm:flex-none sm:w-auto rounded-lg border bg-background px-3 py-2 text-sm"
          value={value.shift ?? ''}
          onChange={(e) => onChange({ ...value, shift: e.target.value || undefined })}
        >
          <option value="">Tất cả ca</option>
          <option value="day">Ca ngày</option>
          <option value="night">Ca tối</option>
        </select>
      </div>
      <div className="relative sm:w-60">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Tìm SĐT/tên..."
          value={value.q ?? ''}
          onChange={(e) => onChange({ ...value, q: e.target.value || undefined })}
          className="pl-9"
        />
      </div>
    </div>
  );
}
