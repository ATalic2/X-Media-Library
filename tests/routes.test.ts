import { describe, expect, it } from 'vitest';
import { isAllowedXRoute } from '../src/popup/routes';

describe('X page scope', () => {
  it('allows only the two History pages', () => {
    expect(isAllowedXRoute('https://x.com/i/history')).toBe(true);
    expect(isAllowedXRoute('https://x.com/i/history/likes?lang=en')).toBe(true);
    for (const url of ['https://x.com/home', 'https://x.com/user/likes', 'https://x.com/i/history/other', 'https://twitter.com/i/history', 'http://x.com/i/history']) expect(isAllowedXRoute(url)).toBe(false);
  });
});
