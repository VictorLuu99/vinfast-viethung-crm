import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

interface BranchRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  telegramGroupId: string | null;
  active: boolean;
}

export function BranchesAdminPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: BranchRow[] }>('/branches'),
  });

  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editTgGroup, setEditTgGroup] = useState('');

  const updateMut = useMutation({
    mutationFn: ({ id, ...patch }: { id: string; name?: string; address?: string | null; telegramGroupId?: string | null }) =>
      api.patch(`/branches/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['branches'] });
      setEditing(null);
    },
  });

  function startEdit(b: BranchRow) {
    setEditing(b.id);
    setEditName(b.name);
    setEditAddress(b.address ?? '');
    setEditTgGroup(b.telegramGroupId ?? '');
  }

  function saveEdit() {
    if (!editing) return;
    updateMut.mutate({
      id: editing,
      name: editName,
      address: editAddress || null,
      telegramGroupId: editTgGroup || null,
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Quản lý cơ sở</h1>
      {isLoading && <p>Đang tải…</p>}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(data?.branches ?? []).map((b) => (
          <Card key={b.id} className="p-4 space-y-2">
            {editing === b.id ? (
              <>
                <div><Label>Tên</Label><Input value={editName} onChange={(e) => setEditName(e.target.value)} /></div>
                <div><Label>Địa chỉ</Label><Input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} /></div>
                <div><Label>Telegram Group ID</Label><Input value={editTgGroup} onChange={(e) => setEditTgGroup(e.target.value)} placeholder="-100..." /></div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={saveEdit} disabled={updateMut.isPending}>Lưu</Button>
                  <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Hủy</Button>
                </div>
              </>
            ) : (
              <>
                <div className="font-semibold">{b.code} — {b.name}</div>
                <div className="text-sm text-muted-foreground">{b.address ?? 'Chưa có địa chỉ'}</div>
                <div className="text-xs text-muted-foreground">
                  TG Group: {b.telegramGroupId ?? '—'}
                </div>
                <Button size="sm" variant="outline" onClick={() => startEdit(b)}>Chỉnh sửa</Button>
              </>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
