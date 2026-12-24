import { describe, expect, it } from 'vitest';
import { scanErrorMessage } from '../src/popup/scanError';

describe('scan errors', () => {
  it('explains an invalidated extension connection', () => {
    expect(scanErrorMessage(new Error('Extension context invalidated.'))).toBe('X Media Library was reloaded. Reload this X tab, then scan again.');
  });

  it('keeps other errors readable', () => {
    expect(scanErrorMessage(new Error('Network unavailable'))).toBe('Scan failed: Network unavailable');
  });
});
