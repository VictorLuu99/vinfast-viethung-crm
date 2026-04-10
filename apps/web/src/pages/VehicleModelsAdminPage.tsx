import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface VehicleModel {
  id: string;
  name: string;
  category: string | null;
  basePrice: number | null;
  active: boolean;
  sortOrder: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  scooter: 'Xe ga',
  motorbike: 'Xe so / con',
};

function formatVND(n: number | null) {
  if (n == null) return '—';
  return n.toLocaleString('vi-VN') + ' d';
}

export function VehicleModelsAdminPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['vehicle-models'],
    queryFn: () => api.get<{ models: VehicleModel[] }>('/vehicle-models'),
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('scooter');
  const [basePrice, setBasePrice] = useState('');
  const [sortOrder, setSortOrder] = useState('0');

  const createMut = useMutation({
    mutationFn: (body: object) => api.post<{ model: VehicleModel }>('/vehicle-models', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicle-models'] });
      closeDialog();
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api.patch(`/vehicle-models/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicle-models'] });
      closeDialog();
    },
  });

  const toggleMut = useMutation({
    mutationFn: (id: string) => api.patch(`/vehicle-models/${id}/toggle-active`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-models'] }),
  });

  function openCreate() {
    setEditingId(null);
    setName('');
    setCategory('scooter');
    setBasePrice('');
    setSortOrder('0');
    setDialogOpen(true);
  }

  function openEdit(m: VehicleModel) {
    setEditingId(m.id);
    setName(m.name);
    setCategory(m.category ?? 'scooter');
    setBasePrice(m.basePrice?.toString() ?? '');
    setSortOrder(m.sortOrder.toString());
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    setEditingId(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      name,
      category,
      basePrice: basePrice ? parseInt(basePrice, 10) : null,
      sortOrder: parseInt(sortOrder, 10) || 0,
    };
    if (editingId) {
      updateMut.mutate({ id: editingId, ...body });
    } else {
      createMut.mutate(body);
    }
  }

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-semibold">Quan ly dong xe</h1>
        <Button onClick={openCreate} size="sm" className="md:size-default">
          <Plus className="mr-1 h-4 w-4" />
          <span className="hidden sm:inline">Them dong xe</span>
          <span className="sm:hidden">Them</span>
        </Button>
      </div>

      {isLoading && <p className="text-muted-foreground">Dang tai...</p>}

      {/* Mobile card view */}
      <div className="flex flex-col gap-3 md:hidden">
        {(data?.models ?? []).map((m) => (
          <Card key={m.id} className={`p-4 ${!m.active ? 'opacity-50' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{m.name}</div>
                <div className="text-sm text-muted-foreground">
                  {m.category ? CATEGORY_LABELS[m.category] ?? m.category : '—'}
                </div>
              </div>
              <Badge variant={m.active ? 'success' : 'secondary'}>
                {m.active ? 'Dang hien' : 'Da an'}
              </Badge>
            </div>
            <div className="mt-2 text-sm font-medium">{formatVND(m.basePrice)}</div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => openEdit(m)}>
                <Pencil className="mr-1 h-3 w-3" />
                Sua
              </Button>
              <Button
                size="sm"
                variant={m.active ? 'secondary' : 'default'}
                onClick={() => toggleMut.mutate(m.id)}
                disabled={toggleMut.isPending}
              >
                {m.active ? 'An' : 'Hien'}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* Desktop table view */}
      <div className="hidden md:block overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Ten</th>
              <th className="px-4 py-3 text-left font-medium">Danh muc</th>
              <th className="px-4 py-3 text-right font-medium">Gia co ban</th>
              <th className="px-4 py-3 text-center font-medium">Thu tu</th>
              <th className="px-4 py-3 text-center font-medium">Trang thai</th>
              <th className="px-4 py-3 text-right font-medium">Thao tac</th>
            </tr>
          </thead>
          <tbody>
            {(data?.models ?? []).map((m) => (
              <tr key={m.id} className={`border-t transition-colors hover:bg-muted/30 ${!m.active ? 'opacity-50' : ''}`}>
                <td className="px-4 py-3 font-medium">{m.name}</td>
                <td className="px-4 py-3">{m.category ? CATEGORY_LABELS[m.category] ?? m.category : '—'}</td>
                <td className="px-4 py-3 text-right">{formatVND(m.basePrice)}</td>
                <td className="px-4 py-3 text-center">{m.sortOrder}</td>
                <td className="px-4 py-3 text-center">
                  <Badge variant={m.active ? 'success' : 'secondary'}>
                    {m.active ? 'Dang hien' : 'Da an'}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => openEdit(m)}>
                      Sua
                    </Button>
                    <Button
                      size="sm"
                      variant={m.active ? 'secondary' : 'default'}
                      onClick={() => toggleMut.mutate(m.id)}
                      disabled={toggleMut.isPending}
                    >
                      {m.active ? 'An' : 'Hien'}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? 'Sua dong xe' : 'Them dong xe'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label>Ten dong xe</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <Label>Danh muc</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="scooter">Xe ga</option>
                <option value="motorbike">Xe so / con</option>
              </select>
            </div>
            <div>
              <Label>Gia co ban (VND)</Label>
              <Input
                type="number"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="VD: 32500000"
              />
            </div>
            <div>
              <Label>Thu tu hien thi</Label>
              <Input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeDialog}>
                Huy
              </Button>
              <Button type="submit" disabled={isPending}>
                {editingId ? 'Luu' : 'Them'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
