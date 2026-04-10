import { useLeadDetail, useAcceptLead } from '@/hooks/useLeads';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { STATUS_LABELS, STATUS_COLORS, PRIORITY_EMOJI, PRIORITY_LABEL } from './status';
import { cn } from '@/lib/utils';
import { ActivityTimeline } from './ActivityTimeline';
import { StatusChangePopover } from './StatusChangePopover';
import { ClosePurchaseDialog } from './ClosePurchaseDialog';
import { AddNoteDialog } from './AddNoteDialog';
import { useAuth } from '@/hooks/useAuth';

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
    (user?.role === 'admin' && user.branchId === data?.lead?.branchId) ||
    (user?.role === 'sale' && user.id === data?.lead?.assignedSaleId);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Chi tiết Lead</SheetTitle>
        </SheetHeader>
        {isLoading && <div className="p-4 text-muted-foreground">Đang tải…</div>}
        {data && (
          <div className="space-y-4 py-4">
            <div>
              <h2 className="text-lg font-semibold">
                {PRIORITY_EMOJI[data.lead.priority]} {data.customer?.fullName ?? '—'}
              </h2>
              <p className="font-mono text-sm text-muted-foreground">{data.customer?.phone}</p>
              <p className="text-sm text-muted-foreground">
                {data.customer?.area ?? ''} · Ưu tiên {PRIORITY_LABEL[data.lead.priority]}
              </p>
              <div className="mt-2">
                <Badge className={cn(STATUS_COLORS[data.lead.status])}>
                  {STATUS_LABELS[data.lead.status]}
                </Badge>
              </div>
            </div>

            {data.lead.status === 'uncontacted' && canUpdate && (
              <Button
                onClick={() => accept.mutate()}
                disabled={accept.isPending}
                className="w-full"
              >
                ✅ Tiếp nhận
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
                <div className="text-sm font-medium">Ghi chú Sale</div>
                <p className="rounded-md bg-muted p-2 text-sm whitespace-pre-wrap">
                  {data.lead.saleNote}
                </p>
              </div>
            )}
            {data.lead.adminNote && (
              <div>
                <div className="text-sm font-medium">Ghi chú Admin</div>
                <p className="rounded-md bg-muted p-2 text-sm whitespace-pre-wrap">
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
