import { STATUS_LABELS } from '@/components/leads/status';
import type { LeadStatus } from '@crm/shared';

/** Accent-insensitive, lowercased, whitespace-collapsed normalization for Vietnamese matching. */
export function normalizeVi(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip combining diacritics
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Reverse map of normalized Vietnamese status label → enum key, built from STATUS_LABELS. */
const STATUS_BY_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries(STATUS_LABELS).map(([key, label]) => [normalizeVi(label), key]),
);

// Common spreadsheet phrasings that differ from the canonical STATUS_LABELS.
const STATUS_ALIASES: Record<string, string> = {
  'chua lien he': 'uncontacted',
  'chua tiep nhan': 'uncontacted',
  'nhan thong tin': 'new',
  'moi': 'new',
  'khong goi duoc': 'no_answer',
  'khong bat may': 'no_answer',
  'can nhac them': 'considering',
  'dang can nhac': 'considering',
  'den cua hang': 'visited',
  'da ghe showroom': 'visited',
  'dang chot': 'closing',
  'tra gop': 'installment',
  'coc xe': 'deposit',
  'dat coc': 'deposit',
  'doi hang ve': 'waiting_stock',
  'cho xe': 'waiting_stock',
  'da mua': 'purchased',
  'da chot': 'purchased',
  'khong mua': 'lost',
  'da mat': 'lost',
};

/**
 * Map a free-text Vietnamese status from a spreadsheet to a lead status enum.
 * Returns undefined when unknown (caller lets the server default to 'uncontacted').
 */
export function parseStatus(raw: string | null | undefined): LeadStatus | undefined {
  if (!raw) return undefined;
  const norm = normalizeVi(String(raw));
  if (!norm) return undefined;
  const match = STATUS_BY_LABEL[norm] ?? STATUS_ALIASES[norm];
  return (match as LeadStatus | undefined) ?? undefined;
}

/**
 * Detect the US-locale Excel mis-parse signature on a "Ngày nhận" column: dates the user
 * typed as d/m with day ≤ 12 get converted by Excel into real date cells in m/d order
 * (serial numbers), while day > 12 stays as text because month 13+ is invalid. When one
 * column mixes serial dates with unambiguous d/m text, every serial has day/month swapped.
 */
export function detectSwappedSerialDates(rawValues: unknown[]): boolean {
  let hasSerial = false;
  let hasDmText = false;
  for (const raw of rawValues) {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 100000) {
      hasSerial = true;
    } else if (typeof raw === 'string') {
      const m = raw.trim().match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
      if (m && Number(m[1]) > 12 && Number(m[2]) <= 12) hasDmText = true;
    }
    if (hasSerial && hasDmText) return true;
  }
  return false;
}

/** Swap day↔month on a ms-epoch UTC-midnight timestamp when the swap yields a valid date. */
function swapDayMonthUtc(ms: number): number {
  const d = new Date(ms);
  const day = d.getUTCDate();
  const month = d.getUTCMonth() + 1;
  if (day > 12) return ms; // day can't become a month
  const swapped = Date.UTC(d.getUTCFullYear(), day - 1, month);
  return new Date(swapped).getUTCDate() === month ? swapped : ms; // guard day overflow
}

/**
 * Parse a spreadsheet "Ngày nhận" value into a ms-epoch timestamp.
 * Supports Excel serial day numbers and d/m/yyyy or d-m-yyyy strings (Vietnamese order).
 * Returns undefined when unparseable (caller lets the server default to now).
 *
 * `swapSerialDayMonth` (from detectSwappedSerialDates) corrects serial dates that Excel
 * mis-parsed in US m/d order. Independently, a serial date in the future is impossible for
 * "ngày nhận" — when swapping day/month brings it into the past, we prefer the swap.
 */
export function parseReceivedAt(
  raw: unknown,
  swapSerialDayMonth = false,
  now: number = Date.now(),
): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;

  // Excel stores dates as serial numbers (days since 1899-12-30).
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 0 && raw < 100000) {
      const ms = Math.round((raw - 25569) * 86400 * 1000); // 25569 = days from 1899-12-30 to epoch
      if (ms <= 0) return undefined;
      if (swapSerialDayMonth) return swapDayMonthUtc(ms);
      if (ms > now) {
        const swapped = swapDayMonthUtc(ms);
        if (swapped <= now) return swapped;
      }
      return ms;
    }
    // Already a ms-epoch-ish number.
    return raw > 1_000_000_000_000 ? raw : undefined;
  }

  const str = String(raw).trim();
  if (!str) return undefined;

  // d/m/yyyy or d-m-yyyy (also accepts d/m/yy)
  const m = str.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) {
    let day = Number(m[1]);
    let month = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    // "5/28/2026" can only be US m/d — month 28 is impossible, day 5 is a valid month.
    if (month > 12 && day <= 12) [day, month] = [month, day];
    if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
    const d = new Date(year, month - 1, day);
    const ms = d.getTime();
    return Number.isNaN(ms) ? undefined : ms;
  }

  // Strict ISO fallback only (yyyy-mm-dd). We deliberately avoid Date.parse on bare slash
  // strings — it interprets them as month/day, which would silently mis-read d/m sheet dates.
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const parsed = Date.parse(str);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
}

// Common spreadsheet source phrasings → lead source ids.
const SOURCE_ALIASES: Record<string, string> = {
  'fb ads': 'fb_ads',
  'facebook ads': 'fb_ads',
  'comment fb': 'comment_fb',
  'comment facebook': 'comment_fb',
  'inbox fb': 'inbox_fb',
  inbox: 'inbox_fb',
  zalo: 'zalo',
  'goi vao': 'call_in',
  'call in': 'call_in',
  website: 'website',
  web: 'website',
  'gioi thieu': 'referral',
  referral: 'referral',
  tiktok: 'tiktok',
  'su kien': 'event',
  event: 'event',
  'cskh cu': 'old_customer',
  'khach cu': 'old_customer',
  'old customer': 'old_customer',
  'chuyen thang truoc': 'carry_over',
  'carry over': 'carry_over',
};

/**
 * Map a free-text "Nguồn" cell to a lead source id. Matches against the live source list
 * (by id or name) first, then known aliases. Returns undefined when unknown.
 */
export function parseSource(
  raw: string | null | undefined,
  sources: Array<{ id: string; name: string }>,
): string | undefined {
  if (!raw) return undefined;
  const norm = normalizeVi(String(raw));
  if (!norm) return undefined;
  const byList = sources.find((s) => normalizeVi(s.id) === norm || normalizeVi(s.name) === norm);
  if (byList) return byList.id;
  return SOURCE_ALIASES[norm];
}

// Leading honorific words to strip from a sale name ("Chị Hảo" → "Hảo").
const SALE_HONORIFICS = new Set(['chi', 'anh', 'co', 'chu', 'em', 'ban', 'a', 'c', 'e', 'o', 'ms', 'mr']);

/** Normalize a sale label: drop the "- CSx" branch suffix and any leading honorific tokens. */
function cleanSaleName(s: string): string {
  const noBranch = normalizeVi(s)
    .replace(/\s*-\s*cs\s*\d+\s*$/, '')
    .replace(/\bcs\s*\d+\b/g, '')
    .trim();
  const tokens = noBranch.split(' ').filter(Boolean);
  while (tokens.length > 1 && SALE_HONORIFICS.has(tokens[0]!)) tokens.shift();
  return tokens.join(' ');
}

/** Extract a branch code like "cs2" from a sale label, if present. */
function parseBranchCode(s: string): string | undefined {
  const m = normalizeVi(s).match(/cs\s*(\d+)/);
  return m ? `cs${m[1]}` : undefined;
}

/**
 * Match a spreadsheet "Sale phụ trách" cell (e.g. "Chị Hồng Ngọc - CS1") to a sale id.
 * Narrows to the branch in the label first, then matches by cleaned name (exact, then
 * substring either direction). Returns undefined when zero or MORE THAN ONE candidate
 * matches — ambiguity is left to manual selection so we never silently mis-assign a lead.
 */
export function matchSale(
  raw: string | null | undefined,
  sales: Array<{ id: string; displayName: string; branchId: string | null }>,
): string | undefined {
  if (!raw) return undefined;
  const name = cleanSaleName(String(raw));
  if (!name) return undefined;

  const branch = parseBranchCode(String(raw));
  let pool = sales;
  if (branch) {
    const inBranch = sales.filter((s) => s.branchId === branch);
    if (inBranch.length > 0) pool = inBranch;
  }

  const cands = pool.map((s) => ({ id: s.id, clean: cleanSaleName(s.displayName) }));
  const exact = cands.filter((c) => c.clean === name);
  if (exact.length === 1) return exact[0]!.id;
  if (exact.length > 1) return undefined;

  const partial = cands.filter((c) => c.clean.includes(name) || name.includes(c.clean));
  if (partial.length === 1) return partial[0]!.id;
  if (partial.length > 1) return undefined;

  // Token-subset fallback: one name's words are a subset of the other's, e.g. sheet
  // "Quách Thế Đạt" vs system "Quách Đạt". Only accept a unique match.
  const nameTokens = new Set(name.split(' ').filter(Boolean));
  const isSubset = (a: Set<string>, b: Set<string>) => [...a].every((t) => b.has(t));
  const subset = cands.filter((c) => {
    const ct = new Set(c.clean.split(' ').filter(Boolean));
    if (ct.size === 0) return false;
    return isSubset(ct, nameTokens) || isSubset(nameTokens, ct);
  });
  return subset.length === 1 ? subset[0]!.id : undefined;
}

const PRIORITY_ALIASES: Record<string, 'hot' | 'warm' | 'cold'> = {
  hot: 'hot',
  warm: 'warm',
  cold: 'cold',
  nong: 'hot',
  am: 'warm',
  lanh: 'cold',
};

/** Map a free-text "Ưu tiên" cell to a priority enum. Returns undefined when unknown. */
export function parsePriority(raw: string | null | undefined): 'hot' | 'warm' | 'cold' | undefined {
  if (!raw) return undefined;
  return PRIORITY_ALIASES[normalizeVi(String(raw))];
}

export interface VehicleMatchResult {
  vehicleModelIds: string[];
  /** Tokens that did not match any model — preserved as free-text note. */
  vehicleNote: string | null;
}

/**
 * Match a free-text "Xe quan tâm" cell against the vehicle-model catalog.
 * Splits on '/', ',', ';' and the conjunction "và"/"va" (whitespace-delimited, since a
 * diacritic-adjacent \b word boundary is unreliable). Each token is matched accent-insensitively,
 * preferring the longest model name (so "Evo Grand Lite" beats "Evo Grand"). Unmatched tokens are
 * preserved verbatim in vehicleNote.
 */
export function matchVehicles(
  raw: string | null | undefined,
  models: Array<{ id: string; name: string }>,
): VehicleMatchResult {
  if (!raw) return { vehicleModelIds: [], vehicleNote: null };
  const tokens = String(raw)
    .split(/[/,;]|\s+v[àáảãạa]\s+/iu)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return { vehicleModelIds: [], vehicleNote: null };

  const normModels = models.map((m) => ({ id: m.id, norm: normalizeVi(m.name) }));
  const ids = new Set<string>();
  const unmatched: string[] = [];

  for (const token of tokens) {
    const nt = normalizeVi(token);
    if (!nt) continue;
    // Tiered match so "Evo Grand Lite" maps to itself, not the shorter "Evo Grand":
    //   tier 3 = exact; tier 2 = model name is a substring of the token (prefer the longest);
    //   tier 1 = token is a substring of the model name (prefer the shortest / most specific base).
    let best: { id: string; tier: number; len: number } | null = null;
    for (const m of normModels) {
      const tier = m.norm === nt ? 3 : nt.includes(m.norm) ? 2 : m.norm.includes(nt) ? 1 : 0;
      if (tier === 0) continue;
      const better =
        !best ||
        tier > best.tier ||
        (tier === best.tier &&
          (tier === 1 ? m.norm.length < best.len : m.norm.length > best.len));
      if (better) best = { id: m.id, tier, len: m.norm.length };
    }
    if (best) ids.add(best.id);
    else unmatched.push(token);
  }

  return {
    vehicleModelIds: [...ids],
    vehicleNote: unmatched.length > 0 ? unmatched.join(', ') : null,
  };
}
