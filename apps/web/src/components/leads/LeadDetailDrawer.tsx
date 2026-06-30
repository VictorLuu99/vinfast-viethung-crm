import { useLeadDetail, useAcceptLead, useAssignLead } from '@/hooks/useLeads';
import { useSalesWithLoad, useMarketingUsers } from '@/hooks/useSales';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { STATUS_LABELS, STATUS_COLORS, PRIORITY_EMOJI, PRIORITY_LABEL } from './status';
import { cn } from '@/lib/utils';
import { ActivityTimeline } from './ActivityTimeline';
import { StatusChangePopover } from './StatusChangePopover';
import { ClosePurchaseDialog } from './ClosePurchaseDialog';
import { AddNoteDialog } from './AddNoteDialog';
import { EditLeadDialog } from './EditLeadDialog';
import { useAuth } from '@/hooks/useAuth';
import { CheckCircle2, Phone, MapPin } from 'lucide-react';

interface Props {
  leadId: string | null;
  onClose: () => void;
}

export function LeadDetailDrawer({ leadId, onClose }: Props) {
  const { data, isLoading } = useLeadDetail(leadId);
  const { user } = useAuth();
  const accept = useAcceptLead(leadId ?? '');

  const open = !!leadId;
  const canUpdate =
    user?.role === 'super_admin' ||
    user?.role === 'marketing' ||
    (user?.role === 'admin' && user.branchId === data?.lead?.branchId) ||
    (user?.role === 'sale' && user.id === data?.lead?.assignedSaleId);

  // canEditLeadInfo (mirror of API access.ts) — gates the "Sửa thông tin" panel.
  const canEditInfo =
    user?.role === 'super_admin' ||
    user?.role === 'marketing' ||
    (user?.role === 'admin' && user.branchId === data?.lead?.branchId) ||
    (user?.role === 'sale' && user.id === data?.lead?.assignedSaleId);

  const canAssign =
    user?.role === 'super_admin' ||
    user?.role === 'marketing' ||
    (user?.role === 'admin' && data?.lead?.branchId === user.branchId);
  // Note: useAssignLead URL is built inside its mutationFn, so passing '' is safe — it
  // only fires when canAssign is true and data is loaded (the JSX guards both).
  const assignMutation = useAssignLead(data?.lead?.id ?? '');
  const sales = useSalesWithLoad();
  const marketing = useMarketingUsers();
  const [assignOpen, setAssignOpen] = useState(false);
  const [pickedSale, setPickedSale] = useState('');

  const mktName = data?.lead?.assignedMktId
    ? (marketing.data?.users ?? []).find((m) => m.id === data.lead.assignedMktId)?.displayName
    : null;
  const shiftLabel = data?.lead?.shift === 'night' ? '🌙 Ca tối' : '☀️ Ca ngày';

  const visibleSales = (sales.data?.sales ?? [])
    .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
    .sort((a, b) => a.activeLeadCount - b.activeLeadCount);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Chi tiết Lead</SheetTitle>
        </SheetHeader>
        {isLoading && (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            Đang tải...
          </div>
        )}
        {data && (
          <div className="space-y-4">
            {/* Customer info card */}
            <div className="rounded-xl bg-muted/40 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold truncate">
                    {PRIORITY_EMOJI[data.lead.priority]} {data.customer?.fullName ?? '—'}
                  </h2>
                  <div className="flex items-center gap-1.5 mt-1 text-sm text-muted-foreground">
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-mono">{data.customer?.phone}</span>
                  </div>
                  {data.customer?.area && (
                    <div className="flex items-center gap-1.5 mt-0.5 text-sm text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span>{data.customer.area}</span>
                    </div>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <Badge className={cn(STATUS_COLORS[data.lead.status])}>
                    {STATUS_LABELS[data.lead.status]}
                  </Badge>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {PRIORITY_LABEL[data.lead.priority]}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>MKT: {mktName ?? '—'}</span>
                <span>{shiftLabel}</span>
              </div>
            </div>

            {canEditInfo && data?.lead && (
              <EditLeadDialog
                lead={{
                  id: data.lead.id,
                  assignedMktId: data.lead.assignedMktId ?? null,
                  shift: data.lead.shift ?? 'day',
                  sourceId: data.lead.sourceId ?? null,
                  priority: data.lead.priority,
                  adminNote: data.lead.adminNote ?? null,
                }}
              />
            )}

            {canAssign && data?.lead ? (
              data.lead.assignedSaleId === null ? (
                <div className="rounded-md border border-yellow-300 bg-yellow-50 p-3">
                  <p className="text-sm text-yellow-900">⚠ Lead này chưa có Sale phụ trách</p>
                  {!assignOpen ? (
                    <Button size="sm" className="mt-2" onClick={() => setAssignOpen(true)}>
                      Gán Sale
                    </Button>
                  ) : visibleSales.length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Không có Sale active ở chi nhánh này. Liên hệ Super Admin.
                    </p>
                  ) : (
                    <SaleAssignControls
                      visibleSales={visibleSales}
                      pickedSale={pickedSale}
                      setPickedSale={setPickedSale}
                      isPending={assignMutation.isPending}
                      onConfirm={async () => {
                        await assignMutation.mutateAsync(pickedSale);
                        setAssignOpen(false);
                        setPickedSale('');
                      }}
                      className="mt-2"
                    />
                  )}
                </div>
              ) : !assignOpen ? (
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline"
                  onClick={() => setAssignOpen(true)}
                >
                  Gán lại Sale
                </button>
              ) : (
                <div className="rounded-md border bg-muted/30 p-3">
                  {visibleSales.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Không có Sale active ở chi nhánh này.
                    </p>
                  ) : (
                    <SaleAssignControls
                      visibleSales={visibleSales}
                      pickedSale={pickedSale}
                      setPickedSale={setPickedSale}
                      isPending={assignMutation.isPending}
                      onConfirm={async () => {
                        await assignMutation.mutateAsync(pickedSale);
                        setAssignOpen(false);
                        setPickedSale('');
                      }}
                    />
                  )}
                </div>
              )
            ) : null}

            {data.lead.status === 'uncontacted' && canUpdate && (
              <Button
                onClick={() => accept.mutate()}
                disabled={accept.isPending}
                className="w-full gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                Tiếp nhận
              </Button>
            )}

            {canUpdate &&
              data.lead.status !== 'uncontacted' &&
              data.lead.status !== 'purchased' &&
              data.lead.status !== 'lost' && (
                <div className="flex flex-wrap gap-2">
                  <StatusChangePopover leadId={data.lead.id} currentStatus={data.lead.status} />
                  <AddNoteDialog leadId={data.lead.id} type="sale" />
                  <ClosePurchaseDialog leadId={data.lead.id} />
                </div>
              )}

            {data.lead.saleNote && (
              <div>
                <div className="text-sm font-medium mb-1">Ghi chú Sale</div>
                <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">
                  {data.lead.saleNote}
                </p>
              </div>
            )}
            {data.lead.adminNote && (
              <div>
                <div className="text-sm font-medium mb-1">Ghi chú Admin</div>
                <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">
                  {data.lead.adminNote}
                </p>
              </div>
            )}

            <ActivityTimeline activities={data.activities ?? []} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

interface SaleOption {
  id: string;
  displayName: string;
  activeLeadCount: number;
}

interface SaleAssignControlsProps {
  visibleSales: SaleOption[];
  pickedSale: string;
  setPickedSale: (v: string) => void;
  isPending: boolean;
  onConfirm: () => void;
  className?: string;
}

function SaleAssignControls({
  visibleSales,
  pickedSale,
  setPickedSale,
  isPending,
  onConfirm,
  className,
}: SaleAssignControlsProps) {
  return (
    <div className={cn('flex gap-2', className)}>
      <select
        className="rounded border px-2 py-1 text-sm"
        value={pickedSale}
        onChange={(e) => setPickedSale(e.target.value)}
      >
        <option value="">— Chọn Sale —</option>
        {visibleSales.map((s) => (
          <option key={s.id} value={s.id}>
            {s.displayName} (đang chăm {s.activeLeadCount})
          </option>
        ))}
      </select>
      <Button size="sm" disabled={!pickedSale || isPending} onClick={onConfirm}>
        Xác nhận
      </Button>
    </div>
  );
}
