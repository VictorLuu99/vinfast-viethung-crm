import { Card } from '@/components/ui/card';
import { Link } from '@tanstack/react-router';

interface Props {
  followUp: { uncontacted: number; stale24h: number; hot3d: number };
}

export function ActionNeeded({ followUp }: Props) {
  const items = [
    { label: 'Chưa tiếp nhận', count: followUp.uncontacted, emoji: '⚠️', bg: 'bg-red-50 border-red-200' },
    { label: 'Quá 24h không update', count: followUp.stale24h, emoji: '⏰', bg: 'bg-orange-50 border-orange-200' },
    { label: 'Lead 🔴 Nóng chưa chốt', count: followUp.hot3d, emoji: '🔴', bg: 'bg-yellow-50 border-yellow-200' },
  ];

  return (
    <div className="space-y-3">
      <h2 className="font-semibold">🔥 Cần làm ngay</h2>
      {items.map((i) => (
        <Card key={i.label} className={`p-4 border ${i.bg}`}>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-lg font-bold">{i.emoji} {i.count}</span>
              <span className="ml-2 text-sm text-muted-foreground">{i.label}</span>
            </div>
            <Link to="/leads" className="text-sm text-primary hover:underline">Xem →</Link>
          </div>
        </Card>
      ))}
    </div>
  );
}
