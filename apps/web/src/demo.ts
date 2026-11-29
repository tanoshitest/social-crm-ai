import { industryPacks } from '@crm/contracts';
import type { Row } from './api';
const fixed = '2026-11-29T01:00:00Z';
export const demoWorkspaces = industryPacks.map((pack, i) => ({
  id: `demo-${pack.key}`,
  name: ['Học viện Minh An', 'Talent Connect', 'An Nhiên Studio'][i],
  pack_key: pack.key,
  timezone: 'Asia/Ho_Chi_Minh',
  role: 'owner',
  status: 'active',
}));
export function demoRows(table: string, packKey: string): Row[] {
  const pack = industryPacks.find((p) => p.key === packKey) ?? industryPacks[0];
  const stages = pack.stages.map((name, i) => ({
    id: 'stage-' + i,
    name,
    position: i,
    pipeline_id: 'pipeline-demo',
    created_at: fixed,
  }));
  const cases = [
    'Tư vấn chương trình phù hợp',
    'Đặt lịch trao đổi nhu cầu',
    'Xác minh thông tin hồ sơ',
    'Theo dõi sau buổi tư vấn',
    'Hoàn thiện hồ sơ mới',
    'Trao đổi kế hoạch tháng tới',
  ].map((title, i) => ({
    id: 'case-' + i,
    title,
    stage_id: 'stage-' + (i % 3),
    pipeline_id: 'pipeline-demo',
    case_type: pack.key,
    contact_id: i < 3 ? 'contact-' + i : null,
    version: 1,
    created_at: fixed,
    updated_at: fixed,
    owner_id: null,
    tags: i % 2 ? ['Ưu tiên'] : [],
    outcome: null,
  }));
  const data: Record<string, Row[]> = {
    crm_cases: cases,
    pipelines: [{ id: 'pipeline-demo', name: 'Pipeline chính', case_type: pack.key }],
    stages,
    contacts: ['Nguyễn Minh Anh', 'Trần Hoàng Nam', 'Lê Thu Hà'].map((name, i) => ({
      id: 'contact-' + i,
      name,
      email: null,
      phone: null,
      created_at: fixed,
    })),
    activities: [
      {
        id: 'activity-1',
        case_id: 'case-1',
        title: 'Gọi xác nhận lịch tư vấn',
        due_at: fixed,
        completed_at: null,
        created_at: fixed,
      },
    ],
    source_items: [
      {
        id: 'source-1',
        text: 'Tôi muốn tìm hiểu thêm thông tin chương trình.',
        connector_key: 'csv',
        external_namespace: 'demo-sample',
        external_id: '1',
        verification_status: 'declared',
        observed_at: fixed,
        created_at: fixed,
      },
    ],
    signals: [{ id: 'signal-1', source_item_id: 'source-1', status: 'new', created_at: fixed }],
    content_items: [
      {
        id: 'content-1',
        title: 'Một bước nhỏ cho kế hoạch mới',
        status: 'draft',
        current_version: 1,
        created_at: fixed,
      },
    ],
    content_versions: [
      {
        id: 'version-1',
        content_item_id: 'content-1',
        version: 1,
        body: 'Bắt đầu từ việc hiểu rõ nhu cầu của bạn. Cùng trao đổi để tìm lộ trình phù hợp và xây dựng kế hoạch cụ thể.',
        source_ids: ['source-1'],
        created_at: fixed,
      },
    ],
    brand_profiles: [],
    provider_connections: [],
    jobs: [],
    schedules: [],
    workflow_versions: [],
    api_keys: [],
    bot_accounts: [],
    notes: [],
    saved_views: [],
    audit_events: [],
    usage_events: [],
    metric_snapshots: [],
  };
  return data[table] ?? [];
}
