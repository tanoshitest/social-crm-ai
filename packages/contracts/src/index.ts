import { z } from 'zod';
export * from './marketing';
export const uuid = z.uuid();
export const packKey = z.enum(['education', 'recruitment', 'sales']);
export const roleSchema = z.enum(['owner', 'admin', 'operator', 'viewer']);
export type Role = z.infer<typeof roleSchema>;
export const scopes = [
  'signals:write',
  'cases:read',
  'cases:write',
  'content:read',
  'content:draft',
  'content:approve',
  'jobs:create',
  'jobs:read',
  'jobs:claim',
  'jobs:result:write',
  'contacts:export',
  'settings:write',
] as const;
export type Scope = (typeof scopes)[number];
export type AppContext = {
  workspaceId: string;
  actorType: 'user' | 'bot' | 'system';
  actorId: string;
  effectiveScopes: Scope[];
  requestId: string;
  role?: Role;
  keyId?: string;
};
export const contactInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.email().nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    organization_id: uuid.nullable().optional(),
  })
  .strict();
export const caseInput = z
  .object({
    title: z.string().trim().min(1).max(300),
    contact_id: uuid.nullable().optional(),
    pipeline_id: uuid,
    stage_id: uuid,
    case_type: packKey,
    owner_id: uuid.nullable().optional(),
    tags: z.array(z.string().max(50)).max(20).default([]),
    custom_fields: z
      .record(z.string(), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]))
      .default({}),
  })
  .strict();
export const contactPatch = contactInput
  .partial()
  .extend({ version: z.number().int().positive() })
  .strict();
export const bulkCaseInput = z
  .object({
    records: z
      .array(z.object({ id: uuid, version: z.number().int().positive() }).strict())
      .min(1)
      .max(50)
      .refine(
        (items) => new Set(items.map((x) => x.id)).size === items.length,
        'Duplicate records',
      ),
    changes: z
      .object({
        stage_id: uuid.optional(),
        owner_id: uuid.nullable().optional(),
        tags: z.array(z.string().min(1).max(50)).max(20).optional(),
      })
      .strict()
      .refine((x) => Object.keys(x).length > 0, 'Choose a change'),
  })
  .strict();
export const savedViewInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    filters: z
      .object({
        q: z.string().max(200),
        stage: z.union([uuid, z.literal('')]),
        owner: z.union([uuid, z.literal(''), z.literal('unassigned')]),
        tag: z.string().max(50),
        outcome: z.string().max(60),
        view: z.enum(['list', 'kanban']),
        group: z.enum(['none', 'stage', 'owner', 'outcome']),
        sort: z.enum(['id', 'title', 'updated_at']).default('id'),
      })
      .strict(),
  })
  .strict();
export const casePatch = caseInput
  .omit({ tags: true, custom_fields: true })
  .partial()
  .extend({
    tags: caseInput.shape.tags.removeDefault().optional(),
    custom_fields: caseInput.shape.custom_fields.removeDefault().optional(),
    version: z.number().int().positive(),
    outcome: z.string().max(60).nullable().optional(),
    reason: z.string().max(1000).nullable().optional(),
  })
  .strict();
export const signalInput = z
  .object({
    connector_key: z.enum(['csv', 'bot', 'manual', 'webhook']),
    external_namespace: z.string().trim().min(1).max(200),
    external_id: z.string().trim().min(1).max(300),
    item_type: z.enum(['post', 'comment', 'lead', 'record']).default('record'),
    text: z.string().min(1).max(20000),
    source_url: z
      .url()
      .refine((v) => /^https?:\/\//.test(v), 'HTTP URL required')
      .nullable()
      .optional(),
    observed_at: z.iso.datetime(),
    declared_source: z.string().max(200).optional(),
  })
  .strict();
export const signalBatch = z.object({ items: z.array(signalInput).min(1).max(100) }).strict();
export const draftInput = z
  .object({
    title: z.string().min(1).max(300),
    body: z.string().min(1).max(30000),
    source_ids: z.array(uuid).max(100).default([]),
    brand_profile_id: uuid.nullable().optional(),
    variant_group_id: uuid.nullable().optional(),
  })
  .strict();
export const generatedDraft = z
  .object({
    title: z.string().min(1).max(300),
    hook: z.string().max(1000),
    body: z.string().min(1).max(20000),
    cta: z.string().max(1000),
    source_ids: z.array(uuid),
    fact_references: z.array(z.string().max(300)),
  })
  .strict();
export const sourceAnalysis = z
  .object({
    summary: z.string().max(3000),
    leads: z
      .array(
        z
          .object({
            source_id: uuid,
            title: z.string().min(1).max(300),
            need: z.string().max(1000),
            score: z.number().int().min(0).max(100),
            reason: z.string().max(1000),
          })
          .strict(),
      )
      .max(10),
    topics: z
      .array(
        z
          .object({
            name: z.string().min(1).max(200),
            summary: z.string().max(1500),
            source_ids: z.array(uuid).min(1).max(10),
          })
          .strict(),
      )
      .max(5),
    drafts: z
      .array(
        z
          .object({
            title: z.string().min(1).max(300),
            body: z.string().min(1).max(6000),
            source_ids: z.array(uuid).min(1).max(10),
            fact_references: z.array(z.string().max(1000)).max(20),
          })
          .strict(),
      )
      .max(2),
  })
  .strict();
export type SourceAnalysis = z.infer<typeof sourceAnalysis>;
export const analysisInput = z
  .object({
    provider_connection_id: uuid,
    source_ids: z
      .array(uuid)
      .min(1)
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length),
    brand_profile_id: uuid.nullable().optional(),
    goal: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .default('Phân loại nhu cầu CRM, phân tích chủ đề và gợi ý nội dung có dẫn nguồn.'),
  })
  .strict();
export const processingInput = z
  .object({
    bot_account_id: uuid,
    provider_connection_id: uuid,
    enabled: z.boolean(),
    goal: z.string().trim().min(1).max(2000),
    brand_profile_id: uuid.nullable().optional(),
  })
  .strict();
export const jobInput = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('content.generate'),
      schema_version: z.literal(1),
      provider_connection_id: uuid,
      input: z
        .object({
          brand_profile_id: uuid,
          source_ids: z.array(uuid).max(20),
          goal: z.string().min(1).max(500),
          variants: z.number().int().min(1).max(2).default(2),
          language: z.literal('vi').default('vi'),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('crm.create_activity'),
      schema_version: z.literal(1),
      input: z
        .object({ case_id: uuid, title: z.string().min(1).max(300), due_at: z.iso.datetime() })
        .strict(),
    })
    .strict(),
]);
export const providerInput = z
  .object({
    label: z.string().min(1).max(100),
    provider: z.literal('openai'),
    model: z.string().regex(/^[a-zA-Z0-9._:-]{1,100}$/),
    secret: z.string().min(16).max(1000),
  })
  .strict();
export const activityInput = z
  .object({
    case_id: uuid,
    title: z.string().trim().min(1).max(300),
    due_at: z.iso.datetime(),
    assigned_to: uuid.nullable().optional(),
  })
  .strict();
export const activityCompletion = z.object({ completed: z.boolean() }).strict();
const catalogName = z.string().trim().min(1).max(200);
export const catalogSchemas = {
  vacancies: z
    .object({
      title: z.string().trim().min(1).max(300),
      requirements: z.string().max(10000).optional(),
    })
    .strict(),
  courses: z.object({ name: catalogName }).strict(),
  learners: z.object({ name: catalogName, guardian_contact_id: uuid }).strict(),
  cohorts: z
    .object({
      name: catalogName,
      course_id: uuid,
      starts_at: z.iso.datetime().nullable().optional(),
    })
    .strict(),
};
export const domainInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('application'), case_id: uuid, vacancy_id: uuid }).strict(),
  z
    .object({
      kind: z.literal('enrollment'),
      case_id: uuid,
      learner_id: uuid,
      course_id: uuid,
      cohort_id: uuid.nullable().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('opportunity'),
      case_id: uuid,
      product: z.string().max(300),
      value: z.number().min(0),
      currency: z.string().length(3),
    })
    .strict(),
]);
export const brandInput = z
  .object({
    name: z.string().min(1).max(100),
    audience: z.string().max(2000),
    voice: z.string().max(2000),
    approved_facts: z.array(z.string().max(1000)).max(100),
    avoid: z.array(z.string().max(1000)).max(100),
  })
  .strict();
export const workflowInput = z
  .object({
    name: z.string().min(1).max(200),
    template: z.enum(['source_to_case', 'daily_content', 'stale_followup']),
    timezone: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat('vi', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, 'Invalid timezone'),
    interval_minutes: z.number().int().min(60).max(43200),
    enabled: z.boolean().default(false),
    config: z
      .object({
        provider_connection_id: uuid.optional(),
        brand_profile_id: uuid.optional(),
        pipeline_id: uuid.optional(),
        stage_id: uuid.optional(),
        case_type: packKey.optional(),
        max_items: z.number().int().min(1).max(20).default(10),
        goal: z.string().max(500).optional(),
      })
      .strict(),
  })
  .strict();
export const apiKeyInput = z
  .object({
    name: z.string().min(1).max(100),
    scopes: z.array(z.enum(scopes)).min(1).max(scopes.length),
    expires_at: z.iso.datetime(),
  })
  .strict();
export const workspaceInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    pack_key: packKey,
    timezone: z.string().default('Asia/Ho_Chi_Minh'),
    self_member: z.boolean().default(false),
  })
  .strict();
export const inviteInput = z
  .object({
    email: z.email(),
    workspace_id: uuid,
    role: roleSchema,
    delivery: z.enum(['manual', 'email']).default('manual'),
  })
  .strict();
export const adminMemberInput = z.union([
  z
    .object({
      email: z.email(),
      role: roleSchema,
      status: z.enum(['active', 'suspended']).optional(),
    })
    .strict(),
  z
    .object({
      user_id: uuid,
      role: roleSchema.optional(),
      status: z.enum(['active', 'suspended']).optional(),
    })
    .strict()
    .refine(
      (v) => v.role !== undefined || v.status !== undefined,
      'Cần thay đổi vai trò hoặc trạng thái.',
    ),
]);
export const adminLimitsInput = z
  .object({
    status: z.enum(['active', 'suspended']).optional(),
    monthly_budget_units: z.number().int().min(0).max(1000000000).optional(),
    max_concurrent_jobs: z.number().int().min(1).max(20).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Cần ít nhất một thay đổi.');
export const jobStates = [
  'queued',
  'running',
  'waiting_approval',
  'retry_scheduled',
  'succeeded',
  'failed',
  'cancelled',
  'reconciliation_required',
] as const;
export type JobState = (typeof jobStates)[number];
export type CrmCase = z.infer<typeof caseInput> & {
  id: string;
  workspace_id: string;
  version: number;
  created_at: string;
  updated_at: string;
  outcome: string | null;
  reason: string | null;
};
export type SignalInput = z.infer<typeof signalInput>;
export type JobInput = z.infer<typeof jobInput>;
export type ContentDraft = z.infer<typeof generatedDraft>;
export type IndustryPack = {
  key: z.infer<typeof packKey>;
  version: 1;
  label: string;
  caseLabel: string;
  stages: string[];
  outcomes: string[];
  fields: Record<string, 'string' | 'number' | 'boolean'>;
};
export const industryPacks: IndustryPack[] = [
  {
    key: 'education',
    version: 1,
    label: 'Tuyển sinh',
    caseLabel: 'Hồ sơ tuyển sinh',
    stages: ['Mới', 'Xác minh', 'Tư vấn', 'Học thử', 'Đăng ký', 'Đóng'],
    outcomes: ['enrolled', 'lost', 'postponed'],
    fields: { learning_goal: 'string', budget: 'number' },
  },
  {
    key: 'recruitment',
    version: 1,
    label: 'Tuyển dụng',
    caseLabel: 'Hồ sơ ứng tuyển',
    stages: ['Tiềm năng', 'Xác minh', 'Ứng tuyển', 'Phỏng vấn', 'Đề nghị', 'Nhận việc'],
    outcomes: ['hired', 'rejected', 'withdrawn', 'vacancy_cancelled'],
    fields: { skills: 'string', experience_years: 'number' },
  },
  {
    key: 'sales',
    version: 1,
    label: 'Bán hàng',
    caseLabel: 'Cơ hội',
    stages: ['Mới', 'Đủ điều kiện', 'Tư vấn', 'Báo giá', 'Đóng'],
    outcomes: ['won', 'lost', 'abandoned'],
    fields: { product: 'string', budget: 'number' },
  },
];
