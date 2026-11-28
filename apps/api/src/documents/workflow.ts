import type { Role } from '@credence/shared';

export const STEPS = {
  submit: { from: 'DRAFT', to: 'IN_REVIEW', role: 'drafter' },
  review: { from: 'IN_REVIEW', to: 'IN_APPROVAL', role: 'reviewer' },
  approve: { from: 'IN_APPROVAL', to: 'READY_TO_ISSUE', role: 'approver' },
  issue: { from: 'READY_TO_ISSUE', to: 'ISSUED', role: 'issuer' },
} as const;
export type Action = keyof typeof STEPS;

export const REJECT_FROM: Partial<Record<Role, 'IN_REVIEW' | 'IN_APPROVAL' | 'READY_TO_ISSUE'>> = {
  reviewer: 'IN_REVIEW',
  approver: 'IN_APPROVAL',
  issuer: 'READY_TO_ISSUE',
};

export class WorkflowError extends Error {}

export function check(
  action: Action,
  status: string,
  actor: { id: string; role: string },
  priorSignerIds: string[],
) {
  const s = STEPS[action];
  if (status !== s.from) throw new WorkflowError(`Cannot ${action} from ${status}`);
  if (actor.role !== s.role) throw new WorkflowError('Wrong role');
  if (priorSignerIds.includes(actor.id)) {
    throw new WorkflowError('This user has already signed this document');
  }
  return s;
}
