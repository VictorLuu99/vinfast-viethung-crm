import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

export function BindTelegramPage() {
  const { user, refresh } = useAuth();
  const [chatId, setChatId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit() {
    setError(null);
    setSuccess(false);
    setSubmitting(true);
    try {
      await api.post('/auth/bind-telegram', { chatId });
      await refresh();
      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    } finally {
      setSubmitting(false);
    }
  }

  const isConnected = !!user?.telegramChatId;

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-4 text-2xl font-bold">Kết nối Telegram</h1>
      <Card className="p-6 space-y-4">
        {isConnected && !success && (
          <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            ✅ Đã kết nối Telegram (Chat ID: {user?.telegramChatId})
          </div>
        )}

        <div className="space-y-2 text-sm text-muted-foreground">
          <p><strong>Bước 1:</strong> Mở Telegram, tìm bot <a href="https://t.me/vfvh_crm_bot" target="_blank" rel="noopener noreferrer" className="text-primary underline">@vfvh_crm_bot</a></p>
          <p><strong>Bước 2:</strong> Gửi lệnh <code>/start</code> cho bot</p>
          <p><strong>Bước 3:</strong> Bot sẽ trả về Chat ID. Nhập vào ô dưới đây:</p>
        </div>

        <div>
          <Label htmlFor="chatId">Telegram Chat ID</Label>
          <Input
            id="chatId"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder="VD: 123456789"
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {success && (
          <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            ✅ Kết nối thành công! Bạn sẽ nhận thông báo qua Telegram.
          </div>
        )}

        <Button onClick={onSubmit} disabled={!chatId || submitting} className="w-full">
          {submitting ? 'Đang kết nối…' : isConnected ? 'Cập nhật Chat ID' : 'Kết nối Telegram'}
        </Button>
      </Card>
    </div>
  );
}
