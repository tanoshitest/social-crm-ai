import { useEffect, useState, useRef, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Badge, LoadingState, ErrorState } from '@crm/ui';
import { api, text, date, type Row } from './api';
import { useCrmRows, type CrmRuntime } from './crm-record';
import { zonedInputToUtc } from './time';
type State = {
  channel_connections: Row[];
  marketing_plans: Row[];
  media_assets: Row[];
  source_watches: Row[];
  marketing_schedules: Row[];
  marketing_approvals: Row[];
  content_measurements: Row[];
  trend_evaluations: Row[];
  jobs: Row[];
};
const empty: State = {
  channel_connections: [],
  marketing_plans: [],
  media_assets: [],
  source_watches: [],
  marketing_schedules: [],
  marketing_approvals: [],
  content_measurements: [],
  trend_evaluations: [],
  jobs: [],
};
function useMarketing(r: CrmRuntime) {
  return useQuery({
    queryKey: ['marketing', r.workspace.id, r.demo],
    queryFn: () => (r.demo ? Promise.resolve(empty) : api<State>('/v1/marketing', r)),
    refetchInterval: r.demo ? false : 8000,
  });
}
const obj = (r: Row, key: string) => r[key] as Record<string, unknown> | null;
const statuses: Record<string, string> = {
  draft: 'Nháp',
  awaiting_topic: 'Chờ duyệt chủ đề',
  topic_approved: 'Đã duyệt chủ đề',
  writing: 'Đang viết',
  review: 'Chờ kiểm tra/duyệt cuối',
  approved: 'Đã duyệt cuối',
  scheduled: 'Đã hẹn đăng',
  published: 'Đã đăng',
  cancelled: 'Đã hủy',
  queued: 'Đang xếp hàng',
  running: 'Đang chạy',
  succeeded: 'Thành công',
  failed: 'Thất bại',
  retry_scheduled: 'Chờ thử lại',
  reconciliation_required: 'Cần đối soát',
};
function useActions(r: CrmRuntime) {
  const pending = useRef<{ body: string; key: string } | null>(null);
  const client = useQueryClient(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return {
    busy,
    error,
    run: async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError('');
      try {
        const result = await fn();
        await client.invalidateQueries();
        r.notify('Đã lưu yêu cầu.');
        return result;
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    command: async (data: Record<string, unknown>) => {
      const body = JSON.stringify(data);
      if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
      const result = await api<Row>('/v1/marketing/commands', {
        ...r,
        method: 'POST',
        data,
        idempotencyKey: pending.current.key,
      });
      pending.current = null;
      return result;
    },
  };
}
function Select({
  label,
  name,
  rows,
  value,
  onChange,
  required = true,
}: {
  label: string;
  name?: string;
  rows: Row[];
  value?: string;
  onChange?: (s: string) => void;
  required?: boolean;
}) {
  return (
    <label className="field">
      {label}
      <select
        aria-label={label}
        name={name}
        value={value}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        required={required}
      >
        <option value="">Chọn…</option>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {text(
              row,
              'label',
              text(row, 'title', text(row, 'name', text(row, 'prefix', row.id.slice(0, 8)))),
            )}
          </option>
        ))}
      </select>
    </label>
  );
}
export function ChannelManager({ runtime: r }: { runtime: CrmRuntime }) {
  const state = useMarketing(r),
    a = useActions(r),
    [kind, setKind] = useState('meta_page'),
    [rotate, setRotate] = useState<Row | null>(null);
  const admin = !r.demo && ['owner', 'admin'].includes(r.workspace.role);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form),
      get = (key: string) => String(d.get(key) ?? '');
    if (kind === 'replicate') {
      try {
        JSON.parse(get('video_parameters') || '{}');
      } catch {
        await a.run(async () => {
          throw new Error('Tham số video phải là JSON hợp lệ.');
        });
        return;
      }
    }
    const config =
      kind === 'meta_page'
        ? {
            page_id: get('page_id'),
            graph_version: get('graph_version'),
            ...(get('metrics')
              ? {
                  metrics: get('metrics')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  reach_metric: get('reach_metric') || undefined,
                  engagement_metric: get('engagement_metric') || undefined,
                }
              : {}),
          }
        : kind === 'google_sheets'
          ? { spreadsheet_id: get('spreadsheet_id'), sheet: get('sheet') }
          : kind === 'replicate'
            ? {
                video_version: get('video_version'),
                reference_field: get('reference_field'),
                video_parameters: JSON.parse(get('video_parameters') || '{}'),
              }
            : {};
    await a.run(async () => {
      const result = await api('/v1/marketing/channels', {
        ...r,
        method: 'POST',
        data: {
          ...(rotate ? { id: rotate.id } : {}),
          label: get('label'),
          kind,
          secret: get('secret'),
          config,
        },
      });
      form.reset();
      setRotate(null);
      return result;
    });
    const field = form.elements.namedItem('secret');
    if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) field.value = '';
  }
  return (
    <section className="panel marketing-panel">
      <div className="panel-title">
        <div>
          <h2>Kênh marketing & kết nối riêng</h2>
          <p>Token Page, service account Sheets và token video tách biệt với key OpenAI.</p>
        </div>
      </div>
      {state.isError ? (
        <ErrorState message={state.error.message} retry={() => void state.refetch()} />
      ) : null}
      <div className="marketing-body">
        {state.data?.channel_connections.map((c) => (
          <div className="marketing-row" key={c.id}>
            <div>
              <strong>{text(c, 'label')}</strong>
              <p>
                {text(c, 'kind')} · {text(c, 'masked_key')}
              </p>
            </div>
            <Badge tone={c.status === 'VERIFIED' ? 'success' : 'warning'}>
              {text(c, 'status')}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              disabled={!admin || a.busy || c.kind === 'webhook' || c.status === 'DISABLED'}
              onClick={() =>
                void a.run(() =>
                  api('/v1/marketing/channels/' + c.id + '/test', {
                    ...r,
                    method: 'POST',
                    data: {},
                  }),
                )
              }
            >
              Kiểm tra kết nối
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!admin || a.busy}
              onClick={() => {
                setRotate(c);
                setKind(String(c.kind));
              }}
            >
              Thay token
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!admin || a.busy || c.status === 'DISABLED'}
              onClick={() =>
                void a.run(() =>
                  api('/v1/marketing/channels/' + c.id + '/disable', {
                    ...r,
                    method: 'POST',
                    data: {},
                  }),
                )
              }
            >
              Ngắt kết nối
            </Button>
          </div>
        ))}
        <details open={!!rotate}>
          <summary>
            {rotate ? 'Thay token cho ' + text(rotate, 'label') : 'Thêm kết nối marketing'}
          </summary>
          <form className="form-grid" onSubmit={save} key={rotate?.id ?? 'new'} autoComplete="off">
            <label className="field">
              Loại kết nối
              <select
                aria-label="Loại kết nối marketing"
                value={kind}
                disabled={!!rotate}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="meta_page">Facebook Page</option>
                <option value="google_sheets">Google Sheets</option>
                <option value="replicate">Video (Replicate)</option>
                <option value="webhook">Webhook có chữ ký</option>
              </select>
            </label>
            <label className="field">
              Tên kết nối
              <input
                name="label"
                required
                maxLength={100}
                defaultValue={rotate ? text(rotate, 'label') : ''}
              />
            </label>
            {kind === 'meta_page' ? (
              <>
                <label className="field">
                  Page ID
                  <input
                    name="page_id"
                    required
                    pattern="[0-9]+"
                    defaultValue={String(rotate ? (obj(rotate, 'config')?.page_id ?? '') : '')}
                  />
                </label>
                <label className="field">
                  Graph API version
                  <input
                    name="graph_version"
                    required
                    placeholder="v27.0"
                    defaultValue={String(
                      rotate ? (obj(rotate, 'config')?.graph_version ?? '') : '',
                    )}
                  />
                </label>
                <label className="field">
                  Metrics theo quyền Page (phân cách dấu phẩy)
                  <input name="metrics" placeholder="Tên metric được tài khoản của bạn hỗ trợ" />
                </label>
                <label className="field">
                  Metric reach
                  <input name="reach_metric" />
                </label>
                <label className="field">
                  Metric engagement
                  <input name="engagement_metric" />
                </label>
                <p className="muted span-two">
                  Kết nối chỉ kiểm tra được quyền đọc cơ bản. Đăng bài và Insights có thể cần quyền
                  bổ sung; mỗi yêu cầu thực tế sẽ kiểm tra lại. Không hỗ trợ tìm mọi bài viết trên
                  Facebook.
                </p>
              </>
            ) : kind === 'google_sheets' ? (
              <>
                <label className="field">
                  Spreadsheet ID
                  <input
                    name="spreadsheet_id"
                    required
                    defaultValue={String(
                      rotate ? (obj(rotate, 'config')?.spreadsheet_id ?? '') : '',
                    )}
                  />
                </label>
                <label className="field">
                  Tab dành riêng cho CRM
                  <input
                    name="sheet"
                    required
                    pattern="[a-zA-Z0-9 _-]+"
                    defaultValue={String(rotate ? (obj(rotate, 'config')?.sheet ?? '') : 'CRM')}
                  />
                </label>
                <p className="muted span-two">
                  Chia sẻ Sheet với email service account, quyền Editor. Dùng tab riêng A:F; dữ liệu
                  bắt đầu ở dòng 2, CRM cấp vùng ghi để tránh trùng khi retry. Không chèn/xóa/sắp
                  xếp dòng trực tiếp trong tab này.
                </p>
              </>
            ) : kind === 'replicate' ? (
              <>
                <label className="field">
                  Model version (64 ký tự hex)
                  <input
                    name="video_version"
                    required
                    pattern="[a-f0-9]{64}"
                    defaultValue={String(
                      rotate ? (obj(rotate, 'config')?.video_version ?? '') : '',
                    )}
                  />
                </label>
                <label className="field">
                  Tên input ảnh tham chiếu
                  <input
                    name="reference_field"
                    required
                    defaultValue={String(
                      rotate ? (obj(rotate, 'config')?.reference_field ?? '') : 'image',
                    )}
                  />
                </label>
                <label className="field span-two">
                  Tham số video JSON
                  <textarea name="video_parameters" defaultValue="{}" />
                </label>
                <p className="muted span-two">
                  Chọn model có hỗ trợ ảnh tham chiếu. Thời lượng/kích thước phụ thuộc model. Token
                  video có billing riêng; chỉ chạy khi bạn bấm tạo video.
                </p>
              </>
            ) : (
              <p className="muted span-two">
                Dùng HMAC-SHA256 với timestamp để nhận nguồn. Endpoint và ví dụ ký có trong tài liệu
                cài đặt; không đặt secret vào URL.
              </p>
            )}
            <label className="field span-two">
              {kind === 'google_sheets' ? 'Service account JSON' : 'Token / secret'}
              <textarea
                aria-label="Secret kết nối marketing"
                name="secret"
                required
                minLength={kind === 'webhook' ? 32 : 8}
                maxLength={20000}
                autoComplete="new-password"
              />
            </label>
            <Button disabled={!admin || a.busy}>Lưu kết nối riêng</Button>
            {rotate ? (
              <Button type="button" variant="outline" onClick={() => setRotate(null)}>
                Hủy thay token
              </Button>
            ) : null}
          </form>
        </details>
        {a.error ? (
          <p role="alert" className="form-error">
            {a.error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
export function MarketingWorkbench({
  runtime: r,
  initialTab = 'plans',
}: {
  runtime: CrmRuntime;
  initialTab?: string;
}) {
  const state = useMarketing(r),
    sources = useCrmRows(r, 'source_items'),
    brands = useCrmRows(r, 'brand_profiles'),
    connections = useCrmRows(r, 'provider_connections'),
    pipelines = useCrmRows(r, 'pipelines'),
    stages = useCrmRows(r, 'stages');
  const a = useActions(r),
    [tab, setTab] = useState(initialTab),
    [selected, setSelected] = useState<string | null>(null),
    [selectedSources, setSelectedSources] = useState<string[]>([]),
    [newForm, setNewForm] = useState(false);
  const writable = !r.demo && r.workspace.role !== 'viewer',
    admin = !r.demo && ['owner', 'admin'].includes(r.workspace.role),
    data = state.data ?? empty;
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget,
      d = new FormData(f),
      v = (k: string) => String(d.get(k) ?? '');
    await a.run(async () => {
      const result = await a.command({
        action: 'plan.create',
        input: {
          title: v('title'),
          goal: v('goal'),
          brand_profile_id: v('brand_profile_id'),
          provider_connection_id: v('provider_connection_id'),
          source_ids: selectedSources,
        },
      });
      setSelected(result.id);
      setNewForm(false);
      setSelectedSources([]);
    });
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MARKETING & AUTOMATION</span>
          <h1>Từ nguồn đến bài đăng</h1>
          <p>
            Nghiên cứu → duyệt chủ đề → viết → ảnh/video → kiểm tra → duyệt cuối → hẹn đăng → đo
            lường.
          </p>
        </div>
        <Button
          disabled={!writable}
          onClick={() => {
            setNewForm(!newForm);
            setTab('plans');
          }}
        >
          Tạo kế hoạch
        </Button>
      </div>
      <div className="marketing-tabs">
        {[
          ['plans', 'Kế hoạch & duyệt'],
          ['sources', 'Theo dõi nguồn & Sheets'],
          ['media', 'Thư viện ảnh/video'],
          ['schedules', 'Lịch & automation'],
          ['metrics', 'Đo lường'],
          ['runs', 'Nhật ký chạy'],
        ].map(([id, label]) => (
          <Button key={id} variant={tab === id ? 'default' : 'outline'} onClick={() => setTab(id)}>
            {label}
          </Button>
        ))}
      </div>
      {state.isPending ? (
        <LoadingState />
      ) : state.isError ? (
        <ErrorState message={state.error.message} retry={() => void state.refetch()} />
      ) : null}
      {a.error ? (
        <p className="notice" role="alert">
          {a.error}
        </p>
      ) : null}
      {tab === 'plans' ? (
        <>
          {newForm ? (
            <section className="panel marketing-panel">
              <div className="panel-title">
                <h2>Kế hoạch nội dung có nguồn</h2>
              </div>
              <form className="form-grid marketing-body" onSubmit={create}>
                <label className="field">
                  Tiêu đề kế hoạch
                  <input name="title" required maxLength={300} />
                </label>
                <Select
                  label="Thương hiệu cho kế hoạch"
                  name="brand_profile_id"
                  rows={brands.data ?? []}
                />
                <Select
                  label="OpenAI đã kiểm tra"
                  name="provider_connection_id"
                  rows={connections.data?.filter((c) => c.status === 'VERIFIED') ?? []}
                />
                <label className="field span-two">
                  Mục tiêu
                  <textarea name="goal" required maxLength={2000} />
                </label>
                <fieldset className="analysis-source-picker span-two">
                  <legend>Chọn 1–10 nguồn</legend>
                  {sources.data?.map((s) => (
                    <label key={s.id}>
                      <input
                        type="checkbox"
                        checked={selectedSources.includes(s.id)}
                        disabled={!selectedSources.includes(s.id) && selectedSources.length >= 10}
                        onChange={(e) =>
                          setSelectedSources(
                            e.target.checked
                              ? [...selectedSources, s.id]
                              : selectedSources.filter((i) => i !== s.id),
                          )
                        }
                      />
                      {text(s, 'text').slice(0, 140)}
                    </label>
                  ))}
                </fieldset>
                <p className="muted span-two">
                  Tạo brand profile trong Content Studio trước. Tạo kế hoạch chưa gọi AI; từng bước
                  AI có xác nhận và dùng hạn mức của workspace.
                </p>
                <Button disabled={!writable || a.busy || selectedSources.length === 0}>
                  Lưu kế hoạch
                </Button>
              </form>
            </section>
          ) : null}
          <div className="marketing-plan-list">
            {data.marketing_plans.map((p) => (
              <button
                key={p.id}
                className={'panel marketing-plan-card ' + (selected === p.id ? 'selected' : '')}
                onClick={() => setSelected(p.id)}
              >
                <strong>{text(p, 'title')}</strong>
                <Badge>{statuses[String(p.status)] ?? text(p, 'status')}</Badge>
                <small>
                  Phiên bản {text(p, 'version')} · {date(p.updated_at, r.workspace.timezone)}
                </small>
              </button>
            ))}
            {!data.marketing_plans.length ? (
              <p className="notice">
                Chưa có kế hoạch. Nhập nguồn, tạo thương hiệu rồi tạo kế hoạch đầu tiên.
              </p>
            ) : null}
          </div>
          {selected ? <PlanEditor key={selected} runtime={r} id={selected} state={data} /> : null}
        </>
      ) : null}
      {tab === 'sources' ? (
        <section className="panel marketing-panel">
          <div className="panel-title">
            <h2>Theo dõi Page theo từ khóa</h2>
          </div>
          <div className="marketing-body">
            <p className="muted">
              Chỉ lọc bài của Page đã cấp quyền. Nguồn nhóm/trang khác nhận qua Muse, CSV hoặc
              webhook. Đây không phải tìm kiếm toàn Facebook.
            </p>
            {data.source_watches.map((w) => (
              <div className="marketing-row" key={w.id}>
                <strong>{text(w, 'label')}</strong>
                <span>{(w.keywords as string[]).join(', ')}</span>
                <span>
                  {w.last_sync_at ? date(w.last_sync_at, r.workspace.timezone) : 'Chưa đồng bộ'}
                </span>
                <Button
                  disabled={!writable || a.busy}
                  onClick={() => void a.run(() => a.command({ action: 'watch.sync', id: w.id }))}
                >
                  Đồng bộ ngay
                </Button>
              </div>
            ))}
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                void a.run(() =>
                  a.command({
                    action: 'watch.create',
                    input: {
                      label: String(d.get('label')),
                      channel_id: d.get('channel_id'),
                      keywords: String(d.get('keywords'))
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean),
                      match: d.get('match'),
                    },
                  }),
                );
              }}
            >
              <label className="field">
                Tên tập nguồn
                <input name="label" required />
              </label>
              <Select
                label="Page theo dõi"
                name="channel_id"
                rows={data.channel_connections.filter(
                  (c) => c.kind === 'meta_page' && c.status === 'VERIFIED',
                )}
              />
              <label className="field">
                Từ khóa (phân cách dấu phẩy)
                <input name="keywords" required />
              </label>
              <label className="field">
                Điều kiện
                <select name="match">
                  <option value="any">Có ít nhất một từ khóa</option>
                  <option value="all">Có tất cả từ khóa</option>
                </select>
              </label>
              <Button disabled={!writable || a.busy}>Lưu tập nguồn</Button>
            </form>
            <h3>Xuất nguồn sang Google Sheets</h3>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                void a.run(() =>
                  a.command({
                    action: 'sheets.export',
                    channel_id: d.get('channel_id'),
                    source_ids: selectedSources,
                  }),
                );
              }}
            >
              <Select
                label="Sheet nhận dữ liệu"
                name="channel_id"
                rows={data.channel_connections.filter(
                  (c) => c.kind === 'google_sheets' && c.status === 'VERIFIED',
                )}
              />
              <fieldset className="analysis-source-picker span-two">
                <legend>Chọn nguồn xuất (tối đa 100)</legend>
                {sources.data?.map((s) => (
                  <label key={s.id}>
                    <input
                      type="checkbox"
                      checked={selectedSources.includes(s.id)}
                      onChange={(e) =>
                        setSelectedSources(
                          e.target.checked
                            ? [...selectedSources, s.id]
                            : selectedSources.filter((id) => id !== s.id),
                        )
                      }
                    />
                    {text(s, 'text').slice(0, 110)}
                  </label>
                ))}
              </fieldset>
              <Button disabled={!writable || a.busy || !selectedSources.length}>
                Xuất sang Sheet
              </Button>
            </form>
          </div>
        </section>
      ) : null}
      {tab === 'media' ? <MediaLibrary runtime={r} assets={data.media_assets} /> : null}
      {tab === 'schedules' ? (
        <section className="panel marketing-panel">
          <div className="panel-title">
            <h2>Chạy khi đóng trình duyệt</h2>
          </div>
          <div className="marketing-body">
            <p className="muted">
              Lịch bỏ qua các lượt đã lỡ, chạy một lượt rồi tính mốc kế tiếp. Daily Content dừng ở
              chờ người duyệt; không tự duyệt hoặc đăng bài.
            </p>
            {data.marketing_schedules.map((s) => (
              <div className="marketing-row" key={s.id}>
                <strong>{text(s, 'name')}</strong>
                <Badge>{s.enabled ? 'Đang bật' : 'Tạm dừng'}</Badge>
                <small>
                  {text(s, 'timezone')} · {date(s.next_run_at, r.workspace.timezone)}
                </small>
                {['pause', 'resume', 'run'].map((op) => (
                  <Button
                    key={op}
                    variant="outline"
                    size="sm"
                    disabled={!admin || a.busy}
                    onClick={() =>
                      void a.run(() => a.command({ action: 'schedule.' + op, id: s.id }))
                    }
                  >
                    {op === 'pause' ? 'Tạm dừng' : op === 'resume' ? 'Bật lại' : 'Chạy ngay'}
                  </Button>
                ))}
              </div>
            ))}
            <ScheduleForm
              runtime={r}
              state={data}
              brands={brands.data ?? []}
              connections={connections.data ?? []}
              pipelines={pipelines.data ?? []}
              stages={stages.data ?? []}
            />
          </div>
        </section>
      ) : null}
      {tab === 'metrics' ? (
        <section className="panel marketing-panel">
          <div className="panel-title">
            <h2>Kết quả có nguồn và thời điểm</h2>
          </div>
          <div className="marketing-body">
            <p className="muted">
              Metrics không có quyền hoặc chưa được nguồn trả về sẽ để trống. Hai bài khác nhau
              không được coi là thử nghiệm A/B có kiểm soát.
            </p>
            {data.content_measurements.map((m) => (
              <div className="marketing-row" key={m.id}>
                <a href={String(m.source_url)} target="_blank" rel="noreferrer">
                  Bài đã đo
                </a>
                <span>Reach: {text(m, 'reach', 'Chưa có')}</span>
                <span>Engagement: {text(m, 'engagement', 'Chưa có')}</span>
                <time>{date(m.observed_at, r.workspace.timezone)}</time>
              </div>
            ))}
            {!data.content_measurements.length ? (
              <p>Chưa có snapshot đo lường. Chọn bài đã đăng để lấy Insights.</p>
            ) : null}
            <h3>Xu hướng trong tập nguồn đã đo</h3>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                void a.run(() =>
                  a.command({
                    action: 'trend.evaluate',
                    topic: d.get('topic'),
                    source_ids: selectedSources.slice(0, 20),
                  }),
                );
              }}
            >
              <label className="field">
                Chủ đề tính điểm
                <input name="topic" required maxLength={200} />
              </label>
              <fieldset className="analysis-source-picker span-two">
                <legend>Chọn tối đa 20 nguồn đã có snapshot</legend>
                {sources.data?.map((s) => (
                  <label key={s.id}>
                    <input
                      type="checkbox"
                      checked={selectedSources.includes(s.id)}
                      disabled={!selectedSources.includes(s.id) && selectedSources.length >= 20}
                      onChange={(e) =>
                        setSelectedSources(
                          e.target.checked
                            ? [...selectedSources, s.id]
                            : selectedSources.filter((id) => id !== s.id),
                        )
                      }
                    />
                    {text(s, 'text').slice(0, 100)}
                  </label>
                ))}
              </fieldset>
              <Button disabled={!writable || a.busy || !selectedSources.length}>
                Tính điểm có cửa sổ thời gian
              </Button>
            </form>
            {data.trend_evaluations.map((t) => (
              <div className="marketing-evidence" key={t.id}>
                <strong>{text(t, 'topic')}</strong>
                <p>
                  Điểm: {text(t, 'score', 'Chưa đủ dữ liệu')} · Độ phủ:{' '}
                  {Math.round(Number(t.completeness) * 100)}% · {text(t, 'score_version')}
                </p>
                <p>
                  {date(t.window_start, r.workspace.timezone)} →{' '}
                  {date(t.window_end, r.workspace.timezone)}
                </p>
                <details>
                  <summary>Nguồn đóng góp và giới hạn</summary>
                  <pre>{JSON.stringify(t.reasons, null, 2)}</pre>
                </details>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {tab === 'runs' ? (
        <section className="panel marketing-panel">
          <div className="panel-title">
            <h2>Nhật ký công việc marketing</h2>
          </div>
          <div className="marketing-body">
            {data.jobs.map((j) => (
              <div className="marketing-row" key={j.id}>
                <code>{j.id.slice(0, 8)}</code>
                <strong>{text(j, 'type')}</strong>
                <Badge tone={j.status === 'succeeded' ? 'success' : 'warning'}>
                  {statuses[String(j.status)] ?? text(j, 'status')}
                </Badge>
                <small>
                  Lượt {text(j, 'attempt')} · {date(j.created_at, r.workspace.timezone)}
                </small>
                {j.error_code ? (
                  <span>
                    {text(j, 'error_code')}
                    {j.status === 'reconciliation_required'
                      ? ' — Đối chiếu provider/bài đăng trước khi thử lại.'
                      : ''}
                  </span>
                ) : null}
                {j.status === 'reconciliation_required' && admin && r.platformAdmin ? (
                  <ReconcileForm runtime={r} job={j} />
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
function ReconcileForm({ runtime: r, job }: { runtime: CrmRuntime; job: Row }) {
  const a = useActions(r);
  return (
    <details>
      <summary>Ghi kết quả đối soát bằng người</summary>
      <p>
        Kiểm tra bill/prediction/bài đăng trước. Đây là xác nhận thủ công có audit; không tự gửi lại
        yêu cầu. Thành công chỉ áp dụng cho job đăng đã có remote ID thật.
      </p>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void a.run(() =>
            a.command({
              action: 'job.reconcile',
              id: job.id,
              resolution: d.get('resolution'),
              actual_units: Number(d.get('units')),
              note: d.get('note'),
              ...(d.get('remote') ? { remote_id: d.get('remote') } : {}),
            }),
          );
        }}
      >
        <label className="field">
          Kết luận
          <select name="resolution">
            <option value="confirmed_failed">Đã xác nhận thất bại</option>
            {job.type === 'marketing.publish' ? (
              <option value="confirmed_succeeded">Đã xác nhận bài đăng thành công</option>
            ) : null}
          </select>
        </label>
        <label className="field">
          Đơn vị sử dụng thực tế/đã đối soát
          <input type="number" name="units" required min={0} max={1000000000} />
        </label>
        <label className="field">
          Remote ID bài đã đăng (nếu thành công)
          <input name="remote" />
        </label>
        <label className="field span-two">
          Căn cứ đối soát, không chứa secret
          <textarea name="note" required minLength={10} maxLength={1000} />
        </label>
        <Button disabled={a.busy}>Lưu xác nhận đối soát</Button>
        {a.error ? <p role="alert">{a.error}</p> : null}
      </form>
    </details>
  );
}
function PlanEditor({ runtime: r, id, state }: { runtime: CrmRuntime; id: string; state: State }) {
  const detail = useQuery({
      queryKey: ['marketing-plan', r.workspace.id, id],
      queryFn: () =>
        api<{ plan: Row; versions: Row[]; sources: Row[] }>('/v1/marketing/plans/' + id, r),
      refetchInterval: 8000,
    }),
    a = useActions(r),
    [body, setBody] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const p = detail.data?.plan,
    current = detail.data?.versions[0],
    admin = ['owner', 'admin'].includes(r.workspace.role) && !r.demo;
  useEffect(() => {
    setBody(current ? text(current, 'body', '') : '');
    setConfirmed(false);
  }, [current?.id]);
  if (detail.isPending) return <LoadingState />;
  if (detail.isError)
    return <ErrorState message={detail.error.message} retry={() => void detail.refetch()} />;
  if (!p) return null;
  const command = (action: string, extra: Record<string, unknown> = {}) =>
    a.run(() => a.command({ action, id, version: p.version, ...extra }));
  const active = state.jobs.some(
    (j) =>
      (j.input as Record<string, unknown>)?.plan_id === id &&
      ['queued', 'running', 'retry_scheduled', 'reconciliation_required'].includes(
        String(j.status),
      ),
  );
  const disabled = a.busy || active || r.demo || r.workspace.role === 'viewer';
  return (
    <section className="panel marketing-panel">
      <div className="panel-title">
        <div>
          <h2>{text(p, 'title')}</h2>
          <p>
            {statuses[String(p.status)]} · Phiên bản {text(p, 'version')}
          </p>
        </div>
        <Button
          variant="outline"
          disabled={disabled || p.status === 'published' || p.status === 'cancelled'}
          onClick={() => void command('plan.cancel')}
        >
          Hủy kế hoạch
        </Button>
      </div>
      <div className="marketing-body">
        <p>{text(p, 'goal')}</p>
        <div className="marketing-actions">
          <Button
            disabled={disabled || !['draft', 'awaiting_topic'].includes(String(p.status))}
            onClick={() => void command('plan.research')}
          >
            1. Nghiên cứu chủ đề · dùng AI
          </Button>
          <Button
            disabled={
              disabled || !admin || !['awaiting_topic', 'topic_approved'].includes(String(p.status))
            }
            onClick={() => void command('plan.approve_topic')}
          >
            2. Duyệt chủ đề
          </Button>
          <Button
            disabled={disabled || p.status !== 'topic_approved'}
            onClick={() => void command('plan.write')}
          >
            3. Viết bài · dùng AI
          </Button>
        </div>
        {p.topic ? (
          <div className="marketing-evidence">
            <h3>Chủ đề đề xuất</h3>
            <strong>{String(obj(p, 'topic')?.title ?? '')}</strong>
            <p>{String(obj(p, 'topic')?.angle ?? '')}</p>
            <p>Đối tượng: {String(obj(p, 'topic')?.audience ?? '')}</p>
            {((obj(p, 'topic')?.evidence ?? []) as { source_id: string; quote: string }[]).map(
              (e, i) => {
                const source = detail.data?.sources.find((s) => s.id === e.source_id);
                return (
                  <blockquote key={i}>
                    {e.quote}
                    {source?.source_url ? (
                      <a href={String(source.source_url)} target="_blank" rel="noreferrer">
                        Mở nguồn gốc
                      </a>
                    ) : null}
                  </blockquote>
                );
              },
            )}
            <p>
              Cần bổ sung:{' '}
              {((obj(p, 'topic')?.missing_facts ?? []) as string[]).join('; ') ||
                'Không có đề xuất bổ sung'}
            </p>
          </div>
        ) : null}
        {current ? (
          <>
            <h3>Biên tập bản nháp</h3>
            <label className="field">
              Nội dung bài
              <textarea
                aria-label="Biên tập bài marketing"
                rows={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={20000}
              />
            </label>
            <div className="marketing-actions">
              <Button
                disabled={
                  disabled ||
                  !body ||
                  body === text(current, 'body') ||
                  ['scheduled', 'published'].includes(String(p.status))
                }
                onClick={() => void command('plan.edit', { body })}
              >
                Lưu phiên bản mới
              </Button>
              <Button disabled={disabled} onClick={() => void command('plan.check')}>
                4. Kiểm tra claim & trùng · dùng AI
              </Button>
            </div>
            <details>
              <summary>Phiên bản & nguồn tham chiếu</summary>
              {detail.data?.versions.map((v) => (
                <div key={v.id}>
                  <strong>Phiên bản {text(v, 'version')}</strong>
                  <p>{text(v, 'body')}</p>
                </div>
              ))}
            </details>
            <h3>Ảnh theo sản phẩm thật / video khi cần</h3>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget),
                  kind = String(d.get('kind'));
                void command('plan.media', {
                  kind,
                  reference_id: d.get('reference_id'),
                  prompt: d.get('prompt'),
                  ...(kind === 'image'
                    ? { image_model: d.get('image_model') }
                    : { channel_id: d.get('channel_id') }),
                });
              }}
            >
              <Select
                label="Ảnh sản phẩm thật đã duyệt"
                name="reference_id"
                rows={state.media_assets.filter((s) => s.kind === 'upload' && s.approved)}
              />
              <label className="field">
                Loại media
                <select name="kind">
                  <option value="image">Ảnh</option>
                  <option value="video">Video</option>
                </select>
              </label>
              <label className="field">
                Model ảnh OpenAI
                <input name="image_model" placeholder="Model image-edit được tài khoản hỗ trợ" />
              </label>
              <Select
                label="Kết nối video"
                name="channel_id"
                required={false}
                rows={state.channel_connections.filter(
                  (c) => c.kind === 'replicate' && c.status === 'VERIFIED',
                )}
              />
              <label className="field span-two">
                Yêu cầu hình ảnh / video
                <textarea name="prompt" required maxLength={4000} />
              </label>
              <p className="muted span-two">
                Media phát sinh phí riêng và dùng hạn mức dự phòng 50.000 đơn vị/lượt. Cần duyệt sản
                phẩm, chữ, hình và claim sau khi tạo; AI không bảo đảm giữ sản phẩm chính xác tuyệt
                đối. Một bài tự đăng hiện dùng tối đa một ảnh hoặc một video.
              </p>
              <Button disabled={disabled}>Tạo media có tính phí</Button>
            </form>
            <div className="marketing-media-grid">
              {state.media_assets
                .filter((s) => s.plan_id === id)
                .map((asset) => (
                  <AssetCard key={asset.id} runtime={r} asset={asset} />
                ))}
            </div>
            {p.quality ? (
              <div className="marketing-evidence">
                <h3>Kết quả kiểm tra — người duyệt chịu trách nhiệm xác minh</h3>
                <pre>{JSON.stringify(p.quality, null, 2)}</pre>
              </div>
            ) : null}
            <h3>5. Duyệt cuối và hẹn đăng</h3>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Tôi đã kiểm tra nội dung, nguồn, ảnh/video và có quyền đăng lên kênh đã chọn.
            </label>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                void command('plan.approve_publish', { channel_id: d.get('channel_id') });
              }}
            >
              <Select
                label="Page nhận bài"
                name="channel_id"
                rows={state.channel_connections.filter(
                  (c) => c.kind === 'meta_page' && c.status === 'VERIFIED',
                )}
              />
              <Button
                disabled={
                  disabled ||
                  !admin ||
                  !confirmed ||
                  !p.quality ||
                  !['review', 'approved'].includes(String(p.status))
                }
              >
                Duyệt đúng phiên bản / Page
              </Button>
            </form>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                try {
                  void command('plan.schedule', {
                    channel_id: p.target_connection_id,
                    run_at: zonedInputToUtc(String(d.get('run_at')), r.workspace.timezone),
                  });
                } catch {
                  r.notify('Thời gian không hợp lệ trong múi giờ workspace.');
                }
              }}
            >
              <label className="field">
                Thời gian đăng ({r.workspace.timezone})
                <input
                  aria-label="Thời gian đăng marketing"
                  type="datetime-local"
                  name="run_at"
                  required
                />
              </label>
              <Button
                disabled={disabled || !admin || p.status !== 'approved' || !p.target_connection_id}
              >
                Hẹn đăng Page
              </Button>
            </form>
            <details>
              <summary>Bàn giao để đăng nhóm / đăng thủ công</summary>
              <p>
                Groups API không còn khả dụng. Hệ thống bàn giao đúng nội dung/media đã duyệt; người
                có quyền đăng thủ công hoặc qua công cụ được phép, rồi nhập link kết quả. Không tự
                đăng nhóm.
              </p>
              <Button
                disabled={disabled || !admin || !confirmed || !p.quality}
                onClick={() => void command('plan.handoff')}
              >
                Duyệt gói bàn giao thủ công
              </Button>
              <Button
                variant="outline"
                disabled={p.status !== 'approved' || p.target_connection_id !== null}
                onClick={() => {
                  const data = {
                    title: p.title,
                    body: current.body,
                    sources: detail.data?.sources,
                    media: state.media_assets
                      .filter((s) => s.plan_id === id)
                      .map((s) => ({ id: s.id, download: '/api/v1/marketing/assets/' + s.id })),
                    version: p.version,
                  };
                  const href = URL.createObjectURL(
                    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
                  );
                  const link = document.createElement('a');
                  link.href = href;
                  link.download = 'marketing-handoff-' + id + '.json';
                  link.click();
                  URL.revokeObjectURL(href);
                }}
              >
                Tải nội dung bàn giao
              </Button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.currentTarget);
                  void command('plan.record_handoff', { source_url: d.get('url') });
                }}
              >
                <label className="field">
                  Link bài Facebook đã đăng
                  <input type="url" name="url" required />
                </label>
                <Button
                  disabled={
                    !admin || a.busy || p.status !== 'approved' || p.target_connection_id !== null
                  }
                >
                  Ghi nhận link do người đăng cung cấp
                </Button>
              </form>
            </details>
          </>
        ) : null}
        {p.remote_url ? (
          <p>
            <a href={String(p.remote_url)} target="_blank" rel="noreferrer">
              Mở bài đã đăng
            </a>
            {p.target_connection_id ? (
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => void command('plan.metrics', { channel_id: p.target_connection_id })}
              >
                Lấy snapshot Insights
              </Button>
            ) : null}
          </p>
        ) : null}
        {a.error ? (
          <p className="form-error" role="alert">
            {a.error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
function AssetCard({ runtime: r, asset }: { runtime: CrmRuntime; asset: Row }) {
  const [src, setSrc] = useState(''),
    a = useActions(r),
    admin = !r.demo && ['owner', 'admin'].includes(r.workspace.role);
  useEffect(() => {
    let url = '',
      cancelled = false;
    void fetch('/api/v1/marketing/assets/' + asset.id, {
      headers: {
        Authorization: 'Bearer ' + r.session?.access_token,
        'X-Workspace-Id': r.workspace.id,
      },
    })
      .then(async (response) => {
        if (!response.ok) throw Error('Không tải được media');
        url = URL.createObjectURL(await response.blob());
        if (!cancelled) setSrc(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset.id, r.session?.access_token, r.workspace.id]);
  return (
    <article className="marketing-asset">
      <strong>{text(asset, 'name')}</strong>
      {src ? (
        asset.kind === 'video' ? (
          <video src={src} controls preload="metadata" />
        ) : (
          <img src={src} alt={text(asset, 'name')} loading="lazy" />
        )
      ) : (
        <p>Đang tải bản xem trước…</p>
      )}
      <Badge tone={asset.approved ? 'success' : 'warning'}>
        {asset.approved ? 'Đã duyệt bằng mắt' : 'Chờ kiểm tra hình ảnh'}
      </Badge>
      {asset.plan_id ? (
        <Button
          size="sm"
          variant="outline"
          disabled={!admin || a.busy}
          onClick={() => void a.run(() => a.command({ action: 'media.detach', id: asset.id }))}
        >
          Bỏ media khỏi bài, giữ trong thư viện
        </Button>
      ) : null}
      {src ? (
        <a href={src} download={text(asset, 'name')}>
          Tải file
        </a>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        disabled={!admin || a.busy}
        onClick={() =>
          void a.run(() =>
            a.command({ action: 'media.review', id: asset.id, approved: !asset.approved }),
          )
        }
      >
        {asset.approved ? 'Thu hồi duyệt media' : 'Xác nhận media đúng'}
      </Button>
      {a.error ? <p role="alert">{a.error}</p> : null}
    </article>
  );
}
function MediaLibrary({ runtime: r, assets }: { runtime: CrmRuntime; assets: Row[] }) {
  const a = useActions(r);
  return (
    <section className="panel marketing-panel">
      <div className="panel-title">
        <h2>Ảnh sản phẩm thật & media đã tạo</h2>
      </div>
      <div className="marketing-body">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            void a.run(async () => {
              const response = await fetch('/api/v1/marketing/assets', {
                method: 'POST',
                headers: {
                  Authorization: 'Bearer ' + r.session?.access_token,
                  'X-Workspace-Id': r.workspace.id,
                },
                body: new FormData(form),
              });
              const data = (await response.json()) as { error?: { message?: string } };
              if (!response.ok) throw Error(data.error?.message ?? 'Tải ảnh thất bại');
              form.reset();
            });
          }}
        >
          <label className="field">
            Ảnh sản phẩm PNG/JPEG/WebP, tối đa 8 MB
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required />
          </label>
          <Button disabled={r.demo || r.workspace.role === 'viewer' || a.busy}>
            Tải ảnh sản phẩm
          </Button>
        </form>
        <p className="muted">
          Chủ workspace/admin duyệt ảnh gốc trước khi dùng làm tham chiếu. File lưu trong R2 riêng,
          chỉ thành viên workspace được tải qua API xác thực.
        </p>
        {a.error ? <p role="alert">{a.error}</p> : null}
        <div className="marketing-media-grid">
          {assets.map((asset) => (
            <AssetCard key={asset.id} runtime={r} asset={asset} />
          ))}
        </div>
      </div>
    </section>
  );
}
function ScheduleForm({
  runtime: r,
  state,
  brands,
  connections,
  pipelines,
  stages,
}: {
  runtime: CrmRuntime;
  state: State;
  brands: Row[];
  connections: Row[];
  pipelines: Row[];
  stages: Row[];
}) {
  const a = useActions(r),
    [template, setTemplate] = useState('daily_content');
  return (
    <details>
      <summary>Thêm lịch tự động</summary>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget),
            get = (k: string) => String(d.get(k) ?? '');
          const config =
            template === 'source_sync'
              ? { watch_id: get('watch_id') }
              : template === 'daily_content'
                ? {
                    brand_profile_id: get('brand_profile_id'),
                    provider_connection_id: get('provider_connection_id'),
                    goal: get('goal'),
                    max_items: 5,
                  }
                : template === 'source_to_case'
                  ? {
                      pipeline_id: get('pipeline_id'),
                      stage_id: get('stage_id'),
                      keyword: get('keyword'),
                      max_items: 5,
                    }
                  : { stale_days: Number(get('stale_days')), max_items: 5 };
          void a.run(() =>
            a.command({
              action: 'schedule.create',
              input: {
                name: get('name'),
                template,
                timezone: r.workspace.timezone,
                interval_minutes: Number(get('interval_minutes')),
                daily_at: get('daily_at') || null,
                enabled: d.get('enabled') === 'on',
                config,
              },
            }),
          );
        }}
      >
        <label className="field">
          Tên lịch
          <input name="name" required />
        </label>
        <label className="field">
          Quy trình
          <select
            aria-label="Mẫu automation marketing"
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
          >
            <option value="daily_content">Nội dung mỗi ngày, chờ duyệt chủ đề</option>
            <option value="source_sync">Đồng bộ nguồn từ khóa</option>
            <option value="source_to_case">Nguồn khớp từ khóa → hồ sơ CRM</option>
            <option value="stale_followup">Hồ sơ lâu chưa cập nhật → follow-up</option>
          </select>
        </label>
        <label className="field">
          Khoảng cách (phút, từ 60)
          <input
            name="interval_minutes"
            type="number"
            min={60}
            max={43200}
            defaultValue={1440}
            required
          />
        </label>
        <label className="field">
          Hoặc giờ cố định mỗi ngày ({r.workspace.timezone})<input type="time" name="daily_at" />
        </label>
        {template === 'source_sync' ? (
          <Select label="Tập nguồn cho lịch" name="watch_id" rows={state.source_watches} />
        ) : template === 'daily_content' ? (
          <>
            <Select label="Brand cho lịch" name="brand_profile_id" rows={brands} />
            <Select
              label="OpenAI cho lịch"
              name="provider_connection_id"
              rows={connections.filter((c) => c.status === 'VERIFIED')}
            />
            <label className="field span-two">
              Mục tiêu lịch nội dung
              <textarea name="goal" required />
            </label>
          </>
        ) : template === 'source_to_case' ? (
          <>
            <Select label="Pipeline tạo hồ sơ" name="pipeline_id" rows={pipelines} />
            <Select label="Giai đoạn ban đầu" name="stage_id" rows={stages} />
            <label className="field">
              Từ khóa tạo hồ sơ
              <input name="keyword" required />
            </label>
            <p className="muted span-two">
              Quy tắc từ khóa tường minh; không tự tạo thông tin liên hệ hoặc kết luận đủ điều kiện.
              Mỗi lượt tối đa 5 hồ sơ.
            </p>
          </>
        ) : (
          <label className="field">
            Số ngày chưa cập nhật
            <input name="stale_days" type="number" min={1} max={365} defaultValue={7} />
          </label>
        )}
        <label className="checkbox-field span-two">
          <input name="enabled" type="checkbox" />
          Bật lịch theo cấu hình này. Bước AI có thể phát sinh phí; nội dung vẫn phải được người
          duyệt.
        </label>
        <Button disabled={r.demo || !['owner', 'admin'].includes(r.workspace.role) || a.busy}>
          Lưu lịch marketing
        </Button>
        {a.error ? <p role="alert">{a.error}</p> : null}
      </form>
    </details>
  );
}
