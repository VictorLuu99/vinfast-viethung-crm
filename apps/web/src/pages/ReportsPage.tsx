import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import {
  useRevenueReport,
  useInventoryTurnover,
  useSalePerformance,
  useTradeInReport,
  type RevenueFilters,
  type InventoryFilters,
  type SalePerformanceFilters,
  type TradeInFilters,
} from '@/hooks/useReports';
import { api } from '@/lib/api';
import { downloadCSV } from '@/lib/csv';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/* ---------------------------------------------------------------
 * Helpers
 * --------------------------------------------------------------- */
const DAY_MS = 86400000;

function toDateInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fromDateInput(s: string): number {
  return new Date(s).getTime();
}

function formatVND(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(n) + ' ₫';
}

function formatDate(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('vi-VN');
}

function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Array<{ id: string; code: string; name: string }> }>('/branches'),
    staleTime: 5 * 60 * 1000,
  });
}

/* ---------------------------------------------------------------
 * Filter bar
 * --------------------------------------------------------------- */
interface FilterState {
  dateFrom: number;
  dateTo: number;
  branchId: string;
}

function FilterBar({
  state,
  onChange,
  showBranch,
}: {
  state: FilterState;
  onChange: (s: FilterState) => void;
  showBranch: boolean;
}) {
  const branchesQ = useBranches();
  const branches = branchesQ.data?.branches ?? [];

  const now = Date.now();

  function setPreset(days?: number, qtd?: boolean, ytd?: boolean) {
    const d = new Date();
    let from = now - 30 * DAY_MS;
    if (days) from = now - days * DAY_MS;
    if (qtd) {
      const q = Math.floor(d.getMonth() / 3);
      from = new Date(d.getFullYear(), q * 3, 1).getTime();
    }
    if (ytd) {
      from = new Date(d.getFullYear(), 0, 1).getTime();
    }
    onChange({ ...state, dateFrom: from, dateTo: now });
  }

  return (
    <div className="flex flex-wrap items-end gap-3 mb-4">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground">Từ ngày</label>
        <input
          type="date"
          className="border rounded px-2 py-1 text-sm h-9"
          value={toDateInput(state.dateFrom)}
          onChange={(e) => onChange({ ...state, dateFrom: fromDateInput(e.target.value) })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground">Đến ngày</label>
        <input
          type="date"
          className="border rounded px-2 py-1 text-sm h-9"
          value={toDateInput(state.dateTo)}
          onChange={(e) => onChange({ ...state, dateTo: fromDateInput(e.target.value) })}
        />
      </div>
      <div className="flex gap-1 flex-wrap">
        <Button variant="outline" size="sm" onClick={() => setPreset(7)}>7N</Button>
        <Button variant="outline" size="sm" onClick={() => setPreset(30)}>30N</Button>
        <Button variant="outline" size="sm" onClick={() => setPreset(undefined, true)}>QTD</Button>
        <Button variant="outline" size="sm" onClick={() => setPreset(undefined, false, true)}>YTD</Button>
      </div>
      {showBranch && (
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Chi nhánh</label>
          <select
            className="border rounded px-2 py-1 text-sm h-9 bg-background"
            value={state.branchId}
            onChange={(e) => onChange({ ...state, branchId: e.target.value })}
          >
            <option value="">Tất cả</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.code} - {b.name}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------
 * Tab: Doanh thu
 * --------------------------------------------------------------- */
function RevenueTab({ filters }: { filters: FilterState }) {
  const [groupBy, setGroupBy] = useState<'sale' | 'branch' | 'model' | 'day'>('sale');

  const revenueFilters: RevenueFilters = {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    branchId: filters.branchId || undefined,
    groupBy,
  };

  const { data, isLoading } = useRevenueReport(revenueFilters);

  function handleExport() {
    if (!data) return;
    downloadCSV(
      `doanh-tu-${groupBy}-${Date.now()}.csv`,
      ['Nhóm', 'Số đơn', 'Doanh thu (VND)'],
      data.rows.map((r) => [r.keyName, r.ordersCount, r.revenue]),
    );
  }

  const chartData = useMemo(
    () => (data?.rows ?? []).map((r) => ({ name: r.keyName, revenue: r.revenue, orders: r.ordersCount })),
    [data],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Nhóm theo</label>
          <select
            className="border rounded px-2 py-1 text-sm h-9 bg-background"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}
          >
            <option value="sale">Sale</option>
            <option value="branch">Chi nhánh</option>
            <option value="model">Dòng xe</option>
            <option value="day">Ngày</option>
          </select>
        </div>
        <Button variant="outline" size="sm" className="mt-4" onClick={handleExport} disabled={!data}>
          Xuất CSV
        </Button>
      </div>

      {isLoading ? (
        <div className="h-48 animate-pulse rounded bg-muted" />
      ) : chartData.length > 0 ? (
        <Card className="p-4">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData} margin={{ top: 10, right: 20, bottom: 60, left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-30} textAnchor="end" interval={0} />
              <YAxis tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} />
              <Tooltip formatter={(v) => (typeof v === 'number' ? formatVND(v) : String(v))} />
              <Bar dataKey="revenue" fill="#10b981" name="Doanh thu" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      ) : null}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-4 py-2 text-left">Nhóm</th>
                <th className="px-4 py-2 text-right">Số đơn</th>
                <th className="px-4 py-2 text-right">Doanh thu</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">Đang tải...</td></tr>
              ) : (data?.rows ?? []).length === 0 ? (
                <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">Không có dữ liệu</td></tr>
              ) : (
                (data?.rows ?? []).map((r) => (
                  <tr key={r.key} className="border-b hover:bg-muted/30">
                    <td className="px-4 py-2">{r.keyName}</td>
                    <td className="px-4 py-2 text-right">{r.ordersCount}</td>
                    <td className="px-4 py-2 text-right font-medium">{formatVND(r.revenue)}</td>
                  </tr>
                ))
              )}
            </tbody>
            {data && (
              <tfoot>
                <tr className="border-t bg-muted/50 font-semibold">
                  <td className="px-4 py-2">Tổng</td>
                  <td className="px-4 py-2 text-right">{data.totalOrders}</td>
                  <td className="px-4 py-2 text-right">{formatVND(data.totalRevenue)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------
 * Tab: Tồn kho
 * --------------------------------------------------------------- */
function InventoryTab({ filters }: { filters: FilterState }) {
  const [subTab, setSubTab] = useState<'current' | 'turnover'>('current');
  const [itemType, setItemType] = useState<string>('');

  const invFilters: InventoryFilters = {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    branchId: filters.branchId || undefined,
    itemType: itemType || undefined,
  };

  const { data, isLoading } = useInventoryTurnover(invFilters);

  function handleExportCurrent() {
    if (!data) return;
    downloadCSV(
      `ton-kho-hien-tai-${Date.now()}.csv`,
      ['Loại', 'Tên', 'Chi nhánh', 'Số lượng'],
      data.current.map((r) => [r.itemType, r.name, r.branchId, r.quantity]),
    );
  }

  function handleExportTurnover() {
    if (!data) return;
    downloadCSV(
      `ton-kho-ban-ra-${Date.now()}.csv`,
      ['Loại', 'Tên', 'Chi nhánh', 'Đã bán'],
      data.turnover.map((r) => [r.itemType, r.name, r.branchId, r.soldQty]),
    );
  }

  const top10Turnover = useMemo(
    () =>
      [...(data?.turnover ?? [])]
        .sort((a, b) => b.soldQty - a.soldQty)
        .slice(0, 10)
        .map((r) => ({ name: r.name, value: r.soldQty })),
    [data],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Loại hàng</label>
          <select
            className="border rounded px-2 py-1 text-sm h-9 bg-background"
            value={itemType}
            onChange={(e) => setItemType(e.target.value)}
          >
            <option value="">Tất cả</option>
            <option value="vehicle_variant">Xe</option>
            <option value="accessory">Phụ kiện</option>
          </select>
        </div>
        <div className="flex gap-1 mt-4">
          <Button
            variant={subTab === 'current' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setSubTab('current')}
          >
            Hiện tại
          </Button>
          <Button
            variant={subTab === 'turnover' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setSubTab('turnover')}
          >
            Bán ra
          </Button>
        </div>
      </div>

      {subTab === 'current' && (
        <>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleExportCurrent} disabled={!data}>
              Xuất CSV
            </Button>
          </div>
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-2 text-left">Tên hàng</th>
                    <th className="px-4 py-2 text-left">Chi nhánh</th>
                    <th className="px-4 py-2 text-right">Tồn kho</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">Đang tải...</td></tr>
                  ) : (data?.current ?? []).length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">Không có dữ liệu</td></tr>
                  ) : (
                    (data?.current ?? []).map((r, i) => (
                      <tr key={i} className="border-b hover:bg-muted/30">
                        <td className="px-4 py-2">{r.name}</td>
                        <td className="px-4 py-2 text-muted-foreground">{r.branchId}</td>
                        <td className="px-4 py-2 text-right font-medium">{r.quantity}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {subTab === 'turnover' && (
        <>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleExportTurnover} disabled={!data}>
              Xuất CSV
            </Button>
          </div>
          {!isLoading && top10Turnover.length > 0 && (
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-2">Top 10 sản phẩm bán chạy</p>
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={top10Turnover} margin={{ top: 10, right: 20, bottom: 60, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" interval={0} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#6366f1" name="Đã bán" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-2 text-left">Tên hàng</th>
                    <th className="px-4 py-2 text-left">Chi nhánh</th>
                    <th className="px-4 py-2 text-right">Đã bán</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">Đang tải...</td></tr>
                  ) : (data?.turnover ?? []).length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">Không có dữ liệu</td></tr>
                  ) : (
                    (data?.turnover ?? []).map((r, i) => (
                      <tr key={i} className="border-b hover:bg-muted/30">
                        <td className="px-4 py-2">{r.name}</td>
                        <td className="px-4 py-2 text-muted-foreground">{r.branchId}</td>
                        <td className="px-4 py-2 text-right font-medium">{r.soldQty}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------
 * Tab: Hiệu suất sale
 * --------------------------------------------------------------- */
type SortField = 'leadsAssigned' | 'quotesCreated' | 'ordersCreated' | 'ordersDelivered' | 'revenue' | 'conversionL2Q' | 'conversionQ2O';

function SalePerformanceTab({ filters }: { filters: FilterState }) {
  const [sortField, setSortField] = useState<SortField>('revenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const perfFilters: SalePerformanceFilters = {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    branchId: filters.branchId || undefined,
  };

  const { data, isLoading } = useSalePerformance(perfFilters);

  const sorted = useMemo(() => {
    const rows = [...(data?.rows ?? [])];
    rows.sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      return sortDir === 'asc' ? av - bv : bv - av;
    });
    return rows;
  }, [data, sortField, sortDir]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  }

  function SortHeader({ field, label }: { field: SortField; label: string }) {
    const active = sortField === field;
    return (
      <th
        className="px-3 py-2 text-right cursor-pointer select-none whitespace-nowrap hover:bg-muted/70"
        onClick={() => toggleSort(field)}
      >
        {label} {active ? (sortDir === 'asc' ? '↑' : '↓') : ''}
      </th>
    );
  }

  function handleExport() {
    if (!data) return;
    downloadCSV(
      `hieu-suat-sale-${Date.now()}.csv`,
      ['Tên', 'Chi nhánh', 'Leads', 'Báo giá', 'Đơn tạo', 'Đã giao', '% L→Q', '% Q→O', 'Doanh thu'],
      sorted.map((r) => [
        r.displayName, r.branchId ?? '', r.leadsAssigned, r.quotesCreated,
        r.ordersCreated, r.ordersDelivered, r.conversionL2Q, r.conversionQ2O, r.revenue,
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={handleExport} disabled={!data}>
          Xuất CSV
        </Button>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-3 py-2 text-left">Tên sale</th>
                <th className="px-3 py-2 text-left">CN</th>
                <SortHeader field="leadsAssigned" label="Leads" />
                <SortHeader field="quotesCreated" label="BG" />
                <SortHeader field="ordersCreated" label="Đơn" />
                <SortHeader field="ordersDelivered" label="Giao" />
                <SortHeader field="conversionL2Q" label="% L→Q" />
                <SortHeader field="conversionQ2O" label="% Q→O" />
                <SortHeader field="revenue" label="Doanh thu" />
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">Đang tải...</td></tr>
              ) : sorted.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">Không có dữ liệu</td></tr>
              ) : (
                sorted.map((r) => (
                  <tr key={r.saleId} className="border-b hover:bg-muted/30">
                    <td className="px-3 py-2 font-medium">{r.displayName}</td>
                    <td className="px-3 py-2 text-muted-foreground text-xs">{r.branchId ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{r.leadsAssigned}</td>
                    <td className="px-3 py-2 text-right">{r.quotesCreated}</td>
                    <td className="px-3 py-2 text-right">{r.ordersCreated}</td>
                    <td className="px-3 py-2 text-right">{r.ordersDelivered}</td>
                    <td className="px-3 py-2 text-right">{r.conversionL2Q}%</td>
                    <td className="px-3 py-2 text-right">{r.conversionQ2O}%</td>
                    <td className="px-3 py-2 text-right font-medium">{formatVND(r.revenue)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------
 * Tab: Trade-in
 * --------------------------------------------------------------- */
function TradeInTab({ filters }: { filters: FilterState }) {
  const tiFilters: TradeInFilters = {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    branchId: filters.branchId || undefined,
  };

  const { data, isLoading } = useTradeInReport(tiFilters);

  function handleExport() {
    if (!data) return;
    downloadCSV(
      `trade-in-${Date.now()}.csv`,
      ['Mã đơn', 'Khách hàng', 'Điện thoại', 'Dòng xe', 'Trade-in (VND)', 'Giá trị đơn', 'Sale', 'Chi nhánh', 'Ngày giao'],
      data.rows.map((r) => [
        r.code, r.customerName ?? '', r.customerPhone,
        r.modelName, r.tradeInValue, r.finalPrice,
        r.saleName, r.branchName, r.deliveredAt ? formatDate(r.deliveredAt) : '',
      ]),
    );
  }

  return (
    <div className="space-y-4">
      {data && (
        <div className="flex flex-wrap gap-4 text-sm">
          <span className="text-muted-foreground">
            Tổng đơn trade-in: <strong>{data.totalCount}</strong>
          </span>
          <span className="text-muted-foreground">
            Tổng giá trị trade-in: <strong>{formatVND(data.totalTradeIn)}</strong>
          </span>
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={handleExport} disabled={!data}>
          Xuất CSV
        </Button>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-3 py-2 text-left">Mã đơn</th>
                <th className="px-3 py-2 text-left">Khách hàng</th>
                <th className="px-3 py-2 text-left">Dòng xe</th>
                <th className="px-3 py-2 text-right">Trade-in</th>
                <th className="px-3 py-2 text-right">Giá trị đơn</th>
                <th className="px-3 py-2 text-left">Sale</th>
                <th className="px-3 py-2 text-left">Chi nhánh</th>
                <th className="px-3 py-2 text-left">Ngày giao</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">Đang tải...</td></tr>
              ) : (data?.rows ?? []).length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">Không có dữ liệu</td></tr>
              ) : (
                (data?.rows ?? []).map((r) => (
                  <tr key={r.orderId} className="border-b hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-xs">{r.code}</td>
                    <td className="px-3 py-2">
                      <div>{r.customerName ?? '—'}</div>
                      <div className="text-xs text-muted-foreground">{r.customerPhone}</div>
                    </td>
                    <td className="px-3 py-2">{r.modelName}</td>
                    <td className="px-3 py-2 text-right text-amber-600 font-medium">{formatVND(r.tradeInValue)}</td>
                    <td className="px-3 py-2 text-right">{formatVND(r.finalPrice)}</td>
                    <td className="px-3 py-2 text-xs">{r.saleName}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{r.branchName}</td>
                    <td className="px-3 py-2 text-xs">{formatDate(r.deliveredAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------
 * Main Page
 * --------------------------------------------------------------- */
type TabId = 'revenue' | 'inventory' | 'sale-performance' | 'trade-in';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'revenue', label: 'Doanh thu' },
  { id: 'inventory', label: 'Tồn kho' },
  { id: 'sale-performance', label: 'Hiệu suất sale' },
  { id: 'trade-in', label: 'Trade-in' },
];

export function ReportsPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>('revenue');
  const now = Date.now();
  const [filters, setFilters] = useState<FilterState>({
    dateFrom: now - 30 * DAY_MS,
    dateTo: now,
    branchId: '',
  });

  const showBranch = user?.role === 'super_admin' || user?.role === 'marketing';
  const showInventory = user?.role !== 'sale';

  const visibleTabs = TABS.filter((t) => {
    if (t.id === 'inventory' && !showInventory) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Báo cáo chi tiết</h1>
      </div>

      <FilterBar state={filters} onChange={setFilters} showBranch={showBranch} />

      {/* Tab strip */}
      <div className="flex gap-1 border-b overflow-x-auto pb-0">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={[
              'px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors',
              activeTab === t.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="pt-2">
        {activeTab === 'revenue' && <RevenueTab filters={filters} />}
        {activeTab === 'inventory' && showInventory && <InventoryTab filters={filters} />}
        {activeTab === 'sale-performance' && <SalePerformanceTab filters={filters} />}
        {activeTab === 'trade-in' && <TradeInTab filters={filters} />}
      </div>
    </div>
  );
}
