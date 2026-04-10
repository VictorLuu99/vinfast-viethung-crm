import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useClosePurchase } from '@/hooks/useLeads';
import { useVehicleModels } from '@/hooks/useVehicleModels';

export function ClosePurchaseDialog({ leadId }: { leadId: string }) {
  const [open, setOpen] = useState(false);
  const [vehicleModelId, setVehicleModelId] = useState('');
  const [color, setColor] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'installment'>('cash');
  const [invoice, setInvoice] = useState('');
  const vehicles = useVehicleModels();
  const mut = useClosePurchase(leadId);

  async function submit() {
    await mut.mutateAsync({
      vehicleModelId,
      color,
      salePrice: Number(salePrice.replace(/\D/g, '')),
      paymentMethod,
      invoiceNumber: invoice || null,
    });
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>✅ Chốt xe</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Chốt xe</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="veh">Dòng xe</Label>
            <select
              id="veh"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={vehicleModelId}
              onChange={(e) => setVehicleModelId(e.target.value)}
            >
              <option value="">— Chọn xe —</option>
              {vehicles.data?.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="color">Màu</Label>
            <Input id="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="price">Giá bán (VND)</Label>
            <Input
              id="price"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="32500000"
            />
          </div>
          <div>
            <Label htmlFor="pm">Hình thức</Label>
            <select
              id="pm"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'installment')}
            >
              <option value="cash">Tiền mặt</option>
              <option value="installment">Trả góp</option>
            </select>
          </div>
          <div>
            <Label htmlFor="inv">Số hóa đơn (tùy chọn)</Label>
            <Input id="inv" value={invoice} onChange={(e) => setInvoice(e.target.value)} />
          </div>
          <Button
            onClick={submit}
            disabled={!vehicleModelId || !color || !salePrice || mut.isPending}
            className="w-full"
          >
            {mut.isPending ? 'Đang lưu…' : 'Xác nhận chốt'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
