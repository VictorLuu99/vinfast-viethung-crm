interface Props {
  followUp: { uncontacted: number; stale24h: number; hot3d: number };
}

export function HotspotAlerts({ followUp }: Props) {
  const items = [
    { label: 'Lead chưa tiếp nhận', count: followUp.uncontacted, emoji: '⚠️', color: 'text-red-600' },
    { label: 'Lead quá 24h không update', count: followUp.stale24h, emoji: '⏰', color: 'text-orange-600' },
    { label: 'Lead 🔴 Nóng tồn >3 ngày', count: followUp.hot3d, emoji: '🔴', color: 'text-red-700' },
  ].filter(i => i.count > 0);

  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4">
      <h3 className="mb-2 font-semibold">Điểm nóng cần xem</h3>
      <ul className="space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.label} className={i.color}>
            {i.emoji} {i.label}: <strong>{i.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
