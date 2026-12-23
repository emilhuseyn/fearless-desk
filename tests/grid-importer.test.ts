import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('GRID importer', () => {
  it('passes its handmade self-tests without accessing GRID data', () => {
    const output = execFileSync(process.execPath, ['node_modules/vite-node/vite-node.mjs', 'scripts/grid-tendencies.ts', '--self-test'], { encoding: 'utf8' });
    expect(output).toContain('GRID importer self-test passed.');
  });
});