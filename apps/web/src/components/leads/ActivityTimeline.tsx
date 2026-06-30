import { STATUS_LABELS } from './status';

interface Activity {
  id: string;
  userDisplayName: string | null;
  type: string;
  content: string | null;
  fromValue?: string | null;
  toValue?: string | null;
  createdAt: number;
}

const TYPE_LABELS: Record<string, string> = {
  created: 'tạo lead',
  assigned: 'gán Sale',
  reassigned: 'chuyển Sale',
  accepted: 'tiếp nhận',
  status_changed: 'đổi trạng thái',
  sale_note_added: 'ghi chú Sale',
  admin_note_added: 'ghi chú Admin',
  priority_changed: 'đổi ưu tiên',
  mkt_assigned: 'gán MKT',
  shift_changed: 'đổi ca',
  info_updated: 'cập nhật thông tin',
  merged: 'gộp lead',
};

const PRIORITY_LABELS: Record<string, string> = { hot: 'Nóng', warm: 'Ấm', cold: 'Lạnh' };
const SHIFT_LABELS: Record<string, string> = { day: 'Ca ngày', night: 'Ca tối' };

function safeParse(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

/** Render a from/to payload into a human-readable value for a given activity type. */
function describeValue(type: string, payload: Record<string, unknown> | null): string | null {
  if (!payload) return null;
  switch (type) {
    case 'status_changed':
      return typeof payload.status === 'string'
        ? (STATUS_LABELS[payload.status] ?? payload.status)
        : null;
    case 'priority_changed':
      return typeof payload.priority === 'string'
        ? (PRIORITY_LABELS[payload.priority] ?? payload.priority)
        : null;
    case 'shift_changed':
      return typeof payload.shift === 'string'
        ? (SHIFT_LABELS[payload.shift] ?? payload.shift)
        : null;
    case 'mkt_assigned':
      return typeof payload.name === 'string'
        ? payload.name
        : payload.mktId
          ? 'MKT khác'
          : '— gỡ —';
    default:
      return null;
  }
}

export function ActivityTimeline({ activities }: { activities: Activity[] }) {
  return (
    <div>
      <div className="mb-2 text-sm font-medium">Lịch sử</div>
      <ol className="space-y-1 text-sm">
        {activities.map((a) => {
          const from = describeValue(a.type, safeParse(a.fromValue));
          const to = describeValue(a.type, safeParse(a.toValue));
          return (
            <li key={a.id} className="flex items-baseline gap-2">
              <span className="text-xs text-muted-foreground">
                {new Date(a.createdAt).toLocaleString('vi-VN')}
              </span>
              <span>
                <strong>{a.userDisplayName ?? 'Hệ thống'}</strong>: {TYPE_LABELS[a.type] ?? a.type}
                {to && (
                  <span className="text-muted-foreground"> — {from ? `${from} → ${to}` : to}</span>
                )}
                {a.content && <span className="text-muted-foreground"> — {a.content}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
