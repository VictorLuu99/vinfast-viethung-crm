import { useAuth } from '@/hooks/useAuth';
import { Card } from '@/components/ui/card';

export function PlaceholderHomePage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-4 text-2xl font-bold">Xin chào, {user?.fullName}</h1>
      <Card className="p-6">
        <p className="text-muted-foreground">
          Dashboard sẽ được xây dựng ở Sub-plan 3. Hiện tại anh/chị có thể vào mục{' '}
          <strong>Lead</strong> để quản lý khách hàng.
        </p>
      </Card>
    </div>
  );
}
