export interface LeadInfo {
  customerName: string;
  customerPhone: string;
  customerArea: string | null;
  sourceName: string | null;
  priority: string;
  vehicleNames: string[];
}

export interface SaleInfo {
  displayName: string;
}

const PRIORITY_EMOJI: Record<string, string> = { hot: '🔴', warm: '🟡', cold: '🔵' };
const PRIORITY_LABEL: Record<string, string> = { hot: 'Nóng', warm: 'Ấm', cold: 'Lạnh' };

function leadBlock(lead: LeadInfo, appUrl?: string, leadId?: string): string {
  const lines = [`👤 ${lead.customerName}`, `📱 ${lead.customerPhone}`];
  if (lead.customerArea) lines.push(`📍 ${lead.customerArea}`);
  if (lead.sourceName) lines.push(`🏷 Nguồn: ${lead.sourceName}`);
  if (lead.vehicleNames.length > 0) lines.push(`🏍 Quan tâm: ${lead.vehicleNames.join(', ')}`);
  lines.push(`${PRIORITY_EMOJI[lead.priority] ?? '🟡'} Ưu tiên: ${PRIORITY_LABEL[lead.priority] ?? lead.priority}`);
  if (appUrl && leadId) lines.push(`\n👉 <a href="${appUrl}/leads?open=${leadId}">Mở trong app</a>`);
  return lines.join('\n');
}

export function formatLeadAssigned(sale: SaleInfo, lead: LeadInfo, appUrl?: string, leadId?: string): string {
  return `🔔 <b>Lead mới được giao cho bạn</b>\n\n${leadBlock(lead, appUrl, leadId)}`;
}

export function formatStale24h(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `⏰ <b>Lead quá ${daysSinceUpdate} ngày chưa cập nhật</b>\n\nSale: ${sale.displayName}\n${leadBlock(lead)}\n\n⚠️ Vui lòng cập nhật trạng thái!`;
}

export function formatStale24hGroup(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `⏰ Lead quá ${daysSinceUpdate} ngày chưa update\nSale: <b>${sale.displayName}</b>\n👤 ${lead.customerName} (${lead.customerPhone})`;
}

export function formatHot3d(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `🔴 <b>Lead NÓNG tồn ${daysSinceUpdate} ngày!</b>\n\nSale: ${sale.displayName}\n${leadBlock(lead)}\n\n🚨 Cần hành động ngay!`;
}

export function formatHot3dAdmin(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `🔴 <b>ESCALATE: Lead Nóng tồn ${daysSinceUpdate} ngày</b>\n\nSale: ${sale.displayName}\n${leadBlock(lead)}\n\nAdmin vui lòng kiểm tra.`;
}

export function formatPurchaseCelebration(
  sale: SaleInfo,
  lead: LeadInfo,
  vehicleName: string,
  color: string | null,
  salePrice: number,
  paymentMethod: string,
  branchTotalMonth: number,
): string {
  const priceStr = new Intl.NumberFormat('vi-VN').format(salePrice) + 'đ';
  const method = paymentMethod === 'installment' ? 'Trả góp' : 'Tiền mặt';
  return [
    `🎉 <b>CHỐT XE THÀNH CÔNG!</b>`,
    ``,
    `🏆 Sale: ${sale.displayName}`,
    `👤 Khách: ${lead.customerName} (${lead.customerPhone})`,
    `🏍 Xe: ${vehicleName}${color ? ` - ${color}` : ''}`,
    `💰 Giá: ${priceStr} (${method})`,
    ``,
    `🔥 Tổng xe chốt tháng này: ${branchTotalMonth}`,
  ].join('\n');
}

// --- Report templates ---

export interface DailyReportData {
  branchName: string;
  date: string;
  newLeadsYesterday: number;
  closedYesterday: number;
  acceptedOfNew: string;
  hotUnresolved: number;
  stale24h: number;
  uncontacted: number;
}

export function formatDailyReport(data: DailyReportData): string {
  return [
    `📊 <b>BÁO CÁO NGÀY — ${data.branchName}</b>`,
    `📅 ${data.date}`,
    ``,
    `<b>HÔM QUA:</b>`,
    `✅ Chốt: ${data.closedYesterday} xe`,
    `📥 Lead mới: ${data.newLeadsYesterday}`,
    `📞 Đã tiếp nhận: ${data.acceptedOfNew}`,
    ``,
    `<b>TỒN ĐỌNG:</b>`,
    `🔴 Lead Nóng chưa chốt: ${data.hotUnresolved}`,
    `⏰ Lead quá 24h không update: ${data.stale24h}`,
    `⚠️ Lead chưa tiếp nhận: ${data.uncontacted}`,
  ].join('\n');
}

export interface CeoDailyReportData {
  date: string;
  totalNew: number;
  totalClosed: number;
  closeRate: string;
  topSales: Array<{ name: string; closed: number }>;
  worstBranch: { name: string; staleCount: number } | null;
}

export function formatCeoDailyReport(data: CeoDailyReportData): string {
  const topLines = data.topSales.slice(0, 3).map((s, i) => `  ${i + 1}. ${s.name}: ${s.closed} xe`).join('\n');
  const worst = data.worstBranch ? `\n⚠️ ${data.worstBranch.name}: ${data.worstBranch.staleCount} lead rơi` : '';
  return [
    `📊 <b>BÁO CÁO NGÀY TOÀN HỆ THỐNG</b>`,
    `📅 ${data.date}`,
    ``,
    `📥 Lead mới: ${data.totalNew}`,
    `✅ Chốt: ${data.totalClosed} | Tỉ lệ: ${data.closeRate}`,
    ``,
    `🏆 <b>Top Sale:</b>`,
    topLines,
    worst,
  ].join('\n');
}

export interface WeeklyReportData {
  branchName: string;
  weekRange: string;
  totalLeads: number;
  totalClosed: number;
  closeRate: string;
  prevCloseRate: string;
  topSales: Array<{ name: string; closed: number; rate: string }>;
  hotRemaining: number;
  staleRemaining: number;
}

export function formatWeeklyReport(data: WeeklyReportData): string {
  const topLines = data.topSales.slice(0, 3).map((s, i) => `  ${i + 1}. ${s.name}: ${s.closed} xe (${s.rate})`).join('\n');
  return [
    `📊 <b>BÁO CÁO TUẦN — ${data.branchName}</b>`,
    `📅 ${data.weekRange}`,
    ``,
    `📥 Lead mới: ${data.totalLeads}`,
    `✅ Chốt: ${data.totalClosed} | Tỉ lệ: ${data.closeRate} (tuần trước: ${data.prevCloseRate})`,
    ``,
    `🏆 <b>Top Sale:</b>`,
    topLines,
    ``,
    `🔴 Lead Nóng tồn: ${data.hotRemaining}`,
    `⏰ Lead rơi >24h: ${data.staleRemaining}`,
  ].join('\n');
}

export interface MonthlyReportData {
  monthYear: string;
  totalLeads: number;
  totalClosed: number;
  closeRate: string;
  prevCloseRate: string;
  branchBreakdown: Array<{ name: string; leads: number; closed: number; rate: string }>;
  topSales: Array<{ name: string; closed: number }>;
  topSource: { name: string; count: number; rate: string } | null;
}

export function formatMonthlyReport(data: MonthlyReportData): string {
  const branches = data.branchBreakdown.map(b => `  ${b.name}: ${b.leads} lead, ${b.closed} chốt (${b.rate})`).join('\n');
  const topLines = data.topSales.slice(0, 5).map((s, i) => `  ${i + 1}. ${s.name}: ${s.closed} xe`).join('\n');
  const source = data.topSource ? `\n📈 Nguồn hiệu quả nhất: ${data.topSource.name} (${data.topSource.count} lead, chốt ${data.topSource.rate})` : '';
  return [
    `📊 <b>BÁO CÁO THÁNG ${data.monthYear}</b>`,
    ``,
    `📥 Tổng lead: ${data.totalLeads}`,
    `✅ Chốt: ${data.totalClosed} | Tỉ lệ: ${data.closeRate} (tháng trước: ${data.prevCloseRate})`,
    ``,
    `🏢 <b>Theo cơ sở:</b>`,
    branches,
    ``,
    `🏆 <b>Top Sale:</b>`,
    topLines,
    source,
  ].join('\n');
}

// ---- formatting helpers (new) ----

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(amount) + 'đ';
}

// ---- personal DM to sale on purchase close ----

export interface PurchaseDmData {
  saleName: string;
  customerName: string;
  vehicleName: string;
  salePrice: number;
  saleMonthlyTotal: number;
}

export function formatPurchaseDmSale(data: PurchaseDmData): string {
  return [
    `🎉 <b>Chúc mừng ${data.saleName} đã chốt xe!</b>`,
    `👤 Khách: ${data.customerName}`,
    `🏍 Xe: ${data.vehicleName}`,
    `💰 Giá: ${formatVND(data.salePrice)}`,
    ``,
    `🔥 Tổng xe tháng này của bạn: ${data.saleMonthlyTotal}`,
  ].join('\n');
}

export function formatRelativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) return 'vừa xong';
  if (hours < 24) return `${hours}h trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

// ---- new reusable lead detail block ----

export interface FullLeadInfo extends LeadInfo {
  status: string;
  saleNote: string | null;
  lastStatusAt: number;
}

const STATUS_LABEL: Record<string, string> = {
  uncontacted: '⚪ Chưa liên hệ',
  new: '🆕 Đã tiếp nhận',
  no_answer: '📵 Không bắt máy',
  considering: '🤔 Đang cân nhắc',
  visited: '🏪 Đã ghé showroom',
  closing: '🤝 Đang chốt',
  installment: '💳 Trả góp',
  deposit: '💰 Đặt cọc',
  waiting_stock: '🚚 Chờ xe',
  purchased: '✅ Đã chốt',
  lost: '❌ Đã mất',
};

export function formatLeadDetail(info: FullLeadInfo): string {
  const lines = [
    `👤 <b>${info.customerName}</b>`,
    `📱 ${info.customerPhone}`,
  ];
  if (info.customerArea) lines.push(`📍 ${info.customerArea}`);
  if (info.vehicleNames.length > 0) lines.push(`🏍 ${info.vehicleNames.join(', ')}`);
  lines.push(
    `${PRIORITY_EMOJI[info.priority] ?? '🟡'} ${PRIORITY_LABEL[info.priority] ?? info.priority} | ${STATUS_LABEL[info.status] ?? info.status}`,
  );
  if (info.sourceName) lines.push(`🏷 Nguồn: ${info.sourceName}`);
  if (info.saleNote) lines.push(`💬 Ghi chú: ${info.saleNote}`);
  lines.push(`⏰ Update cuối: ${formatRelativeTime(info.lastStatusAt)}`);
  return lines.join('\n');
}

// ---- lightweight group noti (DM vs group differ) ----

export function formatLeadAssignedGroup(sale: SaleInfo, lead: LeadInfo): string {
  return `🔔 Lead mới: ${lead.customerName} (${lead.customerPhone}) → Sale: <b>${sale.displayName}</b>`;
}
