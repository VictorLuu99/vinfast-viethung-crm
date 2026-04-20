import { useEffect, useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useSalesWithLoad } from '@/hooks/useSales';

interface ParsedRow {
  phone: string;
  fullName: string | null;
  area: string | null;
  sourceId: string | null;
  priority: string | null;
  adminNote: string | null;
  saleNote: string | null;
  assignToSaleId: string | null;
  _error?: string;
}

interface ImportResult {
  total: number;
  created: number;
  skipped: number;
  errors: Array<{ row: number; phone: string; error: string }>;
}

// Map common Vietnamese column names to our fields
function mapColumnName(col: string): string | null {
  const normalized = col.trim().toLowerCase().replace(/\s+/g, ' ');
  const mapping: Record<string, string> = {
    'sdt': 'phone', 'số điện thoại': 'phone', 'sđt': 'phone', 'phone': 'phone', 'điện thoại': 'phone',
    'họ tên': 'fullName', 'tên': 'fullName', 'ho ten': 'fullName', 'name': 'fullName', 'full name': 'fullName',
    'khu vực': 'area', 'khu vuc': 'area', 'area': 'area', 'địa chỉ': 'area',
    'nguồn': 'sourceId', 'nguon': 'sourceId', 'source': 'sourceId',
    'ưu tiên': 'priority', 'uu tien': 'priority', 'priority': 'priority',
    'ghi chú': 'adminNote', 'ghi chu': 'adminNote', 'note': 'adminNote', 'ghi chú admin': 'adminNote',
    'ghi chú sale': 'saleNote', 'sale note': 'saleNote',
  };
  return mapping[normalized] ?? null;
}

function parseFile(data: ArrayBuffer): ParsedRow[] {
  const wb = XLSX.read(data, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]!];
  if (!ws) return [];

  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  if (raw.length === 0) return [];

  // Map columns
  const firstRow = raw[0]!;
  const columnMap: Record<string, string> = {};
  for (const key of Object.keys(firstRow)) {
    const mapped = mapColumnName(key);
    if (mapped) columnMap[key] = mapped;
  }

  return raw.map((row) => {
    const mapped: ParsedRow = {
      phone: '',
      fullName: null,
      area: null,
      sourceId: null,
      priority: null,
      adminNote: null,
      saleNote: null,
      assignToSaleId: null,
    };
    for (const [original, field] of Object.entries(columnMap)) {
      const val = row[original];
      if (val !== undefined && val !== null && val !== '') {
        (mapped as unknown as Record<string, unknown>)[field] = String(val).trim();
      }
    }
    // Validate phone
    if (!mapped.phone) {
      mapped._error = 'Thiếu SĐT';
    }
    return mapped;
  });
}

export function ImportLeadsDialog() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const sales = useSalesWithLoad();
  const [rowSaleIds, setRowSaleIds] = useState<Record<number, string>>({});
  const [bulkSaleId, setBulkSaleId] = useState<string>('');
  const isSale = user?.role === 'sale';

  const visibleSales = (sales.data?.sales ?? [])
    .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
    .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
  const defaultSaleId = visibleSales[0]?.id;

  // Auto-fill rowSaleIds when rows or sales change.
  // Depend on stable primitive (defaultSaleId) instead of visibleSales array
  // to avoid effect over-firing.
  useEffect(() => {
    if (isSale || rows.length === 0 || !defaultSaleId) return;
    setRowSaleIds((prev) => {
      const next = { ...prev };
      rows.forEach((_, i) => {
        if (!next[i]) next[i] = defaultSaleId;
      });
      return next;
    });
  }, [rows, defaultSaleId, isSale]);

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    setError(null);
    setRowSaleIds({});
    setBulkSaleId('');

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = ev.target?.result;
        if (data instanceof ArrayBuffer) {
          const parsed = parseFile(data);
          if (parsed.length === 0) {
            setError('File trống hoặc không đọc được.');
            return;
          }
          setRows(parsed);
        }
      } catch (err) {
        setError('Lỗi đọc file: ' + (err as Error).message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function doImport() {
    setError(null);

    const missingSale = !isSale && rows.some((r, i) => !r._error && !rowSaleIds[i]);
    if (missingSale) {
      setError('Có dòng chưa chọn Sale phụ trách. Vui lòng chọn cho từng dòng.');
      return;
    }

    setImporting(true);
    try {
      const payload = rows
        .filter((r, i) => !r._error && (isSale || !!rowSaleIds[i]))
        .map((r, i) => ({
          phone: r.phone,
          fullName: r.fullName,
          area: r.area,
          sourceId: r.sourceId,
          priority: r.priority,
          adminNote: r.adminNote,
          saleNote: r.saleNote,
          assignToSaleId: isSale ? null : rowSaleIds[i] ?? null,
        }));

      if (payload.length === 0) {
        setError('Không có dòng hợp lệ để import.');
        return;
      }

      const res = await api.post<ImportResult>('/leads/bulk-import', { rows: payload });
      setResult(res);
      qc.invalidateQueries({ queryKey: ['leads'] });
    } catch (err) {
      setError('Import failed: ' + (err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  function reset() {
    setRows([]);
    setResult(null);
    setError(null);
    setRowSaleIds({});
    setBulkSaleId('');
    if (fileRef.current) fileRef.current.value = '';
  }

  const validCount = rows.filter((r) => !r._error).length;
  const errorCount = rows.filter((r) => r._error).length;
  const missingSale = !isSale && rows.some((r, i) => !r._error && !rowSaleIds[i]);

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline">Import Excel</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Lead từ Excel/CSV</DialogTitle>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground mb-2">
                Upload file Excel (.xlsx) hoặc CSV. Cột cần có: <strong>SDT</strong> (bắt buộc), Họ tên, Khu vực, Nguồn, Ưu tiên, Ghi chú.
                Các cột thiếu sẽ để trống cho nhập sau.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={onFileChange}
                className="text-sm"
              />
            </div>

            {!isSale && rows.length > 0 && (
              <div>
                <label className="text-sm font-medium">Gán Sale mặc định cho tất cả (tùy chọn):</label>
                <select
                  data-testid="bulk-sale-select"
                  className="w-full rounded-md border px-3 py-2 text-sm mt-1"
                  value={bulkSaleId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setBulkSaleId(id);
                    if (id) {
                      setRowSaleIds(Object.fromEntries(rows.map((_, i) => [i, id])));
                    }
                  }}
                >
                  <option value="">— Chọn để fill xuống tất cả —</option>
                  {visibleSales.map((s) => (
                    <option key={s.id} value={s.id}>{s.displayName} (đang chăm {s.activeLeadCount})</option>
                  ))}
                </select>
                {visibleSales.length === 0 && (
                  <p className="mt-1 text-xs text-destructive">
                    Không có Sale active phù hợp để gán. Liên hệ Admin/Super Admin.
                  </p>
                )}
              </div>
            )}

            {rows.length > 0 && (
              <>
                <div className="flex gap-2 text-sm">
                  <Badge variant="default">{validCount} hợp lệ</Badge>
                  {errorCount > 0 && <Badge variant="destructive">{errorCount} lỗi</Badge>}
                  <span className="text-muted-foreground">Tổng: {rows.length} dòng</span>
                </div>

                <div className="overflow-x-auto rounded-md border max-h-60">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-left sticky top-0">
                      <tr>
                        <th className="px-2 py-1">#</th>
                        <th className="px-2 py-1">SDT</th>
                        <th className="px-2 py-1">Họ tên</th>
                        <th className="px-2 py-1">Khu vực</th>
                        <th className="px-2 py-1">Ưu tiên</th>
                        <th className="px-2 py-1">Sale</th>
                        <th className="px-2 py-1">Lỗi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, 100).map((r, i) => (
                        <tr key={i} className={r._error ? 'bg-red-50' : 'border-t'}>
                          <td className="px-2 py-1">{i + 1}</td>
                          <td className="px-2 py-1 font-mono">{r.phone}</td>
                          <td className="px-2 py-1">{r.fullName ?? '—'}</td>
                          <td className="px-2 py-1">{r.area ?? '—'}</td>
                          <td className="px-2 py-1">{r.priority ?? 'warm'}</td>
                          <td className="px-2 py-1">
                            {!isSale && visibleSales.length > 0 ? (
                              <select
                                data-testid={`row-sale-select-${i}`}
                                className="rounded border px-1 py-0.5 text-xs"
                                value={rowSaleIds[i] ?? ''}
                                onChange={(e) =>
                                  setRowSaleIds({ ...rowSaleIds, [i]: e.target.value })
                                }
                              >
                                <option value="">—</option>
                                {visibleSales.map((s) => (
                                  <option key={s.id} value={s.id}>{s.displayName}</option>
                                ))}
                              </select>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-2 py-1 text-red-600">
                            {r._error ?? (!isSale && !rowSaleIds[i] ? 'Thiếu Sale' : '')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rows.length > 100 && (
                    <p className="p-2 text-xs text-muted-foreground">...và {rows.length - 100} dòng nữa</p>
                  )}
                </div>

                <Button
                  onClick={doImport}
                  disabled={
                    importing ||
                    validCount === 0 ||
                    (!isSale && visibleSales.length === 0) ||
                    missingSale
                  }
                  className="w-full"
                >
                  {importing ? 'Đang import...' : `Import ${validCount} lead`}
                </Button>
              </>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border border-green-300 bg-green-50 p-4 text-sm">
              <p className="font-semibold text-green-800">Import hoàn tất!</p>
              <ul className="mt-2 space-y-1">
                <li>Đã tạo: <strong>{result.created}</strong> lead</li>
                <li>Bỏ qua: <strong>{result.skipped}</strong></li>
                <li>Tổng: {result.total}</li>
              </ul>
            </div>

            {result.errors.length > 0 && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3">
                <p className="text-sm font-medium text-red-800 mb-2">Lỗi ({result.errors.length}):</p>
                <div className="max-h-40 overflow-y-auto text-xs space-y-1">
                  {result.errors.map((e, i) => (
                    <div key={i} className="text-red-700">
                      Dòng {e.row}: {e.phone} — {e.error}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Button onClick={() => { reset(); setOpen(false); }} className="flex-1">Đóng</Button>
              <Button variant="outline" onClick={reset} className="flex-1">Import thêm</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
