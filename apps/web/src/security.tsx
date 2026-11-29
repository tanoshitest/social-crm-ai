import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, LoadingState } from '@crm/ui';
import { auth } from './api';
export function PasswordActivation() {
  const [message, setMessage] = useState(''),
    [pending, setPending] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!auth) return;
    const d = new FormData(e.currentTarget);
    if (d.get('password') !== d.get('confirm')) {
      setMessage('Hai mật khẩu không khớp.');
      return;
    }
    setPending(true);
    const { error } = await auth.auth.updateUser({ password: String(d.get('password')) });
    if (error) {
      setMessage(error.message);
      setPending(false);
    } else location.assign('/');
  }
  return (
    <main className="boot">
      <section className="panel settings-panel" style={{ width: 420 }}>
        <h1>Đặt mật khẩu của bạn</h1>
        <p className="muted">Tài khoản đã xác minh qua đường dẫn kích hoạt.</p>
        <form onSubmit={submit} className="inline-form">
          <label className="field">
            Mật khẩu mới
            <input
              name="password"
              type="password"
              minLength={12}
              required
              autoComplete="new-password"
            />
          </label>
          <label className="field">
            Nhập lại mật khẩu
            <input
              name="confirm"
              type="password"
              minLength={12}
              required
              autoComplete="new-password"
            />
          </label>
          {message && <p role="alert">{message}</p>}
          <Button disabled={pending}>Lưu mật khẩu</Button>
        </form>
      </section>
    </main>
  );
}
export function useMfaAssurance(userId?: string) {
  return useQuery({
    queryKey: ['mfa-assurance', userId],
    queryFn: async () => {
      if (!auth) throw new Error('Chưa đăng nhập.');
      const { data, error } = await auth.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      return data;
    },
    enabled: !!auth,
  });
}
export function MfaPanel({ userId }: { userId?: string }) {
  const client = useQueryClient(),
    [factor, setFactor] = useState(''),
    [qr, setQr] = useState(''),
    [message, setMessage] = useState(''),
    [pending, setPending] = useState(false);
  const assurance = useMfaAssurance(userId);
  async function prepare() {
    if (!auth) return;
    setPending(true);
    setMessage('');
    try {
      const { data, error } = await auth.auth.mfa.listFactors();
      if (error) throw error;
      const existing = data.totp.find((f) => f.status === 'verified');
      if (existing) {
        setFactor(existing.id);
        setQr('');
      } else {
        const unverified = data.all.filter((f) => f.status === 'unverified');
        for (const old of unverified) await auth.auth.mfa.unenroll({ factorId: old.id });
        const result = await auth.auth.mfa.enroll({
          factorType: 'totp',
          friendlyName: 'Social CRM admin',
        });
        if (result.error) throw result.error;
        setFactor(result.data.id);
        setQr(result.data.totp.qr_code);
      }
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!auth) return;
    setPending(true);
    const code = String(new FormData(e.currentTarget).get('code'));
    const { error } = await auth.auth.mfa.challengeAndVerify({ factorId: factor, code });
    if (error) setMessage(error.message);
    else {
      setFactor('');
      setQr('');
      setMessage('Đã xác thực MFA.');
      await client.invalidateQueries();
    }
    setPending(false);
  }
  if (assurance.isPending) return <LoadingState />;
  return (
    <section className="panel settings-panel" style={{ marginBottom: 22 }}>
      <h2>Xác thực hai bước</h2>
      <p className="muted">Quyền quản trị yêu cầu mã từ ứng dụng xác thực.</p>
      {assurance.data?.currentLevel === 'aal2' ? (
        <p className="notice">MFA đang được xác thực trong phiên này.</p>
      ) : factor ? (
        <form onSubmit={verify} className="inline-form">
          {qr && (
            <img
              src={
                qr.startsWith('data:')
                  ? qr
                  : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qr)
              }
              width={180}
              height={180}
              alt="QR để thiết lập ứng dụng xác thực"
            />
          )}
          <label className="field">
            Mã 6 chữ số
            <input
              name="code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
              autoComplete="one-time-code"
            />
          </label>
          <Button disabled={pending}>Xác nhận MFA</Button>
        </form>
      ) : (
        <Button variant="outline" disabled={pending} onClick={() => void prepare()}>
          Thiết lập hoặc xác thực MFA
        </Button>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
