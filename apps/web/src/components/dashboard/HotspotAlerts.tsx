import { AlertTriangle, Clock, Flame } from 'lucide-react';

interface Props {
  followUp: { uncontacted: number; stale24h: number; hot3d: number };
}

export function HotspotAlerts({ followUp }: Props) {
  const items = [
    { label: 'Lead chưa tiếp nhận', count: followUp.uncontacted, icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50 border-red-200' },
    { label: 'Lead quá 24h không update', count: followUp.stale24h, icon: Clock, color: 'text-orange-600', bg: 'bg-orange-50 border-orange-200' },
    { label: 'Lead Nóng tồn >3 ngày', count: followUp.hot3d, icon: Flame, color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  ].filter((i) => i.count > 0);

  if (items.length === 0) return null;

  return (
    <div className="rounded-xl border border-yellow-200 bg-yellow-50 p-4">
      <h3 className="mb-3 font-semibold text-sm md:text-base">Điểm nóng cần xem</h3>
      <div className="space-y-2">
        {items.map((i) => {
          const Icon = i.icon;
          return (
            <div key={i.label} className={`flex items-center gap-3 rounded-lg border p-2.5 ${i.bg}`}>
              <Icon className={`h-4 w-4 shrink-0 ${i.color}`} />
              <span className="flex-1 text-sm">{i.label}</span>
              <span className={`font-bold ${i.color}`}>{i.count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
