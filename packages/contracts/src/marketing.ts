import { z } from 'zod';
const uuid = z.uuid();
export const webhookSignature = z.string().regex(/^sha256=[a-f0-9]{64}$/);
const model = z.string().regex(/^[a-zA-Z0-9._:/-]{1,150}$/);
export const channelInput = z
  .object({
    id: uuid.optional(),
    label: z.string().trim().min(1).max(100),
    kind: z.enum(['meta_page', 'google_sheets', 'replicate', 'webhook']),
    secret: z.string().min(8).max(20000),
    config: z
      .object({
        page_id: z
          .string()
          .regex(/^\d{1,40}$/)
          .optional(),
        graph_version: z
          .string()
          .regex(/^v\d+\.\d+$/)
          .optional(),
        spreadsheet_id: z
          .string()
          .regex(/^[a-zA-Z0-9_-]{10,150}$/)
          .optional(),
        sheet: z
          .string()
          .regex(/^[a-zA-Z0-9 _-]{1,80}$/)
          .optional(),
        video_version: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        reference_field: z
          .string()
          .regex(/^[a-z_]{1,50}$/)
          .optional(),
        video_parameters: z
          .record(
            z.string().regex(/^[a-zA-Z0-9_]{1,50}$/),
            z.union([z.string().max(500), z.number().finite(), z.boolean()]),
          )
          .optional(),
        metrics: z
          .array(z.string().regex(/^[a-z0-9_]{1,100}$/))
          .max(10)
          .optional(),
        reach_metric: z
          .string()
          .regex(/^[a-z0-9_]{1,100}$/)
          .optional(),
        engagement_metric: z
          .string()
          .regex(/^[a-z0-9_]{1,100}$/)
          .optional(),
      })
      .strict(),
  })
  .strict()
  .superRefine((x, ctx) => {
    if (x.kind === 'webhook' && x.secret.length < 32)
      ctx.addIssue({
        code: 'custom',
        path: ['secret'],
        message: 'Webhook secret must have at least 32 characters',
      });
    const required =
      x.kind === 'meta_page'
        ? ['page_id', 'graph_version']
        : x.kind === 'google_sheets'
          ? ['spreadsheet_id', 'sheet']
          : x.kind === 'replicate'
            ? ['video_version', 'reference_field']
            : [];
    for (const field of required)
      if (!x.config[field as keyof typeof x.config])
        ctx.addIssue({ code: 'custom', path: ['config', field], message: 'Required' });
    if (x.kind === 'google_sheets') {
      try {
        const k = JSON.parse(x.secret);
        if (k.type !== 'service_account' || !k.client_email || !k.private_key) throw Error();
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['secret'],
          message: 'Service account JSON required',
        });
      }
    }
    if (
      x.config.video_parameters &&
      ['prompt', 'image', 'input_image', 'start_image', 'webhook', 'webhook_events_filter'].some(
        (k) => k in x.config.video_parameters!,
      )
    )
      ctx.addIssue({
        code: 'custom',
        path: ['config', 'video_parameters'],
        message: 'Reserved media field',
      });
  });
export const marketingPlanInput = z
  .object({
    title: z.string().trim().min(1).max(300),
    goal: z.string().min(1).max(2000),
    brand_profile_id: uuid,
    provider_connection_id: uuid,
    source_ids: z.array(uuid).min(1).max(10),
  })
  .strict();
export const sourceWatchInput = z
  .object({
    label: z.string().min(1).max(100),
    channel_id: uuid,
    keywords: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
    match: z.enum(['any', 'all']).default('any'),
  })
  .strict();
export const marketingScheduleInput = z
  .object({
    name: z.string().min(1).max(100),
    template: z.enum(['source_sync', 'daily_content', 'source_to_case', 'stale_followup']),
    timezone: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }),
    interval_minutes: z.number().int().min(60).max(43200).default(1440),
    daily_at: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .default(null),
    enabled: z.boolean().default(false),
    config: z
      .object({
        watch_id: uuid.optional(),
        brand_profile_id: uuid.optional(),
        provider_connection_id: uuid.optional(),
        goal: z.string().min(1).max(2000).optional(),
        pipeline_id: uuid.optional(),
        stage_id: uuid.optional(),
        keyword: z.string().min(1).max(100).optional(),
        stale_days: z.number().int().min(1).max(365).default(7),
        max_items: z.number().int().min(1).max(10).default(5),
      })
      .strict(),
  })
  .strict()
  .superRefine((v, c) => {
    for (const k of v.template === 'source_sync'
      ? ['watch_id']
      : v.template === 'daily_content'
        ? ['brand_profile_id', 'provider_connection_id', 'goal']
        : v.template === 'source_to_case'
          ? ['pipeline_id', 'stage_id', 'keyword']
          : [])
      if (!v.config[k as keyof typeof v.config])
        c.addIssue({ code: 'custom', path: ['config', k], message: 'Required' });
  });
export const marketingCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('media.detach'), id: uuid }).strict(),
  z
    .object({
      action: z.literal('trend.evaluate'),
      source_ids: z.array(uuid).min(1).max(20),
      topic: z.string().min(1).max(200),
    })
    .strict(),
  z.object({ action: z.literal('plan.create'), input: marketingPlanInput }).strict(),
  z
    .object({
      action: z.enum(['plan.research', 'plan.write', 'plan.check', 'plan.cancel', 'plan.handoff']),
      id: uuid,
      version: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      action: z.literal('plan.approve_topic'),
      id: uuid,
      version: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      action: z.literal('plan.edit'),
      id: uuid,
      version: z.number().int().positive(),
      body: z.string().min(1).max(20000),
    })
    .strict(),
  z
    .object({
      action: z.literal('plan.media'),
      id: uuid,
      version: z.number().int().positive(),
      kind: z.enum(['image', 'video']),
      reference_id: uuid,
      prompt: z.string().min(1).max(4000),
      image_model: model.optional(),
      channel_id: uuid.optional(),
    })
    .strict(),
  z.object({ action: z.literal('media.review'), id: uuid, approved: z.boolean() }).strict(),
  z
    .object({
      action: z.literal('plan.approve_publish'),
      id: uuid,
      version: z.number().int().positive(),
      channel_id: uuid,
    })
    .strict(),
  z
    .object({
      action: z.literal('plan.schedule'),
      id: uuid,
      version: z.number().int().positive(),
      channel_id: uuid,
      run_at: z.iso.datetime(),
    })
    .strict(),
  z.object({ action: z.literal('plan.metrics'), id: uuid, channel_id: uuid }).strict(),
  z
    .object({
      action: z.literal('plan.record_handoff'),
      id: uuid,
      version: z.number().int().positive(),
      source_url: z.url().refine((s) => /^https:\/\/(www\.)?facebook\.com\//.test(s)),
    })
    .strict(),
  z.object({ action: z.literal('watch.create'), input: sourceWatchInput }).strict(),
  z.object({ action: z.literal('watch.sync'), id: uuid }).strict(),
  z
    .object({
      action: z.literal('sheets.export'),
      channel_id: uuid,
      source_ids: z.array(uuid).min(1).max(100),
    })
    .strict(),
  z.object({ action: z.literal('schedule.create'), input: marketingScheduleInput }).strict(),
  z
    .object({ action: z.enum(['schedule.pause', 'schedule.resume', 'schedule.run']), id: uuid })
    .strict(),
  z
    .object({
      action: z.literal('job.reconcile'),
      id: uuid,
      resolution: z.enum(['confirmed_failed', 'confirmed_succeeded']),
      actual_units: z.number().int().min(0).max(1000000000),
      remote_id: z.string().max(200).optional(),
      note: z.string().min(10).max(1000),
    })
    .strict(),
]);
export type ChannelConfig = z.infer<typeof channelInput>['config'];
export type MarketingCommand = z.infer<typeof marketingCommand>;
export const editorialTopic = z
  .object({
    title: z.string().min(1).max(300),
    angle: z.string().min(1).max(2000),
    audience: z.string().max(1000),
    evidence: z
      .array(z.object({ source_id: uuid, quote: z.string().min(1).max(500) }).strict())
      .min(1)
      .max(10),
    missing_facts: z.array(z.string().max(500)).max(20),
  })
  .strict();
export const editorialCheck = z
  .object({
    claims: z
      .array(
        z
          .object({
            claim: z.string().max(500),
            status: z.enum(['supported', 'unsupported', 'needs_review']),
            evidence: z.string().max(1000),
          })
          .strict(),
      )
      .max(30),
    risks: z.array(z.string().max(1000)).max(20),
    recommendation: z.enum(['review', 'revise']),
  })
  .strict();
