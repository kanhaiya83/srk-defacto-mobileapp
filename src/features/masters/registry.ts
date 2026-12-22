import type { Ionicons } from '@expo/vector-icons';

import type { MasterFlagKind } from '@/api/masters-api';
import type { RecordField } from '@/components/record-card';
import type { BadgeTone } from '@/components/ui/badge';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import type { SortValue } from '@/lib/list-sort';
import { STATES } from '@/lib/states';

/**
 * Master-data registry.
 *
 * Fifteen master screens differ only in their fields, so they are described
 * here as data and rendered by one list screen and one form screen. Adding a
 * master is a config entry, not a new screen — and every master then behaves
 * identically: same search, same validation placement, same delete guard.
 */

export type ReferenceSource = 'commodity' | 'company' | 'bag-type' | 'bag-grade' | 'vendor';

export interface MasterField {
  key: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'email'
    | 'phone'
    /** A list of mobile numbers with their country code. */
    | 'phone-list'
    | 'textarea'
    | 'date'
    | 'reference'
    | 'reference-multi'
    | 'options'
    | 'string-list'
    | 'object-list';
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /** Where a `reference*` field's options come from. */
  source?: ReferenceSource;
  /** Fixed choices for an `options` field. */
  options?: { label: string; value: string }[];
  /** `options` accepts more than one value. */
  multiple?: boolean;
  /** Sub-fields of an `object-list` row. */
  itemFields?: { key: string; label: string; type?: 'text' | 'mobile'; placeholder?: string }[];
  /** An `object-list` always shows at least one row to type into. */
  atLeastOneRow?: boolean;
  /** Shown in place of the rows when an `object-list` is empty. */
  emptyNote?: string;
  /** New rows get an id of their own — other records refer to them by it. */
  rowId?: boolean;
  /** Row label for list fields, e.g. "Contact". */
  itemLabel?: string;
  /** An entry already in another record of this collection cannot be picked. */
  exclusiveIn?: { resource: string; reason: string };
  /** Field is shown but never sent — server-derived. */
  readOnly?: boolean;
  suffix?: string;
}

/** Names behind the ids a master stores, e.g. `names('commodity', id)`. */
export type NameOf = (source: ReferenceSource, id: unknown) => string;

type Item = Record<string, unknown>;

export interface MasterConfig {
  /** Route segment and permission module key. */
  key: string;
  /** What one entry is called mid-sentence. */
  noun: string;
  title: string;
  singular: string;
  icon: keyof typeof Ionicons.glyphMap;
  description: string;
  /** React Query key + REST collection, as used by `masters-api`. */
  resource: string;
  primary: (item: Item, names: NameOf) => string;
  secondary?: (item: Item, names: NameOf) => string | undefined;
  cardFields?: (item: Item, names: NameOf) => RecordField[];
  badges?: (item: Item) => { label: string; tone?: BadgeTone }[];
  search: (item: Item, names: NameOf) => unknown[];
  /** Orders offered besides newest and oldest. */
  sorts?: (names: NameOf) => { key: string; label: string; value: (item: Item) => SortValue; kind?: 'number' }[];
  /** Chips that narrow the list to one parent entry. */
  filterBy?: { field: string; source: ReferenceSource };
  /** References whose names the list needs. */
  references?: ReferenceSource[];
  fields: MasterField[];
  /** Checks beyond "required"; names the field at fault. */
  validate?: (values: Item) => { key: string; message: string } | null;
  /** Fills other fields as one is typed. `edited` holds the fields the user has typed in. */
  derive?: (key: string, values: Item, edited: ReadonlySet<string>) => Item | undefined;
  /** Entries can be the default or pinned. Null for masters no dropdown lists. */
  flags: MasterFlagKind | null;
  /** Another permission saving needs, when the records belong to another master. */
  savesTo?: string;
  /** Records can be edited but not created or deleted (Item Rates). */
  editOnly?: boolean;
}

const str = (value: unknown) => (value === null || value === undefined ? '' : String(value));

const byText = (key: string, label: string) => ({ key, label, value: (item: Item) => str(item[key]) });
const byNumber = (key: string, label: string) => ({
  key,
  label,
  kind: 'number' as const,
  value: (item: Item) => (item[key] === undefined || item[key] === null ? null : Number(item[key])),
});

const categoryOf = (item: Item) =>
  ((item.category as string[] | undefined) ?? []).map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(', ');

const contactOf = (item: Item) => {
  const [first] = (item.contact_details as { person?: string; mobile_no?: string }[] | undefined) ?? [];
  return first ? [first.person, first.mobile_no].filter(Boolean).join(' · ') : '';
};

type Bank = { bank_name?: string; branch?: string; account_no?: string; ifsc_code?: string };
const banksOf = (item: Item) => (item.banks as Bank[] | undefined) ?? [];

const subLocationsOf = (item: Item) =>
  ((item.sub_locations as { name?: string }[] | undefined) ?? []).map((sub) => str(sub.name));

/** Earlier versions of this app stored the state's code ("RJ") instead of its name. */
export const stateName = (state: unknown) => STATES.find((entry) => entry.value === state)?.label ?? str(state);

export const MASTER_CONFIGS: Record<string, MasterConfig> = {
  // ------------------------------------------------------------------ agent
  agent: {
    key: 'agent',
    noun: 'agent',
    flags: 'agent',
    title: 'Agents',
    singular: 'Agent',
    icon: 'people-outline',
    description: 'Brokers and their bank details',
    resource: 'agents',
    primary: (item) => str(item.agent_name),
    secondary: (item) => str(item.mobile_no) || undefined,
    cardFields: (item) => [
      { label: 'Email', value: str(item.email) },
      { label: 'PAN', value: str(item.pan_no) },
      { label: 'Address', value: str(item.office_address) },
      { label: 'Bank', value: str(item.bank_name) },
    ],
    search: (item) => [
      item.agent_name,
      item.mobile_no,
      item.phone_no,
      item.email,
      item.pan_no,
      item.office_address,
      item.bank_name,
    ],
    sorts: () => [byText('agent_name', 'Name')],
    fields: [
      { key: 'agent_name', label: 'Agent name', type: 'text', required: true },
      { key: 'mobile_no', label: 'Mobile no', type: 'phone', required: true },
      { key: 'phone_no', label: 'Phone no', type: 'phone' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'office_address', label: 'Office address', type: 'textarea' },
      { key: 'aadhaar_no', label: 'Aadhaar no', type: 'text' },
      { key: 'pan_no', label: 'PAN no', type: 'text' },
      { key: 'bank_name', label: 'Bank name', type: 'text' },
      { key: 'account_no', label: 'Account no', type: 'text' },
      { key: 'branch', label: 'Branch', type: 'text' },
      { key: 'ifsc_code', label: 'IFSC code', type: 'text' },
    ],
  },

  // -------------------------------------------------------------- commodity
  commodity: {
    key: 'commodity',
    noun: 'commodity',
    flags: 'commodity',
    title: 'Commodities',
    singular: 'Commodity',
    icon: 'leaf-outline',
    description: 'What the business trades in',
    resource: 'commodities',
    primary: (item) => str(item.commodity_name),
    search: (item) => [item.commodity_name],
    sorts: () => [byText('commodity_name', 'Name')],
    fields: [{ key: 'commodity_name', label: 'Commodity name', type: 'text', required: true }],
  },

  // ------------------------------------------------------------------ grade
  grade: {
    key: 'grade',
    noun: 'grade',
    flags: 'grade',
    title: 'Grades',
    singular: 'Grade',
    icon: 'bar-chart-outline',
    description: 'Quality grades, one commodity each',
    resource: 'grades',
    primary: (item) => str(item.grade_name),
    secondary: (item, names) => names('commodity', item.commodity_id),
    search: (item, names) => [item.grade_name, names('commodity', item.commodity_id)],
    sorts: () => [byText('grade_name', 'Name')],
    references: ['commodity'],
    filterBy: { field: 'commodity_id', source: 'commodity' },
    fields: [
      { key: 'grade_name', label: 'Grade name', type: 'text', required: true },
      { key: 'commodity_id', label: 'Commodity', type: 'reference', source: 'commodity', required: true },
    ],
  },

  // ------------------------------------------------------------- item rates
  'item-rates': {
    key: 'item-rates',
    noun: 'rate',
    flags: null,
    title: 'Item Rates',
    singular: 'Rate',
    icon: 'cash-outline',
    description: 'The rate carried by each grade',
    resource: 'grades',
    editOnly: true,
    primary: (item) => str(item.grade_name),
    secondary: (item, names) => names('commodity', item.commodity_id),
    cardFields: (item) => [
      { label: 'Rate', value: item.rate ? formatCurrency(Number(item.rate)) : 'Not set', emphasis: Boolean(item.rate) },
      { label: 'Updated', value: formatDate(str(item.updatedAt)) },
    ],
    search: (item, names) => [item.grade_name, names('commodity', item.commodity_id)],
    sorts: () => [byText('grade_name', 'Name'), byNumber('rate', 'Rate')],
    references: ['commodity'],
    filterBy: { field: 'commodity_id', source: 'commodity' },
    savesTo: 'grade',
    fields: [
      { key: 'grade_name', label: 'Grade', type: 'text', readOnly: true },
      { key: 'rate', label: 'Rate', type: 'number', suffix: '₹' },
    ],
  },

  // ------------------------------------------------------------ weigh bridge
  'weigh-bridge': {
    key: 'weigh-bridge',
    noun: 'weigh bridge',
    flags: 'weigh-bridge',
    title: 'Weigh Bridges',
    singular: 'Weigh Bridge',
    icon: 'speedometer-outline',
    description: 'Weighing stations goods pass over',
    resource: 'weigh-bridges',
    primary: (item) => str(item.name),
    search: (item) => [item.name],
    sorts: () => [byText('name', 'Name')],
    fields: [{ key: 'name', label: 'Weigh bridge name', type: 'text', required: true }],
  },

  // --------------------------------------------------------------- bag type
  'bag-type': {
    key: 'bag-type',
    noun: 'bag type',
    flags: 'bag-type',
    title: 'Bag Types',
    singular: 'Bag Type',
    icon: 'cube-outline',
    description: 'Packaging types goods arrive in',
    resource: 'bag-types',
    primary: (item) => str(item.bag_type_name),
    search: (item) => [item.bag_type_name],
    sorts: () => [byText('bag_type_name', 'Name')],
    fields: [{ key: 'bag_type_name', label: 'Bag type name', type: 'text', required: true }],
  },

  // -------------------------------------------------------------- bag grade
  'bag-grade': {
    key: 'bag-grade',
    noun: 'bag grade',
    flags: 'bag-grade',
    title: 'Bag Grades',
    singular: 'Bag Grade',
    icon: 'layers-outline',
    description: 'Quality tiers a bag type can have',
    resource: 'bag-grades',
    primary: (item) => str(item.title),
    search: (item) => [item.title],
    sorts: () => [byText('title', 'Title')],
    fields: [{ key: 'title', label: 'Title', type: 'text', required: true, placeholder: 'e.g. A grade' }],
  },

  // ------------------------------------------------------- bag type config
  'bag-type-config': {
    key: 'bag-type-config',
    noun: 'bag configuration',
    flags: 'bag-type-config',
    title: 'Bag Type Config',
    singular: 'Bag Config',
    icon: 'options-outline',
    description: 'Size and tare weight per bag type and grade',
    resource: 'bag-type-configurations',
    primary: (item, names) =>
      [
        names('bag-type', item.bag_type_id),
        names('bag-grade', item.bag_grade_id),
        `${formatNumber(Number(item.bag_size_kg))} kg`,
      ].join(' · '),
    cardFields: (item) => [
      { label: 'Size', value: `${formatNumber(Number(item.bag_size_kg))} kg`, emphasis: true },
      { label: 'Tare weight', value: `${formatNumber(Number(item.bag_weight), 2)} kg` },
    ],
    search: (item, names) => [
      names('bag-type', item.bag_type_id),
      names('bag-grade', item.bag_grade_id),
      item.bag_size_kg,
      item.bag_weight,
    ],
    sorts: (names) => [
      { key: 'type', label: 'Bag type', value: (item) => names('bag-type', item.bag_type_id) },
      { key: 'grade', label: 'Bag grade', value: (item) => names('bag-grade', item.bag_grade_id) },
      byNumber('bag_size_kg', 'Bag size'),
      byNumber('bag_weight', 'Bag weight'),
    ],
    references: ['bag-type', 'bag-grade'],
    fields: [
      { key: 'bag_type_id', label: 'Bag type', type: 'reference', source: 'bag-type', required: true },
      { key: 'bag_grade_id', label: 'Bag grade', type: 'reference', source: 'bag-grade', required: true },
      { key: 'bag_size_kg', label: 'Bag size', type: 'number', suffix: 'kg', required: true },
      { key: 'bag_weight', label: 'Bag weight (tare)', type: 'number', suffix: 'kg', required: true },
    ],
  },

  // ---------------------------------------------------------------- company
  company: {
    key: 'company',
    noun: 'company',
    flags: 'company',
    title: 'Companies',
    singular: 'Company',
    icon: 'business-outline',
    description: 'Legal entities that raise and receive bills',
    resource: 'companies',
    primary: (item) => str(item.company_name),
    secondary: (item) => str(item.gst_no) || undefined,
    cardFields: (item) => [
      { label: 'Slug', value: str(item.slug) },
      { label: 'Mobile', value: ((item.mobile_no as string[] | undefined) ?? []).join(', ') },
      { label: 'Email', value: str(item.email) },
      { label: 'Address', value: str(item.office_address) },
    ],
    search: (item) => [
      item.company_name,
      item.slug,
      item.gst_no,
      item.pan_no,
      item.email,
      item.office_address,
      ...((item.mobile_no as string[] | undefined) ?? []),
    ],
    sorts: () => [byText('company_name', 'Name'), byText('slug', 'Slug')],
    // The initials of the name, until the user types a slug of their own.
    derive: (key, values, edited) =>
      key === 'company_name' && !edited.has('slug')
        ? {
            slug: str(values.company_name)
              .split(/\s+/)
              .map((word) => word.charAt(0).toUpperCase())
              .join(''),
          }
        : undefined,
    fields: [
      { key: 'company_name', label: 'Company name', type: 'text', required: true },
      {
        key: 'slug',
        label: 'Slug',
        type: 'text',
        required: true,
        hint: 'Short code used on documents; filled in from the name',
      },
      { key: 'office_address', label: 'Office address', type: 'textarea', required: true },
      { key: 'factory_address', label: 'Factory address', type: 'textarea' },
      { key: 'gst_no', label: 'GST no', type: 'text' },
      { key: 'pan_no', label: 'PAN no', type: 'text' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'mobile_no', label: 'Mobile numbers', type: 'phone-list', itemLabel: 'Mobile' },
      { key: 'challan_prefix', label: 'Challan prefix', type: 'text' },
      { key: 'challan_series', label: 'Challan series', type: 'number' },
      { key: 'date_of_establishment', label: 'Date of establishment', type: 'date' },
      { key: 'bank_name', label: 'Bank name', type: 'text' },
      { key: 'bank_account_no', label: 'Bank account no', type: 'text' },
      { key: 'bank_branch', label: 'Bank branch', type: 'text' },
      { key: 'ifsc_code', label: 'IFSC code', type: 'text' },
    ],
  },

  // ---------------------------------------------------------- company group
  'company-group': {
    key: 'company-group',
    noun: 'company group',
    flags: 'company-group',
    title: 'Company Groups',
    singular: 'Company Group',
    icon: 'git-merge-outline',
    description: 'Stock is held against a group, not a single company',
    resource: 'company-groups',
    primary: (item) => str(item.group_name),
    secondary: (item, names) =>
      ((item.company_ids as string[] | undefined) ?? []).map((id) => names('company', id)).join(', ') || 'No companies',
    search: (item, names) => [
      item.group_name,
      ...((item.company_ids as string[] | undefined) ?? []).map((id) => names('company', id)),
    ],
    sorts: () => [byText('group_name', 'Name')],
    references: ['company'],
    fields: [
      { key: 'group_name', label: 'Group name', type: 'text', required: true },
      {
        key: 'company_ids',
        label: 'Companies',
        type: 'reference-multi',
        source: 'company',
        required: true,
        hint: 'A company can belong to only one group',
        exclusiveIn: { resource: 'company-groups', reason: 'Already in another group' },
      },
    ],
  },

  // ---------------------------------------------------------------- machine
  machine: {
    key: 'machine',
    noun: 'machine',
    flags: 'machine',
    title: 'Machines',
    singular: 'Machine',
    icon: 'cog-outline',
    description: 'Processing machines a lot can run on',
    resource: 'machines',
    primary: (item) => str(item.machine_name),
    secondary: (item) => str(item.remark) || undefined,
    badges: (item) => {
      const lot = item.locked_in_lot as { lot_no?: string } | undefined;
      return [
        lot ? { label: `Locked to lot #${lot.lot_no}`, tone: 'warning' } : { label: 'Available', tone: 'success' },
      ];
    },
    search: (item) => [
      item.machine_name,
      item.remark,
      item.locked_in_lot ? `Locked ${(item.locked_in_lot as { lot_no?: string }).lot_no}` : 'Available',
    ],
    sorts: () => [
      byText('machine_name', 'Name'),
      { key: 'status', label: 'Lock', value: (item) => (item.locked_in_lot ? 'Locked' : 'Available') },
    ],
    fields: [
      { key: 'machine_name', label: 'Machine name', type: 'text', required: true },
      { key: 'remark', label: 'Remark', type: 'text' },
    ],
  },

  // -------------------------------------------------------- source location
  'source-location': {
    key: 'source-location',
    noun: 'source location',
    flags: 'source-location',
    title: 'Source Locations',
    singular: 'Source Location',
    icon: 'location-outline',
    description: 'Where inbound goods come from',
    resource: 'source-locations',
    primary: (item) => str(item.source_location_name),
    search: (item) => [item.source_location_name],
    sorts: () => [byText('source_location_name', 'Name')],
    fields: [{ key: 'source_location_name', label: 'Location name', type: 'text', required: true }],
  },

  // ----------------------------------------------------------------- vendor
  vendor: {
    key: 'vendor',
    noun: 'vendor',
    flags: 'vendor',
    title: 'Vendors',
    singular: 'Vendor',
    icon: 'person-circle-outline',
    description: 'Buyers and sellers you trade with',
    resource: 'vendors',
    primary: (item) => str(item.vendor_name),
    secondary: (item) => categoryOf(item) || undefined,
    cardFields: (item) => [
      { label: 'Contact', value: contactOf(item) },
      { label: 'State', value: stateName(item.state) },
      { label: 'GST', value: str(item.gst_no) },
      { label: 'Updated', value: formatDate(str(item.updatedAt)) },
    ],
    search: (item) => [
      item.vendor_name,
      categoryOf(item),
      item.gst_no,
      item.pan_no,
      stateName(item.state),
      ...((item.contact_details as { person?: string; mobile_no?: string }[] | undefined) ?? []).flatMap((contact) => [
        contact.person,
        contact.mobile_no,
      ]),
    ],
    sorts: () => [
      byText('vendor_name', 'Name'),
      { key: 'category', label: 'Category', value: categoryOf },
      { key: 'contact', label: 'Contact', value: contactOf },
      { key: 'state', label: 'State', value: (item) => stateName(item.state) },
    ],
    fields: [
      {
        key: 'category',
        label: 'Category',
        type: 'options',
        multiple: true,
        required: true,
        options: [
          { label: 'Seller', value: 'seller' },
          { label: 'Buyer', value: 'buyer' },
        ],
      },
      { key: 'vendor_name', label: 'Vendor name', type: 'text', required: true },
      {
        key: 'state',
        label: 'State',
        type: 'options',
        required: true,
        // Stored by name, as the web client does; GST is worked out from it.
        options: STATES.map((state) => ({ value: state.label, label: state.label })),
      },
      { key: 'pan_no', label: 'PAN no', type: 'text' },
      { key: 'gst_no', label: 'GST no', type: 'text' },
      { key: 'landline_no', label: 'Landline no', type: 'phone' },
      { key: 'office_address', label: 'Office address', type: 'textarea' },
      { key: 'factory_address', label: 'Factory address', type: 'textarea' },
      { key: 'email', label: 'Emails', type: 'string-list', itemLabel: 'Email' },
      {
        key: 'contact_details',
        label: 'Contacts',
        type: 'object-list',
        itemLabel: 'Contact',
        atLeastOneRow: true,
        itemFields: [
          { key: 'person', label: 'Person', placeholder: 'Contact person name' },
          { key: 'mobile_no', label: 'Mobile no', type: 'mobile' },
        ],
      },
      {
        key: 'other_addresses',
        label: 'Other addresses',
        type: 'object-list',
        itemLabel: 'Address',
        emptyNote: 'No extra addresses added.',
        itemFields: [
          { key: 'label', label: 'Label', placeholder: 'e.g. Warehouse' },
          { key: 'address', label: 'Address', placeholder: 'Full address' },
        ],
      },
    ],
  },

  // ------------------------------------------------------------ vendor bank
  'vendor-bank': {
    key: 'vendor-bank',
    noun: 'bank detail',
    flags: null,
    title: 'Vendor Banks',
    singular: 'Vendor Bank',
    icon: 'card-outline',
    description: 'Bank accounts held per vendor',
    resource: 'vendor-bank-details',
    primary: (item, names) => names('vendor', item.vendor_id),
    secondary: (item) => {
      const count = banksOf(item).length;
      return `${count} ${count === 1 ? 'account' : 'accounts'}`;
    },
    cardFields: (item) => {
      const [first] = banksOf(item);
      return [
        { label: 'First bank', value: first?.bank_name },
        { label: 'Branch', value: first?.branch },
        { label: 'Account no', value: first?.account_no },
        { label: 'IFSC', value: first?.ifsc_code },
      ];
    },
    search: (item, names) => [
      names('vendor', item.vendor_id),
      ...banksOf(item).flatMap((bank) => [bank.bank_name, bank.branch, bank.account_no, bank.ifsc_code]),
    ],
    sorts: (names) => [
      { key: 'vendor', label: 'Vendor', value: (item) => names('vendor', item.vendor_id) },
      { key: 'bank', label: 'First bank', value: (item) => banksOf(item)[0]?.bank_name },
    ],
    references: ['vendor'],
    validate: (values) =>
      ((values.banks as Record<string, string>[]) ?? []).some((bank) =>
        [bank.bank_name, bank.branch, bank.account_no, bank.ifsc_code].some((entry) => entry?.trim())
      )
        ? null
        : { key: 'banks', message: 'Add at least one bank account' },
    fields: [
      { key: 'vendor_id', label: 'Vendor', type: 'reference', source: 'vendor', required: true },
      {
        key: 'banks',
        label: 'Bank accounts',
        type: 'object-list',
        itemLabel: 'Account',
        required: true,
        atLeastOneRow: true,
        itemFields: [
          { key: 'bank_name', label: 'Bank name' },
          { key: 'branch', label: 'Branch' },
          { key: 'account_no', label: 'Account no' },
          { key: 'ifsc_code', label: 'IFSC code' },
        ],
      },
    ],
  },

  // ----------------------------------------------------- warehouse location
  'warehouse-location': {
    key: 'warehouse-location',
    noun: 'warehouse location',
    flags: 'warehouse-location',
    title: 'Warehouses',
    singular: 'Warehouse',
    icon: 'home-outline',
    description: 'Locations and the sub-locations inside them',
    resource: 'warehouse-locations',
    primary: (item) => str(item.location_name),
    secondary: (item) => subLocationsOf(item).join(', ') || 'No sub-locations',
    search: (item) => [item.location_name, ...subLocationsOf(item)],
    sorts: () => [
      byText('location_name', 'Name'),
      { key: 'subs', label: 'Sub-locations', value: (item) => subLocationsOf(item).length, kind: 'number' },
    ],
    // An unnamed row would be saved as a place nobody can pick.
    validate: (values) => {
      const rows = (values.sub_locations as { name?: string }[]) ?? [];
      if (rows.length === 0) return { key: 'sub_locations', message: 'Add at least one sub-location' };
      return rows.every((row) => row.name?.trim())
        ? null
        : { key: 'sub_locations', message: 'All sub-locations must have a name' };
    },
    fields: [
      { key: 'location_name', label: 'Location name', type: 'text', required: true },
      {
        key: 'sub_locations',
        label: 'Sub-locations',
        type: 'object-list',
        itemLabel: 'Sub-location',
        required: true,
        atLeastOneRow: true,
        rowId: true,
        itemFields: [{ key: 'name', label: 'Name' }],
      },
    ],
  },
};

export const getMasterConfig = (key?: string): MasterConfig | undefined => (key ? MASTER_CONFIGS[key] : undefined);
