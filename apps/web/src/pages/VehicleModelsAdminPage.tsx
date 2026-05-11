import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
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
import {
  useModelsWithVariants,
  useCreateVariant,
  useUpdateVariant,
  useDeleteVariant,
  type ModelWithVariants,
  type Variant,
} from '@/hooks/useCatalog';

const CATEGORY_LABELS: Record<string, string> = {
  scooter: 'Xe ga',
  motorbike: 'Xe số / côn',
};

function formatVND(n: number | null) {
  if (n == null) return '—';
  return n.toLocaleString('vi-VN') + ' đ';
}

interface ModelFormState {
  name: string;
  category: string;
  basePrice: string;
  sortOrder: string;
}

interface VariantFormState {
  color: string;
  sku: string;
  priceOverride: string;
  sortOrder: string;
  active: boolean;
}

const SKU_RE = /^[A-Z0-9-]+$/;

export function VehicleModelsAdminPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useModelsWithVariants();

  // Model dialog state
  const [modelDialogOpen, setModelDialogOpen] = useState(false);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [modelForm, setModelForm] = useState<ModelFormState>({
    name: '',
    category: 'scooter',
    basePrice: '',
    sortOrder: '0',
  });

  const createModelMut = useMutation({
    mutationFn: (body: object) => api.post<{ model: ModelWithVariants }>('/vehicle-models', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog', 'models'] });
      closeModelDialog();
    },
  });
  const updateModelMut = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api.patch(`/vehicle-models/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog', 'models'] });
      closeModelDialog();
    },
  });
  const toggleModelMut = useMutation({
    mutationFn: (id: string) => api.patch(`/vehicle-models/${id}/toggle-active`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });

  // Variant dialog state
  const [variantDialogOpen, setVariantDialogOpen] = useState(false);
  const [variantModelId, setVariantModelId] = useState<string | null>(null);
  const [editingVariant, setEditingVariant] = useState<Variant | null>(null);
  const [variantForm, setVariantForm] = useState<VariantFormState>({
    color: '',
    sku: '',
    priceOverride: '',
    sortOrder: '0',
    active: true,
  });

  const createVariantMut = useCreateVariant(variantModelId ?? '');
  const updateVariantMut = useUpdateVariant();
  const deleteVariantMut = useDeleteVariant();

  // Expand state
  const [expandedId, setExpandedId] = useState<string | null>(null);

  function openCreateModel() {
    setEditingModelId(null);
    setModelForm({ name: '', category: 'scooter', basePrice: '', sortOrder: '0' });
    setModelDialogOpen(true);
  }

  function openEditModel(m: ModelWithVariants) {
    setEditingModelId(m.id);
    setModelForm({
      name: m.name,
      category: m.category ?? 'scooter',
      basePrice: m.basePrice?.toString() ?? '',
      sortOrder: m.sortOrder.toString(),
    });
    setModelDialogOpen(true);
  }

  function closeModelDialog() {
    setModelDialogOpen(false);
    setEditingModelId(null);
  }

  function submitModel(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      name: modelForm.name,
      category: modelForm.category,
      basePrice: modelForm.basePrice ? parseInt(modelForm.basePrice, 10) : null,
      sortOrder: parseInt(modelForm.sortOrder, 10) || 0,
    };
    if (editingModelId) updateModelMut.mutate({ id: editingModelId, ...body });
    else createModelMut.mutate(body);
  }

  function openCreateVariant(modelId: string) {
    setVariantModelId(modelId);
    setEditingVariant(null);
    setVariantForm({ color: '', sku: '', priceOverride: '', sortOrder: '0', active: true });
    setVariantDialogOpen(true);
  }

  function openEditVariant(v: Variant) {
    setVariantModelId(v.modelId);
    setEditingVariant(v);
    setVariantForm({
      color: v.color,
      sku: v.sku,
      priceOverride: v.priceOverride?.toString() ?? '',
      sortOrder: v.sortOrder.toString(),
      active: v.active,
    });
    setVariantDialogOpen(true);
  }

  function closeVariantDialog() {
    setVariantDialogOpen(false);
    setEditingVariant(null);
    setVariantModelId(null);
  }

  function submitVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!SKU_RE.test(variantForm.sku)) return;
    const body = {
      color: variantForm.color,
      sku: variantForm.sku,
      priceOverride: variantForm.priceOverride ? parseInt(variantForm.priceOverride, 10) : null,
      sortOrder: parseInt(variantForm.sortOrder, 10) || 0,
      active: variantForm.active,
    };
    if (editingVariant) {
      updateVariantMut.mutate(
        { id: editingVariant.id, ...body },
        { onSuccess: closeVariantDialog },
      );
    } else {
      createVariantMut.mutate(body, { onSuccess: closeVariantDialog });
    }
  }

  function deleteVariant(v: Variant) {
    if (!window.confirm(`Xóa biến thể "${v.color}" (${v.sku})?`)) return;
    deleteVariantMut.mutate(v.id);
  }

  const isModelPending = createModelMut.isPending || updateModelMut.isPending;
  const isVariantPending = createVariantMut.isPending || updateVariantMut.isPending;
  const skuInvalid = variantForm.sku.length > 0 && !SKU_RE.test(variantForm.sku);

  function VariantsPanel({ model }: { model: ModelWithVariants }) {
    return (
      <Card className="mt-2 ml-0 md:ml-6 p-3 bg-muted/40">
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-semibold text-sm">Biến thể ({model.variants.length})</h4>
          <Button size="sm" onClick={() => openCreateVariant(model.id)}>
            <Plus className="mr-1 h-3 w-3" />
            Thêm biến thể
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground border-b">
                <th className="py-2">Màu</th>
                <th className="py-2">SKU</th>
                <th className="py-2 text-right">Giá riêng</th>
                <th className="py-2 text-center">Thứ tự</th>
                <th className="py-2 text-center">Trạng thái</th>
                <th className="py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {model.variants.map((v) => (
                <tr key={v.id} className="border-t">
                  <td className="py-2">{v.color}</td>
                  <td className="font-mono text-xs py-2">{v.sku}</td>
                  <td className="py-2 text-right">
                    {v.priceOverride != null ? (
                      formatVND(v.priceOverride)
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-2 text-center">{v.sortOrder}</td>
                  <td className="py-2 text-center">
                    {v.active ? (
                      <Badge variant="success">Đang bán</Badge>
                    ) : (
                      <Badge variant="secondary">Tạm dừng</Badge>
                    )}
                  </td>
                  <td className="py-2 text-right space-x-1">
                    <Button size="icon" variant="ghost" onClick={() => openEditVariant(v)}>
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => deleteVariant(v)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </td>
                </tr>
              ))}
              {model.variants.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-muted-foreground py-3">
                    Chưa có biến thể nào
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-semibold">Quản lý dòng xe</h1>
        <Button onClick={openCreateModel} size="sm" className="md:size-default">
          <Plus className="mr-1 h-4 w-4" />
          <span className="hidden sm:inline">Thêm dòng xe</span>
          <span className="sm:hidden">Thêm</span>
        </Button>
      </div>

      {isLoading && <p className="text-muted-foreground">Đang tải...</p>}

      {/* Mobile cards */}
      <div className="flex flex-col gap-3 md:hidden">
        {(data?.models ?? []).map((m) => (
          <div key={m.id}>
            <Card className={`p-4 ${!m.active ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{m.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {m.category ? CATEGORY_LABELS[m.category] ?? m.category : '—'}
                  </div>
                </div>
                <Badge variant={m.active ? 'success' : 'secondary'}>
                  {m.active ? 'Đang hiện' : 'Đã ẩn'}
                </Badge>
              </div>
              <div className="mt-2 text-sm font-medium">{formatVND(m.basePrice)}</div>
              <div className="mt-3 flex gap-2 flex-wrap">
                <Button size="sm" variant="outline" onClick={() => openEditModel(m)}>
                  <Pencil className="mr-1 h-3 w-3" />
                  Sửa
                </Button>
                <Button
                  size="sm"
                  variant={m.active ? 'secondary' : 'default'}
                  onClick={() => toggleModelMut.mutate(m.id)}
                  disabled={toggleModelMut.isPending}
                >
                  {m.active ? 'Ẩn' : 'Hiện'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setExpandedId(expandedId === m.id ? null : m.id)}
                >
                  {expandedId === m.id ? (
                    <ChevronDown className="mr-1 h-3 w-3" />
                  ) : (
                    <ChevronRight className="mr-1 h-3 w-3" />
                  )}
                  Biến thể ({m.variants.length})
                </Button>
              </div>
            </Card>
            {expandedId === m.id && <VariantsPanel model={m} />}
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium w-8"></th>
              <th className="px-4 py-3 text-left font-medium">Tên</th>
              <th className="px-4 py-3 text-left font-medium">Danh mục</th>
              <th className="px-4 py-3 text-right font-medium">Giá cơ bản</th>
              <th className="px-4 py-3 text-center font-medium">Thứ tự</th>
              <th className="px-4 py-3 text-center font-medium">Trạng thái</th>
              <th className="px-4 py-3 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {(data?.models ?? []).map((m) => (
              <React.Fragment key={m.id}>
                <tr
                  className={`border-t transition-colors hover:bg-muted/30 ${!m.active ? 'opacity-50' : ''}`}
                >
                  <td className="px-2 py-3 text-center">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setExpandedId(expandedId === m.id ? null : m.id)}
                    >
                      {expandedId === m.id ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </Button>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {m.name}{' '}
                    <span className="text-xs text-muted-foreground ml-1">({m.variants.length} màu)</span>
                  </td>
                  <td className="px-4 py-3">
                    {m.category ? CATEGORY_LABELS[m.category] ?? m.category : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">{formatVND(m.basePrice)}</td>
                  <td className="px-4 py-3 text-center">{m.sortOrder}</td>
                  <td className="px-4 py-3 text-center">
                    <Badge variant={m.active ? 'success' : 'secondary'}>
                      {m.active ? 'Đang hiện' : 'Đã ẩn'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEditModel(m)}>
                        Sửa
                      </Button>
                      <Button
                        size="sm"
                        variant={m.active ? 'secondary' : 'default'}
                        onClick={() => toggleModelMut.mutate(m.id)}
                        disabled={toggleModelMut.isPending}
                      >
                        {m.active ? 'Ẩn' : 'Hiện'}
                      </Button>
                    </div>
                  </td>
                </tr>
                {expandedId === m.id && (
                  <tr>
                    <td colSpan={7} className="px-4 py-2 bg-muted/20">
                      <VariantsPanel model={m} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Model dialog */}
      <Dialog open={modelDialogOpen} onOpenChange={setModelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingModelId ? 'Sửa dòng xe' : 'Thêm dòng xe'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitModel} className="space-y-4">
            <div>
              <Label>Tên dòng xe</Label>
              <Input
                value={modelForm.name}
                onChange={(e) => setModelForm({ ...modelForm, name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Danh mục</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={modelForm.category}
                onChange={(e) => setModelForm({ ...modelForm, category: e.target.value })}
              >
                <option value="scooter">Xe ga</option>
                <option value="motorbike">Xe số / côn</option>
              </select>
            </div>
            <div>
              <Label>Giá cơ bản (VND)</Label>
              <Input
                type="number"
                value={modelForm.basePrice}
                onChange={(e) => setModelForm({ ...modelForm, basePrice: e.target.value })}
                placeholder="VD: 32500000"
              />
            </div>
            <div>
              <Label>Thứ tự hiển thị</Label>
              <Input
                type="number"
                value={modelForm.sortOrder}
                onChange={(e) => setModelForm({ ...modelForm, sortOrder: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeModelDialog}>
                Huỷ
              </Button>
              <Button type="submit" disabled={isModelPending}>
                {editingModelId ? 'Lưu' : 'Thêm'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Variant dialog */}
      <Dialog open={variantDialogOpen} onOpenChange={setVariantDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingVariant ? 'Sửa biến thể' : 'Thêm biến thể'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitVariant} className="space-y-4">
            <div>
              <Label>Màu</Label>
              <Input
                value={variantForm.color}
                onChange={(e) => setVariantForm({ ...variantForm, color: e.target.value })}
                required
                placeholder="VD: Đen, Trắng, Đỏ..."
              />
            </div>
            <div>
              <Label>SKU</Label>
              <Input
                value={variantForm.sku}
                onChange={(e) =>
                  setVariantForm({ ...variantForm, sku: e.target.value.toUpperCase() })
                }
                required
                placeholder="VD: KLARA-S-DEN"
              />
              {skuInvalid && (
                <p className="text-destructive text-xs mt-1">
                  SKU chỉ chứa chữ in hoa, số và dấu gạch ngang.
                </p>
              )}
            </div>
            <div>
              <Label>Giá riêng (để trống dùng giá cơ bản)</Label>
              <Input
                type="number"
                value={variantForm.priceOverride}
                onChange={(e) => setVariantForm({ ...variantForm, priceOverride: e.target.value })}
              />
            </div>
            <div>
              <Label>Thứ tự</Label>
              <Input
                type="number"
                value={variantForm.sortOrder}
                onChange={(e) => setVariantForm({ ...variantForm, sortOrder: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={variantForm.active}
                onChange={(e) => setVariantForm({ ...variantForm, active: e.target.checked })}
              />
              Đang bán
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeVariantDialog}>
                Huỷ
              </Button>
              <Button type="submit" disabled={isVariantPending || skuInvalid}>
                {editingVariant ? 'Lưu' : 'Thêm'}
              </Button>
            </div>
            {(createVariantMut.error || updateVariantMut.error) && (
              <div className="text-destructive text-sm">
                {((createVariantMut.error || updateVariantMut.error) as Error).message}
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
