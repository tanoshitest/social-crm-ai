import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { AppError, requireScope, digest } from '@crm/domain';
import { caseInput, signalBatch, draftInput, jobInput, uuid, type Scope } from '@crm/contracts';
import type { TrustedMachineRepository } from '@crm/domain/trusted-machine-repository';

export function mcpHandler(repo: TrustedMachineRepository, dispatch: () => void) {
  const ctx = repo.context;
  return createMcpHandler(
    () => {
      const server = new McpServer({ name: 'social-crm-ai', version: '0.2.0' });
      function tool<T extends Record<string, z.ZodType>>(
        name: string,
        scope: Scope,
        schema: T,
        run: (input: z.infer<z.ZodObject<T>>) => Promise<unknown>,
        readOnly = false,
      ) {
        if (!ctx.effectiveScopes.includes(scope)) return;
        server.registerTool(
          name,
          {
            inputSchema: z.object(schema),
            annotations: {
              readOnlyHint: readOnly,
              destructiveHint: !readOnly,
              idempotentHint: true,
              openWorldHint: false,
            },
          },
          async (input) => {
            try {
              requireScope(ctx, scope);
              const result = await run(z.object(schema).parse(input));
              return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
            } catch (error) {
              const code =
                error instanceof AppError
                  ? error.code
                  : error instanceof z.ZodError
                    ? 'validation_error'
                    : 'execution_failed';
              return {
                isError: true,
                content: [{ type: 'text' as const, text: JSON.stringify({ error: { code } }) }],
              };
            }
          },
        );
      }
      const idempotency = z.string().min(8).max(200);
      tool(
        'search_cases',
        'cases:read',
        { query: z.string().max(200).default('') },
        async ({ query }) => {
          const result = await repo.listCases(query);
          if (result.error) throw new AppError(500, 'database_error', 'Không thể đọc CRM.');
          return {
            data: result.data ?? [],
            limit: 50,
            search_scope: 'workspace cases matching title, ordered by id',
          };
        },
        true,
      );
      tool(
        'create_case',
        'cases:write',
        { input: caseInput, idempotency_key: idempotency },
        ({ input, idempotency_key }) => repo.mutate('case.create', input, idempotency_key),
      );
      tool(
        'import_signals',
        'signals:write',
        { input: signalBatch, idempotency_key: idempotency },
        async ({ input, idempotency_key }) => {
          const result = await repo.mutate('signals.import', input, idempotency_key);
          dispatch();
          return result;
        },
      );
      tool(
        'create_content_draft',
        'content:draft',
        { input: draftInput, idempotency_key: idempotency },
        async ({ input, idempotency_key }) =>
          repo.mutate(
            'draft.create',
            { ...input, checksum: await digest(input.body) },
            idempotency_key,
          ),
      );
      tool(
        'start_job',
        'jobs:create',
        { input: jobInput, idempotency_key: idempotency },
        async ({ input, idempotency_key }) => {
          if (input.type !== 'crm.create_activity')
            throw new AppError(422, 'capability_unavailable', 'Use source analysis policy for AI.');
          const result = await repo.mutate('job.create', input, idempotency_key);
          dispatch();
          return result;
        },
      );
      tool('get_job', 'jobs:read', { id: uuid }, ({ id }) => repo.getJob(id), true);
      return server;
    },
    { legacy: 'stateless', responseMode: 'json', maxSubscriptions: 0, maxRequestBodySize: 262144 },
  );
}
