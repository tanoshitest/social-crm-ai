import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { Button, Badge, Modal, LoadingState, ErrorState } from '@crm/ui';
import { industryPacks } from '@crm/contracts';
import { api, date, text, type Row } from './api';
import { demoRows } from './demo';
import { zonedInputToUtc } from './time';

export type CrmRuntime = {
  platformAdmin?: boolean;
  demo: boolean;
  session: Session | null;
  workspace: { id: string; role: string; pack_key: string; timezone: string };
  notify: (message: string) => void;
};
export function useCrmRows(r: CrmRuntime, table: string) {
  return useQuery({
    queryKey: ['records', r.workspace.id, table, r.demo],
    queryFn: async () =>
      r.demo
        ? demoRows(table, r.workspace.pack_key)
        : (await api<{ data: Row[] }>('/v1/records/' + table, r)).data,
  });
}
export function useTeam(r: CrmRuntime, enabled = true) {
  return useQuery({
    queryKey: ['team', r.workspace.id],
    enabled: enabled && !r.demo && r.workspace.id !== 'platform',
    queryFn: async () => (await api<{ data: Row[] }>('/v1/team', r)).data,
  });
}
export const fieldLabels: Record<string, string> = {
  learning_goal: 'Mục tiêu học tập',
  budget: 'Ngân sách',
  skills: 'Kỹ năng',
  experience_years: 'Số năm kinh nghiệm',
  product: 'Sản phẩm / dịch vụ',
};
export const outcomeLabels: Record<string, string> = {
  enrolled: 'Đã đăng ký',
  lost: 'Không thành công',
  postponed: 'Hoãn',
  hired: 'Đã nhận việc',
  rejected: 'Không phù hợp',
  withdrawn: 'Rút hồ sơ',
  vacancy_cancelled: 'Hủy vị trí',
  won: 'Thành công',
  abandoned: 'Dừng chăm sóc',
};
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function ContactPicker({
  runtime: r,
  current,
}: {
  runtime: CrmRuntime;
  current?: Row | null;
}) {
  const [search, setSearch] = useState(''),
    [selected, setSelected] = useState(current?.id ?? ''),
    [label, setLabel] = useState(current ? text(current, 'name') : 'Liên hệ đã chọn');
  const options = useQuery({
    queryKey: ['contact-options', r.workspace.id, search],
    queryFn: async () =>
      r.demo
        ? demoRows('contacts', r.workspace.pack_key).filter((c) =>
            text(c, 'name').toLowerCase().includes(search.toLowerCase()),
          )
        : (await api<{ data: Row[] }>('/v1/contacts?' + new URLSearchParams({ q: search }), r))
            .data,
  });
  return (
    <div className="field">
      <Field label="Tìm người liên hệ để chọn">
        <input
          value={search}
          maxLength={200}
          placeholder="Gõ tên để tìm trong danh bạ"
          onChange={(e) => setSearch(e.target.value)}
        />
      </Field>
      <Field label="Người liên hệ">
        <select
          name="contact_id"
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setLabel(
              text(
                options.data?.find((c) => c.id === e.target.value) ?? { id: '' },
                'name',
                'Liên hệ đã chọn',
              ),
            );
          }}
        >
          <option value="">Chưa xác minh</option>
          {!!selected && !options.data?.some((c) => c.id === selected) && (
            <option value={selected}>{label}</option>
          )}
          {options.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {text(c, 'name')}
              {c.email ? ' · ' + String(c.email) : c.phone ? ' · ' + String(c.phone) : ''}
            </option>
          ))}
        </select>
      </Field>
      <small>
        {options.isError
          ? 'Không tải được danh bạ. Hãy thử lại.'
          : options.isPending
            ? 'Đang tìm liên hệ…'
            : 'Tối đa 50 kết quả; nhập tên cụ thể để thu hẹp.'}
      </small>
    </div>
  );
}
type Bundle = {
  contact?: Row | null;
  record: Row;
  notes: Row[];
  activities: Row[];
  stage_history: Row[];
  applications: Row[];
  enrollment_details: Row[];
  opportunity_details: Row[];
};
export function CaseRecordForm({
  runtime: r,
  record: initial,
  onClose,
}: {
  runtime: CrmRuntime;
  record: Row;
  onClose: () => void;
}) {
  const client = useQueryClient(),
    stages = useCrmRows(r, 'stages'),
    contacts = useCrmRows(r, 'contacts'),
    team = useTeam(r);
  const [error, setError] = useState(''),
    [pending, setPending] = useState(false),
    [editing, setEditing] = useState(false);
  const detail = useQuery({
    queryKey: ['case-detail', r.workspace.id, initial.id],
    queryFn: async (): Promise<Bundle> =>
      r.demo
        ? {
            record: initial,
            notes: demoRows('notes', r.workspace.pack_key).filter((n) => n.case_id === initial.id),
            activities: [],
            stage_history: [],
            applications: [],
            enrollment_details: [],
            opportunity_details: [],
          }
        : api<Bundle>('/v1/cases/' + initial.id, r),
  });
  const writable = !r.demo && r.workspace.role !== 'viewer';
  const record = detail.data?.record ?? initial,
    pack = industryPacks.find((p) => p.key === record.case_type);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['case-detail', r.workspace.id, initial.id] });
    await client.invalidateQueries({ queryKey: ['cases', r.workspace.id] });
    await client.invalidateQueries({ queryKey: ['records', r.workspace.id] });
  };
  async function execute(fn: () => Promise<unknown>) {
    setError('');
    setPending(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget),
      custom: Record<string, unknown> = {};
    for (const [name, type] of Object.entries(pack?.fields ?? {})) {
      const value = String(d.get('custom.' + name) ?? '');
      custom[name] = value === '' ? null : type === 'number' ? Number(value) : value;
    }
    await execute(async () => {
      await api('/v1/cases/' + record.id, {
        ...r,
        method: 'PATCH',
        data: {
          version: record.version,
          title: d.get('title'),
          contact_id: d.get('contact_id') || null,
          stage_id: d.get('stage_id'),
          owner_id: d.get('owner_id') || null,
          tags: String(d.get('tags') ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          custom_fields: custom,
          outcome: d.get('outcome') || null,
          reason: d.get('reason') || null,
        },
      });
      setEditing(false);
      r.notify('Đã lưu hồ sơ.');
    });
  }
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title={text(record, 'title')}
      description="Thông tin, quan hệ nghiệp vụ và lịch sử chăm sóc."
    >
      {detail.isPending ? (
        <LoadingState />
      ) : detail.isError ? (
        <ErrorState message={detail.error.message} retry={() => void detail.refetch()} />
      ) : (
        <>
          <div className="record-statusbar">
            {[...(stages.data ?? [])]
              .filter((s) => s.pipeline_id === record.pipeline_id)
              .sort((a, b) => Number(a.position) - Number(b.position))
              .map((s) => (
                <span key={s.id} className={s.id === record.stage_id ? 'current' : ''}>
                  {text(s, 'name')}
                </span>
              ))}
          </div>
          <div className="section-toolbar">
            <Badge>Phiên bản {String(record.version)}</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(!editing)}
              disabled={!writable || pending}
            >
              {editing ? 'Hủy sửa' : 'Sửa hồ sơ'}
            </Button>
          </div>
          {editing ? (
            <form onSubmit={save} className="form-grid record-edit" key={String(record.version)}>
              <Field label="Tên hồ sơ">
                <input name="title" defaultValue={text(record, 'title')} required maxLength={300} />
              </Field>
              <ContactPicker
                runtime={r}
                current={
                  detail.data.contact ??
                  contacts.data?.find((c) => c.id === record.contact_id) ??
                  (record.contact_id
                    ? { id: String(record.contact_id), name: 'Liên hệ đã liên kết' }
                    : null)
                }
              />
              <Field label="Giai đoạn">
                <select name="stage_id" defaultValue={String(record.stage_id)}>
                  {[...(stages.data ?? [])]
                    .filter((s) => s.pipeline_id === record.pipeline_id)
                    .sort((a, b) => Number(a.position) - Number(b.position))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {text(s, 'name')}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Người phụ trách">
                <select name="owner_id" defaultValue={String(record.owner_id ?? '')}>
                  <option value="">Chưa phân công</option>
                  {team.data?.map((m) => (
                    <option key={String(m.user_id)} value={String(m.user_id)}>
                      {text(m, 'email')}
                    </option>
                  ))}
                  {!!record.owner_id && !team.data?.some((m) => m.user_id === record.owner_id) && (
                    <option value={String(record.owner_id)}>Thành viên không còn hoạt động</option>
                  )}
                </select>
              </Field>
              <Field label="Nhãn (phân cách bằng dấu phẩy)">
                <input
                  name="tags"
                  defaultValue={Array.isArray(record.tags) ? record.tags.join(', ') : ''}
                />
              </Field>
              <Field label="Kết quả">
                <select name="outcome" defaultValue={String(record.outcome ?? '')}>
                  <option value="">Đang xử lý</option>
                  {pack?.outcomes.map((o) => (
                    <option key={o} value={o}>
                      {outcomeLabels[o] ?? o}
                    </option>
                  ))}
                </select>
              </Field>
              {Object.entries(pack?.fields ?? {}).map(([name, type]) => (
                <Field key={name} label={fieldLabels[name] ?? name}>
                  <input
                    name={'custom.' + name}
                    type={type === 'number' ? 'number' : 'text'}
                    step={type === 'number' ? 'any' : undefined}
                    maxLength={2000}
                    defaultValue={String(
                      (record.custom_fields as Record<string, unknown>)?.[name] ?? '',
                    )}
                  />
                </Field>
              ))}
              <div className="span-two">
                <Field label="Lý do / kết quả chăm sóc">
                  <textarea
                    name="reason"
                    maxLength={1000}
                    defaultValue={String(record.reason ?? '')}
                  />
                </Field>
              </div>
              <Button disabled={pending}>{pending ? 'Đang lưu…' : 'Lưu hồ sơ'}</Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => void detail.refetch()}
              >
                Tải phiên bản mới
              </Button>
            </form>
          ) : (
            <dl className="record-facts">
              <div>
                <dt>Người liên hệ</dt>
                <dd>
                  {String(
                    detail.data.contact?.name ??
                      contacts.data?.find((c) => c.id === record.contact_id)?.name ??
                      'Chưa xác minh',
                  )}
                </dd>
              </div>
              <div>
                <dt>Người phụ trách</dt>
                <dd>
                  {String(
                    team.data?.find((m) => m.user_id === record.owner_id)?.email ??
                      (record.owner_id ? 'Thành viên không còn hoạt động' : 'Chưa phân công'),
                  )}
                </dd>
              </div>
              <div>
                <dt>Kết quả</dt>
                <dd>{outcomeLabels[String(record.outcome)] ?? 'Đang xử lý'}</dd>
              </div>
              <div>
                <dt>Nhãn</dt>
                <dd>
                  {Array.isArray(record.tags) && record.tags.length
                    ? record.tags.join(', ')
                    : 'Chưa có'}
                </dd>
              </div>
              {Object.entries(pack?.fields ?? {}).map(([name]) => (
                <div key={name}>
                  <dt>{fieldLabels[name] ?? name}</dt>
                  <dd>
                    {String((record.custom_fields as Record<string, unknown>)?.[name] ?? '—')}
                  </dd>
                </div>
              ))}
              {!!record.reason && (
                <div>
                  <dt>Lý do</dt>
                  <dd>{String(record.reason)}</dd>
                </div>
              )}
            </dl>
          )}
          <DomainPanel runtime={r} bundle={detail.data} onChange={refresh} />
          <div className="detail-grid">
            <section>
              <h3>Công việc</h3>
              {detail.data.activities.map((a) => (
                <div className="case-task" key={a.id}>
                  <div>
                    <strong>{text(a, 'title')}</strong>
                    <small>{date(a.due_at, r.workspace.timezone)}</small>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!writable || pending}
                    onClick={() =>
                      void execute(() =>
                        api('/v1/activities/' + a.id, {
                          ...r,
                          method: 'PATCH',
                          data: { completed: !a.completed_at },
                        }),
                      )
                    }
                  >
                    {a.completed_at ? 'Mở lại' : 'Hoàn tất'}
                  </Button>
                </div>
              ))}
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    d = new FormData(form);
                  void execute(async () => {
                    await api('/v1/activities', {
                      ...r,
                      method: 'POST',
                      data: {
                        case_id: record.id,
                        title: d.get('title'),
                        due_at: zonedInputToUtc(String(d.get('due_at')), r.workspace.timezone),
                        assigned_to: d.get('assigned_to') || null,
                      },
                    });
                    form.reset();
                  });
                }}
              >
                <Field label="Nhắc việc">
                  <input name="title" required maxLength={300} disabled={!writable} />
                </Field>
                <Field label={'Hạn xử lý (' + r.workspace.timezone + ')'}>
                  <input name="due_at" type="datetime-local" required disabled={!writable} />
                </Field>
                <Field label="Giao công việc">
                  <select name="assigned_to" disabled={!writable}>
                    <option value="">Chưa phân công</option>
                    {team.data?.map((m) => (
                      <option key={String(m.user_id)} value={String(m.user_id)}>
                        {text(m, 'email')}
                      </option>
                    ))}
                  </select>
                </Field>
                <Button variant="outline" size="sm" disabled={!writable || pending}>
                  Thêm việc
                </Button>
              </form>
            </section>
            <section className="timeline">
              <h3>Lịch sử & ghi chú</h3>
              {[
                ...detail.data.notes.map((n): Row & { description: string } => ({
                  ...n,
                  description: text(n, 'body'),
                })),
                ...detail.data.stage_history.map((h): Row & { description: string } => ({
                  ...h,
                  description:
                    'Chuyển giai đoạn: ' +
                    String(stages.data?.find((s) => s.id === h.from_stage_id)?.name ?? '—') +
                    ' → ' +
                    String(stages.data?.find((s) => s.id === h.to_stage_id)?.name ?? '—'),
                })),
              ]
                .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
                .map((n) => (
                  <div className="timeline-note" key={n.id}>
                    <small>{date(n.created_at, r.workspace.timezone)}</small>
                    <p>{n.description}</p>
                  </div>
                ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const body = new FormData(form).get('body');
                  void execute(async () => {
                    await api('/v1/notes', {
                      ...r,
                      method: 'POST',
                      data: { case_id: record.id, body },
                    });
                    form.reset();
                  });
                }}
              >
                <textarea
                  name="body"
                  aria-label="Ghi chú"
                  required
                  maxLength={10000}
                  placeholder="Ghi lại trao đổi với khách hàng…"
                  disabled={!writable}
                />
                <Button size="sm" disabled={!writable || pending}>
                  Lưu ghi chú
                </Button>
              </form>
            </section>
          </div>
        </>
      )}
      {error && (
        <div role="alert" className="form-error">
          {error}
        </div>
      )}
    </Modal>
  );
}

function DomainPanel({
  runtime: r,
  bundle,
  onChange,
}: {
  runtime: CrmRuntime;
  bundle: Bundle;
  onChange: () => Promise<void>;
}) {
  const record = bundle.record,
    recruitment = record.case_type === 'recruitment',
    education = record.case_type === 'education';
  const table = recruitment ? 'vacancies' : education ? 'courses' : 'opportunity_details';
  const resources = useCrmRows(r, table),
    learners = useCrmRows(r, 'learners'),
    cohorts = useCrmRows(r, 'cohorts'),
    client = useQueryClient();
  const [course, setCourse] = useState(''),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const related = (
    recruitment
      ? bundle.applications
      : education
        ? bundle.enrollment_details
        : bundle.opportunity_details
  )[0];
  const writable = !r.demo && r.workspace.role !== 'viewer';
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setError('');
    setPending(true);
    try {
      await api('/v1/domain', {
        ...r,
        method: 'POST',
        data: {
          case_id: record.id,
          ...(recruitment
            ? { kind: 'application', vacancy_id: d.get('vacancy_id') }
            : education
              ? {
                  kind: 'enrollment',
                  learner_id: d.get('learner_id'),
                  course_id: d.get('course_id'),
                  cohort_id: d.get('cohort_id') || null,
                }
              : {
                  kind: 'opportunity',
                  product: d.get('product'),
                  value: Number(d.get('value')),
                  currency: 'VND',
                }),
        },
      });
      await onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function catalog(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form),
      kind = String(d.get('kind'));
    setError('');
    setPending(true);
    try {
      await api('/v1/catalog/' + kind, {
        ...r,
        method: 'POST',
        data: {
          ...(kind === 'vacancies' ? { title: d.get('name') } : { name: d.get('name') }),
          ...(kind === 'learners' ? { guardian_contact_id: record.contact_id } : {}),
          ...(kind === 'cohorts' ? { course_id: d.get('course_id') } : {}),
        },
      });
      form.reset();
      await client.invalidateQueries({ queryKey: ['records', r.workspace.id] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="domain-panel">
      <h3>
        {recruitment ? 'Vị trí ứng tuyển' : education ? 'Học viên & khóa học' : 'Giá trị cơ hội'}
      </h3>
      {resources.isError ? (
        <ErrorState message={resources.error.message} retry={() => void resources.refetch()} />
      ) : related ? (
        <dl className="record-facts">
          {recruitment ? (
            <div>
              <dt>Vị trí</dt>
              <dd>
                {String(
                  resources.data?.find((v) => v.id === related.vacancy_id)?.title ??
                    related.vacancy_id,
                )}
              </dd>
            </div>
          ) : education ? (
            <>
              <div>
                <dt>Học viên</dt>
                <dd>
                  {String(
                    learners.data?.find((l) => l.id === related.learner_id)?.name ??
                      related.learner_id,
                  )}
                </dd>
              </div>
              <div>
                <dt>Khóa học</dt>
                <dd>
                  {String(
                    resources.data?.find((c) => c.id === related.course_id)?.name ??
                      related.course_id,
                  )}
                </dd>
              </div>
              <div>
                <dt>Lớp</dt>
                <dd>
                  {String(
                    cohorts.data?.find((c) => c.id === related.cohort_id)?.name ?? 'Chưa chọn lớp',
                  )}
                </dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>Sản phẩm</dt>
                <dd>{text(related, 'product')}</dd>
              </div>
              <div>
                <dt>Giá trị</dt>
                <dd>
                  {Number(related.value).toLocaleString('vi-VN')} {text(related, 'currency')}
                </dd>
              </div>
            </>
          )}
        </dl>
      ) : (
        <>
          <form onSubmit={submit} className="form-grid">
            {recruitment ? (
              <Field label="Vị trí tuyển dụng">
                <select name="vacancy_id" required disabled={!writable}>
                  <option value="">Chọn vị trí</option>
                  {resources.data
                    ?.filter((v) => v.status === 'open')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {text(v, 'title')}
                      </option>
                    ))}
                </select>
              </Field>
            ) : education ? (
              <>
                <Field label="Học viên">
                  <select name="learner_id" required disabled={!writable}>
                    <option value="">Chọn học viên của người liên hệ</option>
                    {learners.data
                      ?.filter((l) => l.guardian_contact_id === record.contact_id)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {text(l, 'name')}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Khóa học">
                  <select
                    name="course_id"
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    required
                    disabled={!writable}
                  >
                    <option value="">Chọn khóa học</option>
                    {resources.data?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {text(c, 'name')}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Lớp học">
                  <select name="cohort_id" key={course} disabled={!writable}>
                    <option value="">Chưa chọn lớp</option>
                    {cohorts.data
                      ?.filter((c) => c.course_id === course)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {text(c, 'name')}
                        </option>
                      ))}
                  </select>
                </Field>
              </>
            ) : (
              <>
                <Field label="Sản phẩm / dịch vụ">
                  <input name="product" required maxLength={200} disabled={!writable} />
                </Field>
                <Field label="Giá trị (VND)">
                  <input
                    name="value"
                    type="number"
                    min={0}
                    step="any"
                    required
                    disabled={!writable}
                  />
                </Field>
              </>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={!writable || pending || ((education || recruitment) && !record.contact_id)}
            >
              Liên kết hồ sơ
            </Button>
          </form>
          {(education || recruitment) && !record.contact_id && (
            <p className="muted">Chọn người liên hệ trong Sửa hồ sơ trước khi liên kết.</p>
          )}
          {(education || recruitment) && writable && (
            <details className="catalog-create">
              <summary>Thêm danh mục mới</summary>
              <form onSubmit={catalog} className="form-grid">
                <input type="hidden" name="kind" value={recruitment ? 'vacancies' : 'courses'} />
                <Field label={recruitment ? 'Tên vị trí mới' : 'Tên khóa học mới'}>
                  <input name="name" required maxLength={200} />
                </Field>
                <Button size="sm" variant="outline" disabled={pending}>
                  Tạo {recruitment ? 'vị trí' : 'khóa học'}
                </Button>
              </form>
              {education && (
                <>
                  <form onSubmit={catalog} className="form-grid">
                    <input type="hidden" name="kind" value="learners" />
                    <Field label="Tên học viên mới">
                      <input name="name" required maxLength={200} />
                    </Field>
                    <Button size="sm" variant="outline" disabled={pending || !record.contact_id}>
                      Tạo học viên
                    </Button>
                  </form>
                  <form onSubmit={catalog} className="form-grid">
                    <input type="hidden" name="kind" value="cohorts" />
                    <Field label="Tên lớp mới">
                      <input name="name" required maxLength={200} />
                    </Field>
                    <Field label="Khóa học của lớp">
                      <select name="course_id" required>
                        <option value="">Chọn khóa học</option>
                        {resources.data?.map((c) => (
                          <option key={c.id} value={c.id}>
                            {text(c, 'name')}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Button size="sm" variant="outline" disabled={pending}>
                      Tạo lớp học
                    </Button>
                  </form>
                </>
              )}
            </details>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}

export function ContactRecordForm({
  runtime: r,
  record,
  onClose,
}: {
  runtime: CrmRuntime;
  record: Row;
  onClose: () => void;
}) {
  const client = useQueryClient(),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title={text(record, 'name')}
      description="Cập nhật thông tin liên hệ đã xác minh."
    >
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          setError('');
          const d = new FormData(e.currentTarget);
          try {
            await api('/v1/contacts/' + record.id, {
              ...r,
              method: 'PATCH',
              data: {
                name: d.get('name'),
                email: d.get('email') || null,
                phone: d.get('phone') || null,
                version: record.version,
              },
            });
            await client.invalidateQueries({ queryKey: ['records', r.workspace.id, 'contacts'] });
            onClose();
            r.notify('Đã cập nhật liên hệ.');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setPending(false);
          }
        }}
      >
        <Field label="Họ và tên">
          <input name="name" required maxLength={200} defaultValue={text(record, 'name')} />
        </Field>
        <Field label="Email">
          <input name="email" type="email" defaultValue={String(record.email ?? '')} />
        </Field>
        <Field label="Điện thoại">
          <input name="phone" maxLength={40} defaultValue={String(record.phone ?? '')} />
        </Field>
        <Button disabled={r.demo || r.workspace.role === 'viewer' || pending}>Lưu liên hệ</Button>
        {error && (
          <p role="alert" className="form-error span-two">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
