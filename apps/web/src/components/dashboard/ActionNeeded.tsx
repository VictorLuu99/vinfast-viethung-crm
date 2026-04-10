import { Card } from '@/components/ui/card';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, Clock, Flame, ChevronRight } from 'lucide-react';

interface Props {
  followUp: { uncontacted: number; stale24h: number; hot3d: number };
}

export function ActionNeeded({ followUp }: Props) {
  const items = [
    {
      label: 'Chưa tiếp nhận',
      count: followUp.uncontacted,
      icon: AlertTriangle,
      bg: 'bg-red-50 border-red-200',
      iconColor: 'text-red-500',
    },
    {
      label: 'Quá 24h không update',
      count: followUp.stale24h,
      icon: Clock,
      bg: 'bg-orange-50 border-orange-200',
      iconColor: 'text-orange-500',
    },
    {
      label: 'Lead Nóng chưa chốt',
      count: followUp.hot3d,
      icon: Flame,
      bg: 'bg-yellow-50 border-yellow-200',
      iconColor: 'text-red-500',
    },
  ];

  return (
    <div className="space-y-3">
      <h2 className="font-semibold text-sm md:text-base flex items-center gap-2">
        <Flame className="h-4 w-4 text-orange-500" />
        Cần làm ngay
      </h2>
      <div className="grid gap-2 sm:grid-cols-3">
        {items.map((i) => {
          const Icon = i.icon;
          return (
            <Link key={i.label} to="/leads">
              <Card className={`p-3 md:p-4 border ${i.bg} transition-shadow hover:shadow-md`}>
                <div className="flex items-center gap-3">
                  <Icon className={`h-5 w-5 shrink-0 ${i.iconColor}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xl md:text-2xl font-bold">{i.count}</div>
                    <div className="text-xs md:text-sm text-muted-foreground truncate">{i.label}</div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
