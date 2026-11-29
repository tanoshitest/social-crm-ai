import { sourceAnalysis } from '@crm/contracts';
import { assertEvidence, assertFacts } from '@crm/domain';
import { unseal } from '@crm/domain/vault';
import { OpenAiAdapter, ProviderError } from '@crm/ai';
import type { JobsRepository } from '@crm/domain/jobs-repository';
type Work = {
  id: string;
  workspace_id: string;
  type: string;
  lease_token: string;
  connection_id: string;
  owner_user_id: string;
  model: string;
  skip?: boolean;
  retry_after?: number;
  envelope: Parameters<typeof unseal>[0];
  input: {
    sources: { id: string; text: string }[];
    source_ids: string[];
    goal: string;
    pack: string;
    brand: { approved_facts?: string[] };
  };
};
export async function executeJob(
  repo: Pick<JobsRepository, 'call'>,
  jobId: string,
  keys: Record<string, string>,
  adapter = new OpenAiAdapter(),
) {
  const work = await repo.call<Work>('acquire', jobId);
  if (work.skip) return 0;
  if (work.retry_after) return work.retry_after;
  try {
    if (work.type === 'crm.create_activity') {
      await repo.call('finish', jobId, { lease: work.lease_token });
      return 0;
    }
    const secret = await unseal(work.envelope, keys, {
      workspaceId: work.workspace_id,
      ownerId: work.owner_user_id,
      provider: 'openai',
      connectionId: work.connection_id,
    });
    await repo.call('provider.start', jobId, { lease: work.lease_token });
    const result = await adapter.analyzeSources({
      secret,
      model: work.model,
      sources: work.input.sources,
      goal: work.input.goal,
      pack: work.input.pack,
      brand: work.input.brand,
    });
    const analysis = sourceAnalysis.parse(result.analysis);
    assertEvidence(
      [
        ...analysis.leads.map((x) => x.source_id),
        ...analysis.topics.flatMap((x) => x.source_ids),
        ...analysis.drafts.flatMap((x) => x.source_ids),
      ],
      work.input.source_ids,
    );
    for (const draft of analysis.drafts)
      assertFacts(draft.fact_references, work.input.brand.approved_facts ?? []);
    await repo.call('finish', jobId, { lease: work.lease_token, analysis, ...result.usage });
  } catch (error) {
    // After sending a provider request, an unclassified exception is conservatively unknown.
    const provider = error instanceof ProviderError;
    await repo.call('error', jobId, {
      lease: work.lease_token,
      code: provider ? error.code : 'execution_failed',
      retryable: provider && error.retryable,
      unknown: provider && error.unknownOutcome,
    });
  }
  return 0;
}
