import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useUpdateLead } from '@/hooks/useLeads';
import { useMarketingUsers } from '@/hooks/useSales';
import { useLeadSources } from '@/hooks/useLeadSources';
import { ApiError } from '@/lib/api';

interface LeadInfo {
  id: string;
  assignedMktId: string | null;
  shift: 'day' | 'night';
  sourceId: string | null;
  priority: 'hot' | 'warm' | 'cold';
  adminNote: string | null;
}

/**
 * "Sửa thông tin" — edit lead fields that aren't pipeline status / sale assignment
 * (those have their own controls). Visible to anyone with canEditLeadInfo (incl. marketing).
 * Each save PATCHes /leads/:id which logs every changed field to the activity history.
 */
export function EditLeadDialog({ lead }: { lead: LeadInfo }) {
  const [open, setOpen] = useState(false);
  const [assignedMktId, setAssignedMktId] = useState(lead.assignedMktId ?? '');
  const [shift, setShift] = useState<'day' | 'night'>(lead.shift);
  const [sourceId, setSourceId] = useState(lead.sourceId ?? '');
  const [priority, setPriority] = useState<'hot' | 'warm' | 'cold'>(lead.priority);
  const [adminNote, setAdminNote] = useState(lead.adminNote ?? '');
  const [error, setError] = useState<string | null>(null);

  const marketing = useMarketingUsers();
  const sources = useLeadSources();
  const update = useUpdateLead(lead.id);

  // Reset local form state to the lead's current values whenever the dialog opens.
  function syncFromLead() {
    setAssignedMktId(lead.assignedMktId ?? '');
    setShift(lead.shift);
    setSourceId(lead.sourceId ?? '');
    setPriority(lead.priority);
    setAdminNote(lead.adminNote ?? '');
    setError(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({
        assignedMktId: assignedMktId || null,
        shift,
        ...(sourceId ? { sourceId } : {}),
        priority,
        adminNote: adminNote.trim() || null,
      });
      setOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Lỗi không xác định');
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) syncFromLead();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Sửa thông tin</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sửa thông tin Lead</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="edit-mkt">MKT phụ trách</Label>
            <select
              id="edit-mkt"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={assignedMktId}
              onChange={(e) => setAssignedMktId(e.target.value)}
            >
              <option value="">— Không gán —</option>
              {(marketing.data?.users ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="edit-shift">Ca</Label>
            <select
              id="edit-shift"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={shift}
              onChange={(e) => setShift(e.target.value as 'day' | 'night')}
            >
              <option value="day">☀️ Ca ngày</option>
              <option value="night">🌙 Ca tối</option>
            </select>
          </div>
          <div>
            <Label htmlFor="edit-source">Nguồn</Label>
            <select
              id="edit-source"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
            >
              <option value="">— Không rõ —</option>
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="edit-priority">Ưu tiên</Label>
            <select
              id="edit-priority"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'hot' | 'warm' | 'cold')}
            >
              <option value="hot">🔴 Nóng</option>
              <option value="warm">🟡 Ấm</option>
              <option value="cold">🔵 Lạnh</option>
            </select>
          </div>
          <div>
            <Label htmlFor="edit-adminNote">Ghi chú admin</Label>
            <textarea
              id="edit-adminNote"
              rows={3}
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={update.isPending}>
            {update.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
