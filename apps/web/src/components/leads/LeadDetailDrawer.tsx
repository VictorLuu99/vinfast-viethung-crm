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
    (user?.role === 'admin' && user.branchId === data?.lead?.branchId) ||
    (user?.role === 'sale' && user.id === data?.lead?.assignedSaleId);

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
            </div>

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
