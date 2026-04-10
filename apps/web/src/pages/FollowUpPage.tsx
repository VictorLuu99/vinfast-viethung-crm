import { useState } from 'react';
import { useFollowUpNeeded } from '@/hooks/useReports';
import { useLeadsList } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Tab = 'uncontacted' | 'stale24h' | 'hot3d' | 'considering7d' | 'new14d';

const TABS: Array<{ key: Tab; label: string; shortLabel: string; status?: string; sort?: string }> = [
  { key: 'uncontacted', label: 'Chưa tiếp nhận', shortLabel: 'Chưa TN', status: 'uncontacted' },
  { key: 'stale24h', label: 'Quá 24h', shortLabel: '24h', sort: 'stale' },
  { key: 'hot3d', label: 'Nóng 3d+', shortLabel: '3d+' },
  { key: 'considering7d', label: 'Cân nhắc 7d+', shortLabel: '7d+', status: 'considering', sort: 'stale' },
  { key: 'new14d', label: 'Nhận TT 14d+', shortLabel: '14d+', status: 'new', sort: 'stale' },
];

export function FollowUpPage() {
  const [tab, setTab] = useState<Tab>('uncontacted');
  const [openId, setOpenId] = useState<string | null>(null);
  const counts = useFollowUpNeeded();

  const currentTab = TABS.find((t) => t.key === tab)!;
  const filters: Record<string, string | number | undefined> = {
    page: 1,
    pageSize: 50,
    sort: currentTab.sort ?? 'stale',
    ...(currentTab.status ? { status: currentTab.status } : {}),
    ...(tab === 'hot3d' ? { priority: 'hot' } : {}),
  };
  const leads = useLeadsList(filters);

  const countMap: Record<Tab, number> = {
    uncontacted: counts.data?.uncontacted ?? 0,
    stale24h: counts.data?.stale24h ?? 0,
    hot3d: counts.data?.hot3d ?? 0,
    considering7d: counts.data?.considering7d ?? 0,
    new14d: counts.data?.new14d ?? 0,
  };

  return (
    <div className="space-y-4">
      <h1 className="text-lg md:text-xl font-semibold">Cần chăm sóc</h1>
      <div className="flex overflow-x-auto gap-2 pb-1 -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap scrollbar-thin">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'shrink-0 rounded-full px-3 md:px-4 py-1.5 text-sm border transition-all duration-150',
              tab === t.key
                ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                : 'bg-card hover:bg-accent border-border',
            )}
          >
            <span className="hidden sm:inline">{t.label}</span>
            <span className="sm:hidden">{t.shortLabel}</span>
            <Badge variant="secondary" className="ml-1.5 text-[10px] px-1.5">
              {countMap[t.key]}
            </Badge>
          </button>
        ))}
      </div>
      {leads.isLoading && <p className="text-muted-foreground">Đang tải...</p>}
      {leads.data && <LeadList items={leads.data.leads} onOpen={setOpenId} />}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
