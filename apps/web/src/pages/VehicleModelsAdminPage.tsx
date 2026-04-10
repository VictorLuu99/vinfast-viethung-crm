import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  motorbike: 'Xe số / côn',
};

function formatVND(n: number | null) {
  if (n == null) return '—';
  return n.toLocaleString('vi-VN') + ' đ';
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
        <h1 className="text-xl font-semibold">Quản lý dòng xe</h1>
        <Button onClick={openCreate}>Thêm dòng xe</Button>
      </div>

      {isLoading && <p>Đang tải…</p>}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-2 text-left font-medium">Tên</th>
              <th className="px-4 py-2 text-left font-medium">Danh mục</th>
              <th className="px-4 py-2 text-right font-medium">Giá cơ bản</th>
              <th className="px-4 py-2 text-center font-medium">Thứ tự</th>
              <th className="px-4 py-2 text-center font-medium">Trạng thái</th>
              <th className="px-4 py-2 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {(data?.models ?? []).map((m) => (
              <tr key={m.id} className={m.active ? '' : 'opacity-50'}>
                <td className="px-4 py-2 font-medium">{m.name}</td>
                <td className="px-4 py-2">{m.category ? CATEGORY_LABELS[m.category] ?? m.category : '—'}</td>
                <td className="px-4 py-2 text-right">{formatVND(m.basePrice)}</td>
                <td className="px-4 py-2 text-center">{m.sortOrder}</td>
                <td className="px-4 py-2 text-center">
                  {m.active ? (
                    <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-700">Đang hiện</span>
                  ) : (
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-500">Đã ẩn</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right space-x-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(m)}>
                    Sửa
                  </Button>
                  <Button
                    size="sm"
                    variant={m.active ? 'secondary' : 'default'}
                    onClick={() => toggleMut.mutate(m.id)}
                    disabled={toggleMut.isPending}
                  >
                    {m.active ? 'Ẩn' : 'Hiện'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? 'Sửa dòng xe' : 'Thêm dòng xe'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label>Tên dòng xe</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <Label>Danh mục</Label>
              <select
                className="w-full rounded-md border px-3 py-2 text-sm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="scooter">Xe ga</option>
                <option value="motorbike">Xe số / côn</option>
              </select>
            </div>
            <div>
              <Label>Giá cơ bản (VNĐ)</Label>
              <Input
                type="number"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="VD: 32500000"
              />
            </div>
            <div>
              <Label>Thứ tự hiển thị</Label>
              <Input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button type="submit" disabled={isPending}>
                {editingId ? 'Lưu' : 'Thêm'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
