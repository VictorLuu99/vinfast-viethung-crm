import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  useAccessories,
  useCreateAccessory,
  useUpdateAccessory,
  useDeleteAccessory,
  type Accessory,
} from '@/hooks/useCatalog';

function formatVND(n: number) {
  return n.toLocaleString('vi-VN') + ' đ';
}

type FormState = Omit<Accessory, 'id'>;

export function AccessoriesAdminPage() {
  const [q, setQ] = useState('');
  const { data, isLoading } = useAccessories(q || undefined);
  const create = useCreateAccessory();
  const update = useUpdateAccessory();
  const remove = useDeleteAccessory();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Accessory | null>(null);
  const [form, setForm] = useState<FormState>({
    sku: '',
    name: '',
    category: null,
    basePrice: 0,
    description: null,
    active: true,
    sortOrder: 0,
  });

  function reset() {
    setForm({
      sku: '',
      name: '',
      category: null,
      basePrice: 0,
      description: null,
      active: true,
      sortOrder: 0,
    });
    setEditing(null);
  }

  function openCreate() {
    reset();
    setOpen(true);
  }

  function openEdit(a: Accessory) {
    setEditing(a);
    setForm({
      sku: a.sku,
      name: a.name,
      category: a.category,
      basePrice: a.basePrice,
      description: a.description,
      active: a.active,
      sortOrder: a.sortOrder,
    });
    setOpen(true);
  }

  function submit() {
    if (!form.sku || !form.name) return;
    if (editing) {
      update.mutate({ id: editing.id, ...form }, { onSuccess: () => setOpen(false) });
    } else {
      create.mutate(form, { onSuccess: () => setOpen(false) });
    }
  }

  function onDelete(a: Accessory) {
    if (!window.confirm(`Xóa phụ kiện "${a.name}"?`)) return;
    remove.mutate(a.id);
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Phụ kiện</h1>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4 mr-2" />
          Thêm phụ kiện
        </Button>
      </div>

      <Input
        placeholder="Tìm SKU hoặc tên..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="max-w-sm"
      />

      {isLoading && <div className="text-muted-foreground">Đang tải...</div>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground border-b">
              <th className="py-2">SKU</th>
              <th className="py-2">Tên</th>
              <th className="py-2">Danh mục</th>
              <th className="py-2">Giá</th>
              <th className="py-2">Trạng thái</th>
              <th className="py-2 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {data?.accessories.map((a) => (
              <tr key={a.id} className="border-t">
                <td className="font-mono text-xs py-2">{a.sku}</td>
                <td className="py-2">{a.name}</td>
                <td className="py-2">{a.category ?? '—'}</td>
                <td className="py-2">{formatVND(a.basePrice)}</td>
                <td className="py-2">
                  {a.active ? <Badge>Đang bán</Badge> : <Badge variant="secondary">Tạm dừng</Badge>}
                </td>
                <td className="py-2 text-right space-x-1">
                  <Button size="icon" variant="ghost" onClick={() => openEdit(a)}>
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => onDelete(a)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </td>
              </tr>
            ))}
            {!isLoading && (data?.accessories.length ?? 0) === 0 && (
              <tr>
                <td colSpan={6} className="text-center text-muted-foreground py-4">
                  Không có phụ kiện nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Sửa phụ kiện' : 'Thêm phụ kiện'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>SKU</Label>
              <Input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
                placeholder="VD: HELMET-RED"
              />
            </div>
            <div>
              <Label>Tên</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Danh mục</Label>
              <Input
                value={form.category ?? ''}
                onChange={(e) => setForm({ ...form, category: e.target.value || null })}
                placeholder="VD: mũ bảo hiểm"
              />
            </div>
            <div>
              <Label>Giá (VND)</Label>
              <Input
                type="number"
                value={form.basePrice}
                onChange={(e) => setForm({ ...form, basePrice: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label>Mô tả</Label>
              <Input
                value={form.description ?? ''}
                onChange={(e) => setForm({ ...form, description: e.target.value || null })}
              />
            </div>
            <Button onClick={submit} disabled={create.isPending || update.isPending}>
              {create.isPending || update.isPending ? 'Đang lưu...' : 'Lưu'}
            </Button>
            {(create.error || update.error) && (
              <div className="text-destructive text-sm">
                {((create.error || update.error) as Error).message}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
