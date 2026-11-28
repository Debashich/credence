import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCleanArgs } from '../../../../scripts/clean-dev-db.js';

describe('clean-dev-db argument parsing', () => {
  it('defaults to dry run when no arguments or env vars are provided', () => {
    const res = parseCleanArgs([], {});
    assert.deepEqual(res, { confirm: false, dryRun: true });
  });

  it('detects --confirm via CLI argv', () => {
    const res = parseCleanArgs(['--confirm'], {});
    assert.deepEqual(res, { confirm: true, dryRun: false });
  });

  it('detects --confirm when npm/powershell passes it alongside other tokens', () => {
    const res = parseCleanArgs(['--', '--confirm'], {});
    assert.deepEqual(res, { confirm: true, dryRun: false });
  });

  it('detects --confirm via npm_config_confirm env var (PowerShell npm forwarding)', () => {
    const res = parseCleanArgs([], { npm_config_confirm: 'true' });
    assert.deepEqual(res, { confirm: true, dryRun: false });
  });

  it('preserves dryRun when --dry-run is passed alongside --confirm', () => {
    const res = parseCleanArgs(['--confirm', '--dry-run'], {});
    assert.deepEqual(res, { confirm: true, dryRun: true });
  });

  it('preserves dryRun when npm_config_dry_run is set alongside npm_config_confirm', () => {
    const res = parseCleanArgs([], { npm_config_confirm: 'true', npm_config_dry_run: 'true' });
    assert.deepEqual(res, { confirm: true, dryRun: true });
  });

  it('ignores arbitrary flags and defaults to dry run', () => {
    const res = parseCleanArgs(['--force', '--yes', '--other'], { npm_config_foo: 'true' });
    assert.deepEqual(res, { confirm: false, dryRun: true });
  });
});
