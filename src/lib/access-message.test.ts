import { describe, expect, it } from 'vitest';

import { accessMessage } from './access-message';

describe('accessMessage', () => {
  it('names the access that is missing', () => {
    expect(accessMessage(['wbi:read'])).toBe(
      'Your role also needs access to Weigh Bridge Inward (view). Ask your administrator.'
    );
    expect(accessMessage(['saleorder:create', 'outward-bill:update'])).toMatch(
      /Sale Orders \(create\) or Outward Bills \(edit\)/
    );
  });

  it('leaves anything it cannot name to the server', () => {
    expect(accessMessage(undefined)).toBeNull();
    expect(accessMessage([])).toBeNull();
    expect(accessMessage(['super-admin'])).toBeNull();
    expect(accessMessage(['nothing:read'])).toBeNull();
  });
});
