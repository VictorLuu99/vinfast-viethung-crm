import { Input } from '@/components/ui/input';
import { STATUS_LABELS } from './status';

interface Props {
  value: { status?: string; priority?: string; q?: string };
  onChange: (v: Props['value']) => void;
}

export function LeadFilters({ value, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="rounded-md border px-3 py-2 text-sm"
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
        className="rounded-md border px-3 py-2 text-sm"
        value={value.priority ?? ''}
        onChange={(e) => onChange({ ...value, priority: e.target.value || undefined })}
      >
        <option value="">Tất cả ưu tiên</option>
        <option value="hot">🔴 Nóng</option>
        <option value="warm">🟡 Ấm</option>
        <option value="cold">🔵 Lạnh</option>
      </select>
      <Input
        placeholder="Tìm SDT/tên…"
        value={value.q ?? ''}
        onChange={(e) => onChange({ ...value, q: e.target.value || undefined })}
        className="w-60"
      />
    </div>
  );
}
