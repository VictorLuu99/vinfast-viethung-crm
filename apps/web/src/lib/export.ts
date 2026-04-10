import * as XLSX from 'xlsx';

interface ExportRow {
  'STT': number;
  'Họ tên': string;
  'SDT': string;
  'Khu vực': string;
  'Trạng thái': string;
  'Ưu tiên': string;
  'Ngày nhận': string;
  'Ghi chú Sale': string;
  'Ghi chú Admin': string;
}

const STATUS_LABELS: Record<string, string> = {
  uncontacted: 'Chưa tiếp nhận',
  new: 'Nhận thông tin',
  no_answer: 'Không gọi được',
  considering: 'Cân nhắc thêm',
  visited: 'Đến cửa hàng',
  closing: 'Đang chốt',
  installment: 'Trả góp',
  deposit: 'Cọc xe',
  waiting_stock: 'Đợi hàng về',
  purchased: 'Đã mua',
  lost: 'Không mua',
};

const PRIORITY_LABELS: Record<string, string> = {
  hot: 'Nóng',
  warm: 'Ấm',
  cold: 'Lạnh',
};

export function exportLeadsToExcel(
  leads: Array<{
    lead: { status: string; priority: string; receivedAt: number; saleNote: string | null; adminNote: string | null };
    customer: { fullName: string | null; phone: string; area: string | null };
  }>,
  filename = 'leads.xlsx',
) {
  const rows: ExportRow[] = leads.map((item, i) => ({
    'STT': i + 1,
    'Họ tên': item.customer.fullName ?? '',
    'SDT': item.customer.phone,
    'Khu vực': item.customer.area ?? '',
    'Trạng thái': STATUS_LABELS[item.lead.status] ?? item.lead.status,
    'Ưu tiên': PRIORITY_LABELS[item.lead.priority] ?? item.lead.priority,
    'Ngày nhận': new Date(item.lead.receivedAt).toLocaleDateString('vi-VN'),
    'Ghi chú Sale': item.lead.saleNote ?? '',
    'Ghi chú Admin': item.lead.adminNote ?? '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leads');

  // Auto-width columns
  const maxWidths = Object.keys(rows[0] ?? {}).map((key) => {
    const maxLen = Math.max(
      key.length,
      ...rows.map((r) => String((r as unknown as Record<string, unknown>)[key] ?? '').length),
    );
    return { wch: Math.min(maxLen + 2, 40) };
  });
  ws['!cols'] = maxWidths;

  XLSX.writeFile(wb, filename);
}
