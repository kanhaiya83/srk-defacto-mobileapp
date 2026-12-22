import type { Action, ModuleCategory, PermissionModule } from '@/types/auth';

/**
 * Rules of the role editor, mirroring the web client's `PermissionMatrix`:
 * write access implies read, and taking read away takes everything. A role that
 * can edit a record but not see it is never intended.
 */

export const CATEGORY_ORDER: ModuleCategory[] = ['master', 'operation', 'report', 'admin'];
export const ALL_ACTIONS: Action[] = ['read', 'create', 'update', 'delete'];

export const CATEGORY_LABELS: Record<ModuleCategory, string> = {
  master: 'Masters',
  operation: 'Operations',
  report: 'Reports',
  admin: 'Administration',
  restriction: 'Restrictions',
};

export const permissionsOf = (modules: PermissionModule[]): string[] =>
  modules.flatMap((module) => module.actions.map((action) => `${module.key}:${action}`));

export function toggleAction(selected: readonly string[], moduleKey: string, action: Action): string[] {
  const next = new Set(selected);
  const permission = `${moduleKey}:${action}`;
  if (next.has(permission)) {
    next.delete(permission);
    if (action === 'read') for (const a of ALL_ACTIONS) next.delete(`${moduleKey}:${a}`);
  } else {
    next.add(permission);
    if (action !== 'read') next.add(`${moduleKey}:read`);
  }
  return [...next];
}

/** Grants all of `modules`, or clears them when they are all granted already. */
export function toggleAll(selected: readonly string[], modules: PermissionModule[]): string[] {
  const all = permissionsOf(modules);
  const next = new Set(selected);
  const hasAll = all.every((permission) => next.has(permission));
  for (const permission of all) {
    if (hasAll) next.delete(permission);
    else next.add(permission);
  }
  return [...next];
}

/** Restrictions limit a user instead of granting access, so no "select all" touches them. */
export function groupModules(catalogue: PermissionModule[]) {
  return {
    categories: CATEGORY_ORDER.map((category) => ({
      category,
      modules: catalogue.filter((module) => module.category === category),
    })).filter((group) => group.modules.length > 0),
    restrictions: catalogue.filter((module) => module.category === 'restriction'),
  };
}

export const restrictionPermission = (module: PermissionModule) => `${module.key}:${module.actions[0] ?? 'read'}`;
