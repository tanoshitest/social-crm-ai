import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { MarketingRepository } from '@crm/domain/marketing-repository';
import type { MarketingEnv } from './marketing';
type Params = { workspace_id: string; actor_id: string; plan_id: string };
export class MarketingWorkflow extends WorkflowEntrypoint<MarketingEnv, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const p = event.payload,
      repo = new MarketingRepository(this.env);
    async function read() {
      const { data, error } = await repo.db
        .from('marketing_plans')
        .select('id,version,status')
        .eq('workspace_id', p.workspace_id)
        .eq('actor_id', p.actor_id)
        .eq('id', p.plan_id)
        .single();
      if (error) throw new Error('plan_unavailable');
      return data;
    }
    const initial = await step.do('load-workspace-plan', read);
    if (initial.status === 'draft')
      await step.do('queue-research', () =>
        repo.command<{ job_id: string; status: string }>(
          p.workspace_id,
          p.actor_id,
          'plan.research',
          { id: p.plan_id, version: initial.version },
          'workflow:' + p.plan_id + ':research',
        ),
      );
    // Database state is authoritative. Events only wake the workflow; forged/early events do not authorize writing.
    for (let n = 0; n < 168; n++) {
      const plan = await step.do('topic-state-' + n, read);
      if (plan.status === 'cancelled') return { cancelled: true };
      if (['writing', 'review', 'approved', 'scheduled', 'published'].includes(plan.status))
        return { plan_id: p.plan_id, status: plan.status };
      if (plan.status === 'topic_approved') {
        await step.do('queue-approved-writing', () =>
          repo.command<{ job_id: string; status: string }>(
            p.workspace_id,
            p.actor_id,
            'plan.write',
            { id: p.plan_id, version: plan.version },
            'workflow:' + p.plan_id + ':write:' + plan.version,
          ),
        );
        return {
          plan_id: p.plan_id,
          status: 'writing',
          next: 'media, checks and final human approval in CRM',
        };
      }
      // A lost event cannot strand a plan: periodically re-read committed approval state.
      try {
        await step.waitForEvent('wait-topic-approval-' + n, {
          type: 'topic-approved',
          timeout: '1 hour',
        });
      } catch {
        /* timeout resumes observation; never approves */
      }
    }
    return {
      plan_id: p.plan_id,
      status: 'approval_expired',
      next: 'Review the plan manually; no automatic write or publish',
    };
  }
}
