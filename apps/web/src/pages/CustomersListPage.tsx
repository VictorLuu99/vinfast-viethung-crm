import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Users, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useCustomers, type CustomerSegment } from '@/hooks/useCustomers';

const SEGMENT_LABEL: Record<CustomerSegment, string> = {
  normal: 'Thường',
  vip: 'VIP',
};

const SEGMENT_VARIANT: Record<CustomerSegment, 'default' | 'secondary' | 'outline'> = {
  normal: 'secondary',
  vip: 'default',
};

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('vi-VN');
}

export function CustomersListPage() {
  const { user } = useAuth();
  const isSuper = user?.role === 'super_admin';
  const isAdmin = user?.role === 'admin';

  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('');
  const [hasPurchased, setHasPurchased] = useState('');
  const [branchId, setBranchId] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');

  const filter: Record<string, string | undefined> = {};
  if (debouncedQ) filter.q = debouncedQ;
  if (segment) filter.segment = segment;
  if (hasPurchased) filter.hasPurchased = hasPurchased;
  if (branchId && (isSuper || isAdmin)) filter.branchId = branchId;

  const { data, isLoading } = useCustomers(filter);
  const customers = data?.customers ?? [];

  function handleSearch() {
    setDebouncedQ(q);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') handleSearch();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight flex items-center gap-2">
          <Users className="h-5 w-5" /> Khách hàng
        </h1>
      </div>

      {/* Filter row */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex gap-1">
          <Input
            placeholder="Tìm theo tên, SĐT, email..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-52"
          />
          <Button variant="outline" size="icon" onClick={handleSearch}>
            <Search className="h-4 w-4" />
          </Button>
        </div>

        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={segment}
          onChange={(e) => setSegment(e.target.value)}
        >
          <option value="">Tất cả phân khúc</option>
          <option value="normal">Thường</option>
          <option value="vip">VIP</option>
        </select>

        <select
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          value={hasPurchased}
          onChange={(e) => setHasPurchased(e.target.value)}
        >
          <option value="">Tất cả</option>
          <option value="true">Đã mua xe</option>
          <option value="false">Chưa mua</option>
        </select>
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-3 animate-pulse">
              <div className="h-4 flex-1 rounded bg-muted" />
              <div className="h-4 w-24 rounded bg-muted" />
              <div className="h-5 w-14 rounded-full bg-muted" />
              <div className="h-4 w-20 rounded bg-muted" />
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-3 py-3 text-left font-medium">Tên KH</th>
              <th className="px-3 py-3 text-left font-medium">SĐT</th>
              <th className="px-3 py-3 text-left font-medium">Phân khúc</th>
              <th className="px-3 py-3 text-left font-medium">Khu vực</th>
              <th className="px-3 py-3 text-center font-medium">Lead</th>
              <th className="px-3 py-3 text-center font-medium">Đã mua</th>
              <th className="px-3 py-3 text-left font-medium">Lần cuối</th>
              <th className="px-3 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id} className="border-t hover:bg-muted/30 transition-colors duration-fast press cursor-pointer">
                <td className="px-3 py-3 font-medium">{c.fullName ?? '—'}</td>
                <td className="px-3 py-3 font-mono text-xs">{c.phone}</td>
                <td className="px-3 py-3">
                  <Badge variant={SEGMENT_VARIANT[c.segment]}>
                    {SEGMENT_LABEL[c.segment]}
                  </Badge>
                </td>
                <td className="px-3 py-3">{c.area ?? '—'}</td>
                <td className="px-3 py-3 text-center">{c.totalLeads}</td>
                <td className="px-3 py-3 text-center">
                  {c.hasPurchased ? (
                    <Badge variant="outline" className="text-emerald-700 border-emerald-300">
                      Có
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">
                  {formatDate(c.lastSeenAt)}
                </td>
                <td className="px-3 py-3 text-right">
                  <Link
                    to="/customers/$id"
                    params={{ id: c.id }}
                    className="inline-flex items-center rounded-md border border-input bg-background px-2 py-1 text-xs font-medium shadow-sm hover:bg-accent"
                  >
                    Xem chi tiết
                  </Link>
                </td>
              </tr>
            ))}
            {!isLoading && customers.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  Chưa có khách hàng nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
