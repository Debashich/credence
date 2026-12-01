// reset: resets the demo database. run: makes a genuine and a forged printout.
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { buildEnvelope, ROLES, type Commitment, type Fields } from '@credence/shared';
import { db } from '../apps/api/src/db.js';
import { advance, createDocument } from '../apps/api/src/documents/service.js';
import { renderPdf } from '../apps/api/src/pdf/render.js';

if (process.env.DEMO_MODE !== '1') {
  throw new Error('Set DEMO_MODE=1. Never use on real data.');
}

const command = process.argv[2];
if (command !== 'reset' && command !== 'run') {
  throw new Error('Use "reset" or "run".');
}

try {
  if (command === 'reset') {
    execFileSync('npx', ['prisma', 'migrate', 'reset', '--force', '--skip-seed'], {
      stdio: 'inherit',
    });
    rmSync('anchor.log', { force: true });
    execFileSync('npm', ['run', 'seed'], { stdio: 'inherit' });
    execFileSync('npm', ['run', 'registry:export'], { stdio: 'inherit' });
  } else {
    const users = await db.user.findMany();
    const actor = (role: string) => {
      const user = users.find(candidate => candidate.role === role);
      if (!user) throw new Error(`Missing seeded user for role ${role}`);
      return { id: user.id, role: user.role };
    };
    const fields: Fields = {
      kind: 'income',
      certificateNo: `DEMO-${Date.now()}`,
      holderName: 'Rina Das',
      guardianName: 'Amal Das',
      address: 'Ward 5, Jalpaiguri',
      particular: '7000',
      issueDate: '2026-11-28',
    };
    const { id } = await createDocument(fields, actor('drafter'));
    const actions = ['submit', 'review', 'approve', 'issue'] as const;
    for (const [index, action] of actions.entries()) {
      await advance(id, action, actor(ROLES[index]));
    }

    const document = await db.document.findUniqueOrThrow({
      where: { id },
      include: { signatures: true },
    });
    const signatures = ROLES.map(
      role => document.signatures.find(signature => signature.role === role)!,
    );
    const salts = (document.commitments as unknown as Commitment[]).map(item => item.salt);
    const qr = buildEnvelope(id, fields, salts, document.merkleRoot, signatures);
    if (!document.pdf) throw new Error('Issued document has no PDF');

    writeFileSync('genuine.pdf', document.pdf);
    writeFileSync(
      'forged.pdf',
      await renderPdf({ ...fields, holderName: 'Rita Das' }, qr),
    );
    console.log(`Created ${id}: genuine.pdf and forged.pdf`);
  }
} finally {
  await db.$disconnect();
}