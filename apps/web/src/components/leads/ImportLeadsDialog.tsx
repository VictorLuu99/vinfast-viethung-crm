import { useEffect, useMemo, useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api, ApiError } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useSalesWithLoad } from '@/hooks/useSales';
import { useLeadSources } from '@/hooks/useLeadSources';
import { useVehicleModels } from '@/hooks/useVehicleModels';
import { STATUS_LABELS } from './status';
import { cleanPhoneInput, phoneError } from '@crm/shared/utils/phone';
import {
  parseStatus,
  parseReceivedAt,
  detectSwappedSerialDates,
  parseSource,
  parsePriority,
  matchVehicles,
  matchSale,
} from '@/lib/leadImport';

/** Raw cell values read from the sheet (mostly untouched strings; receivedAt kept as-is). */
interface ParsedRow {
  /** Sheet the row came from — multi-sheet files (one sheet per month) import in one pass. */
  sheet: string;
  phone: string;
  fullName: string | null;
  area: string | null;
  rawSource: string | null;
  rawPriority: string | null;
  rawStatus: string | null;
  rawReceivedAt: unknown;
  rawVehicle: string | null;
  coordinatorName: string | null;
  saleNameHint: string | null;
  adminNote: string | null;
  saleNote: string | null;
  _error?: string;
}

/** Row after deriving structured values against the catalog/source/sale lists. */
interface DerivedRow {
  sourceId: string | undefined;
  priority: 'hot' | 'warm' | 'cold' | undefined;
  status: string | undefined;
  receivedAt: number | undefined;
  vehicleModelIds: string[];
  vehicleNote: string | null;
  matchedSaleId: string | undefined;
}

interface ImportResult {
  total: number;
  created: number;
  skipped: number;
  errors: Array<{ row: number; phone: string; error: string }>;
}

/** POST one import batch; retry once on network-level failures or 5xx (transient). */
async function postImportBatch(rows: unknown[]): Promise<ImportResult> {
  try {
    return await api.post<ImportResult>('/leads/bulk-import', { rows });
  } catch (err) {
    // A 4xx ApiError means the server answered and rejected — retrying won't change it.
    if (err instanceof ApiError && err.status < 500) throw err;
    await new Promise((r) => setTimeout(r, 1500));
    return api.post<ImportResult>('/leads/bulk-import', { rows });
  }
}

// Map common Vietnamese column names to our raw fields.
function mapColumnName(col: string): keyof ParsedRow | null {
  const normalized = col.trim().toLowerCase().replace(/\s+/g, ' ');
  const mapping: Record<string, keyof ParsedRow> = {
    sdt: 'phone', 'số điện thoại': 'phone', sđt: 'phone', phone: 'phone', 'điện thoại': 'phone',
    'họ tên': 'fullName', tên: 'fullName', 'ho ten': 'fullName', name: 'fullName', 'full name': 'fullName',
    'khu vực': 'area', 'khu vuc': 'area', area: 'area', 'địa chỉ': 'area',
    nguồn: 'rawSource', nguon: 'rawSource', source: 'rawSource',
    'xe quan tâm': 'rawVehicle', 'xe quan tam': 'rawVehicle', xe: 'rawVehicle', vehicle: 'rawVehicle',
    'ưu tiên': 'rawPriority', 'uu tien': 'rawPriority', priority: 'rawPriority',
    'trạng thái': 'rawStatus', 'trang thai': 'rawStatus', status: 'rawStatus',
    'ngày nhận': 'rawReceivedAt', 'ngay nhan': 'rawReceivedAt', 'ngày': 'rawReceivedAt', date: 'rawReceivedAt',
    'phân công': 'coordinatorName', 'phan cong': 'coordinatorName',
    'sale phụ trách': 'saleNameHint', 'sale phu trach': 'saleNameHint', sale: 'saleNameHint',
    'nhân viên': 'saleNameHint', 'nhan vien': 'saleNameHint',
    'ghi chú': 'adminNote', 'ghi chu': 'adminNote', note: 'adminNote', 'ghi chú admin': 'adminNote',
    'ghi chú sale': 'saleNote', 'sale note': 'saleNote', 'ghi chu sale': 'saleNote',
  };
  return mapping[normalized] ?? null;
}

function emptyRow(sheet: string): ParsedRow {
  return {
    sheet,
    phone: '',
    fullName: null,
    area: null,
    rawSource: null,
    rawPriority: null,
    rawStatus: null,
    rawReceivedAt: null,
    rawVehicle: null,
    coordinatorName: null,
    saleNameHint: null,
    adminNote: null,
    saleNote: null,
  };
}

interface ParsedFile {
  rows: ParsedRow[];
  /** Sheets that produced rows, in workbook order. */
  sheetCounts: Array<{ name: string; count: number }>;
  /** Sheets with no recognizable header (title/summary sheets) — surfaced so nothing is silently lost. */
  skippedSheets: string[];
}

/** Parse one worksheet; returns null when no header row is found (banner/summary sheet). */
function parseSheet(ws: XLSX.WorkSheet, sheetName: string): ParsedRow[] | null {
  // Read as array-of-arrays (raw) so we can skip banner/title rows and keep Excel date serials.
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });
  if (aoa.length === 0) return null;

  // Detect the header row: the first row (within the first few) that maps ≥2 known columns.
  // This skips the spreadsheet's merged title banner ("DỮ LIỆU KHÁCH HÀNG THÁNG …").
  let headerIdx = -1;
  let colMap: Record<number, keyof ParsedRow> = {};
  for (let i = 0; i < Math.min(aoa.length, 10); i++) {
    const row = Array.isArray(aoa[i]) ? (aoa[i] as unknown[]) : [];
    const m: Record<number, keyof ParsedRow> = {};
    row.forEach((cell, idx) => {
      if (cell === null || cell === undefined || cell === '') return;
      const mapped = mapColumnName(String(cell));
      if (mapped) m[idx] = mapped;
    });
    if (Object.keys(m).length >= 2) {
      headerIdx = i;
      colMap = m;
      break;
    }
  }
  if (headerIdx === -1) return null;

  const out: ParsedRow[] = [];
  for (let i = headerIdx + 1; i < aoa.length; i++) {
    const row = Array.isArray(aoa[i]) ? (aoa[i] as unknown[]) : [];
    const mapped = emptyRow(sheetName);
    for (const [idxStr, field] of Object.entries(colMap)) {
      const val = row[Number(idxStr)];
      if (val === undefined || val === null || val === '') continue;
      if (field === 'rawReceivedAt') {
        // Keep the original cell value (Excel serial number or string) for date parsing.
        mapped.rawReceivedAt = val;
      } else if (field === 'phone') {
        // Auto-fix common sheet issues: +84/84 → 0, bare 9-digit → prepend the lost 0.
        mapped.phone = cleanPhoneInput(String(val).trim());
      } else {
        (mapped as unknown as Record<string, unknown>)[field] = String(val).trim();
      }
    }
    // Ignore fully-blank padding rows; flag rows whose phone is missing/invalid.
    const hasAnyData =
      mapped.phone || mapped.fullName || mapped.rawSource || mapped.rawVehicle || mapped.rawStatus;
    if (!hasAnyData) continue;
    mapped._error = phoneError(mapped.phone) ?? undefined;
    out.push(mapped);
  }
  return out;
}

/** Parse every sheet in the workbook — monthly files keep one sheet per month. */
function parseFile(data: ArrayBuffer): ParsedFile {
  const wb = XLSX.read(data, { type: 'array' });
  const rows: ParsedRow[] = [];
  const sheetCounts: Array<{ name: string; count: number }> = [];
  const skippedSheets: string[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const parsed = ws ? parseSheet(ws, name) : null;
    if (parsed === null) {
      skippedSheets.push(name);
      continue;
    }
    sheetCounts.push({ name, count: parsed.length });
    rows.push(...parsed);
  }
  return { rows, sheetCounts, skippedSheets };
}

export function ImportLeadsDialog() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [sheetInfo, setSheetInfo] = useState<Pick<
    ParsedFile,
    'sheetCounts' | 'skippedSheets'
  > | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; of: number; label: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const sales = useSalesWithLoad();
  const sources = useLeadSources();
  const vehicleModels = useVehicleModels();
  const [rowSaleIds, setRowSaleIds] = useState<Record<number, string>>({});
  const [bulkSaleId, setBulkSaleId] = useState<string>('');
  const isSale = user?.role === 'sale';

  const visibleSales = (sales.data?.sales ?? [])
    .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
    .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
  const defaultSaleId = visibleSales[0]?.id;

  const activeModels = useMemo(
    () => (vehicleModels.data ?? []).filter((m) => m.active),
    [vehicleModels.data],
  );
  const sourceList = useMemo(
    () => (sources.data ?? []).map((s) => ({ id: s.id, name: s.name })),
    [sources.data],
  );
  // Stable pool for sale-name matching: all sales the actor may assign to (branch-scoped for admin).
  const matchSalePool = useMemo(
    () =>
      (sales.data?.sales ?? [])
        .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
        .map((s) => ({ id: s.id, displayName: s.displayName, branchId: s.branchId })),
    // Key on the inner array, not sales.data — react-query keeps the array stable, but a fresh
    // wrapper object each render would otherwise churn `derived` and loop the auto-fill effect.
    [sales.data?.sales, user?.role, user?.branchId],
  );

  // Derive structured values per row whenever rows or reference data change.
  const derived = useMemo<DerivedRow[]>(() => {
    // Column-level signature: serial date cells mixed with d/m text (day > 12) means
    // Excel mis-parsed the d ≤ 12 dates in US m/d order — swap them back. Detected per
    // sheet: monthly sheets in one workbook can each have different date formatting.
    const rawsBySheet = new Map<string, unknown[]>();
    for (const r of rows) {
      const list = rawsBySheet.get(r.sheet);
      if (list) list.push(r.rawReceivedAt);
      else rawsBySheet.set(r.sheet, [r.rawReceivedAt]);
    }
    const swapBySheet = new Map(
      [...rawsBySheet].map(([sheet, raws]) => [sheet, detectSwappedSerialDates(raws)]),
    );
    return rows.map((r) => {
      const vehicle = matchVehicles(r.rawVehicle, activeModels);
      return {
        sourceId: parseSource(r.rawSource, sourceList),
        priority: parsePriority(r.rawPriority),
        status: parseStatus(r.rawStatus),
        receivedAt: parseReceivedAt(r.rawReceivedAt, swapBySheet.get(r.sheet) ?? false),
        vehicleModelIds: vehicle.vehicleModelIds,
        vehicleNote: vehicle.vehicleNote,
        matchedSaleId: matchSale(r.saleNameHint, matchSalePool),
      };
    });
  }, [rows, activeModels, sourceList, matchSalePool]);

  // Per-row blocking error: invalid phone, or a received date in the future (flipped
  // day/month in the sheet). Backend skips future dates too — flag them before import.
  const rowErrors = useMemo<(string | undefined)[]>(() => {
    const now = Date.now();
    return rows.map((r, i) => {
      if (r._error) return r._error;
      const ra = derived[i]?.receivedAt;
      if (ra && ra > now) return 'Ngày nhận ở tương lai — kiểm tra lại định dạng ngày';
      return undefined;
    });
  }, [rows, derived]);

  // Auto-fill rowSaleIds: prefer the sale matched from the sheet, else the least-loaded default.
  useEffect(() => {
    if (isSale || rows.length === 0 || !defaultSaleId) return;
    setRowSaleIds((prev) => {
      const next = { ...prev };
      rows.forEach((_, i) => {
        if (!next[i]) next[i] = derived[i]?.matchedSaleId ?? defaultSaleId;
      });
      return next;
    });
  }, [rows, defaultSaleId, isSale, derived]);

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    setError(null);
    setRowSaleIds({});
    setBulkSaleId('');
    setSheetInfo(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = ev.target?.result;
        if (data instanceof ArrayBuffer) {
          const parsed = parseFile(data);
          if (parsed.rows.length === 0) {
            setError('File trống hoặc không đọc được (không tìm thấy cột SĐT/Họ tên ở sheet nào).');
            return;
          }
          setRows(parsed.rows);
          setSheetInfo({ sheetCounts: parsed.sheetCounts, skippedSheets: parsed.skippedSheets });
        }
      } catch (err) {
        setError('Lỗi đọc file: ' + (err as Error).message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function doImport() {
    setError(null);

    const missingSale = !isSale && rows.some((_, i) => !rowErrors[i] && !rowSaleIds[i]);
    if (missingSale) {
      setError('Có dòng chưa chọn Sale phụ trách. Vui lòng chọn cho từng dòng.');
      return;
    }

    setImporting(true);
    try {
      const payload = rows
        .map((r, i) => ({ r, d: derived[i]!, i }))
        .filter(({ i }) => !rowErrors[i] && (isSale || !!rowSaleIds[i]))
        .map(({ r, d, i }) => ({
          phone: r.phone,
          fullName: r.fullName,
          area: r.area,
          sourceId: d.sourceId ?? null,
          priority: d.priority ?? null,
          status: d.status ?? null,
          receivedAt: d.receivedAt ?? null,
          coordinatorName: r.coordinatorName,
          vehicleNote: d.vehicleNote,
          vehicleModelIds: d.vehicleModelIds,
          adminNote: r.adminNote,
          saleNote: r.saleNote,
          assignToSaleId: isSale ? null : rowSaleIds[i] ?? null,
        }));

      if (payload.length === 0) {
        setError('Không có dòng hợp lệ để import.');
        return;
      }

      // Split into small batches so each Worker invocation stays well under Cloudflare's
      // ~50-subrequest cap even when the server falls back to row-by-row writes. Rows that
      // hit the cap (or a network error) are retried automatically in FRESH invocations —
      // each new HTTP request resets the subrequest budget — so staff never has to re-import
      // by hand unless the retry round also fails.
      const BATCH_SIZE = 20;
      const RETRYABLE = /Too many API requests|quá tải|subrequest|Network|fetch/i;

      interface SendItem {
        row: number;
        body: (typeof payload)[number];
        lastError?: string;
      }

      const sendAll = async (items: SendItem[], label: string) => {
        const out = { created: 0, errors: [] as ImportResult['errors'], retryable: [] as SendItem[] };
        const batchCount = Math.ceil(items.length / BATCH_SIZE);
        for (let b = 0; b < batchCount; b++) {
          setProgress({ done: b + 1, of: batchCount, label });
          const slice = items.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
          let res: ImportResult;
          try {
            res = await postImportBatch(slice.map((s) => s.body));
          } catch (err) {
            // Whole-request failure (network / worker error) — queue the batch for retry.
            const reason = err instanceof ApiError ? err.message : 'lỗi kết nối';
            for (const s of slice) {
              s.lastError = `Chưa import được (${reason})`;
              out.retryable.push(s);
            }
            continue;
          }
          out.created += res.created;
          for (const e of res.errors) {
            const item = slice[e.row - 1];
            if (item && RETRYABLE.test(e.error)) {
              item.lastError = e.error;
              out.retryable.push(item);
            } else {
              out.errors.push({ ...e, row: item?.row ?? e.row });
            }
          }
        }
        return out;
      };

      const items: SendItem[] = payload.map((body, i) => ({ row: i + 1, body }));
      const first = await sendAll(items, 'Đang import');
      let created = first.created;
      const errors = [...first.errors];
      let stuck = 0;

      if (first.retryable.length > 0) {
        // Give the platform a beat, then re-send in fresh invocations (fresh subrequest budget).
        await new Promise((r) => setTimeout(r, 2000));
        const second = await sendAll(first.retryable, 'Đang tự thử lại dòng lỗi');
        created += second.created;
        errors.push(...second.errors);
        stuck = second.retryable.length;
        for (const s of second.retryable) {
          errors.push({
            row: s.row,
            phone: s.body.phone,
            error: `${s.lastError ?? 'Chưa import được'} — bấm Import lại cùng file để bổ sung`,
          });
        }
      }

      errors.sort((a, b) => a.row - b.row);
      setResult({ total: payload.length, created, skipped: payload.length - created, errors });
      if (stuck > 0) {
        setError(
          `${stuck} dòng vẫn chưa vào được sau khi tự thử lại. Bấm Import lại cùng file để bổ sung — lead đã tạo sẽ tự bỏ qua (SĐT trùng).`,
        );
      }
      qc.invalidateQueries({ queryKey: ['leads'] });
    } catch (err) {
      setError('Import failed: ' + (err as Error).message);
    } finally {
      setImporting(false);
      setProgress(null);
    }
  }

  function reset() {
    setRows([]);
    setSheetInfo(null);
    setResult(null);
    setError(null);
    setRowSaleIds({});
    setBulkSaleId('');
    if (fileRef.current) fileRef.current.value = '';
  }

  // Inline edit of a preview row — lets the user fill missing/incorrect values (esp. phone)
  // before importing. Re-validates the phone after each change.
  function updateRow(i: number, field: 'phone' | 'fullName' | 'area', value: string) {
    setRows((prev) => {
      const next = [...prev];
      const row = { ...next[i]! };
      if (field === 'phone') row.phone = value;
      else row[field] = value || null;
      row._error = phoneError(row.phone) ?? undefined;
      next[i] = row;
      return next;
    });
  }

  const validCount = rows.filter((_, i) => !rowErrors[i]).length;
  const errorCount = rows.filter((_, i) => rowErrors[i]).length;
  const missingSale = !isSale && rows.some((_, i) => !rowErrors[i] && !rowSaleIds[i]);

  function vehicleLabel(d: DerivedRow): string {
    const names = d.vehicleModelIds
      .map((id) => activeModels.find((m) => m.id === id)?.name)
      .filter(Boolean);
    const parts = [...names];
    if (d.vehicleNote) parts.push(d.vehicleNote);
    return parts.length ? parts.join(', ') : '—';
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline">Import Excel</Button>
      </DialogTrigger>
      <DialogContent className="max-w-6xl sm:max-w-[92vw] max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Lead từ Excel/CSV</DialogTitle>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground mb-2">
                Upload file Excel (.xlsx) hoặc CSV. File nhiều sheet (mỗi sheet 1 tháng) sẽ được
                đọc <strong>tất cả các sheet</strong>. Cột nhận diện: <strong>SĐT</strong> (bắt
                buộc), Họ tên, Khu vực, Nguồn, Xe quan tâm, Trạng thái, Ngày nhận, Phân công, Ưu
                tiên, Ghi chú sale, Ghi chú admin. Các cột thiếu sẽ để trống cho nhập sau.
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

                {sheetInfo && sheetInfo.sheetCounts.length > 1 && (
                  <p className="text-xs text-muted-foreground">
                    Đã đọc {sheetInfo.sheetCounts.length} sheet:{' '}
                    {sheetInfo.sheetCounts.map((s) => `${s.name} (${s.count})`).join(', ')}
                  </p>
                )}
                {sheetInfo && sheetInfo.skippedSheets.length > 0 && (
                  <p className="text-xs text-amber-600">
                    ⚠️ Bỏ qua sheet không nhận diện được cột:{' '}
                    {sheetInfo.skippedSheets.join(', ')}
                  </p>
                )}

                <div className="overflow-auto rounded-md border max-h-[60vh]">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-left sticky top-0 z-10">
                      <tr>
                        <th className="px-2 py-1">#</th>
                        {sheetInfo && sheetInfo.sheetCounts.length > 1 && (
                          <th className="px-2 py-1">Sheet</th>
                        )}
                        <th className="px-2 py-1">SĐT</th>
                        <th className="px-2 py-1">Họ tên</th>
                        <th className="px-2 py-1">Khu vực</th>
                        <th className="px-2 py-1">Xe</th>
                        <th className="px-2 py-1">Trạng thái</th>
                        <th className="px-2 py-1">Ngày nhận</th>
                        <th className="px-2 py-1">Sale (sheet)</th>
                        <th className="px-2 py-1">Gán Sale</th>
                        <th className="px-2 py-1">Lỗi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => {
                        const d = derived[i]!;
                        return (
                          <tr key={i} className={rowErrors[i] ? 'bg-red-50' : 'border-t'}>
                            <td className="px-2 py-1">{i + 1}</td>
                            {sheetInfo && sheetInfo.sheetCounts.length > 1 && (
                              <td className="px-2 py-1 text-muted-foreground whitespace-nowrap">
                                {r.sheet}
                              </td>
                            )}
                            <td className="px-1 py-0.5">
                              <input
                                value={r.phone}
                                onChange={(e) => updateRow(i, 'phone', e.target.value)}
                                onBlur={(e) => updateRow(i, 'phone', cleanPhoneInput(e.target.value))}
                                className={`w-28 rounded border px-1 py-0.5 font-mono text-xs ${r._error ? 'border-red-400 bg-red-50 text-red-700' : ''}`}
                                placeholder="SĐT"
                              />
                            </td>
                            <td className="px-1 py-0.5">
                              <input
                                value={r.fullName ?? ''}
                                onChange={(e) => updateRow(i, 'fullName', e.target.value)}
                                className="w-28 rounded border px-1 py-0.5 text-xs"
                                placeholder="Họ tên"
                              />
                            </td>
                            <td className="px-1 py-0.5">
                              <input
                                value={r.area ?? ''}
                                onChange={(e) => updateRow(i, 'area', e.target.value)}
                                className="w-24 rounded border px-1 py-0.5 text-xs"
                                placeholder="Khu vực"
                              />
                            </td>
                            <td className="px-2 py-1">{vehicleLabel(d)}</td>
                            <td className="px-2 py-1">
                              {d.status ? (
                                STATUS_LABELS[d.status] ?? d.status
                              ) : r.rawStatus ? (
                                <span
                                  className="text-amber-600"
                                  title="Không nhận diện được trạng thái — sẽ để Chưa tiếp nhận"
                                >
                                  {r.rawStatus} ⚠️
                                </span>
                              ) : (
                                'Chưa tiếp nhận'
                              )}
                            </td>
                            <td
                              className={`px-2 py-1 ${d.receivedAt && d.receivedAt > Date.now() ? 'font-medium text-red-600' : ''}`}
                            >
                              {d.receivedAt ? new Date(d.receivedAt).toLocaleDateString('vi-VN') : '—'}
                            </td>
                            <td className="px-2 py-1 text-muted-foreground">
                              {r.saleNameHint ? (
                                <span title={d.matchedSaleId ? 'Đã khớp Sale' : 'Không khớp — chọn thủ công'}>
                                  {r.saleNameHint} {d.matchedSaleId ? '✅' : '⚠️'}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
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
                              {rowErrors[i] ?? (!isSale && !rowSaleIds[i] ? 'Thiếu Sale' : '')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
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
                  {importing
                    ? progress
                      ? `${progress.label}… (đợt ${progress.done}/${progress.of})`
                      : 'Đang import…'
                    : `Import ${validCount} lead`}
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
                <li>Thành công: <strong>{result.created}</strong> lead</li>
                <li>Lỗi / bỏ qua: <strong>{result.skipped}</strong></li>
                <li>Tổng: {result.total}</li>
              </ul>
            </div>

            {error && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
                {error}
              </div>
            )}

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
