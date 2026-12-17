import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('migu-bridge DOM metadata observer', () => {
  it('does not watch inline style mutations on the whole page', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/preload/migu-bridge.ts'),
      'utf8',
    );
    const start = source.indexOf('function observeDomMetadata');
    const end = source.indexOf('function ensureClientLinkHideStyle');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const observeBlock = source.slice(start, end);
    expect(observeBlock).toContain(
      "attributeFilter: ['src', 'title', 'aria-label', 'class']",
    );
    expect(observeBlock).not.toContain("'style'");
  });
});
