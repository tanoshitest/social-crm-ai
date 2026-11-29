import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, ErrorState, LoadingState } from '@crm/ui';
import { api, date, type Row } from './api';
import type { CrmRuntime } from './crm-record';

export function ConnectedBots({ runtime: r }: { runtime: CrmRuntime }) {
  const client = useQueryClient(),
    [busy, setBusy] = useState(false);
  const grants = useQuery({
    queryKey: ['oauth-grants', r.workspace.id, r.demo],
    queryFn: () =>
      r.demo ? Promise.resolve({ data: [] as Row[] }) : api<{ data: Row[] }>('/v1/oauth/grants', r),
  });
  return (
    <section className="panel marketing-panel">
      <div className="panel-title">
        <h2>MCP & Connected Bots</h2>
        <Badge tone="warning">Kiểm chứng theo client</Badge>
      </div>
      <div className="marketing-body">
        <p>
          URL MCP: <code>{location.origin}/mcp</code>. Client đăng nhập OAuth, chọn workspace và
          quyền. Key OpenAI được giữ ở CRM.
        </p>
        <p className="muted">
          Muse có thể dùng REST API key. Khả năng kết nối ChatGPT/Claude/Grok phụ thuộc phiên bản và
          tài khoản; chỉ coi đã kết nối sau khi thử đọc, ghi và thu hồi quyền.
        </p>
        {grants.isPending ? (
          <LoadingState />
        ) : grants.isError ? (
          <ErrorState message={grants.error.message} retry={() => void grants.refetch()} />
        ) : grants.data.data.length ? (
          grants.data.data.map((g) => (
            <div className="marketing-row" key={g.id}>
              <div>
                <strong>{String(g.client_name)}</strong>
                <p>{(g.scopes as string[]).join(', ')}</p>
                <small>
                  Lần dùng: {date(g.last_used_at, r.workspace.timezone)} · Hết hạn:{' '}
                  {date(g.expires_at, r.workspace.timezone)}
                </small>
              </div>
              <Badge>{String(g.status)}</Badge>
              <Button
                variant="outline"
                disabled={r.demo || busy || g.status === 'revoked'}
                onClick={() => {
                  setBusy(true);
                  void api('/v1/oauth/grants/' + g.id + '/revoke', {
                    ...r,
                    method: 'POST',
                    data: {},
                  })
                    .then(() =>
                      client.invalidateQueries({ queryKey: ['oauth-grants', r.workspace.id] }),
                    )
                    .catch((e: Error) => r.notify(e.message))
                    .finally(() => setBusy(false));
                }}
              >
                Thu hồi quyền BOT
              </Button>
            </div>
          ))
        ) : (
          <p>Chưa có OAuth BOT được cấp quyền trong workspace này.</p>
        )}
      </div>
    </section>
  );
}
export function OAuthConsent({ runtime: r }: { runtime: CrmRuntime }) {
  const nonce = new URLSearchParams(location.search).get('request') ?? '',
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const request = useQuery({
    queryKey: ['oauth-request', nonce, r.workspace.id],
    enabled: !r.demo && r.workspace.id !== 'platform',
    retry: false,
    queryFn: () =>
      api<{
        client_name: string;
        client_id: string;
        redirect_uri: string;
        resource: string;
        scopes: string[];
        expires_at: string;
      }>('/v1/oauth/requests/' + nonce, r),
  });
  async function submit(approve: boolean) {
    setBusy(true);
    setMessage('');
    try {
      const result = await api<{ redirect?: string; denied?: boolean }>('/v1/oauth/consent', {
        ...r,
        method: 'POST',
        data: { nonce, approve, scopes: selected },
      });
      if (result.redirect) location.assign(result.redirect);
      else setMessage('Đã từ chối. Có thể đóng cửa sổ này và quay về client.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể cấp quyền.');
    } finally {
      setBusy(false);
    }
  }
  if (r.workspace.id === 'platform')
    return (
      <section className="panel marketing-body">
        <h1>Chọn workspace để kết nối BOT</h1>
        <p>Dùng ô chọn workspace bên trái; quyền quản trị nền tảng không được cấp cho BOT.</p>
      </section>
    );
  if (request.isPending) return <LoadingState />;
  if (request.isError)
    return <ErrorState message={request.error.message} retry={() => void request.refetch()} />;
  const q = request.data;
  return (
    <section className="panel marketing-body">
      <h1>Cho phép {q.client_name} truy cập CRM?</h1>
      <p>
        Workspace đang chọn: <strong>{r.workspace.id}</strong>. Hãy kiểm tra lại workspace trước khi
        đồng ý.
      </p>
      <p>
        Client ID: <code>{q.client_id}</code>
      </p>
      <p>
        Quay về: <code>{q.redirect_uri}</code>
      </p>
      <p>
        Resource: <code>{q.resource}</code>
      </p>
      <p>Chỉ cấp quyền cần thiết; BOT không nhận key OpenAI, quyền duyệt hay đăng bài.</p>
      {q.scopes.map((scope) => (
        <label className="marketing-row" key={scope}>
          <input
            type="checkbox"
            checked={selected.includes(scope)}
            onChange={(e) =>
              setSelected((s) => (e.target.checked ? [...s, scope] : s.filter((v) => v !== scope)))
            }
          />
          {scope}
        </label>
      ))}
      <p>
        Grant hết hạn sau 7 ngày. Thu hồi trong Developer Console sẽ chặn yêu cầu tiếp theo và job
        chưa chạy.
      </p>
      <div className="marketing-actions">
        <Button
          disabled={busy || selected.length === 0 || r.workspace.role === 'viewer'}
          onClick={() => void submit(true)}
        >
          Đồng ý cấp quyền
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void submit(false)}>
          Từ chối
        </Button>
      </div>
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
    </section>
  );
}
