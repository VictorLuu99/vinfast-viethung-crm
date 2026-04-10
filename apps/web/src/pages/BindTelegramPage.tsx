import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { MessageCircle, CheckCircle2 } from 'lucide-react';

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
      <div className="flex items-center gap-2 mb-4">
        <MessageCircle className="h-5 w-5 text-primary" />
        <h1 className="text-lg md:text-2xl font-bold">Kết nối Telegram</h1>
      </div>
      <Card className="p-4 md:p-6 space-y-4">
        {isConnected && !success && (
          <div className="flex items-center gap-2 rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Đã kết nối Telegram (Chat ID: {user?.telegramChatId})
          </div>
        )}

        <div className="space-y-3 text-sm text-muted-foreground">
          <div className="flex gap-3">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">1</div>
            <p>Mở Telegram, tìm bot <a href="https://t.me/vfvh_crm_bot" target="_blank" rel="noopener noreferrer" className="text-primary underline font-medium">@vfvh_crm_bot</a></p>
          </div>
          <div className="flex gap-3">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">2</div>
            <p>Gửi lệnh <code className="bg-muted px-1.5 py-0.5 rounded text-xs">/start</code> cho bot</p>
          </div>
          <div className="flex gap-3">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">3</div>
            <p>Bot sẽ trả về Chat ID. Nhập vào ô dưới đây:</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="chatId">Telegram Chat ID</Label>
          <Input
            id="chatId"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder="VD: 123456789"
            inputMode="numeric"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
        )}
        {success && (
          <div className="flex items-center gap-2 rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Kết nối thành công! Bạn sẽ nhận thông báo qua Telegram.
          </div>
        )}

        <Button onClick={onSubmit} disabled={!chatId || submitting} className="w-full">
          {submitting ? 'Đang kết nối...' : isConnected ? 'Cập nhật Chat ID' : 'Kết nối Telegram'}
        </Button>
      </Card>
    </div>
  );
}
