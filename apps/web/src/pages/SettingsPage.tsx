import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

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
      <h1 className="text-xl font-semibold">Cài đặt hệ thống</h1>
      {isLoading && <p>Đang tải…</p>}
      <Card className="p-6 space-y-4">
        {KNOWN_KEYS.map(({ key, label, placeholder }) => (
          <div key={key}>
            <Label>{label}</Label>
            <Input
              value={values[key] ?? ''}
              onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder={placeholder}
            />
          </div>
        ))}
        {saved && <p className="text-sm text-green-600">Đã lưu!</p>}
        <Button
          onClick={() => saveMut.mutate(values)}
          disabled={saveMut.isPending}
          className="w-full"
        >
          {saveMut.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
        </Button>
      </Card>
    </div>
  );
}
