import { ALL_NAV_ITEMS } from '@/config/navigation';

/** Modules the menu has no single entry for, named as the role editor names them. */
const LABELS: Record<string, string> = {
  billing: 'Billing',
  lot: 'Lot',
  'outward-bill': 'Outward Bills',
  wbi: 'Weigh Bridge Inward',
  wbo: 'Weigh Bridge Outward',
};

const ACTIONS: Record<string, string> = { read: 'view', create: 'create', update: 'edit', delete: 'delete' };

/**
 * What to ask an administrator for when the server refuses a request: some
 * screens are about another module's records, so having the screen is not enough.
 */
export function accessMessage(required: unknown): string | null {
  if (!Array.isArray(required) || required.length === 0) return null;
  const needs = required.map((permission) => {
    const [module, action] = String(permission).split(':');
    const label = LABELS[module] ?? ALL_NAV_ITEMS.find((item) => item.module === module)?.label;
    return label && ACTIONS[action] ? `${label} (${ACTIONS[action]})` : null;
  });
  if (needs.includes(null)) return null;
  return `Your role also needs access to ${needs.join(' or ')}. Ask your administrator.`;
}
