import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { Plus, ShieldCheck, Users, Settings, Copy, ExternalLink } from 'lucide-react';
import { Badge, Button, DataTable, EmptyState, ErrorState, LoadingState, Modal } from '@crm/ui';
import { industryPacks } from '@crm/contracts';
import { api, date, text, type Row } from './api';
import { MfaPanel, useMfaAssurance } from './security';
type AdminRuntime = {
  demo: boolean;
  session: Session | null;
  workspace: { id: string; name: string; role: string; timezone: string };
  platformAdmin: boolean;
  notify: (message: string) => void;
  openWorkspace: (id: string) => void;
};
type Detail = { workspace: Row; members: Row[]; audit: Row[]; invitations: Row[] };
const roles = [
  ['owner', 'Owner'],
  ['admin', 'Admin'],
  ['operator', 'Nhân viên'],
  ['viewer', 'Chỉ xem'],
];
const roleLabel = (value: unknown) => roles.find(([key]) => key === value)?.[1] ?? String(value);
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function AdminConsole({
  runtime: r,
  onCreate,
}: {
  runtime: AdminRuntime;
  onCreate: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null),
    assurance = useMfaAssurance(r.demo ? undefined : r.session?.user.id);
  const allowed = r.platformAdmin && assurance.data?.currentLevel === 'aal2';
  const rows = useQuery({
    queryKey: ['admin-workspaces', r.session?.user.id],
    queryFn: () => api<{ data: Row[] }>('/admin/workspaces', r),
    enabled: !r.demo && allowed,
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">QUẢN TRỊ NỀN TẢNG</div>
          <h1>Workspaces & tài khoản</h1>
          <p>Cấp tài khoản, phân quyền và theo dõi hoạt động quản trị.</p>
        </div>
        <Button disabled={r.demo || !allowed} onClick={onCreate}>
          <Plus size={16} /> Tạo workspace
        </Button>
      </div>
      {r.demo ? (
        <div className="notice">Bản minh họa không cấp quyền quản trị.</div>
      ) : !r.platformAdmin ? (
        <ErrorState message="Tài khoản này chưa có quyền quản trị nền tảng." />
      ) : (
        <>
          <MfaPanel userId={r.session?.user.id} />
          {assurance.isPending ? (
            <LoadingState />
          ) : !allowed ? (
            <div className="notice notice-inline">
              <ShieldCheck size={18} />
              <span>
                Hoàn tất xác thực hai bước ở phía trên để mở danh sách workspace và quản lý tài
                khoản.
              </span>
            </div>
          ) : rows.isError ? (
            <ErrorState message={rows.error.message} retry={() => void rows.refetch()} />
          ) : rows.isPending ? (
            <LoadingState />
          ) : (
            <section className="workbench">
              <div className="section-toolbar">
                <strong>Danh sách workspace</strong>
                <Badge>{rows.data.data.length} workspace</Badge>
              </div>
              {rows.data.data.length ? (
                <DataTable
                  data={rows.data.data}
                  onRowClick={(row) => setSelected(row.id)}
                  columns={[
                    {
                      accessorKey: 'name',
                      header: 'Workspace',
                      cell: (i) => <strong>{String(i.getValue())}</strong>,
                    },
                    {
                      accessorKey: 'pack_key',
                      header: 'Ngành',
                      cell: (i) => industryPacks.find((p) => p.key === i.getValue())?.label ?? '—',
                    },
                    {
                      accessorKey: 'status',
                      header: 'Trạng thái',
                      cell: (i) => (
                        <Badge tone={i.getValue() === 'active' ? 'success' : 'warning'}>
                          {i.getValue() === 'active' ? 'Hoạt động' : 'Đang khóa'}
                        </Badge>
                      ),
                    },
                    {
                      accessorKey: 'monthly_budget_units',
                      header: 'Hạn mức tháng',
                      cell: (i) => Number(i.getValue()).toLocaleString('vi-VN'),
                    },
                    {
                      id: 'manage',
                      header: 'Quản lý',
                      cell: (i) => (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(i.row.original.id);
                          }}
                        >
                          <Settings size={14} /> Thành viên & cài đặt
                        </Button>
                      ),
                    },
                  ]}
                />
              ) : (
                <EmptyState
                  title="Tạo workspace đầu tiên"
                  description="Chọn bộ cấu hình ngành và cấp quyền owner cho người sử dụng."
                  action={
                    <Button onClick={onCreate}>
                      <Plus size={16} /> Tạo workspace
                    </Button>
                  }
                />
              )}
            </section>
          )}
        </>
      )}
      {selected && <WorkspaceManager id={selected} runtime={r} onClose={() => setSelected(null)} />}
    </>
  );
}
function WorkspaceManager({
  id,
  runtime: r,
  onClose,
}: {
  id: string;
  runtime: AdminRuntime;
  onClose: () => void;
}) {
  const client = useQueryClient(),
    [tab, setTab] = useState('members'),
    [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [activation, setActivation] = useState('');
  const query = useQuery({
    queryKey: ['admin-workspace', id, r.session?.user.id],
    queryFn: () => api<Detail>('/admin/workspaces/' + id, r),
  });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['admin-workspace', id] });
    await client.invalidateQueries({ queryKey: ['admin-workspaces'] });
    await client.invalidateQueries({ queryKey: ['workspaces'] });
  };
  async function execute(fn: () => Promise<unknown>) {
    setError('');
    setPending(true);
    try {
      await fn();
      await refresh();
      r.notify('Đã cập nhật workspace.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form);
    await execute(async () => {
      const response = await api<{
        activation_url: string | null;
        email_sent?: boolean;
        replayed?: boolean;
      }>('/admin/invites', {
        ...r,
        method: 'POST',
        data: {
          workspace_id: id,
          email: d.get('email'),
          role: d.get('role'),
          delivery: d.get('delivery'),
        },
      });
      setActivation(response.activation_url ?? '');
      if (response.email_sent) r.notify('Đã gửi lời mời qua email.');
      if (response.replayed && !response.activation_url)
        r.notify('Lời mời đã được xử lý. Tạo link mới từ thành viên nếu cần.');
      form.reset();
    });
  }
  async function addExisting(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form);
    await execute(async () => {
      await api('/admin/workspaces/' + id + '/members', {
        ...r,
        method: 'PUT',
        data: { email: d.get('email'), role: d.get('role') },
      });
      form.reset();
    });
  }
  async function limits(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    await execute(() =>
      api('/admin/workspaces/' + id, {
        ...r,
        method: 'PATCH',
        data: {
          monthly_budget_units: Number(d.get('budget')),
          max_concurrent_jobs: Number(d.get('jobs')),
          status: d.get('status'),
        },
      }),
    );
  }
  async function member(userId: string, data: Record<string, unknown>) {
    await execute(() =>
      api('/admin/workspaces/' + id + '/members', {
        ...r,
        method: 'PUT',
        data: { user_id: userId, ...data },
      }),
    );
  }
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title={query.data ? text(query.data.workspace, 'name') : 'Quản lý workspace'}
      description="Mọi thay đổi quyền và trạng thái đều được ghi lịch sử quản trị."
    >
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        <>
          <div className="admin-tabs">
            {[
              ['members', 'Thành viên'],
              ['invite', 'Cấp tài khoản'],
              ['limits', 'Hạn mức & trạng thái'],
              ['audit', 'Lịch sử'],
            ].map(([key, label]) => (
              <Button
                key={key}
                variant={tab === key ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setTab(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          {activation && (
            <div className="notice activation-handoff">
              <strong>Link kích hoạt dùng một lần</strong>
              <p>
                Chỉ chia sẻ riêng với đúng người nhận. Link này không được lưu lại trong hệ thống.
              </p>
              <div className="activation-actions">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(activation)
                      .then(() => r.notify('Đã copy link kích hoạt.'))
                      .catch(() => setError('Không thể copy tự động. Chọn mở link hoặc thử lại.'));
                  }}
                >
                  <Copy size={14} /> Copy link
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={activation} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={14} /> Mở link
                  </a>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setActivation('')}>
                  Đã lưu link
                </Button>
              </div>
            </div>
          )}
          {tab === 'members' && (
            <>
              {query.data.members.length ? (
                <DataTable
                  data={query.data.members}
                  columns={[
                    { accessorKey: 'email', header: 'Tài khoản' },
                    {
                      accessorKey: 'role',
                      header: 'Vai trò',
                      cell: (i) => (
                        <select
                          aria-label={'Vai trò ' + text(i.row.original, 'email')}
                          value={String(i.getValue())}
                          disabled={pending}
                          onChange={(e) =>
                            void member(String(i.row.original.user_id), { role: e.target.value })
                          }
                        >
                          {roles.map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      ),
                    },
                    {
                      accessorKey: 'status',
                      header: 'Truy cập',
                      cell: (i) => (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={pending}
                          onClick={() =>
                            void member(String(i.row.original.user_id), {
                              status: i.getValue() === 'active' ? 'suspended' : 'active',
                            })
                          }
                        >
                          {i.getValue() === 'active' ? 'Khóa truy cập' : 'Mở truy cập'}
                        </Button>
                      ),
                    },
                    {
                      id: 'activate',
                      header: 'Kích hoạt',
                      cell: (i) => (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending || query.data.workspace.status !== 'active'}
                          onClick={() =>
                            void execute(async () => {
                              const response = await api<{ activation_url: string }>(
                                '/admin/workspaces/' +
                                  id +
                                  '/members/' +
                                  i.row.original.user_id +
                                  '/activation',
                                { ...r, method: 'POST', data: {} },
                              );
                              setActivation(response.activation_url);
                            })
                          }
                        >
                          Tạo link mới
                        </Button>
                      ),
                    },
                  ]}
                />
              ) : (
                <EmptyState
                  title="Chưa có thành viên"
                  description="Thêm tài khoản đã có hoặc tạo lời mời ở tab Cấp tài khoản."
                />
              )}
              <p className="muted admin-hint">
                Khóa thành viên chặn truy cập workspace ở request kế tiếp, kể cả session đang đăng
                nhập.
              </p>
            </>
          )}
          {tab === 'invite' && (
            <div className="admin-form-sections">
              <section>
                <h3>
                  <Users size={17} /> Thêm tài khoản đã có
                </h3>
                <form onSubmit={addExisting} className="form-grid">
                  <Field label="Email tài khoản">
                    <input name="email" type="email" required />
                  </Field>
                  <Field label="Vai trò">
                    <select name="role" defaultValue="operator">
                      {roles.map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Button disabled={pending || query.data.workspace.status !== 'active'}>
                    Thêm vào workspace
                  </Button>
                </form>
              </section>
              <section>
                <h3>Cấp tài khoản / lời mời mới</h3>
                <form onSubmit={invite} className="form-grid">
                  <Field label="Email người nhận">
                    <input name="email" type="email" required />
                  </Field>
                  <Field label="Vai trò">
                    <select name="role" defaultValue="operator">
                      {roles.map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Cách kích hoạt">
                    <select name="delivery" defaultValue="manual">
                      <option value="manual">Tạo link để chia sẻ riêng</option>
                      <option value="email">Gửi qua email (cần SMTP)</option>
                    </select>
                  </Field>
                  <div className="span-two">
                    <Button disabled={pending || query.data.workspace.status !== 'active'}>
                      {pending ? 'Đang xử lý…' : 'Tạo lời mời'}
                    </Button>
                  </div>
                </form>
              </section>
              {query.data.invitations.length > 0 && (
                <section>
                  <h3>Lời mời gần đây</h3>
                  <DataTable
                    data={query.data.invitations}
                    columns={[
                      { accessorKey: 'email', header: 'Email' },
                      {
                        accessorKey: 'role',
                        header: 'Vai trò',
                        cell: (i) => roleLabel(i.getValue()),
                      },
                      {
                        accessorKey: 'status',
                        header: 'Trạng thái',
                        cell: (i) => <Badge>{String(i.getValue())}</Badge>,
                      },
                    ]}
                  />
                </section>
              )}
            </div>
          )}
          {tab === 'limits' && (
            <form
              onSubmit={limits}
              className="form-grid"
              key={String(query.data.workspace.updated_at)}
            >
              <Field label="Hạn mức usage ứng dụng / tháng">
                <input
                  name="budget"
                  type="number"
                  min={0}
                  max={1000000000}
                  required
                  defaultValue={Number(query.data.workspace.monthly_budget_units)}
                />
              </Field>
              <Field label="Số job chạy đồng thời tối đa">
                <input
                  name="jobs"
                  type="number"
                  min={1}
                  max={20}
                  required
                  defaultValue={Number(query.data.workspace.max_concurrent_jobs)}
                />
              </Field>
              <Field label="Trạng thái workspace">
                <select name="status" defaultValue={String(query.data.workspace.status)}>
                  <option value="active">Hoạt động</option>
                  <option value="suspended">Khóa toàn bộ workspace</option>
                </select>
              </Field>
              <div className="span-two">
                <p className="muted">
                  Hạn mức này áp dụng cho usage qua ứng dụng. Job runtime chỉ được bật sau khi hoàn
                  tất kiểm chứng riêng.
                </p>
              </div>
              <Button disabled={pending}>Lưu cài đặt</Button>
            </form>
          )}
          {tab === 'audit' && (
            <>
              {query.data.audit.length ? (
                <DataTable
                  data={query.data.audit}
                  columns={[
                    { accessorKey: 'action', header: 'Hành động' },
                    { accessorKey: 'outcome', header: 'Kết quả' },
                    {
                      accessorKey: 'created_at',
                      header: 'Thời điểm',
                      cell: (i) => date(i.getValue(), r.workspace.timezone),
                    },
                  ]}
                />
              ) : (
                <EmptyState
                  title="Chưa có lịch sử quản trị"
                  description="Thay đổi quyền, lời mời và hạn mức sẽ xuất hiện ở đây."
                />
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
