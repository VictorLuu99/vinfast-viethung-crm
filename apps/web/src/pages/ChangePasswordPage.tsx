import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

export function ChangePasswordPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user && !user.mustChangePassword) {
      navigate({ to: '/' });
    }
  }, [user, navigate]);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirm) {
      setError('Mat khau xac nhan khong khop');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mat khau moi toi thieu 6 ky tu');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/auth/change-password', { oldPassword, newPassword });
      const updated = await refresh();
      if (updated && !updated.mustChangePassword) {
        navigate({ to: '/' });
      }
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Loi khong xac dinh');
    } finally {
      setSubmitting(false);
    }
  }

  const forced = user?.mustChangePassword;

  function PasswordField({
    id,
    label,
    value,
    onChange,
    show,
    onToggle,
  }: {
    id: string;
    label: string;
    value: string;
    onChange: (v: string) => void;
    show: boolean;
    onToggle: () => void;
  }) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <div className="relative">
          <Input
            id={id}
            type={show ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required
            minLength={6}
          />
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
            onClick={onToggle}
            tabIndex={-1}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <Card className="w-full max-w-sm p-6 md:p-8 shadow-lg">
        <h1 className="mb-2 text-center text-xl font-bold">Doi mat khau</h1>
        {forced && (
          <p className="mb-4 text-center text-sm text-muted-foreground">
            Day la lan dau dang nhap — vui long doi mat khau truoc khi tiep tuc.
          </p>
        )}
        <form onSubmit={onSubmit} className="space-y-4">
          <PasswordField
            id="old"
            label="Mat khau hien tai"
            value={oldPassword}
            onChange={setOldPassword}
            show={showOld}
            onToggle={() => setShowOld(!showOld)}
          />
          <PasswordField
            id="new"
            label="Mat khau moi"
            value={newPassword}
            onChange={setNewPassword}
            show={showNew}
            onToggle={() => setShowNew(!showNew)}
          />
          <PasswordField
            id="confirm"
            label="Xac nhan mat khau moi"
            value={confirm}
            onChange={setConfirm}
            show={showConfirm}
            onToggle={() => setShowConfirm(!showConfirm)}
          />
          {error && (
            <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Dang doi...' : 'Doi mat khau'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
