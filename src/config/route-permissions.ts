import type { Permission } from '@/types/auth';

/**
 * What each screen needs before it may open — the mobile mirror of the guarded
 * routes in the web client's `App.tsx`.
 *
 * Hiding a menu entry is not enough: a screen can also be reached from a link,
 * a home tile or another record. Without this, someone lands on a screen whose
 * every request is refused. The server still enforces the real rule.
 */

type Params = Record<string, unknown> | undefined;
type Rule = Permission[] | ((params: Params) => Permission[]);

/** Forms take the record as `?id=`; without one they create. */
const form =
  (module: string): Rule =>
  (params) => [`${module}:${params?.id ? 'update' : 'create'}`];

const read = (module: string): Rule => [`${module}:read`];

/** Any one of the listed permissions opens the screen. */
const TRANSFER_CHALLAN: Rule = ['transfer-challan-report:read', 'stock-transfer:read'];

const RULES: Record<string, Rule> = {
  'masters/[module]/index': (params) => [`${params?.module}:read`],
  'masters/[module]/[id]': (params) => [`${params?.module}:${params?.id === 'new' ? 'create' : 'read'}`],

  'admin/users': read('user'),
  'admin/roles': read('role'),
  'admin/audit-logs': read('audit-log'),

  'operations/wbi-initial': read('wbi'),
  'operations/wbi-final': read('wbi'),
  'operations/wbi/form': form('wbi'),
  'operations/wbi/[id]': read('wbi'),
  'operations/grn/index': read('grn'),
  'operations/grn/form': form('grn'),
  'operations/grn/[id]': read('grn'),
  'operations/inward-entry/index': read('inward-entry'),
  'operations/inward-entry/billing/[grnId]': read('billing'),
  'operations/inward-entry/billing/bill': form('billing'),
  'operations/challan-report/index': read('challan-report'),
  'operations/challan-report/[id]': read('challan-report'),

  'operations/prelot/index': read('prelot'),
  'operations/prelot/form': form('prelot'),
  'operations/prelot/[id]': read('prelot'),
  'operations/lot/index': read('lot'),
  // An existing lot opens for anyone who may see lots; without `lot:update` it is read-only.
  'operations/lot/form': (params) => [params?.id ? 'lot:read' : 'lot:create'],
  'operations/lot-output/index': read('lot'),
  'operations/lot-output/[id]': read('lot'),
  'operations/inventory': read('inventory'),
  'operations/bag-stock': read('bag-stock'),
  'operations/stock-transfer/index': read('stock-transfer'),
  'operations/stock-transfer/form': form('stock-transfer'),
  'operations/transfer-challan-report/index': TRANSFER_CHALLAN,
  'operations/transfer-challan-report/[id]': TRANSFER_CHALLAN,
  'operations/initial-stock/index': read('initial-stock'),
  'operations/initial-stock/[id]': read('initial-stock'),
  'operations/initial-stock/form': form('initial-stock'),

  'operations/saleorder/index': read('saleorder'),
  'operations/saleorder/form': form('saleorder'),
  'operations/saleorder/[id]': read('saleorder'),
  'operations/preoutward/index': read('preoutward'),
  'operations/preoutward/form': form('preoutward'),
  'operations/preoutward/[id]': read('preoutward'),
  'operations/wbo-empty': read('wbo'),
  'operations/wbo-loaded': read('wbo'),
  'operations/wbo/form': form('wbo'),
  'operations/wbo/[id]': read('wbo'),
  'operations/outward/index': read('outward'),
  'operations/outward/form': form('outward'),
  'operations/outward/[id]': read('outward'),
  'operations/outward/bill': form('outward-bill'),
  'operations/outward-challan-report/index': read('outward-challan-report'),
  'operations/outward-challan-report/[id]': read('outward-challan-report'),
};

/** Sections where a screen without a rule is a mistake, and so stays shut. */
const GUARDED = /^(masters|operations|admin)\//;

/** Permissions of which one is needed, or null when the screen is open to everyone signed in. */
export function permissionsForRoute(routeName: string, params?: Params): Permission[] | null {
  const rule = RULES[routeName];
  if (rule) return typeof rule === 'function' ? rule(params) : rule;
  return GUARDED.test(routeName) ? [] : null;
}
