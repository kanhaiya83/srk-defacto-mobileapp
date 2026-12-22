import { describe, expect, it } from 'vitest';

import { groupModules, toggleAction, toggleAll } from './permission-matrix';
import type { PermissionModule } from '@/types/auth';

const lot: PermissionModule = {
  key: 'lot',
  label: 'Lot',
  category: 'operation',
  actions: ['read', 'create', 'update'],
};
const report: PermissionModule = { key: 'challan', label: 'Challan', category: 'report', actions: ['read'] };
const camera: PermissionModule = {
  key: 'memo-camera-only',
  label: 'Camera only',
  category: 'restriction',
  actions: ['read'],
};

describe('toggleAction', () => {
  it('adds read with any write', () => {
    expect(toggleAction([], 'lot', 'update').sort()).toEqual(['lot:read', 'lot:update']);
  });
  it('clears the module when read goes', () => {
    expect(toggleAction(['lot:read', 'lot:update', 'grn:read'], 'lot', 'read')).toEqual(['grn:read']);
  });
  it('keeps read when a write goes', () => {
    expect(toggleAction(['lot:read', 'lot:update'], 'lot', 'update')).toEqual(['lot:read']);
  });
});

describe('toggleAll', () => {
  it('completes a partial grant, then clears a full one', () => {
    const full = toggleAll(['lot:read'], [lot]);
    expect(full.sort()).toEqual(['lot:create', 'lot:read', 'lot:update']);
    expect(toggleAll(full, [lot])).toEqual([]);
  });
});

describe('groupModules', () => {
  it('keeps restrictions out of the grantable groups', () => {
    const { categories, restrictions } = groupModules([lot, report, camera]);
    expect(categories.map((c) => c.category)).toEqual(['operation', 'report']);
    expect(restrictions).toEqual([camera]);
  });
});
