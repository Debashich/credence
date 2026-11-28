import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  check,
  STEPS,
  REJECT_FROM,
  WorkflowError,
  type Action,
} from '../documents/workflow.js';

test('workflow: Section 10.2 test passes (refuses skips, wrong roles and repeat signers)', () => {
  assert.throws(() => check('approve', 'IN_REVIEW', { id: 'a', role: 'approver' }, []), WorkflowError);
  assert.throws(() => check('review', 'IN_REVIEW', { id: 'a', role: 'drafter' }, []), WorkflowError);
  assert.throws(() => check('review', 'IN_REVIEW', { id: 'a', role: 'reviewer' }, ['a']), WorkflowError);
  assert.equal(check('review', 'IN_REVIEW', { id: 'b', role: 'reviewer' }, ['a']).to, 'IN_APPROVAL');
});

test('workflow: STEPS definition matches Phase 1 lifecycle progression', () => {
  assert.deepEqual(STEPS.submit, { from: 'DRAFT', to: 'IN_REVIEW', role: 'drafter' });
  assert.deepEqual(STEPS.review, { from: 'IN_REVIEW', to: 'IN_APPROVAL', role: 'reviewer' });
  assert.deepEqual(STEPS.approve, { from: 'IN_APPROVAL', to: 'READY_TO_ISSUE', role: 'approver' });
  assert.deepEqual(STEPS.issue, { from: 'READY_TO_ISSUE', to: 'ISSUED', role: 'issuer' });
});

test('workflow: valid lifecycle progression passes check for each stage', () => {
  // Step 1: submit (DRAFT -> IN_REVIEW by drafter)
  const step1 = check('submit', 'DRAFT', { id: 'user-drafter', role: 'drafter' }, []);
  assert.equal(step1.to, 'IN_REVIEW');

  // Step 2: review (IN_REVIEW -> IN_APPROVAL by reviewer)
  const step2 = check('review', 'IN_REVIEW', { id: 'user-reviewer', role: 'reviewer' }, ['user-drafter']);
  assert.equal(step2.to, 'IN_APPROVAL');

  // Step 3: approve (IN_APPROVAL -> READY_TO_ISSUE by approver)
  const step3 = check('approve', 'IN_APPROVAL', { id: 'user-approver', role: 'approver' }, ['user-drafter', 'user-reviewer']);
  assert.equal(step3.to, 'READY_TO_ISSUE');

  // Step 4: issue (READY_TO_ISSUE -> ISSUED by issuer)
  const step4 = check('issue', 'READY_TO_ISSUE', { id: 'user-issuer', role: 'issuer' }, ['user-drafter', 'user-reviewer', 'user-approver']);
  assert.equal(step4.to, 'ISSUED');
});

test('workflow: skips and backward transitions are rejected', () => {
  const drafter = { id: 'u1', role: 'drafter' };
  const reviewer = { id: 'u2', role: 'reviewer' };
  const approver = { id: 'u3', role: 'approver' };
  const issuer = { id: 'u4', role: 'issuer' };

  // Cannot review from DRAFT (skip submit)
  assert.throws(
    () => check('review', 'DRAFT', reviewer, []),
    (err: unknown) => err instanceof WorkflowError && err.message === 'Cannot review from DRAFT',
  );

  // Cannot approve from DRAFT
  assert.throws(
    () => check('approve', 'DRAFT', approver, []),
    (err: unknown) => err instanceof WorkflowError && err.message === 'Cannot approve from DRAFT',
  );

  // Cannot issue from DRAFT
  assert.throws(
    () => check('issue', 'DRAFT', issuer, []),
    (err: unknown) => err instanceof WorkflowError && err.message === 'Cannot issue from DRAFT',
  );

  // Cannot submit from IN_REVIEW (already submitted)
  assert.throws(
    () => check('submit', 'IN_REVIEW', drafter, []),
    (err: unknown) => err instanceof WorkflowError && err.message === 'Cannot submit from IN_REVIEW',
  );

  // Cannot submit from ISSUED
  assert.throws(
    () => check('submit', 'ISSUED', drafter, []),
    (err: unknown) => err instanceof WorkflowError && err.message === 'Cannot submit from ISSUED',
  );

  // Cannot issue from IN_REVIEW (skipping approval)
  assert.throws(
    () => check('issue', 'IN_REVIEW', issuer, []),
    (err: unknown) => err instanceof WorkflowError && err.message === 'Cannot issue from IN_REVIEW',
  );
});

test('workflow: role mismatches are strictly rejected with Wrong role', () => {
  const actions: Action[] = ['submit', 'review', 'approve', 'issue'];
  const expectedRoles = ['drafter', 'reviewer', 'approver', 'issuer'];

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const validRole = expectedRoles[i];
    const validFrom = STEPS[action].from;

    const wrongRoles = expectedRoles.filter(r => r !== validRole);
    for (const wrongRole of wrongRoles) {
      assert.throws(
        () => check(action, validFrom, { id: 'user-x', role: wrongRole }, []),
        (err: unknown) => err instanceof WorkflowError && err.message === 'Wrong role',
      );
    }
  }
});

test('workflow: repeat signers on the same document are rejected', () => {
  // Same user trying to review when they already signed as drafter
  assert.throws(
    () => check('review', 'IN_REVIEW', { id: 'user-shared', role: 'reviewer' }, ['user-shared']),
    (err: unknown) =>
      err instanceof WorkflowError &&
      err.message === 'This user has already signed this document',
  );

  // Same user trying to approve when they already signed earlier
  assert.throws(
    () => check('approve', 'IN_APPROVAL', { id: 'user-shared', role: 'approver' }, ['u1', 'user-shared']),
    (err: unknown) =>
      err instanceof WorkflowError &&
      err.message === 'This user has already signed this document',
  );

  // Same user trying to issue when they already signed
  assert.throws(
    () => check('issue', 'READY_TO_ISSUE', { id: 'user-shared', role: 'issuer' }, ['u1', 'u2', 'user-shared']),
    (err: unknown) =>
      err instanceof WorkflowError &&
      err.message === 'This user has already signed this document',
  );
});

test('workflow: REJECT_FROM defines permitted rejection states per role', () => {
  assert.equal(REJECT_FROM.reviewer, 'IN_REVIEW');
  assert.equal(REJECT_FROM.approver, 'IN_APPROVAL');
  assert.equal(REJECT_FROM.issuer, 'READY_TO_ISSUE');
  assert.equal(REJECT_FROM.drafter, undefined);
});
