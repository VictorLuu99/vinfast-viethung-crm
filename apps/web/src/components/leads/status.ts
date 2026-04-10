export const STATUS_LABELS: Record<string, string> = {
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

export const STATUS_COLORS: Record<string, string> = {
  uncontacted: 'bg-red-100 text-red-700',
  new: 'bg-blue-100 text-blue-700',
  no_answer: 'bg-gray-200 text-gray-700',
  considering: 'bg-orange-100 text-orange-700',
  visited: 'bg-sky-100 text-sky-700',
  closing: 'bg-purple-100 text-purple-700',
  installment: 'bg-violet-100 text-violet-700',
  deposit: 'bg-indigo-100 text-indigo-700',
  waiting_stock: 'bg-yellow-100 text-yellow-700',
  purchased: 'bg-green-100 text-green-700',
  lost: 'bg-gray-300 text-gray-800',
};

export const PRIORITY_EMOJI: Record<string, string> = {
  hot: '🔴',
  warm: '🟡',
  cold: '🔵',
};
export const PRIORITY_LABEL: Record<string, string> = {
  hot: 'Nóng',
  warm: 'Ấm',
  cold: 'Lạnh',
};

export const SELECTABLE_STATUSES = [
  'new',
  'no_answer',
  'considering',
  'visited',
  'closing',
  'installment',
  'deposit',
  'waiting_stock',
  'lost',
];
