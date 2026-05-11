import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Users, ArrowLeft, Pencil, Plus, Trash2, CheckCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import {
  useCustomerDetail,
  useUpdateCustomer,
  useCreateDocument,
  useDeleteDocument,
  useCreateMaintenance,
  useUpdateMaintenance,
  useCompleteMaintenance,
  useDeleteMaintenance,
  type Customer,
  type CustomerDocument,
  type CustomerMaintenance,
  type CustomerSegment,
} from '@/hooks/useCustomers';

const SEGMENT_LABEL: Record<CustomerSegment, string> = {
  normal: 'Thường',
  vip: 'VIP',
};

const DOC_TYPE_LABEL: Record<string, string> = {
  cmnd: 'CMND/CCCD',
  contract: 'Hợp đồng',
  other: 'Khác',
};

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('vi-VN');
}

function formatDateTime(ts: number) {
  return new Date(ts).toLocaleString('vi-VN');
}

type TabKey = 'overview' | 'leads' | 'orders' | 'documents' | 'maintenance';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Tổng quan' },
  { key: 'leads', label: 'Lead' },
  { key: 'orders', label: 'Đơn hàng' },
  { key: 'documents', label: 'Tài liệu' },
  { key: 'maintenance', label: 'Bảo dưỡng' },
];

interface Props {
  id: string;
}

export function CustomerDetailPage({ id }: Props) {
  const { user } = useAuth();
  const canWrite = user?.role === 'super_admin' || user?.role === 'admin' || user?.role === 'sale';

  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  const { data, isLoading, error } = useCustomerDetail(id);

  if (isLoading) return <div className="text-muted-foreground text-sm p-4">Đang tải...</div>;
  if (error || !data)
    return <div className="text-destructive text-sm p-4">Không tìm thấy khách hàng</div>;

  const { customer, leads, orders, documents, maintenance } = data;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link to="/customers" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Danh sách
        </Link>
      </div>

      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">{customer.fullName ?? customer.phone}</h1>
            <div className="text-sm text-muted-foreground">{customer.phone}</div>
          </div>
          <Badge variant={customer.segment === 'vip' ? 'default' : 'secondary'}>
            {SEGMENT_LABEL[customer.segment]}
          </Badge>
          {customer.hasPurchased && (
            <Badge variant="outline" className="text-emerald-700 border-emerald-300">
              Đã mua
            </Badge>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b flex gap-0 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              activeTab === tab.key
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
            {tab.key === 'leads' && leads.length > 0 && (
              <span className="ml-1 text-xs text-muted-foreground">({leads.length})</span>
            )}
            {tab.key === 'orders' && orders.length > 0 && (
              <span className="ml-1 text-xs text-muted-foreground">({orders.length})</span>
            )}
            {tab.key === 'documents' && documents.length > 0 && (
              <span className="ml-1 text-xs text-muted-foreground">({documents.length})</span>
            )}
            {tab.key === 'maintenance' && maintenance.length > 0 && (
              <span className="ml-1 text-xs text-muted-foreground">({maintenance.length})</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div>
        {activeTab === 'overview' && (
          <OverviewTab customer={customer} customerId={id} canWrite={canWrite} />
        )}
        {activeTab === 'leads' && <LeadsTab leads={leads} />}
        {activeTab === 'orders' && <OrdersTab orders={orders} />}
        {activeTab === 'documents' && (
          <DocumentsTab
            customerId={id}
            documents={documents}
            canWrite={canWrite}
            actorId={user?.id ?? ''}
            actorRole={user?.role ?? 'sale'}
          />
        )}
        {activeTab === 'maintenance' && (
          <MaintenanceTab
            customerId={id}
            maintenance={maintenance}
            canWrite={canWrite}
            actorId={user?.id ?? ''}
            actorRole={user?.role ?? 'sale'}
          />
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------------------------------
// Overview tab
// -------------------------------------------------------------------------
function OverviewTab({
  customer,
  customerId,
  canWrite,
}: {
  customer: Customer;
  customerId: string;
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const updateCustomer = useUpdateCustomer();

  const [fullName, setFullName] = useState(customer.fullName ?? '');
  const [area, setArea] = useState(customer.area ?? '');
  const [email, setEmail] = useState(customer.email ?? '');
  const [address, setAddress] = useState(customer.address ?? '');
  const [segment, setSegment] = useState<CustomerSegment>(customer.segment);
  const [notes, setNotes] = useState(customer.notes ?? '');
  const [dob, setDob] = useState(
    customer.dob ? new Date(customer.dob).toISOString().split('T')[0] : '',
  );

  function startEdit() {
    setFullName(customer.fullName ?? '');
    setArea(customer.area ?? '');
    setEmail(customer.email ?? '');
    setAddress(customer.address ?? '');
    setSegment(customer.segment);
    setNotes(customer.notes ?? '');
    setDob(customer.dob ? new Date(customer.dob).toISOString().split('T')[0] : '');
    setEditing(true);
  }

  function save() {
    updateCustomer.mutate(
      {
        id: customerId,
        body: {
          fullName: fullName || undefined,
          area: area || null,
          email: email || null,
          address: address || null,
          segment,
          notes: notes || null,
          dob: dob ? new Date(dob).getTime() : null,
        },
      },
      { onSuccess: () => setEditing(false) },
    );
  }

  if (editing) {
    return (
      <div className="space-y-3 max-w-lg">
        <div>
          <Label>Họ tên</Label>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div>
          <Label>Số điện thoại</Label>
          <Input value={customer.phone} disabled className="bg-muted" />
        </div>
        <div>
          <Label>Email</Label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@example.com"
          />
        </div>
        <div>
          <Label>Ngày sinh</Label>
          <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        </div>
        <div>
          <Label>Khu vực</Label>
          <Input value={area} onChange={(e) => setArea(e.target.value)} />
        </div>
        <div>
          <Label>Địa chỉ</Label>
          <Input value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div>
          <Label>Phân khúc</Label>
          <select
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            value={segment}
            onChange={(e) => setSegment(e.target.value as CustomerSegment)}
          >
            <option value="normal">Thường</option>
            <option value="vip">VIP</option>
          </select>
        </div>
        <div>
          <Label>Ghi chú</Label>
          <textarea
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[80px] resize-y"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing(false)}>
            Huỷ
          </Button>
          <Button onClick={save} disabled={updateCustomer.isPending}>
            {updateCustomer.isPending ? 'Đang lưu...' : 'Lưu'}
          </Button>
        </div>
        {updateCustomer.error && (
          <div className="text-destructive text-sm">{(updateCustomer.error as Error).message}</div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 max-w-lg">
      {canWrite && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={startEdit}>
            <Pencil className="h-3 w-3 mr-1" /> Sửa
          </Button>
        </div>
      )}
      <InfoRow label="Họ tên" value={customer.fullName ?? '—'} />
      <InfoRow label="SĐT" value={customer.phone} />
      <InfoRow label="Email" value={customer.email ?? '—'} />
      <InfoRow
        label="Ngày sinh"
        value={customer.dob ? formatDate(customer.dob) : '—'}
      />
      <InfoRow label="Khu vực" value={customer.area ?? '—'} />
      <InfoRow label="Địa chỉ" value={customer.address ?? '—'} />
      <InfoRow label="Phân khúc" value={SEGMENT_LABEL[customer.segment]} />
      <InfoRow label="Tổng lead" value={String(customer.totalLeads)} />
      <InfoRow label="Đã mua xe" value={customer.hasPurchased ? 'Có' : 'Chưa'} />
      <InfoRow label="Ghi chú" value={customer.notes ?? '—'} />
      <InfoRow label="Lần đầu thấy" value={formatDateTime(customer.firstSeenAt)} />
      <InfoRow label="Lần cuối thấy" value={formatDateTime(customer.lastSeenAt)} />
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="w-32 text-muted-foreground shrink-0">{label}:</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

// -------------------------------------------------------------------------
// Leads tab
// -------------------------------------------------------------------------
function LeadsTab({ leads }: { leads: any[] }) {
  if (!leads.length) {
    return <div className="text-muted-foreground text-sm py-4">Chưa có lead nào</div>;
  }
  return (
    <div className="space-y-2">
      {leads.map((l) => (
        <div
          key={l.id}
          className="flex items-center justify-between rounded-lg border p-3 text-sm"
        >
          <div>
            <span className="font-medium">{l.status}</span>
            <span className="ml-2 text-muted-foreground text-xs">
              CN: {l.branchId ?? '—'}
            </span>
          </div>
          <Link
            to="/leads"
            className="text-primary text-xs hover:underline"
          >
            Xem lead
          </Link>
        </div>
      ))}
    </div>
  );
}

// -------------------------------------------------------------------------
// Orders tab
// -------------------------------------------------------------------------
function OrdersTab({ orders }: { orders: any[] }) {
  if (!orders.length) {
    return <div className="text-muted-foreground text-sm py-4">Chưa có đơn hàng nào</div>;
  }
  return (
    <div className="space-y-2">
      {orders.map((o) => (
        <div
          key={o.id}
          className="flex items-center justify-between rounded-lg border p-3 text-sm"
        >
          <div>
            <span className="font-mono text-xs">{o.code}</span>
            <span className="ml-2 font-medium">{o.status}</span>
          </div>
          <Link
            to="/orders"
            className="text-primary text-xs hover:underline"
          >
            Xem đơn
          </Link>
        </div>
      ))}
    </div>
  );
}

// -------------------------------------------------------------------------
// Documents tab
// -------------------------------------------------------------------------
function DocumentsTab({
  customerId,
  documents,
  canWrite,
  actorId,
  actorRole,
}: {
  customerId: string;
  documents: CustomerDocument[];
  canWrite: boolean;
  actorId: string;
  actorRole: string;
}) {
  const [showDialog, setShowDialog] = useState(false);
  const [docType, setDocType] = useState<'cmnd' | 'contract' | 'other'>('cmnd');
  const [docUrl, setDocUrl] = useState('');
  const [docNote, setDocNote] = useState('');

  const createDoc = useCreateDocument(customerId);
  const deleteDoc = useDeleteDocument(customerId);

  function submitCreate() {
    if (!docUrl.trim()) return;
    createDoc.mutate(
      { type: docType, url: docUrl.trim(), note: docNote || null },
      {
        onSuccess: () => {
          setShowDialog(false);
          setDocUrl('');
          setDocNote('');
        },
      },
    );
  }

  function canDelete(doc: CustomerDocument) {
    return actorRole === 'super_admin' || actorRole === 'admin' || doc.createdBy === actorId;
  }

  return (
    <div className="space-y-3">
      {canWrite && (
        <Button size="sm" onClick={() => setShowDialog(true)}>
          <Plus className="h-3 w-3 mr-1" /> Thêm tài liệu
        </Button>
      )}

      {documents.length === 0 && (
        <div className="text-muted-foreground text-sm py-2">Chưa có tài liệu nào</div>
      )}

      <div className="space-y-2">
        {documents.map((doc) => (
          <div key={doc.id} className="flex items-start justify-between rounded-lg border p-3 text-sm gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{DOC_TYPE_LABEL[doc.type] ?? doc.type}</div>
              <a
                href={doc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary text-xs hover:underline truncate block"
              >
                {doc.url}
              </a>
              {doc.note && <div className="text-xs text-muted-foreground mt-0.5">{doc.note}</div>}
              <div className="text-xs text-muted-foreground">{formatDateTime(doc.createdAt)}</div>
            </div>
            {canDelete(doc) && (
              <Button
                size="icon"
                variant="ghost"
                className="text-destructive hover:text-destructive shrink-0"
                onClick={() => {
                  if (window.confirm('Xoá tài liệu này?')) {
                    deleteDoc.mutate(doc.id);
                  }
                }}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            )}
          </div>
        ))}
      </div>

      <Dialog open={showDialog} onOpenChange={(o) => !o && setShowDialog(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm tài liệu</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Loại tài liệu</Label>
              <select
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={docType}
                onChange={(e) => setDocType(e.target.value as any)}
              >
                <option value="cmnd">CMND/CCCD</option>
                <option value="contract">Hợp đồng</option>
                <option value="other">Khác</option>
              </select>
            </div>
            <div>
              <Label>URL tài liệu *</Label>
              <Input
                value={docUrl}
                onChange={(e) => setDocUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div>
              <Label>Ghi chú</Label>
              <textarea
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[60px] resize-y"
                value={docNote}
                onChange={(e) => setDocNote(e.target.value)}
                placeholder="Ghi chú (tuỳ chọn)"
                maxLength={500}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowDialog(false)}>
                Huỷ
              </Button>
              <Button onClick={submitCreate} disabled={!docUrl.trim() || createDoc.isPending}>
                {createDoc.isPending ? 'Đang lưu...' : 'Thêm'}
              </Button>
            </div>
            {createDoc.error && (
              <div className="text-destructive text-sm">{(createDoc.error as Error).message}</div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// -------------------------------------------------------------------------
// Maintenance tab
// -------------------------------------------------------------------------
function MaintenanceTab({
  customerId,
  maintenance,
  canWrite,
  actorId,
  actorRole,
}: {
  customerId: string;
  maintenance: CustomerMaintenance[];
  canWrite: boolean;
  actorId: string;
  actorRole: string;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('');
  const [km, setKm] = useState('');
  const [notes, setNotes] = useState('');

  const createMaint = useCreateMaintenance(customerId);
  const completeMaint = useCompleteMaintenance(customerId);
  const deleteMaint = useDeleteMaintenance(customerId);

  function submitCreate() {
    if (!scheduledDate) return;
    const scheduledAt = new Date(scheduledDate).getTime();
    createMaint.mutate(
      { scheduledAt, km: km ? parseInt(km, 10) : null, notes: notes || null },
      {
        onSuccess: () => {
          setShowCreate(false);
          setScheduledDate('');
          setKm('');
          setNotes('');
        },
      },
    );
  }

  function canMutate(maint: CustomerMaintenance) {
    return actorRole === 'super_admin' || actorRole === 'admin' || maint.createdBy === actorId;
  }

  return (
    <div className="space-y-3">
      {canWrite && (
        <Button size="sm" onClick={() => setShowCreate(true)}>
          <Plus className="h-3 w-3 mr-1" /> Thêm lịch bảo dưỡng
        </Button>
      )}

      {maintenance.length === 0 && (
        <div className="text-muted-foreground text-sm py-2">Chưa có lịch bảo dưỡng nào</div>
      )}

      <div className="space-y-2">
        {maintenance.map((m) => (
          <div key={m.id} className="rounded-lg border p-3 text-sm space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium">
                {formatDate(m.scheduledAt)}
                {m.km !== null && (
                  <span className="ml-2 text-muted-foreground text-xs">{m.km.toLocaleString()} km</span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {!m.completedAt && canWrite && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-emerald-700 border-emerald-300 hover:bg-emerald-50 h-7 text-xs"
                    onClick={() => {
                      if (window.confirm('Hoàn tất lịch bảo dưỡng này?')) {
                        completeMaint.mutate(m.id);
                      }
                    }}
                  >
                    <CheckCircle className="h-3 w-3 mr-1" /> Hoàn tất
                  </Button>
                )}
                {!m.completedAt && canMutate(m) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-destructive hover:text-destructive h-7 w-7"
                    onClick={() => {
                      if (window.confirm('Xoá lịch bảo dưỡng này?')) {
                        deleteMaint.mutate(m.id);
                      }
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            </div>
            {m.notes && <div className="text-xs text-muted-foreground">{m.notes}</div>}
            {m.completedAt ? (
              <Badge variant="outline" className="text-emerald-700 border-emerald-300 text-xs">
                Đã hoàn tất — {formatDate(m.completedAt)}
              </Badge>
            ) : (
              <Badge variant="secondary" className="text-xs">Chờ</Badge>
            )}
            {m.taskGeneratedAt && (
              <div className="text-xs text-muted-foreground">Task đã tạo: {formatDate(m.taskGeneratedAt)}</div>
            )}
          </div>
        ))}
      </div>

      <Dialog open={showCreate} onOpenChange={(o) => !o && setShowCreate(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm lịch bảo dưỡng</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Ngày bảo dưỡng *</Label>
              <Input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
              />
            </div>
            <div>
              <Label>Số km (tuỳ chọn)</Label>
              <Input
                type="number"
                value={km}
                onChange={(e) => setKm(e.target.value)}
                placeholder="Ví dụ: 10000"
                min="0"
              />
            </div>
            <div>
              <Label>Ghi chú</Label>
              <textarea
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm min-h-[60px] resize-y"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú (tuỳ chọn)"
                maxLength={1000}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowCreate(false)}>
                Huỷ
              </Button>
              <Button onClick={submitCreate} disabled={!scheduledDate || createMaint.isPending}>
                {createMaint.isPending ? 'Đang lưu...' : 'Thêm'}
              </Button>
            </div>
            {createMaint.error && (
              <div className="text-destructive text-sm">
                {(createMaint.error as Error).message}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
