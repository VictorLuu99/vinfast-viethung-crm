import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Pencil, Save, X, Info } from 'lucide-react';

interface BranchRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  telegramGroupId: string | null;
  telegramTopicId: number | null;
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
  const [editTgTopic, setEditTgTopic] = useState('');

  const updateMut = useMutation({
    mutationFn: ({
      id,
      ...patch
    }: {
      id: string;
      name?: string;
      address?: string | null;
      telegramGroupId?: string | null;
      telegramTopicId?: number | null;
    }) => api.patch(`/branches/${id}`, patch),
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
    setEditTgTopic(b.telegramTopicId?.toString() ?? '');
  }

  function saveEdit() {
    if (!editing) return;
    updateMut.mutate({
      id: editing,
      name: editName,
      address: editAddress || null,
      telegramGroupId: editTgGroup || null,
      telegramTopicId: editTgTopic ? parseInt(editTgTopic, 10) : null,
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg md:text-xl font-semibold">Quan ly co so</h1>
      <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <strong>Telegram Topics:</strong> Tat ca co so dung chung 1 supergroup (bat Topics).
          Moi co so la 1 topic trong group do. Tin chot xe se gui vao General.
        </div>
      </div>
      {isLoading && <p className="text-muted-foreground">Dang tai...</p>}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {(data?.branches ?? []).map((b) => (
          <Card key={b.id} className="p-4 space-y-3">
            {editing === b.id ? (
              <>
                <div>
                  <Label>Ten</Label>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div>
                  <Label>Dia chi</Label>
                  <Input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
                </div>
                <div>
                  <Label>Telegram Group ID</Label>
                  <Input
                    value={editTgGroup}
                    onChange={(e) => setEditTgGroup(e.target.value)}
                    placeholder="-100..."
                  />
                </div>
                <div>
                  <Label>Telegram Topic ID</Label>
                  <Input
                    value={editTgTopic}
                    onChange={(e) => setEditTgTopic(e.target.value)}
                    placeholder="VD: 2, 3, 4..."
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Lay bang cach gui tin vao topic, forward cho @RawDataBot, xem
                    message_thread_id
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={saveEdit} disabled={updateMut.isPending}>
                    <Save className="mr-1 h-3 w-3" />
                    Luu
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
                    <X className="mr-1 h-3 w-3" />
                    Huy
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="font-semibold">{b.code} — {b.name}</div>
                  <div className="text-sm text-muted-foreground mt-0.5">
                    {b.address ?? 'Chua co dia chi'}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <div>TG Group: <span className="font-mono">{b.telegramGroupId ?? '—'}</span></div>
                  <div>TG Topic: <span className="font-mono">{b.telegramTopicId ?? '— (General)'}</span></div>
                </div>
                <Button size="sm" variant="outline" onClick={() => startEdit(b)}>
                  <Pencil className="mr-1 h-3 w-3" />
                  Chinh sua
                </Button>
              </>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
