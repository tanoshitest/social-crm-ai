import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@crm/ui';
import { industryPacks } from '@crm/contracts';
import { api, text, type Row } from './api';
import { useCrmRows, useTeam, outcomeLabels, type CrmRuntime } from './crm-record';

export type CaseFilters = {
  q: string;
  stage: string;
  owner: string;
  tag: string;
  outcome: string;
  view: string;
  group: string;
  sort: string;
};
export function CaseWorkbenchTools({
  runtime: r,
  filters,
  onChange,
  rows,
  selected,
  onSelected,
}: {
  runtime: CrmRuntime;
  filters: CaseFilters;
  onChange: (value: CaseFilters) => void;
  rows: Row[];
  selected: string[];
  onSelected: (ids: string[]) => void;
}) {
  const team = useTeam(r),
    stages = useCrmRows(r, 'stages'),
    views = useCrmRows(r, 'saved_views'),
    client = useQueryClient();
  const [name, setName] = useState(''),
    [viewId, setViewId] = useState(''),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const [bulkStage, setBulkStage] = useState(''),
    [bulkOwner, setBulkOwner] = useState('unchanged'),
    [tags, setTags] = useState(''),
    [applyTags, setApplyTags] = useState(false);
  const change = (part: Partial<CaseFilters>) => {
    setViewId('');
    onChange({ ...filters, ...part });
    onSelected([]);
  };
  async function saveView() {
    setError('');
    setPending(true);
    try {
      const saved = await api<Row>('/v1/saved-views', {
        ...r,
        method: 'POST',
        data: { name, filters },
      });
      await client.invalidateQueries({ queryKey: ['records', r.workspace.id, 'saved_views'] });
      setViewId(saved.id);
      setName('');
      r.notify('Đã lưu bộ lọc cá nhân.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function removeView() {
    setPending(true);
    setError('');
    try {
      await api('/v1/saved-views/' + viewId, { ...r, method: 'DELETE' });
      setViewId('');
      await client.invalidateQueries({ queryKey: ['records', r.workspace.id, 'saved_views'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function bulk() {
    const changes: Record<string, unknown> = {};
    if (bulkStage) changes.stage_id = bulkStage;
    if (bulkOwner !== 'unchanged') changes.owner_id = bulkOwner || null;
    if (applyTags)
      changes.tags = tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    if (!Object.keys(changes).length) {
      setError('Chọn ít nhất một thay đổi.');
      return;
    }
    setError('');
    setPending(true);
    try {
      await api('/v1/cases/bulk', {
        ...r,
        method: 'POST',
        data: {
          records: rows
            .filter((x) => selected.includes(x.id))
            .map((x) => ({ id: x.id, version: x.version })),
          changes,
        },
      });
      onSelected([]);
      await client.invalidateQueries({ queryKey: ['cases', r.workspace.id] });
      await client.invalidateQueries({ queryKey: ['case-detail', r.workspace.id] });
      r.notify('Đã cập nhật các hồ sơ đã chọn.');
    } catch (e) {
      setError((e as Error).message + ' Toàn bộ nhóm được giữ nguyên nếu có lỗi.');
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="crm-filters">
        <select
          aria-label="Lọc người phụ trách"
          value={filters.owner}
          onChange={(e) => change({ owner: e.target.value })}
        >
          <option value="">Tất cả người phụ trách</option>
          <option value="unassigned">Chưa phân công</option>
          {team.data?.map((m) => (
            <option key={String(m.user_id)} value={String(m.user_id)}>
              {text(m, 'email')}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc kết quả"
          value={filters.outcome}
          onChange={(e) => change({ outcome: e.target.value })}
        >
          <option value="">Tất cả kết quả</option>
          <option value="open">Đang xử lý</option>
          {industryPacks
            .find((p) => p.key === r.workspace.pack_key)
            ?.outcomes.map((o) => (
              <option key={o} value={o}>
                {outcomeLabels[o] ?? o}
              </option>
            ))}
        </select>
        <input
          aria-label="Lọc nhãn"
          value={filters.tag}
          maxLength={50}
          placeholder="Lọc theo nhãn"
          onChange={(e) => change({ tag: e.target.value })}
        />
        <select
          aria-label="Nhóm hồ sơ"
          value={filters.group}
          onChange={(e) => change({ group: e.target.value, view: 'list' })}
        >
          <option value="none">Không nhóm</option>
          <option value="stage">Nhóm theo giai đoạn</option>
          <option value="owner">Nhóm theo người phụ trách</option>
          <option value="outcome">Nhóm theo kết quả</option>
        </select>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            change({ q: '', stage: '', owner: '', tag: '', outcome: '', group: 'none' })
          }
        >
          Xóa bộ lọc
        </Button>
        <select
          aria-label="Sắp xếp hồ sơ"
          value={filters.sort}
          onChange={(e) => change({ sort: e.target.value })}
        >
          <option value="id">Thứ tự ổn định</option>
          <option value="title">Tên hồ sơ A–Z</option>
          <option value="updated_at">Cập nhật gần nhất</option>
        </select>
      </div>
      {!r.demo && (
        <div className="crm-filters">
          <select
            aria-label="Bộ lọc đã lưu"
            value={viewId}
            disabled={views.isPending || views.isError}
            onChange={(e) => {
              const view = views.data?.find((v) => v.id === e.target.value);
              setViewId(e.target.value);
              if (view) {
                onChange({ ...filters, ...(view.filters as Partial<CaseFilters>) });
                onSelected([]);
              }
            }}
          >
            <option value="">Bộ lọc cá nhân đã lưu</option>
            {views.data?.map((v) => (
              <option key={v.id} value={v.id}>
                {text(v, 'name')}
              </option>
            ))}
          </select>
          <input
            aria-label="Tên bộ lọc"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder="Tên bộ lọc mới"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!name.trim() || pending}
            onClick={() => void saveView()}
          >
            Lưu bộ lọc
          </Button>
          {viewId && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => void removeView()}>
              Xóa bộ lọc đã lưu
            </Button>
          )}
          {views.isError && <span role="alert">Không tải được bộ lọc cá nhân.</span>}
        </div>
      )}
      {!r.demo && r.workspace.role !== 'viewer' && filters.view === 'list' && rows.length > 0 && (
        <div className="crm-filters crm-bulk">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onSelected(selected.length === rows.length ? [] : rows.map((x) => x.id))}
          >
            {selected.length === rows.length ? 'Bỏ chọn trang' : 'Chọn trang này'}
          </Button>
          <span>{selected.length} đã chọn</span>
          {selected.length > 0 && (
            <>
              <select
                aria-label="Giai đoạn cho nhóm"
                value={bulkStage}
                onChange={(e) => setBulkStage(e.target.value)}
              >
                <option value="">Giữ giai đoạn</option>
                {[...(stages.data ?? [])]
                  .sort((a, b) => Number(a.position) - Number(b.position))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {text(s, 'name')}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Phụ trách nhóm"
                value={bulkOwner}
                onChange={(e) => setBulkOwner(e.target.value)}
              >
                <option value="unchanged">Giữ người phụ trách</option>
                <option value="">Bỏ phân công</option>
                {team.data?.map((m) => (
                  <option key={String(m.user_id)} value={String(m.user_id)}>
                    {text(m, 'email')}
                  </option>
                ))}
              </select>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={applyTags}
                  onChange={(e) => setApplyTags(e.target.checked)}
                />
                Thay nhãn
              </label>
              {applyTags && (
                <input
                  aria-label="Nhãn cho nhóm"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="Nhãn, cách nhau dấu phẩy"
                />
              )}
              <Button size="sm" disabled={pending} onClick={() => void bulk()}>
                Áp dụng cho {selected.length} hồ sơ
              </Button>
            </>
          )}
        </div>
      )}
      {error && (
        <div role="alert" className="form-error crm-filters">
          {error}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onSelected([]);
              setError('');
              void client.invalidateQueries({ queryKey: ['cases', r.workspace.id] });
            }}
          >
            Tải lại danh sách
          </Button>
        </div>
      )}
    </>
  );
}
