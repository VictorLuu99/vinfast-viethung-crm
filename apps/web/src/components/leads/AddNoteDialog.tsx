import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useAddNote } from '@/hooks/useLeads';

export function AddNoteDialog({ leadId, type }: { leadId: string; type: 'sale' | 'admin' }) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState('');
  const mut = useAddNote(leadId);

  async function submit() {
    await mut.mutateAsync({ content, type });
    setContent('');
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">+ Ghi chú</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Thêm ghi chú</DialogTitle>
        </DialogHeader>
        <textarea
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={5}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Nội dung…"
        />
        <Button onClick={submit} disabled={!content || mut.isPending} className="w-full">
          {mut.isPending ? 'Đang lưu…' : 'Lưu'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
