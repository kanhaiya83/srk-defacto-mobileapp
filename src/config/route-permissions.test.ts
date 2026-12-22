import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { permissionsForRoute } from './route-permissions';

const APP = join(__dirname, '../app');
const screens = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return screens(path);
    return name.endsWith('.tsx') && !name.startsWith('_') ? [relative(APP, path).replace(/\.tsx$/, '')] : [];
  });

describe('permissionsForRoute', () => {
  const guarded = screens(APP).filter((route) => /^(masters|operations|admin)\//.test(route));

  it.each(guarded)('has a rule for %s', (route) => {
    expect(permissionsForRoute(route, { module: 'vendor', id: 'x' })).not.toHaveLength(0);
  });

  it('asks for create on a new record and update on an old one', () => {
    expect(permissionsForRoute('operations/grn/form')).toEqual(['grn:create']);
    expect(permissionsForRoute('operations/grn/form', { id: '1' })).toEqual(['grn:update']);
    expect(permissionsForRoute('masters/[module]/[id]', { module: 'vendor', id: 'new' })).toEqual(['vendor:create']);
  });

  it('keeps an unlisted screen shut, and leaves the tabs open', () => {
    expect(permissionsForRoute('operations/something-new')).toEqual([]);
    expect(permissionsForRoute('(tabs)')).toBeNull();
  });
});
