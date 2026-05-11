import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Settings, CheckCircle2, Bell } from 'lucide-react';
import { useAuthContext } from '@/contexts/AuthContext';

const KNOWN_KEYS = [
  { key: 'ceo_group_chat_id', label: 'CEO Telegram Group ID', placeholder: '-100...' },
  { key: 'stale_threshold_hours', label: 'Stale threshold (hours)', placeholder: '24' },
  { key: 'hot_lead_days', label: 'Hot lead alert (days)', placeholder: '3' },
];

export function SettingsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<{ settings: Record<string, string> }>('/settings'),
  });

  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data?.settings) setValues(data.settings);
  }, [data]);

  const saveMut = useMutation({
    mutationFn: (patch: Record<string, string>) => api.patch('/settings', patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
  });

  return (
    <div className="space-y-4 max-w-lg">
      <div className="flex items-center gap-2">
        <Settings className="h-5 w-5 text-primary" />
        <h1 className="text-lg md:text-xl font-semibold">Cài đặt hệ thống</h1>
      </div>

      <PushPreferenceCard />

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}
      <Card className="p-4 md:p-6 space-y-4">
        {KNOWN_KEYS.map(({ key, label, placeholder }) => (
          <div key={key} className="space-y-1.5">
            <Label>{label}</Label>
            <Input
              value={values[key] ?? ''}
              onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder={placeholder}
            />
          </div>
        ))}
        {saved && (
          <div className="flex items-center gap-2 text-sm text-green-600">
            <CheckCircle2 className="h-4 w-4" />
            Đã lưu!
          </div>
        )}
        <Button
          onClick={() => saveMut.mutate(values)}
          disabled={saveMut.isPending}
          className="w-full"
        >
          {saveMut.isPending ? 'Đang lưu...' : 'Lưu cài đặt'}
        </Button>
      </Card>
    </div>
  );
}

function PushPreferenceCard() {
  const qc = useQueryClient();
  const { user, refresh } = useAuthContext();
  const enabled = user?.pushEnabled ?? true;

  const toggleMut = useMutation({
    mutationFn: (next: boolean) => api.patch('/users/me/push-enabled', { enabled: next }),
    onSuccess: async () => {
      await refresh();
      qc.invalidateQueries({ queryKey: ['me'] });
    },
  });

  return (
    <Card className="p-4 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Bell className="mt-0.5 h-4 w-4 text-primary" />
          <div>
            <Label className="cursor-pointer">Nhận thông báo đẩy</Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Thông báo lead mới hiển thị trên điện thoại ngay cả khi đóng app.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            className="h-4 w-4 accent-primary"
            checked={enabled}
            disabled={toggleMut.isPending}
            onChange={(e) => toggleMut.mutate(e.target.checked)}
          />
        </label>
      </div>
    </Card>
  );
}
