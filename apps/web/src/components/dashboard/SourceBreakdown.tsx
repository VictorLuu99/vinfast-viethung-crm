import { Card } from '@/components/ui/card';

const SOURCE_NAMES: Record<string, string> = {
  fb_ads: 'FB Ads',
  comment_fb: 'Comment FB',
  inbox_fb: 'Inbox FB',
  zalo: 'Zalo OA',
  call_in: 'Gọi đến',
  website: 'Website',
  referral: 'Giới thiệu',
  tiktok: 'TikTok',
  event: 'Sự kiện',
  old_customer: 'Khách cũ',
  carry_over: 'Chuyển thẳng',
};

interface Props {
  data: Array<{ sourceId: string | null; count: number }>;
}

export function SourceBreakdown({ data }: Props) {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <Card className="p-4">
      <h3 className="mb-3 font-semibold text-sm md:text-base">Nguồn lead</h3>
      <div className="space-y-2">
        {data
          .sort((a, b) => b.count - a.count)
          .map((d) => (
            <div key={d.sourceId ?? 'null'} className="flex items-center gap-2 text-sm">
              <span className="w-20 md:w-28 truncate text-xs md:text-sm">
                {SOURCE_NAMES[d.sourceId ?? ''] ?? d.sourceId ?? '—'}
              </span>
              <div className="flex-1 rounded-full bg-muted h-2.5 md:h-3 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary/60 transition-all duration-500"
                  style={{ width: `${(d.count / total) * 100}%` }}
                />
              </div>
              <span className="w-12 md:w-16 text-right text-muted-foreground text-xs">
                {d.count} ({((d.count / total) * 100).toFixed(0)}%)
              </span>
            </div>
          ))}
      </div>
    </Card>
  );
}
