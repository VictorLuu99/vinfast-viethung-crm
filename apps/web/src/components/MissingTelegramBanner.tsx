import { useState } from 'react';
import { useAuthContext } from '@/contexts/AuthContext';

export function MissingTelegramBanner() {
  const { user } = useAuthContext();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;
  if (!user) return null;
  if (user.role !== 'sale' && user.role !== 'marketing') return null;
  if (user.telegramChatId) return null;

  return (
    <div className="border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex items-start gap-3 shrink-0">
      <span className="text-lg leading-none mt-0.5">⚠</span>
      <div className="flex-1">
        <p className="font-medium">Chưa kết nối Telegram</p>
        <p className="mt-0.5">
          Yêu cầu admin bổ sung Telegram Chat ID để dùng bot — nhiều tính năng cần kết nối bot.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="text-amber-700 hover:text-amber-900 leading-none mt-0.5"
        aria-label="Đóng"
      >
        ✕
      </button>
    </div>
  );
}
