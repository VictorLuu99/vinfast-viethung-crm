import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useChangeStatus } from '@/hooks/useLeads';
import { SELECTABLE_STATUSES, STATUS_LABELS } from './status';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export function StatusChangePopover({
  leadId,
  currentStatus,
}: {
  leadId: string;
  currentStatus: string;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const mut = useChangeStatus(leadId);

  async function submit() {
    if (!target) return;
    await mut.mutateAsync({ status: target, note: note || null });
    setOpen(false);
    setTarget('');
    setNote('');
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Đổi trạng thái</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Đổi trạng thái</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <select
            className="w-full rounded-md border px-3 py-2 text-sm"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">— Chọn trạng thái mới —</option>
            {SELECTABLE_STATUSES.filter((s) => s !== currentStatus).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <textarea
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder="Ghi chú (tùy chọn)"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button onClick={submit} disabled={!target || mut.isPending} className="w-full">
            {mut.isPending ? 'Đang lưu…' : 'Cập nhật'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
