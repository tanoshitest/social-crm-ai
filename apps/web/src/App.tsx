import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Activity,
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Code2,
  Contact,
  Download,
  FileText,
  Filter,
  FlaskConical,
  FolderInput,
  Grip,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  List,
  LogOut,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Workflow,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Badge, Button, DataTable, EmptyState, ErrorState, LoadingState, Modal } from '@crm/ui';
import { industryPacks, scopes } from '@crm/contracts';
import { MuseSetup, AnalysisWorkbench } from './muse';
import { previewCsv, csvCell } from '@crm/connectors';
import { api, auth, setupAuth, initialSession, text, date, type AppConfig, type Row } from './api';
import { demoRows, demoWorkspaces } from './demo';
import { PasswordActivation } from './security';
import { AdminConsole } from './admin';
import {
  CaseRecordForm,
  ContactRecordForm,
  ContactPicker,
  useTeam,
  fieldLabels,
} from './crm-record';
import { CaseWorkbenchTools, type CaseFilters } from './crm-tools';
import { outcomeLabels } from './crm-record';
type Workspace = { id: string; name: string; pack_key: string; timezone: string; role: string };
type Runtime = {
  demo: boolean;
  session: Session | null;
  workspace: Workspace;
  notify: (message: string) => void;
  platformAdmin: boolean;
  openWorkspace: (id: string) => void;
};
const RuntimeContext = createContext<Runtime | null>(null);
function useRuntime() {
  const value = useContext(RuntimeContext);
  if (!value) throw new Error('Missing runtime');
  return value;
}
function useRows(table: string, enabled = true) {
  const runtime = useRuntime();
  return useQuery({
    enabled,
    queryKey: ['records', runtime.workspace.id, table, runtime.demo],
    queryFn: async () =>
      runtime.demo
        ? demoRows(table, runtime.workspace.pack_key)
        : (
            await api<{ data: Row[] }>(
              '/v1/' + (table === 'api_keys' ? 'bot-keys' : 'records/' + table),
              runtime,
            )
          ).data,
  });
}
const modules: { id: string; name: string; icon: LucideIcon; section?: string }[] = [
  { id: 'overview', name: 'Tổng quan', icon: LayoutDashboard },
  { id: 'crm', name: 'Hồ sơ CRM', icon: LayoutGrid },
  { id: 'contacts', name: 'Danh bạ', icon: Contact },
  { id: 'sources', name: 'Hộp dữ liệu nguồn', icon: FolderInput },
  { id: 'trends', name: 'Xu hướng', icon: TrendingUp, section: 'AI & AUTOMATION' },
  { id: 'content', name: 'Content Studio', icon: FileText },
  { id: 'automation', name: 'Automation', icon: Workflow },
  { id: 'integrations', name: 'Tích hợp', icon: Zap, section: 'QUẢN LÝ' },
  { id: 'developer', name: 'Developer Console', icon: Code2 },
  { id: 'settings', name: 'Cài đặt', icon: Settings },
  { id: 'admin', name: 'Quản trị nền tảng', icon: ShieldCheck },
];
function currentModule() {
  const path = location.pathname.split('/').filter(Boolean);
  return path[0] === 'demo' ? (path[1] ?? 'overview') : (path[0] ?? 'overview');
}
export function App() {
  const queryClient = useQueryClient();
  const previousUserId = useRef<string | null>(null);
  const config = useQuery({ queryKey: ['config'], queryFn: () => api<AppConfig>('/config') });
  const [session, setSession] = useState<Session | null>(null),
    [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [demo, setDemo] = useState(location.pathname.startsWith('/demo'));
  useEffect(() => {
    if (!config.data) return;
    const client = setupAuth(config.data);
    if (!client) {
      setAuthReady(true);
      return;
    }
    void initialSession()
      .then((value) => {
        previousUserId.current = value?.user.id ?? null;
        setSession(value);
        setAuthReady(true);
      })
      .catch((error: Error) => {
        setAuthError(error.message);
        setAuthReady(true);
      });
    const { data } = client.auth.onAuthStateChange((event, value) => {
      const nextUserId = value?.user.id ?? null;
      if (previousUserId.current && previousUserId.current !== nextUserId)
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'config' });
      previousUserId.current = nextUserId;
      setSession(value);
      if (event === 'TOKEN_REFRESHED')
        void queryClient.invalidateQueries({ queryKey: ['mfa-assurance'] });
    });
    return () => data.subscription.unsubscribe();
  }, [config.data, queryClient]);
  if (config.isError)
    return (
      <div className="boot">
        <ErrorState message={config.error.message} retry={() => void config.refetch()} />
      </div>
    );
  if (config.isPending || !authReady)
    return (
      <div className="boot">
        <LoadingState />
      </div>
    );
  if (authError)
    return (
      <main className="boot">
        <ErrorState message={authError} retry={() => location.assign('/')} />
      </main>
    );
  if (!demo && !session)
    return (
      <AuthScreen
        configured={!!config.data?.supabaseUrl}
        onDemo={() => {
          history.pushState({}, '', '/demo');
          setDemo(true);
        }}
      />
    );
  if (!demo && session && location.pathname.startsWith('/auth/')) return <PasswordActivation />;
  return (
    <WorkspaceApp
      key={demo ? 'demo' : session?.user.id}
      session={session}
      demo={demo}
      onLeaveDemo={() => {
        history.pushState({}, '', '/');
        setDemo(false);
      }}
    />
  );
}
function AuthScreen({ configured, onDemo }: { configured: boolean; onDemo: () => void }) {
  const [mode, setMode] = useState(location.pathname.startsWith('/auth/') ? 'activate' : 'login'),
    [message, setMessage] = useState(''),
    [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage('');
    try {
      if (mode === 'reset') {
        const { error } = await auth.auth.resetPasswordForEmail(String(form.get('email')), {
          redirectTo: location.origin + '/auth/reset',
        });
        if (error) throw error;
        setMessage('Nếu email được cấp tài khoản, bạn sẽ nhận hướng dẫn khôi phục.');
      } else if (mode === 'activate') {
        const { error } = await auth.auth.updateUser({ password: String(form.get('password')) });
        if (error) throw error;
        location.assign('/');
      } else {
        const { error } = await auth.auth.signInWithPassword({
          email: String(form.get('email')),
          password: String(form.get('password')),
        });
        if (error) throw error;
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể đăng nhập.');
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="auth-layout">
      <section className="auth-intro">
        <div className="brand">
          <span className="brand-symbol">
            <Grip size={22} />
          </span>
          <strong>
            Social CRM<span className="brand-ai">AI</span>
          </strong>
        </div>
        <div>
          <div className="eyebrow">TỪ TÍN HIỆU ĐẾN KẾT QUẢ</div>
          <h1>
            Mọi mối quan hệ.
            <br />
            Một không gian làm việc.
          </h1>
          <p>Kết nối dữ liệu, chăm sóc hồ sơ và xây dựng nội dung trong cùng một quy trình.</p>
          <div className="auth-pill">
            <ShieldCheck size={16} /> Workspace riêng · Quyền rõ ràng · AI của bạn
          </div>
        </div>
        <span className="auth-footer">Dành cho tuyển sinh, tuyển dụng và bán hàng.</span>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <div className="mini-icon">
            <KeyRound size={23} />
          </div>
          <h2>
            {mode === 'reset'
              ? 'Khôi phục mật khẩu'
              : mode === 'activate'
                ? 'Kích hoạt tài khoản'
                : 'Chào mừng trở lại'}
          </h2>
          <p>Đăng nhập bằng tài khoản được quản trị viên cấp.</p>
          {!configured && (
            <div className="notice">
              <strong>Đang thiết lập môi trường</strong>
              <p>
                Chưa kết nối dịch vụ đăng nhập. Bạn có thể khám phá giao diện bằng dữ liệu minh họa.
              </p>
            </div>
          )}
          <form onSubmit={submit}>
            {mode !== 'activate' && (
              <Field label="Email">
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="ban@doanhnghiep.vn"
                  required
                  disabled={!configured}
                />
              </Field>
            )}
            {mode !== 'reset' && (
              <Field label={mode === 'activate' ? 'Mật khẩu mới' : 'Mật khẩu'}>
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete={mode === 'activate' ? 'new-password' : 'current-password'}
                  required
                  disabled={!configured}
                />
              </Field>
            )}
            {message && (
              <div className="notice" role="status">
                {message}
              </div>
            )}
            <Button className="full-width" disabled={!configured || pending}>
              {pending
                ? 'Đang xử lý…'
                : mode === 'login'
                  ? 'Đăng nhập'
                  : mode === 'reset'
                    ? 'Gửi hướng dẫn'
                    : 'Lưu mật khẩu'}
            </Button>
          </form>
          <button
            className="text-link"
            onClick={() => setMode(mode === 'reset' ? 'login' : 'reset')}
          >
            {mode === 'reset' ? 'Trở lại đăng nhập' : 'Quên mật khẩu?'}
          </button>
          <div className="divider">
            <span>Khám phá trước</span>
          </div>
          <Button variant="outline" className="full-width" onClick={onDemo}>
            <FlaskConical size={16} /> Mở bản minh họa
          </Button>
          <p className="fine-print">
            Dữ liệu minh họa chỉ để xem giao diện. Các kết nối thật chưa được kích hoạt.
          </p>
        </div>
      </section>
    </main>
  );
}
function WorkspaceApp({
  session,
  demo,
  onLeaveDemo,
}: {
  session: Session | null;
  demo: boolean;
  onLeaveDemo: () => void;
}) {
  const workspaceStorageKey = 'crm.workspace.' + (demo ? 'demo' : session?.user.id);
  const [module, setModule] = useState(currentModule()),
    [workspaceId, setWorkspaceId] = useState(() => {
      try {
        return localStorage.getItem(workspaceStorageKey) ?? '';
      } catch {
        return '';
      }
    }),
    [toast, setToast] = useState('');
  const workspaces = useQuery({
    queryKey: ['workspaces', session?.user.id, demo],
    queryFn: async () => {
      if (demo) return demoWorkspaces;
      const result = await api<{
        data: { role: string; workspaces: Workspace }[];
        platform_admin: boolean;
      }>('/v1/workspaces', { session });
      const memberships = result.data
        .filter((m) => m.workspaces)
        .map((m) => ({ ...m.workspaces, role: m.role }));
      return result.platform_admin
        ? [
            ...memberships,
            {
              id: 'platform',
              name: 'Quản trị nền tảng',
              role: 'platform_admin',
              pack_key: 'sales',
              timezone: 'Asia/Ho_Chi_Minh',
            },
          ]
        : memberships;
    },
  });
  useEffect(() => {
    function pop() {
      setModule(currentModule());
    }
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  const workspace = workspaces.data?.find((w) => w.id === workspaceId) ?? workspaces.data?.[0];
  useEffect(() => {
    if (!workspace) return;
    try {
      localStorage.setItem(workspaceStorageKey, workspace.id);
    } catch {
      /* Selection remains usable in memory when storage is unavailable. */
    }
  }, [workspaceStorageKey, workspace]);
  function navigate(id: string) {
    history.pushState({}, '', (demo ? '/demo' : '') + '/' + id);
    setModule(id);
  }
  if (workspaces.isPending) return <LoadingState />;
  if (workspaces.isError)
    return (
      <ErrorState message={workspaces.error.message} retry={() => void workspaces.refetch()} />
    );
  if (!workspace)
    return (
      <div className="boot">
        <EmptyState
          title="Bạn chưa được gán workspace"
          description="Liên hệ quản trị viên để được cấp quyền hoặc kiểm tra lời mời."
          action={
            <Button variant="outline" onClick={() => void auth?.auth.signOut()}>
              Đăng xuất
            </Button>
          }
        />
      </div>
    );
  const activeModule = workspace.id === 'platform' ? 'admin' : module;
  const platformAdmin = !demo && !!workspaces.data?.some((w) => w.id === 'platform');
  const active = modules.find((m) => m.id === activeModule) ?? modules[0];
  return (
    <RuntimeContext.Provider
      value={{
        demo,
        session,
        workspace,
        notify: setToast,
        platformAdmin,
        openWorkspace: (id) => {
          setWorkspaceId(id);
          navigate('overview');
        },
      }}
    >
      <div className="app-shell">
        <aside className="sidebar">
          <a className="brand" href={demo ? '/demo' : '/'}>
            <span className="brand-symbol">
              <Grip size={21} />
            </span>
            <strong>
              Social CRM<span className="brand-ai">AI</span>
            </strong>
          </a>
          <div className="workspace-card">
            <span className="workspace-avatar">{workspace.name.slice(0, 1)}</span>
            <div>
              <span className="workspace-caption">WORKSPACE</span>
              <select
                aria-label="Chọn workspace"
                value={workspace.id}
                onChange={(e) => setWorkspaceId(e.target.value)}
              >
                {workspaces.data?.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <ChevronDown size={14} />
          </div>
          <nav aria-label="Module chính">
            {modules
              .filter(
                (item) =>
                  (workspace.id !== 'platform' || item.id === 'admin') &&
                  (item.id !== 'admin' || demo || platformAdmin),
              )
              .map((item) => (
                <div key={item.id}>
                  {item.section && <div className="nav-section">{item.section}</div>}
                  <button
                    className={'nav-item ' + (module === item.id ? 'active' : '')}
                    onClick={() => navigate(item.id)}
                  >
                    <item.icon size={18} strokeWidth={1.65} />
                    <span>{item.name}</span>
                    {module === item.id && <span className="nav-active-mark" />}
                  </button>
                </div>
              ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-help">
              <Sparkles size={18} />
              <strong>AI theo cách của bạn</strong>
              <p>
                Kết nối key riêng để bắt đầu.
                <br />
                Bạn kiểm soát quyền và usage.
              </p>
              <button onClick={() => navigate('integrations')}>
                Quản lý kết nối <ChevronRight size={14} />
              </button>
            </div>
            <button
              className="profile"
              onClick={() => (demo ? onLeaveDemo() : void auth?.auth.signOut())}
            >
              <span className="profile-avatar">
                {demo ? 'M' : session?.user.email?.slice(0, 1).toUpperCase()}
              </span>
              <span>
                <strong>{demo ? 'Không gian minh họa' : session?.user.email}</strong>
                <small>{demo ? 'Chỉ xem · Dữ liệu mẫu' : workspace.role}</small>
              </span>
              <LogOut size={15} />
            </button>
          </div>
        </aside>
        <div className="app-main">
          <header className="topbar">
            <div className="breadcrumb">
              <Grip size={17} />
              <span>Không gian làm việc</span>
              <ChevronRight size={14} />
              <strong>{active.name}</strong>
            </div>
            <div className="topbar-actions">
              <span className="industry-label">
                {industryPacks.find((p) => p.key === workspace.pack_key)?.label}
              </span>
              <button
                className="icon-button"
                aria-label="Trợ giúp"
                onClick={() =>
                  setToast('Hướng dẫn thiết lập và vận hành có trong README của dự án.')
                }
              >
                <HelpCircle size={18} />
              </button>
              <button
                className="icon-button"
                aria-label="Thông báo"
                onClick={() => setToast('Chưa có thông báo mới.')}
              >
                <Bell size={18} />
              </button>
            </div>
          </header>
          {demo && (
            <div className="demo-banner">
              <FlaskConical size={15} />
              <span>Bản minh họa — dữ liệu mẫu, chỉ xem; chưa kết nối AI, Facebook hoặc BOT.</span>
              <button onClick={onLeaveDemo}>Về đăng nhập</button>
            </div>
          )}
          <main className="workspace-content" key={workspace.id}>
            {activeModule === 'admin' ? (
              <Admin />
            ) : module === 'overview' ? (
              <Overview onNavigate={navigate} />
            ) : module === 'crm' ? (
              <Crm />
            ) : module === 'contacts' ? (
              <Contacts />
            ) : module === 'sources' ? (
              <Sources />
            ) : module === 'content' ? (
              <ContentStudio />
            ) : module === 'integrations' ? (
              <Integrations />
            ) : module === 'developer' ? (
              <Developer />
            ) : module === 'automation' ? (
              <Automation />
            ) : module === 'trends' ? (
              <Trends />
            ) : module === 'admin' ? (
              <Admin />
            ) : (
              <WorkspaceSettings />
            )}
          </main>
          <footer className="app-footer">
            <span>Social CRM AI</span>
            <span>
              {workspace.timezone} · {demo ? 'MINH HỌA' : 'PRIVATE BETA · CHƯA NGHIỆM THU'}
            </span>
          </footer>
        </div>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button aria-label="Đóng thông báo" onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </RuntimeContext.Provider>
  );
}
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{actions}</div>
    </div>
  );
}
function RecordState({
  query,
  children,
}: {
  query: { isPending: boolean; isError: boolean; error: Error | null; refetch: () => unknown };
  children: ReactNode;
}) {
  return query.isPending ? (
    <LoadingState />
  ) : query.isError ? (
    <ErrorState
      message={query.error?.message ?? 'Không thể tải dữ liệu.'}
      retry={() => void query.refetch()}
    />
  ) : (
    <>{children}</>
  );
}
function Overview({ onNavigate }: { onNavigate: (id: string) => void }) {
  const r = useRuntime(),
    cases = useRows('crm_cases'),
    activities = useRows('activities'),
    sources = useRows('source_items'),
    contents = useRows('content_items');
  const open = (cases.data ?? []).filter((c) => !c.outcome),
    tasks = (activities.data ?? []).filter((a) => !a.completed_at);
  const statuses = [
    {
      label: 'Hồ sơ đang xử lý',
      value: open.length,
      icon: LayoutGrid,
      caption: 'Trong 100 hồ sơ tải gần nhất',
      color: 'plum',
    },
    {
      label: 'Công việc cần làm',
      value: tasks.length,
      icon: Activity,
      caption: 'Đang chờ hoàn thành',
      color: 'teal',
    },
    {
      label: 'Dữ liệu nguồn',
      value: sources.data?.length ?? 0,
      icon: FolderInput,
      caption: 'Trong tập nguồn theo dõi',
      color: 'blue',
    },
    {
      label: 'Nội dung đã tạo',
      value: contents.data?.length ?? 0,
      icon: FileText,
      caption: 'Bản nháp và hàng chờ duyệt',
      color: 'amber',
    },
  ];
  return (
    <>
      <PageHeading
        eyebrow="KHÔNG GIAN LÀM VIỆC"
        title="Mỗi ngày, một kết nối tốt hơn."
        description={`Tổng quan công việc tại ${r.workspace.name}.`}
        actions={
          <Button variant="outline" onClick={() => onNavigate('crm')}>
            <LayoutGrid size={16} /> Mở CRM
          </Button>
        }
      />
      <div className="metrics-grid">
        {statuses.map((s) => (
          <div className="metric" key={s.label}>
            <div className="metric-top">
              <span>{s.label}</span>
              <span className={'metric-icon ' + s.color}>
                <s.icon size={18} />
              </span>
            </div>
            <strong>{cases.isPending ? '—' : s.value}</strong>
            <small>{s.caption}</small>
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-title">
            <div>
              <h2>Công việc tiếp theo</h2>
              <p>Giữ nhịp chăm sóc, không bỏ lỡ liên hệ.</p>
            </div>
            <Badge>{tasks.length} việc</Badge>
          </div>
          <RecordState query={activities}>
            {tasks.length ? (
              tasks.map((a) => (
                <div className="activity-row" key={a.id}>
                  <span className="activity-check">
                    <Check size={14} />
                  </span>
                  <div>
                    <strong>{text(a, 'title')}</strong>
                    <small>{date(a.due_at, r.workspace.timezone)}</small>
                  </div>
                  <Badge tone="warning">Chờ xử lý</Badge>
                </div>
              ))
            ) : (
              <EmptyState
                title="Chưa có công việc"
                description="Tạo lịch follow-up từ hồ sơ CRM."
              />
            )}
          </RecordState>
          <button className="panel-link" onClick={() => onNavigate('crm')}>
            Xem hồ sơ CRM <ChevronRight size={15} />
          </button>
        </section>
        <section className="panel journey-panel">
          <div className="panel-title">
            <div>
              <h2>Bắt đầu cùng Social CRM</h2>
              <p>Thiết lập luồng làm việc đầu tiên của bạn.</p>
            </div>
            <BookOpen size={20} />
          </div>
          {[
            {
              title: 'Nhập dữ liệu nguồn',
              desc: 'CSV hoặc dữ liệu từ BOT được cấp quyền',
              icon: FolderInput,
              module: 'sources',
            },
            {
              title: 'Tạo hồ sơ đầu tiên',
              desc: 'Quản lý nhu cầu theo pipeline của ngành',
              icon: LayoutGrid,
              module: 'crm',
            },
            {
              title: 'Kết nối key AI của bạn',
              desc: 'Thêm và kiểm tra model trước khi sử dụng',
              icon: KeyRound,
              module: 'integrations',
            },
            {
              title: 'Soạn và duyệt nội dung',
              desc: 'Từ ý tưởng đến bản nháp có nguồn',
              icon: FileText,
              module: 'content',
            },
          ].map((s, i) => (
            <button key={s.title} className="journey-step" onClick={() => onNavigate(s.module)}>
              <span className="step-number">{i + 1}</span>
              <span>
                <strong>{s.title}</strong>
                <small>{s.desc}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </section>
      </div>
      <section className="panel recent-panel">
        <div className="panel-title">
          <div>
            <h2>Hồ sơ gần đây</h2>
            <p>Những nhu cầu đang được đội ngũ theo dõi.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onNavigate('crm')}>
            Xem tất cả <ChevronRight size={14} />
          </Button>
        </div>
        <RecordState query={cases}>
          {open.length ? (
            <DataTable
              data={open.slice(0, 5)}
              columns={[
                {
                  accessorKey: 'title',
                  header: 'Tên hồ sơ',
                  cell: (info) => <strong>{String(info.getValue())}</strong>,
                },
                {
                  accessorKey: 'case_type',
                  header: 'Bộ cấu hình',
                  cell: (info) => industryPacks.find((p) => p.key === info.getValue())?.label,
                },
                {
                  accessorKey: 'updated_at',
                  header: 'Cập nhật',
                  cell: (info) => date(info.getValue(), r.workspace.timezone),
                },
                {
                  id: 'status',
                  header: 'Trạng thái',
                  cell: () => <Badge tone="plum">Đang xử lý</Badge>,
                },
              ]}
            />
          ) : (
            <EmptyState
              title="Không gian cho kết nối đầu tiên"
              description="Tạo hồ sơ hoặc import dữ liệu để bắt đầu."
            />
          )}
        </RecordState>
      </section>
    </>
  );
}
function Crm() {
  const runtime = useRuntime(),
    client = useQueryClient(),
    stages = useRows('stages'),
    contacts = useRows('contacts'),
    team = useTeam(runtime);
  const params = new URLSearchParams(location.search);
  const [search, setSearch] = useState(params.get('q') ?? ''),
    [stage, setStage] = useState(params.get('stage') ?? ''),
    [view, setView] = useState(params.get('view') ?? 'kanban'),
    [owner, setOwner] = useState(params.get('owner') ?? ''),
    [tag, setTag] = useState(params.get('tag') ?? ''),
    [outcome, setOutcome] = useState(params.get('outcome') ?? ''),
    [group, setGroup] = useState(params.get('group') ?? 'none'),
    [sort, setSort] = useState(params.get('sort') ?? 'id'),
    [selection, setSelection] = useState<string[]>([]),
    [initialStage, setInitialStage] = useState<string | undefined>(),
    [cursor, setCursor] = useState(''),
    [create, setCreate] = useState(false),
    [selected, setSelected] = useState<Row | null>(null);
  const cases = useQuery({
    queryKey: [
      'cases',
      runtime.workspace.id,
      search,
      stage,
      owner,
      tag,
      outcome,
      cursor,
      runtime.demo,
      sort,
    ],
    queryFn: async () => {
      if (runtime.demo) {
        const data = demoRows('crm_cases', runtime.workspace.pack_key).filter(
          (c) =>
            text(c, 'title').toLowerCase().includes(search.toLowerCase()) &&
            (!stage || c.stage_id === stage) &&
            (!owner || (owner === 'unassigned' ? !c.owner_id : c.owner_id === owner)) &&
            (!tag || (Array.isArray(c.tags) && c.tags.includes(tag))) &&
            (!outcome || (outcome === 'open' ? !c.outcome : c.outcome === outcome)),
        );
        if (sort === 'title')
          data.sort((a, b) => text(a, 'title').localeCompare(text(b, 'title'), 'vi'));
        if (sort === 'updated_at')
          data.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
        return { data, next_cursor: null as string | null };
      }
      const query = new URLSearchParams({
        q: search,
        sort,
        ...(owner ? { owner } : {}),
        ...(tag ? { tag } : {}),
        ...(outcome ? { outcome } : {}),
        ...(stage ? { stage } : {}),
        ...(cursor ? { cursor } : {}),
      });
      return api<{ data: Row[]; next_cursor: string | null }>('/v1/cases?' + query, runtime);
    },
  });
  useEffect(() => {
    const p = new URLSearchParams();
    if (search) p.set('q', search);
    if (stage) p.set('stage', stage);
    if (owner) p.set('owner', owner);
    if (tag) p.set('tag', tag);
    if (outcome) p.set('outcome', outcome);
    if (group !== 'none') p.set('group', group);
    if (sort !== 'id') p.set('sort', sort);
    p.set('view', view);
    history.replaceState({}, '', location.pathname + '?' + p);
  }, [search, stage, owner, tag, outcome, group, view, sort]);
  const filters: CaseFilters = { q: search, stage, owner, tag, outcome, group, view, sort };
  function changeFilters(value: CaseFilters) {
    setSearch(value.q);
    setStage(value.stage);
    setOwner(value.owner);
    setTag(value.tag);
    setOutcome(value.outcome);
    setGroup(value.group);
    setSort(value.sort);
    setView(value.view);
    setCursor('');
    setSelection([]);
  }
  const ordered = [...(stages.data ?? [])].sort((a, b) => Number(a.position) - Number(b.position));
  const columns: ColumnDef<Row, unknown>[] = [
    ...(!runtime.demo && runtime.workspace.role !== 'viewer'
      ? [
          {
            id: 'select',
            header: 'Chọn',
            enableSorting: false,
            cell: (i: { row: { original: Row } }) => (
              <input
                type="checkbox"
                aria-label={'Chọn ' + text(i.row.original, 'title')}
                checked={selection.includes(i.row.original.id)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) =>
                  setSelection(
                    e.target.checked
                      ? [...selection, i.row.original.id]
                      : selection.filter((id) => id !== i.row.original.id),
                  )
                }
              />
            ),
          },
        ]
      : []),
    {
      accessorKey: 'title',
      header: 'Hồ sơ',
      cell: (i) => (
        <div className="record-name">
          <span className="record-avatar">{String(i.getValue()).slice(0, 1)}</span>
          <strong>{String(i.getValue())}</strong>
        </div>
      ),
    },
    {
      accessorKey: 'contact_id',
      header: 'Người liên hệ',
      cell: (i) =>
        String(
          i.row.original.contact_name ??
            contacts.data?.find((c) => c.id === i.getValue())?.name ??
            (i.getValue() ? 'Liên hệ đã liên kết' : 'Chưa xác minh'),
        ),
    },
    {
      accessorKey: 'stage_id',
      header: 'Giai đoạn',
      cell: (i) => (
        <Badge tone="plum">
          {String(stages.data?.find((s) => s.id === i.getValue())?.name ?? '—')}
        </Badge>
      ),
    },
    {
      accessorKey: 'owner_id',
      header: 'Phụ trách',
      cell: (i) =>
        String(
          team.data?.find((m) => m.user_id === i.getValue())?.email ??
            (i.getValue() ? 'Thành viên không còn hoạt động' : 'Chưa phân công'),
        ),
    },
    {
      accessorKey: 'outcome',
      header: 'Kết quả',
      cell: (i) => outcomeLabels[String(i.getValue())] ?? 'Đang xử lý',
    },
    {
      accessorKey: 'updated_at',
      header: 'Cập nhật',
      cell: (i) => date(i.getValue(), runtime.workspace.timezone),
    },
  ];
  async function move(record: Row, stageId: string) {
    if (runtime.demo) return;
    try {
      await api('/v1/cases/' + record.id, {
        ...runtime,
        method: 'PATCH',
        data: { stage_id: stageId, version: record.version },
      });
      await client.invalidateQueries();
      runtime.notify('Đã cập nhật giai đoạn.');
    } catch (e) {
      runtime.notify((e as Error).message);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="QUẢN LÝ QUAN HỆ"
        title={
          industryPacks.find((p) => p.key === runtime.workspace.pack_key)?.caseLabel ?? 'Hồ sơ CRM'
        }
        description="Từ nhu cầu đầu tiên đến kết quả. Mọi bước đều có lịch sử."
        actions={
          <Button
            onClick={() => {
              setInitialStage(undefined);
              setCreate(true);
            }}
            disabled={runtime.demo || runtime.workspace.role === 'viewer'}
          >
            <Plus size={17} /> Tạo hồ sơ
          </Button>
        }
      />
      <div className="workbench">
        <div className="controlbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Tìm hồ sơ"
              value={search}
              placeholder="Tìm hồ sơ…"
              onChange={(e) => {
                setSearch(e.target.value);
                setCursor('');
                setSelection([]);
              }}
            />
          </div>
          <div className="filter-control">
            <Filter size={15} />
            <select
              aria-label="Lọc giai đoạn"
              value={stage}
              onChange={(e) => {
                setStage(e.target.value);
                setCursor('');
                setSelection([]);
              }}
            >
              <option value="">Tất cả giai đoạn</option>
              {ordered.map((s) => (
                <option key={s.id} value={s.id}>
                  {text(s, 'name')}
                </option>
              ))}
            </select>
          </div>
          <div className="control-spacer" />
          <span className="record-count">{cases.data?.data.length ?? 0} hồ sơ / trang</span>
          <div className="view-toggle">
            <button
              aria-label="Xem Kanban"
              aria-pressed={view === 'kanban'}
              className={view === 'kanban' ? 'selected' : ''}
              onClick={() => setView('kanban')}
            >
              <LayoutGrid size={17} />
            </button>
            <button
              aria-label="Xem danh sách"
              aria-pressed={view === 'list'}
              className={view === 'list' ? 'selected' : ''}
              onClick={() => setView('list')}
            >
              <List size={18} />
            </button>
          </div>
        </div>
        <CaseWorkbenchTools
          runtime={runtime}
          filters={filters}
          onChange={changeFilters}
          rows={cases.data?.data ?? []}
          selected={selection}
          onSelected={setSelection}
        />
        <RecordState query={cases}>
          {!cases.data?.data.length ? (
            <EmptyState
              title="Chưa có hồ sơ phù hợp"
              description="Thử thay đổi bộ lọc hoặc tạo hồ sơ mới."
            />
          ) : view === 'list' ? (
            group === 'none' ? (
              <DataTable
                enableSorting={false}
                data={cases.data.data}
                columns={columns}
                onRowClick={setSelected}
              />
            ) : (
              [
                ...new Set(
                  cases.data.data.map((row) =>
                    String(
                      group === 'stage'
                        ? row.stage_id
                        : group === 'owner'
                          ? (row.owner_id ?? '')
                          : (row.outcome ?? ''),
                    ),
                  ),
                ),
              ].map((key) => (
                <section className="crm-group" key={key}>
                  <h2>
                    {group === 'stage'
                      ? String(stages.data?.find((s) => s.id === key)?.name ?? 'Giai đoạn khác')
                      : group === 'owner'
                        ? String(
                            team.data?.find((m) => m.user_id === key)?.email ??
                              (key ? 'Thành viên không còn hoạt động' : 'Chưa phân công'),
                          )
                        : (outcomeLabels[key] ?? 'Đang xử lý')}
                  </h2>
                  <DataTable
                    data={cases.data.data.filter(
                      (row) =>
                        String(
                          group === 'stage'
                            ? row.stage_id
                            : group === 'owner'
                              ? (row.owner_id ?? '')
                              : (row.outcome ?? ''),
                        ) === key,
                    )}
                    enableSorting={false}
                    columns={columns}
                    onRowClick={setSelected}
                  />
                </section>
              ))
            )
          ) : (
            <div className="kanban-board">
              {ordered
                .filter((s) => !stage || s.id === stage)
                .map((s, index) => {
                  const records = cases.data.data.filter((c) => c.stage_id === s.id);
                  return (
                    <section className="kanban-column" key={s.id}>
                      <div className={'kanban-title stage-color-' + (index % 4)}>
                        <h2>{text(s, 'name')}</h2>
                        <span>{records.length}</span>
                        <button
                          aria-label={`Thêm hồ sơ ${text(s, 'name')}`}
                          disabled={runtime.demo || runtime.workspace.role === 'viewer'}
                          onClick={() => {
                            setInitialStage(s.id);
                            setCreate(true);
                          }}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                      <div className="kanban-cards">
                        {records.map((record) => (
                          <article className="kanban-card" key={record.id}>
                            <div className="card-top">
                              <Badge>
                                {
                                  industryPacks.find((p) => p.key === runtime.workspace.pack_key)
                                    ?.label
                                }
                              </Badge>
                              <button
                                className="icon-button"
                                aria-label={'Mở ' + text(record, 'title')}
                                onClick={() => setSelected(record)}
                              >
                                <MoreHorizontal size={17} />
                              </button>
                            </div>
                            <button className="card-title" onClick={() => setSelected(record)}>
                              {text(record, 'title')}
                            </button>
                            <div className="card-contact">
                              <Contact size={14} />
                              {String(
                                record.contact_name ??
                                  contacts.data?.find((c) => c.id === record.contact_id)?.name ??
                                  'Chưa có thông tin liên hệ',
                              )}
                            </div>
                            <div className="card-tags">
                              {Array.isArray(record.tags) &&
                                record.tags.map((tag) => (
                                  <span key={String(tag)}>{String(tag)}</span>
                                ))}
                            </div>
                            <div className="card-bottom">
                              <span>
                                <span className="small-avatar">
                                  {text(record, 'title').slice(0, 1)}
                                </span>{' '}
                                {String(
                                  team.data?.find((m) => m.user_id === record.owner_id)?.email ??
                                    (record.owner_id
                                      ? 'Thành viên không còn hoạt động'
                                      : 'Chưa phân công'),
                                )}
                              </span>
                              <select
                                aria-label={'Giai đoạn của ' + text(record, 'title')}
                                value={String(record.stage_id)}
                                disabled={runtime.demo || runtime.workspace.role === 'viewer'}
                                onChange={(e) => void move(record, e.target.value)}
                              >
                                {ordered.map((stage) => (
                                  <option key={stage.id} value={stage.id}>
                                    {text(stage, 'name')}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </article>
                        ))}
                        {!records.length && <div className="empty-column">Chưa có hồ sơ</div>}
                      </div>
                    </section>
                  );
                })}
            </div>
          )}
        </RecordState>
        <div className="pagination">
          <span>Danh sách phân trang · nhóm và chọn trong tối đa 50 hồ sơ/trang</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!cursor}
            onClick={() => {
              setCursor('');
              setSelection([]);
            }}
          >
            Trang đầu
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!cases.data?.next_cursor}
            onClick={() => {
              setCursor(cases.data!.next_cursor!);
              setSelection([]);
            }}
          >
            Trang tiếp
          </Button>
        </div>
      </div>
      <CreateDialog
        kind="case"
        open={create}
        onOpenChange={setCreate}
        initialStage={initialStage}
      />
      {selected && (
        <CaseRecordForm runtime={runtime} record={selected} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
function Contacts() {
  const r = useRuntime(),
    [create, setCreate] = useState(false),
    [search, setSearch] = useState(''),
    [cursor, setCursor] = useState(''),
    [selected, setSelected] = useState<Row | null>(null);
  const rows = useQuery({
    queryKey: ['records', r.workspace.id, 'contacts', r.demo, search, cursor],
    queryFn: async () =>
      r.demo
        ? {
            data: demoRows('contacts', r.workspace.pack_key).filter((c) =>
              text(c, 'name').toLowerCase().includes(search.toLowerCase()),
            ),
            next_cursor: null,
          }
        : api<{ data: Row[]; next_cursor: string | null }>(
            '/v1/contacts?' + new URLSearchParams({ q: search, ...(cursor ? { cursor } : {}) }),
            r,
          ),
  });
  async function download() {
    try {
      const response = await fetch('/api/v1/export/contacts', {
        headers: {
          Authorization: `Bearer ${r.session?.access_token}`,
          'X-Workspace-Id': r.workspace.id,
        },
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: { message?: string } };
        throw new Error(result.error?.message ?? 'Không thể export. Hãy thử lại.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'contacts.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      r.notify((e as Error).message);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="CRM / DANH BẠ"
        title="Người liên hệ"
        description="Một người liên hệ, nhiều hồ sơ và cơ hội độc lập."
        actions={
          <>
            <Button
              variant="outline"
              disabled={r.demo || !['owner', 'admin'].includes(r.workspace.role)}
              onClick={() => void download()}
            >
              <Download size={16} /> Export (tối đa 1.000)
            </Button>
            <Button
              onClick={() => setCreate(true)}
              disabled={r.demo || r.workspace.role === 'viewer'}
            >
              <Plus size={16} /> Tạo liên hệ
            </Button>
          </>
        }
      />
      <section className="workbench">
        <div className="controlbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Tìm liên hệ"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCursor('');
              }}
              placeholder="Tìm người liên hệ theo tên…"
            />
          </div>
        </div>
        <RecordState query={rows}>
          {rows.data?.data.length ? (
            <DataTable
              onRowClick={setSelected}
              data={rows.data.data}
              columns={[
                {
                  accessorKey: 'name',
                  header: 'Người liên hệ',
                  cell: (i) => <strong>{String(i.getValue())}</strong>,
                },
                {
                  accessorKey: 'email',
                  header: 'Email',
                  cell: (i) => String(i.getValue() ?? 'Chưa có'),
                },
                {
                  accessorKey: 'phone',
                  header: 'Số điện thoại',
                  cell: (i) => String(i.getValue() ?? 'Chưa có'),
                },
                {
                  accessorKey: 'created_at',
                  header: 'Ngày tạo',
                  cell: (i) => date(i.getValue(), r.workspace.timezone),
                },
              ]}
            />
          ) : (
            <EmptyState
              title="Chưa có liên hệ"
              description="Thông tin chưa xác minh được để trống; không tự suy đoán."
            />
          )}
        </RecordState>
      </section>
      <div className="pagination">
        <span>{rows.data?.data.length ?? 0} liên hệ / trang · tối đa 50</span>
        <Button size="sm" variant="outline" disabled={!cursor} onClick={() => setCursor('')}>
          Trang đầu
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!rows.data?.next_cursor}
          onClick={() => setCursor(rows.data!.next_cursor!)}
        >
          Trang tiếp
        </Button>
      </div>
      <CreateDialog kind="contact" open={create} onOpenChange={setCreate} />
      {selected && (
        <ContactRecordForm runtime={r} record={selected} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
function Sources() {
  const r = useRuntime(),
    rows = useRows('source_items'),
    signals = useRows('signals'),
    [convert, setConvert] = useState<Row | null>(null),
    [open, setOpen] = useState(false);
  return (
    <>
      <PageHeading
        eyebrow="DỮ LIỆU & TÍN HIỆU"
        title="Hộp dữ liệu nguồn"
        description="Lưu nguồn gốc, kiểm tra tín hiệu và chuyển thành hồ sơ cần xử lý."
        actions={
          <Button disabled={r.demo || r.workspace.role === 'viewer'} onClick={() => setOpen(true)}>
            <FolderInput size={16} /> Import CSV
          </Button>
        }
      />
      <div className="notice notice-inline">
        <ShieldCheck size={18} />
        <span>
          Phạm vi dữ liệu là tập nguồn bạn cung cấp. Facebook Pages và Lead Ads đang chờ kiểm chứng
          quyền.
        </span>
        <Badge tone="warning">Chưa kết nối Meta</Badge>
      </div>
      <AnalysisWorkbench
        runtime={r}
        onConvert={(sourceId, title) => {
          const signal = signals.data?.find((s) => s.source_item_id === sourceId);
          if (signal?.case_id) r.notify('Nguồn này đã liên kết hồ sơ CRM.');
          else if (signal) setConvert({ ...signal, suggested_title: title });
        }}
      />
      <section className="workbench">
        <div className="section-toolbar">
          <strong>Dữ liệu đã nhận</strong>
          <Badge>{rows.data?.length ?? 0} bản ghi gần nhất</Badge>
        </div>
        <RecordState query={rows}>
          {rows.data?.length ? (
            <DataTable
              data={rows.data}
              columns={[
                {
                  accessorKey: 'text',
                  header: 'Nội dung nguồn',
                  cell: (i) => <span className="source-excerpt">{String(i.getValue())}</span>,
                },
                {
                  accessorKey: 'connector_key',
                  header: 'Đường nhập',
                  cell: (i) => <Badge>{String(i.getValue()).toUpperCase()}</Badge>,
                },
                {
                  accessorKey: 'verification_status',
                  header: 'Xác minh',
                  cell: () => <Badge tone="warning">Do người gửi khai báo</Badge>,
                },
                {
                  accessorKey: 'observed_at',
                  header: 'Quan sát lúc',
                  cell: (i) => date(i.getValue(), r.workspace.timezone),
                },
                {
                  accessorKey: 'source_url',
                  header: 'Bằng chứng',
                  cell: (i) =>
                    typeof i.getValue() === 'string' ? (
                      <a href={String(i.getValue())} target="_blank" rel="noopener noreferrer">
                        Mở nguồn
                      </a>
                    ) : (
                      'Chưa có URL'
                    ),
                },
                {
                  id: 'convert',
                  header: 'Hồ sơ CRM',
                  cell: (i) => {
                    const signal = signals.data?.find(
                      (s) => s.source_item_id === i.row.original.id,
                    );
                    return signal?.case_id ? (
                      <Badge tone="success">Đã chuyển thành hồ sơ</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={r.demo || r.workspace.role === 'viewer' || !signal}
                        onClick={() => signal && setConvert(signal)}
                      >
                        Chuyển thành hồ sơ
                      </Button>
                    );
                  },
                },
              ]}
            />
          ) : (
            <EmptyState
              title="Bắt đầu từ dữ liệu bạn có"
              description="Import CSV tối đa 100 dòng/lần hoặc kết nối BOT bằng API key riêng."
            />
          )}
        </RecordState>
      </section>
      <CsvImport open={open} onOpenChange={setOpen} />
      <CreateDialog
        kind="case"
        open={!!convert}
        onOpenChange={(v) => !v && setConvert(null)}
        signalId={convert?.id}
        initialTitle={String(convert?.suggested_title ?? '')}
      />
    </>
  );
}
function CsvImport({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const r = useRuntime(),
    client = useQueryClient(),
    [csv, setCsv] = useState(''),
    [namespace, setNamespace] = useState(''),
    [error, setError] = useState(''),
    [mapping, setMapping] = useState({
      external_id: 'external_id',
      text: 'text',
      source_url: 'source_url',
      observed_at: 'observed_at',
    }),
    [pending, setPending] = useState(false);
  let preview: ReturnType<typeof previewCsv> | null = null;
  try {
    if (csv && namespace) preview = previewCsv(csv, mapping, namespace);
  } catch {
    /* Validation is shown on preview action. */
  }
  async function submit() {
    if (!preview || preview.rows.some((row) => row.errors.length) || preview.parseErrors.length)
      return;
    setPending(true);
    try {
      const response = await api<{ received: number; duplicates: number }>('/v1/signals/batch', {
        ...r,
        method: 'POST',
        data: { items: preview.rows.filter((row) => !row.duplicate).map((row) => row.data) },
      });
      r.notify(`Đã nhận ${response.received} dòng; ${response.duplicates} dòng trùng.`);
      await client.invalidateQueries();
      onOpenChange(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Import dữ liệu nguồn"
      description="Xem trước và ánh xạ cột. Dữ liệu nhập giữ nguyên trạng thái do người dùng khai báo."
    >
      <div className="form-grid">
        <Field label="Namespace nguồn" hint="Dùng cùng một tên cho các lần nhập lại cùng nguồn.">
          <input
            value={namespace}
            onChange={(e) => setNamespace(e.target.value)}
            placeholder="form-tu-van-2026"
            required
          />
        </Field>
        <Field label="File CSV" hint="UTF-8 · tối đa 256 KB · 100 dòng">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (file.size > 262144) {
                  setError('CSV tối đa 256 KB.');
                  return;
                }
                setCsv(await file.text());
              }
            }}
          />
        </Field>
      </div>
      <div className="form-grid">
        {Object.entries(mapping).map(([field, column]) => (
          <Field
            key={field}
            label={
              {
                external_id: 'Cột ID ổn định',
                text: 'Cột nội dung',
                source_url: 'Cột URL nguồn',
                observed_at: 'Cột thời gian ISO 8601',
              }[field] ?? field
            }
          >
            <input
              value={column}
              onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
            />
          </Field>
        ))}
      </div>
      {preview && (
        <div className="csv-preview">
          <p>
            {preview.rows.length} dòng · {preview.rows.filter((row) => row.duplicate).length} dòng
            trùng trong file
          </p>
          {preview.rows.map((row) => (
            <div className="csv-row" key={row.row}>
              <span>Dòng {row.row}</span>
              <span>
                {row.errors.length
                  ? row.errors.join('; ')
                  : row.duplicate
                    ? 'Trùng ID trong file'
                    : row.data?.text.slice(0, 100)}
              </span>
              <Badge tone={row.errors.length ? 'warning' : 'success'}>
                {row.errors.length ? 'Cần sửa' : 'Hợp lệ'}
              </Badge>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <Button
          variant="outline"
          disabled={!preview}
          onClick={() => {
            if (!preview) return;
            const report =
              '\uFEFFrow,status,detail\r\n' +
              preview.rows
                .map((row) =>
                  [
                    row.row,
                    row.errors.length ? 'error' : row.duplicate ? 'duplicate' : 'valid',
                    row.errors.join('; '),
                  ]
                    .map(csvCell)
                    .join(','),
                )
                .join('\r\n') +
              '\r\n' +
              preview.parseErrors
                .map((e) => [e.row ?? '', 'parse_error', e.message].map(csvCell).join(','))
                .join('\r\n');
            const url = URL.createObjectURL(new Blob([report], { type: 'text/csv;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'csv-validation.csv';
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          Tải báo cáo kiểm tra
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            try {
              const p = previewCsv(csv, mapping, namespace);
              setError(p.parseErrors.map((e) => e.message).join('; '));
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Kiểm tra file
        </Button>
        <Button
          disabled={
            !preview ||
            !preview.rows.length ||
            preview.rows.some((row) => row.errors.length > 0) ||
            preview.parseErrors.length > 0 ||
            pending ||
            r.demo
          }
          onClick={() => void submit()}
        >
          {pending ? 'Đang import…' : 'Nhập dữ liệu hợp lệ'}
        </Button>
      </div>
    </Modal>
  );
}
function ContentStudio() {
  const r = useRuntime(),
    client = useQueryClient(),
    items = useRows('content_items'),
    versions = useRows('content_versions'),
    [open, setOpen] = useState(false),
    [selected, setSelected] = useState<Row | null>(null),
    [body, setBody] = useState(''),
    [busy, setBusy] = useState(false);
  async function action(action: string) {
    if (!selected) return;
    setBusy(true);
    try {
      const payload =
        action === 'edit'
          ? { body, version: selected.current_version }
          : { version: selected.current_version };
      await api('/v1/content/' + selected.id + (action === 'edit' ? '' : '/' + action), {
        ...r,
        method: action === 'edit' ? 'PATCH' : 'POST',
        data: payload,
      });
      await client.invalidateQueries();
      setSelected(null);
      r.notify('Đã cập nhật nội dung.');
    } catch (e) {
      r.notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="NGHIÊN CỨU & SÁNG TẠO"
        title="Content Studio"
        description="Giữ giọng thương hiệu, nguồn tham chiếu và từng phiên bản nội dung."
        actions={
          <Button disabled={r.demo || r.workspace.role === 'viewer'} onClick={() => setOpen(true)}>
            <Plus size={16} /> Tạo bản nháp
          </Button>
        }
      />
      <div className="studio-tabs">
        <span className="selected">
          Tất cả nội dung <Badge>{items.data?.length ?? 0}</Badge>
        </span>
        <span>Bản nháp</span>
        <span>Chờ duyệt</span>
        <span>Đã duyệt</span>
      </div>
      <RecordState query={items}>
        {items.data?.length ? (
          <div className="content-grid">
            {items.data.map((item) => (
              <article className="panel content-card" key={item.id}>
                <div>
                  <Badge
                    tone={
                      item.status === 'approved'
                        ? 'success'
                        : item.status === 'in_review'
                          ? 'warning'
                          : 'plum'
                    }
                  >
                    {item.status === 'approved'
                      ? 'Đã duyệt'
                      : item.status === 'in_review'
                        ? 'Chờ duyệt'
                        : 'Bản nháp'}
                  </Badge>
                  <span className="muted">v{String(item.current_version)}</span>
                </div>
                <h2>{text(item, 'title')}</h2>
                <p>
                  {String(
                    versions.data?.find(
                      (v) => v.content_item_id === item.id && v.version === item.current_version,
                    )?.body ?? '',
                  ).slice(0, 200)}
                </p>
                <footer>
                  <span>{date(item.created_at, r.workspace.timezone)}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelected(item);
                      setBody(
                        String(
                          versions.data?.find(
                            (v) =>
                              v.content_item_id === item.id && v.version === item.current_version,
                          )?.body ?? '',
                        ),
                      );
                    }}
                  >
                    Mở nội dung
                  </Button>
                </footer>
              </article>
            ))}
          </div>
        ) : (
          <section className="panel">
            <EmptyState
              title="Không gian cho ý tưởng tiếp theo"
              description="Tạo bản nháp thủ công hoặc gửi job tạo nội dung sau khi kết nối key AI."
            />
          </section>
        )}
      </RecordState>
      <CreateDialog kind="draft" open={open} onOpenChange={setOpen} />
      {selected && (
        <Modal
          open
          onOpenChange={(v) => !v && setSelected(null)}
          title={text(selected, 'title')}
          description={`Phiên bản ${String(selected.current_version)}. Sửa nội dung sẽ làm mất hiệu lực phê duyệt trước đó.`}
        >
          <Field label="Nội dung">
            <textarea
              className="editor"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={r.demo || r.workspace.role === 'viewer'}
            />
          </Field>
          <details>
            <summary>Lịch sử phiên bản</summary>
            {versions.data
              ?.filter((v) => v.content_item_id === selected.id)
              .map((v) => (
                <div className="version-entry" key={v.id}>
                  <strong>Phiên bản {String(v.version)}</strong>
                  <p>{text(v, 'body')}</p>
                </div>
              ))}
          </details>
          <div className="form-actions">
            <Button
              variant="outline"
              disabled={r.demo || busy || r.workspace.role === 'viewer'}
              onClick={() => void action('edit')}
            >
              Lưu phiên bản mới
            </Button>
            <Button
              disabled={r.demo || busy || selected.status === 'approved'}
              onClick={() => void action('review')}
            >
              Gửi duyệt
            </Button>
            {['owner', 'admin'].includes(r.workspace.role) && (
              <Button
                disabled={r.demo || busy || selected.status !== 'in_review'}
                onClick={() => void action('approve')}
              >
                <CheckCheck size={16} /> Duyệt để xuất thủ công
              </Button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
function Integrations() {
  const r = useRuntime(),
    rows = useRows('provider_connections'),
    [open, setOpen] = useState(false),
    client = useQueryClient();
  async function perform(id: string, action: string) {
    try {
      const result = await api<{ status: string; latency_ms?: number }>(
        '/v1/providers/' + id + '/' + action,
        { ...r, method: 'POST', data: {} },
      );
      r.notify(
        action === 'test'
          ? `Kiểm tra: ${result.status}; ${result.latency_ms ?? '—'} ms`
          : 'Đã tắt kết nối.',
      );
      await client.invalidateQueries();
    } catch (e) {
      r.notify((e as Error).message);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="KẾT NỐI CÓ KIỂM SOÁT"
        title="Trung tâm tích hợp"
        description="Key AI, kết nối nguồn và API key cho BOT có quyền sử dụng riêng."
        actions={
          <>
            <Button variant="outline" onClick={() => location.assign('/developer')}>
              API key kết nối Muse
            </Button>
            <Button
              disabled={r.demo || r.workspace.role === 'viewer'}
              onClick={() => setOpen(true)}
            >
              <Plus size={16} /> Thêm key AI
            </Button>
          </>
        }
      />
      <h2 className="section-label">KEY AI CỦA BẠN</h2>
      <div className="integration-grid">
        {rows.data?.map((row) => (
          <section className="panel connection-card" key={row.id}>
            <div className="connection-top">
              <span className="provider-logo">
                <Sparkles size={25} />
              </span>
              <Badge tone={row.status === 'VERIFIED' ? 'success' : 'warning'}>
                {text(row, 'status')}
              </Badge>
            </div>
            <h2>{text(row, 'label')}</h2>
            <p>OpenAI API · {text(row, 'model')}</p>
            <code>{text(row, 'masked_key')}</code>
            <div className="connection-actions">
              <Button
                variant="outline"
                size="sm"
                disabled={r.demo}
                onClick={() => void perform(row.id, 'test')}
              >
                Kiểm tra có tính usage
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={r.demo}
                onClick={() => void perform(row.id, 'disable')}
              >
                Tắt
              </Button>
            </div>
          </section>
        ))}
        <section className="panel connection-card add-connection">
          <div className="mini-icon">
            <KeyRound size={23} />
          </div>
          <h2>Kết nối AI của bạn</h2>
          <p>Thêm OpenAI API key riêng. Kiểm tra thực tế trước khi dùng cho tác vụ.</p>
          <Button variant="outline" disabled={r.demo} onClick={() => setOpen(true)}>
            <Plus size={15} /> Thêm kết nối
          </Button>
        </section>
      </div>
      <h2 className="section-label">NGUỒN DỮ LIỆU</h2>
      <div className="integration-grid">
        {[
          {
            name: 'CSV & dữ liệu của bạn',
            description: 'Import có preview, mapping và chống trùng.',
            icon: FolderInput,
            status: 'Sẵn sàng cấu hình',
          },
          {
            name: 'Facebook Pages',
            description: 'Cần Page token, đúng quyền endpoint và kiểm chứng tài khoản.',
            icon: Contact,
            status: 'Chưa kết nối',
          },
          {
            name: 'BOT & hệ thống ngoài',
            description: 'Nhận dữ liệu qua REST với API key đúng workspace.',
            icon: Code2,
            status: 'Sẵn sàng cấu hình',
          },
        ].map((card) => (
          <section className="panel connection-card" key={card.name}>
            <div className="connection-top">
              <span className="source-logo">
                <card.icon size={22} />
              </span>
              <Badge>{card.status}</Badge>
            </div>
            <h2>{card.name}</h2>
            <p>{card.description}</p>
          </section>
        ))}
      </div>
      <div className="notice notice-inline">
        <ShieldCheck size={18} />
        <span>
          Key AI không cấp quyền truy cập Facebook. Ứng dụng chỉ ghi nhận usage phát sinh qua chính
          ứng dụng.
        </span>
      </div>
      <CreateDialog kind="provider" open={open} onOpenChange={setOpen} />
    </>
  );
}
function Developer() {
  const r = useRuntime(),
    keys = useRows('api_keys'),
    jobs = useRows('jobs'),
    [open, setOpen] = useState(false),
    [issued, setIssued] = useState(''),
    client = useQueryClient();
  async function revoke(id: string) {
    try {
      await api('/v1/bot-keys/' + id + '/revoke', { ...r, method: 'POST', data: {} });
      await client.invalidateQueries();
      r.notify('Đã thu hồi key.');
    } catch (e) {
      r.notify((e as Error).message);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="API & BOT"
        title="Developer Console"
        description="Một contract REST, workspace xác thực và quyền tối thiểu cho mỗi BOT."
        actions={
          <Button
            disabled={r.demo || !['owner', 'admin'].includes(r.workspace.role)}
            onClick={() => setOpen(true)}
          >
            <Plus size={16} /> Tạo API key
          </Button>
        }
      />
      {issued && (
        <div className="notice">
          <strong>API key chỉ hiển thị một lần. Hãy lưu vào secret manager của BOT.</strong>
          <code className="issued-key">{issued}</code>
          <Button
            variant="outline"
            onClick={() =>
              void navigator.clipboard.writeText(issued).then(
                () => r.notify('Đã sao chép API key.'),
                () => r.notify('Hãy chọn và sao chép key bên trên.'),
              )
            }
          >
            Sao chép API key
          </Button>
          <Button variant="outline" onClick={() => setIssued('')}>
            Tôi đã lưu key
          </Button>
        </div>
      )}
      <MuseSetup runtime={r} onCreateKey={() => setOpen(true)} />
      <section className="panel">
        <div className="panel-title">
          <div>
            <h2>API key cho BOT</h2>
            <p>Thu hồi có hiệu lực ở lần xác thực kế tiếp.</p>
          </div>
          <Badge>REST v1</Badge>
        </div>
        <RecordState query={keys}>
          {keys.data?.length ? (
            <DataTable
              data={keys.data}
              columns={[
                {
                  accessorKey: 'prefix',
                  header: 'Key',
                  cell: (i) => <code>{String(i.getValue())}…</code>,
                },
                {
                  accessorKey: 'scopes',
                  header: 'Quyền',
                  cell: (i) =>
                    Array.isArray(i.getValue()) ? (i.getValue() as string[]).join(', ') : '—',
                },
                {
                  accessorKey: 'expires_at',
                  header: 'Hết hạn',
                  cell: (i) => date(i.getValue(), r.workspace.timezone),
                },
                {
                  id: 'actions',
                  header: 'Trạng thái',
                  cell: (i) =>
                    i.row.original.revoked_at ? (
                      <Badge>Đã thu hồi</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={r.demo}
                        onClick={() => void revoke(i.row.original.id)}
                      >
                        Thu hồi
                      </Button>
                    ),
                },
              ]}
            />
          ) : (
            <EmptyState
              title="Chưa có API key"
              description="Tạo key với scope và ngày hết hạn phù hợp cho từng BOT."
            />
          )}
        </RecordState>
      </section>
      <div className="overview-grid developer-grid">
        <section className="panel">
          <div className="panel-title">
            <h2>Gọi API đầu tiên</h2>
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
              OpenAPI JSON
            </a>
          </div>
          <pre>{`curl ${location.origin}/api/v1/me -H 'Authorization: Bearer <CRM_API_KEY>'`}</pre>
          <p className="panel-description">
            BOT không cần gửi workspace ID: server suy ra từ key. Mutation cần thêm Idempotency-Key.
          </p>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>MCP & Connected Bots</h2>
            <Badge tone="warning">Chưa kiểm chứng</Badge>
          </div>
          <p className="panel-description">
            MCP chưa được bật. Các client Muse, Grok Bot, ChatGPT và Claude cần kiểm chứng connect,
            read, write và revoke theo từng tài khoản.
          </p>
        </section>
      </div>
      <section className="panel">
        <div className="panel-title">
          <h2>Run log</h2>
          <Badge>{jobs.data?.length ?? 0} job</Badge>
        </div>
        {jobs.data?.length ? (
          <DataTable
            data={jobs.data}
            columns={[
              { accessorKey: 'type', header: 'Tác vụ' },
              {
                accessorKey: 'status',
                header: 'Trạng thái',
                cell: (i) => <Badge>{String(i.getValue())}</Badge>,
              },
              { accessorKey: 'attempt', header: 'Lần chạy' },
              {
                accessorKey: 'error_code',
                header: 'Lỗi',
                cell: (i) => String(i.getValue() ?? '—'),
              },
            ]}
          />
        ) : (
          <EmptyState
            title="Chưa có tác vụ"
            description="Job được chấp nhận có ID và trạng thái riêng để theo dõi."
          />
        )}
      </section>
      <CreateDialog
        kind="bot"
        open={open}
        onOpenChange={setOpen}
        onCreated={(data) => {
          if (typeof data.api_key === 'string') setIssued(data.api_key);
        }}
      />
    </>
  );
}
function Automation() {
  const r = useRuntime(),
    rows = useRows('schedules');
  return (
    <>
      <PageHeading
        eyebrow="CÔNG VIỆC LẶP LẠI"
        title="Automation"
        description="Mẫu quy trình có quyền, hạn mức và lịch sử thực thi rõ ràng."
      />
      <div className="notice notice-inline">
        <Workflow size={18} />
        <span>
          Chưa bật chạy tự động. Runtime Queues/Workflows và phục hồi cần hoàn tất gate P05/P08.
        </span>
        <Badge tone="warning">Chưa khả dụng</Badge>
      </div>
      <div className="template-grid">
        {[
          {
            title: 'Từ tín hiệu đến hồ sơ',
            steps: ['Nguồn dữ liệu', 'Phân loại nhu cầu', 'Tạo hồ sơ CRM'],
            icon: FolderInput,
          },
          {
            title: 'Nội dung mỗi ngày',
            steps: ['Tập nguồn theo dõi', 'Brief & hai bản nháp', 'Chờ người duyệt'],
            icon: Sparkles,
          },
          {
            title: 'Không bỏ lỡ follow-up',
            steps: ['Hồ sơ quá hạn', 'Tạo công việc', 'Nhắc người phụ trách'],
            icon: Activity,
          },
        ].map((t) => (
          <section className="panel template-card" key={t.title}>
            <div className="mini-icon">
              <t.icon size={22} />
            </div>
            <h2>{t.title}</h2>
            <div className="workflow-steps">
              {t.steps.map((s, i) => (
                <div key={s}>
                  <span>{i + 1}</span>
                  {s}
                </div>
              ))}
            </div>
            <Button variant="outline" disabled>
              <Plus size={15} /> Chờ kích hoạt runtime
            </Button>
          </section>
        ))}
      </div>
      <section className="panel">
        <div className="panel-title">
          <h2>Lịch đã cấu hình</h2>
          <Badge>{rows.data?.length ?? 0}</Badge>
        </div>
        <EmptyState
          title="Chưa có lịch đang chạy"
          description={
            r.demo
              ? 'Bản minh họa không thực thi tác vụ.'
              : 'Lịch chỉ được bật sau khi runtime và quyền kết nối được kiểm chứng.'
          }
        />
      </section>
    </>
  );
}
function Trends() {
  const rows = useRows('source_items'),
    metrics = useRows('metric_snapshots');
  return (
    <>
      <PageHeading
        eyebrow="HIỂU TẬP NGUỒN CỦA BẠN"
        title="Xu hướng"
        description="Nhận định dựa trên nguồn, thời điểm quan sát và mức độ đầy đủ của dữ liệu."
      />
      <div className="metrics-grid metrics-three">
        <div className="metric">
          <span>Nguồn trong cửa sổ quan sát</span>
          <strong>{rows.data?.length ?? 0}</strong>
          <small>Trong 100 bản ghi tải gần nhất</small>
        </div>
        <div className="metric">
          <span>Metric snapshots</span>
          <strong>{metrics.data?.length ?? 0}</strong>
          <small>Hai thời điểm trở lên để tính tốc độ</small>
        </div>
        <div className="metric">
          <span>Mức độ kết luận</span>
          <strong className="text-value">Chưa đủ dữ liệu</strong>
          <small>Không suy ra trend toàn Facebook</small>
        </div>
      </div>
      <section className="panel">
        <EmptyState
          title="Thêm bằng chứng trước khi kết luận"
          description="Cần tập nguồn phù hợp, cửa sổ thời gian và metric snapshots để đánh giá xu hướng. Số liệu thiếu được giữ trống."
        />
      </section>
    </>
  );
}
function WorkspaceSettings() {
  const r = useRuntime(),
    [open, setOpen] = useState(false),
    brands = useRows('brand_profiles');
  return (
    <>
      <PageHeading
        eyebrow="KHÔNG GIAN CỦA BẠN"
        title="Cài đặt workspace"
        description="Thông tin doanh nghiệp, bộ cấu hình ngành và thương hiệu."
      />
      <div className="overview-grid">
        <section className="panel settings-panel">
          <h2>Thông tin workspace</h2>
          <dl>
            <dt>Tên</dt>
            <dd>{r.workspace.name}</dd>
            <dt>Bộ cấu hình</dt>
            <dd>{industryPacks.find((p) => p.key === r.workspace.pack_key)?.label} · v1</dd>
            <dt>Múi giờ</dt>
            <dd>{r.workspace.timezone}</dd>
            <dt>Vai trò của bạn</dt>
            <dd>{r.workspace.role}</dd>
          </dl>
          <p className="muted">
            Thay đổi quyền thành viên và hạn mức do quản trị viên nền tảng thực hiện.
          </p>
        </section>
        <section className="panel settings-panel">
          <div className="panel-title">
            <h2>Brand profiles</h2>
            <Button
              variant="outline"
              size="sm"
              disabled={r.demo || r.workspace.role === 'viewer'}
              onClick={() => setOpen(true)}
            >
              <Plus size={15} /> Thêm
            </Button>
          </div>
          {brands.data?.length ? (
            brands.data.map((b) => (
              <div key={b.id}>
                <strong>{text(b, 'name')}</strong>
                <p>{text(b, 'voice')}</p>
              </div>
            ))
          ) : (
            <EmptyState
              title="Chưa có hồ sơ thương hiệu"
              description="Định nghĩa audience, giọng văn và thông tin được phép dùng."
            />
          )}
        </section>
      </div>
      <CreateDialog kind="brand" open={open} onOpenChange={setOpen} />
    </>
  );
}
function Admin() {
  const r = useRuntime(),
    [open, setOpen] = useState(false);
  return (
    <>
      <AdminConsole runtime={r} onCreate={() => setOpen(true)} />
      <CreateDialog
        kind="workspace"
        open={open}
        onOpenChange={setOpen}
        onCreated={(row) => {
          if (row.self_member) r.openWorkspace(row.id);
        }}
      />
    </>
  );
}
type CreateKind = 'case' | 'contact' | 'draft' | 'provider' | 'bot' | 'brand' | 'workspace';
function CreateDialog({
  kind,
  open,
  onOpenChange,
  onCreated,
  initialStage,
  signalId,
  initialTitle,
}: {
  kind: CreateKind;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated?: (row: Row) => void;
  initialStage?: string;
  signalId?: string;
  initialTitle?: string;
}) {
  const r = useRuntime(),
    client = useQueryClient(),
    [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    pipelines = useRows('pipelines', kind === 'case' && open),
    stages = useRows('stages', kind === 'case' && open),
    team = useTeam(r, kind === 'case' && open);
  const labels = {
    case: 'Tạo hồ sơ mới',
    contact: 'Tạo người liên hệ',
    draft: 'Tạo bản nháp',
    provider: 'Thêm key AI của bạn',
    bot: 'Tạo API key cho BOT',
    brand: 'Thêm hồ sơ thương hiệu',
    workspace: 'Tạo workspace',
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (r.demo) return;
    const form = event.currentTarget,
      d = new FormData(form),
      v = (name: string) => String(d.get(name) ?? '');
    setPending(true);
    setError('');
    try {
      let path = '',
        payload: unknown;
      if (kind === 'case') {
        path = signalId ? '/v1/signals/' + signalId + '/convert' : '/v1/cases';
        const stage = stages.data?.find((s) => s.id === v('stage_id'));
        const fields: Record<string, unknown> = {};
        for (const [name, type] of Object.entries(
          industryPacks.find((p) => p.key === r.workspace.pack_key)?.fields ?? {},
        )) {
          const value = v('custom.' + name);
          fields[name] = value === '' ? null : type === 'number' ? Number(value) : value;
        }
        payload = {
          title: v('title'),
          pipeline_id: stage?.pipeline_id ?? pipelines.data?.[0]?.id,
          stage_id: v('stage_id'),
          case_type: r.workspace.pack_key,
          contact_id: v('contact_id') || null,
          owner_id: v('owner_id') || null,
          tags: v('tags')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          custom_fields: fields,
        };
      } else if (kind === 'contact') {
        path = '/v1/contacts';
        payload = { name: v('name'), email: v('email') || null, phone: v('phone') || null };
      } else if (kind === 'draft') {
        path = '/v1/content/drafts';
        payload = { title: v('title'), body: v('body'), source_ids: [] };
      } else if (kind === 'provider') {
        path = '/v1/providers';
        payload = { label: v('label'), provider: 'openai', model: v('model'), secret: v('secret') };
      } else if (kind === 'bot') {
        path = '/v1/bot-keys';
        payload = {
          name: v('name'),
          scopes: d.getAll('scopes'),
          expires_at: new Date(v('expires_at')).toISOString(),
        };
      } else if (kind === 'brand') {
        path = '/v1/brands';
        payload = {
          name: v('name'),
          audience: v('audience'),
          voice: v('voice'),
          approved_facts: v('approved_facts')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          avoid: v('avoid').split('\n').filter(Boolean),
        };
      } else {
        path = '/admin/workspaces';
        payload = {
          name: v('name'),
          pack_key: v('pack_key'),
          timezone: v('timezone'),
          self_member: d.get('self_member') === 'on',
        };
      }
      const result = await api<Row>(path, { ...r, method: 'POST', data: payload });
      form.reset();
      onCreated?.(result);
      onOpenChange(false);
      await client.invalidateQueries();
      r.notify('Đã lưu thành công.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      const secret = form.elements.namedItem('secret');
      if (secret instanceof HTMLInputElement) secret.value = '';
      setPending(false);
    }
  }
  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        setError('');
        onOpenChange(v);
      }}
      title={labels[kind]}
      description={
        kind === 'provider'
          ? 'Key được mã hóa phía server. Kiểm tra kết nối có thể phát sinh usage từ nhà cung cấp.'
          : undefined
      }
    >
      <form onSubmit={submit} autoComplete="off">
        <div className="form-grid">
          {kind === 'case' ? (
            <>
              <Field label="Tên hồ sơ">
                <input name="title" required maxLength={300} defaultValue={initialTitle} />
              </Field>
              <ContactPicker runtime={r} />
              <Field label="Giai đoạn">
                <select
                  name="stage_id"
                  required
                  defaultValue={initialStage}
                  key={initialStage ?? stages.data?.length}
                >
                  {[...(stages.data ?? [])]
                    .sort((a, b) => Number(a.position) - Number(b.position))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {text(s, 'name')}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Người phụ trách">
                <select name="owner_id">
                  <option value="">Chưa phân công</option>
                  {team.data?.map((m) => (
                    <option key={String(m.user_id)} value={String(m.user_id)}>
                      {text(m, 'email')}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nhãn (phân cách bằng dấu phẩy)">
                <input name="tags" />
              </Field>
              {Object.entries(
                industryPacks.find((p) => p.key === r.workspace.pack_key)?.fields ?? {},
              ).map(([name, type]) => (
                <Field key={name} label={fieldLabels[name] ?? name}>
                  <input
                    name={'custom.' + name}
                    type={type === 'number' ? 'number' : 'text'}
                    step={type === 'number' ? 'any' : undefined}
                    maxLength={2000}
                  />
                </Field>
              ))}
            </>
          ) : kind === 'contact' ? (
            <>
              <Field label="Họ và tên">
                <input name="name" required maxLength={200} />
              </Field>
              <Field label="Email">
                <input name="email" type="email" />
              </Field>
              <Field label="Điện thoại">
                <input name="phone" type="tel" maxLength={40} />
              </Field>
            </>
          ) : kind === 'draft' ? (
            <>
              <Field label="Tiêu đề">
                <input name="title" required maxLength={300} />
              </Field>
              <div className="span-two">
                <Field label="Nội dung">
                  <textarea name="body" required maxLength={30000} rows={8} />
                </Field>
              </div>
            </>
          ) : kind === 'provider' ? (
            <>
              <Field label="Tên kết nối">
                <input name="label" required maxLength={100} placeholder="OpenAI cá nhân" />
              </Field>
              <Field label="Model" hint="Nhập model được tài khoản của bạn cho phép.">
                <input
                  name="model"
                  required
                  pattern="[a-zA-Z0-9._:-]{1,100}"
                  placeholder="Model ID từ nhà cung cấp"
                />
              </Field>
              <div className="span-two">
                <Field label="OpenAI API key">
                  <input
                    name="secret"
                    type="password"
                    required
                    minLength={16}
                    maxLength={1000}
                    autoComplete="new-password"
                  />
                </Field>
              </div>
            </>
          ) : kind === 'bot' ? (
            <>
              <Field label="Tên BOT">
                <input name="name" required maxLength={100} defaultValue="Muse" />
              </Field>
              <Field label="Hết hạn">
                <input
                  name="expires_at"
                  type="datetime-local"
                  required
                  defaultValue={new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 16)}
                />
              </Field>
              <fieldset className="span-two scope-grid">
                <legend>Quyền tối thiểu</legend>
                {scopes
                  .filter(
                    (s) =>
                      ![
                        'settings:write',
                        'content:approve',
                        'jobs:claim',
                        'jobs:result:write',
                      ].includes(s),
                  )
                  .map((scope) => (
                    <label key={scope}>
                      <input
                        name="scopes"
                        type="checkbox"
                        value={scope}
                        defaultChecked={['signals:write', 'jobs:create', 'jobs:read'].includes(
                          scope,
                        )}
                      />
                      {scope}
                    </label>
                  ))}
              </fieldset>
            </>
          ) : kind === 'brand' ? (
            <>
              <Field label="Tên thương hiệu">
                <input name="name" required />
              </Field>
              <Field label="Khách hàng mục tiêu">
                <input name="audience" required />
              </Field>
              <Field label="Giọng văn">
                <textarea name="voice" required />
              </Field>
              <Field label="Nội dung tránh">
                <textarea name="avoid" placeholder="Mỗi dòng một điều cần tránh" />
              </Field>
              <div className="span-two">
                <Field
                  label="Thông tin đã duyệt"
                  hint="Mỗi dòng một thông tin; AI chỉ được tham chiếu các thông tin này."
                >
                  <textarea name="approved_facts" required rows={5} />
                </Field>
              </div>
            </>
          ) : (
            <>
              <Field label="Tên workspace">
                <input name="name" required />
              </Field>
              <Field label="Bộ cấu hình ngành">
                <select name="pack_key">
                  {industryPacks.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Múi giờ">
                <input name="timezone" defaultValue="Asia/Ho_Chi_Minh" required />
              </Field>
              <label className="checkbox-field span-two">
                <input name="self_member" type="checkbox" defaultChecked />
                <span>Tôi là owner và trực tiếp sử dụng workspace này</span>
              </label>
            </>
          )}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button disabled={pending || r.demo}>{pending ? 'Đang lưu…' : 'Lưu thông tin'}</Button>
        </div>
      </form>
    </Modal>
  );
}
