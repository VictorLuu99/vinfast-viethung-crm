interface Activity {
  id: string;
  userDisplayName: string | null;
  type: string;
  content: string | null;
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
  merged: 'gộp lead',
};

export function ActivityTimeline({ activities }: { activities: Activity[] }) {
  return (
    <div>
      <div className="mb-2 text-sm font-medium">Lịch sử</div>
      <ol className="space-y-1 text-sm">
        {activities.map((a) => (
          <li key={a.id} className="flex items-baseline gap-2">
            <span className="text-xs text-muted-foreground">
              {new Date(a.createdAt).toLocaleString('vi-VN')}
            </span>
            <span>
              <strong>{a.userDisplayName ?? 'Hệ thống'}</strong>: {TYPE_LABELS[a.type] ?? a.type}
              {a.content && <span className="text-muted-foreground"> — {a.content}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
