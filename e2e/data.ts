import { RUN, type Api } from './support';

type Id = { _id: string };

/** The master entries an operation needs, made once per run under names of their own. */
export interface Masters {
  commodity: Id;
  /** Two grades of the commodity. */
  bold: Id;
  mcq: Id;
  jute: Id;
  /** Jute bags of 50 kg weighing 0.9 kg, and of 60 kg weighing 1 kg. */
  jute50: Id;
  jute60: Id;
  warehouse: Id;
  godown: Id;
  source: Id;
  weighBridge: Id;
  company: Id;
  company2: Id;
  group: Id;
  seller: Id;
  buyer: Id;
  machine: Id;
  agent: Id;
}

export const name = (what: string) => `${what} ${RUN}`;

export async function masters(api: Api): Promise<Masters> {
  /** Adds an entry unless an earlier test of this run already has. */
  const entry = async (path: string, key: string, data: Record<string, unknown>) => {
    const all = await api.get<(Id & Record<string, unknown>)[]>(`/api/${path}`);
    return all.find((item) => item[key] === data[key]) ?? (await api.post<Id>(`/api/${path}`, data));
  };

  const commodity = await entry('commodities', 'commodity_name', { commodity_name: name('Zeera') });
  const grade = (what: string, rate: number) =>
    entry('grades', 'grade_name', { grade_name: name(what), commodity_id: commodity._id, rate });
  const jute = await entry('bag-types', 'bag_type_name', { bag_type_name: name('Jute') });
  const premium = await entry('bag-grades', 'title', { title: name('Premium') });

  const configs = await api.get<(Id & { bag_type_id: string; bag_size_kg: number })[]>('/api/bag-type-configurations');
  const config = async (bag_size_kg: number, bag_weight: number) =>
    configs.find((item) => item.bag_type_id === jute._id && item.bag_size_kg === bag_size_kg) ??
    (await api.post<Id>('/api/bag-type-configurations', {
      bag_type_id: jute._id,
      bag_grade_id: premium._id,
      bag_size_kg,
      bag_weight,
    }));

  const warehouse = (what: string) =>
    entry('warehouse-locations', 'location_name', {
      location_name: name(what),
      sub_locations: [
        { id: `${what}-${RUN}-1`, name: `${what} row 1` },
        { id: `${what}-${RUN}-2`, name: `${what} row 2` },
      ],
    });
  const company = (what: string, slug: string) =>
    entry('companies', 'company_name', { company_name: name(what), office_address: 'Mandi Road', slug });
  const vendor = (what: string, category: string) =>
    entry('vendors', 'vendor_name', { vendor_name: name(what), category: [category], state: 'Rajasthan' });

  const first = await company('Alpha Traders', 'AT');
  const second = await company('Beta Traders', 'BT');

  return {
    commodity,
    bold: await grade('Bold', 300),
    mcq: await grade('MCQ', 280),
    jute,
    jute50: await config(50, 0.9),
    jute60: await config(60, 1),
    warehouse: await warehouse('Alpha'),
    godown: await warehouse('Beta'),
    source: await entry('source-locations', 'source_location_name', { source_location_name: name('Unjha') }),
    weighBridge: await entry('weigh-bridges', 'name', { name: name('Main Kanta') }),
    company: first,
    company2: second,
    group: await entry('company-groups', 'group_name', {
      group_name: name('Traders'),
      company_ids: [first._id, second._id],
    }),
    seller: await vendor('Seller', 'seller'),
    buyer: await vendor('Buyer', 'buyer'),
    machine: await entry('machines', 'machine_name', { machine_name: name('Sortex') }),
    agent: await entry('agents', 'agent_name', {
      agent_name: name('Agent'),
      mobile_no: '9876543210',
      office_address: 'Mandi Road',
    }),
  };
}

/** The next free number, as the forms propose it. */
const nextNo = async (api: Api, path: string, key: string) =>
  String(
    1 +
      (await api.get<Record<string, any>[]>(path)).reduce((max, item) => Math.max(max, parseInt(item[key], 10) || 0), 1)
  );

/** A truck weighed in and out: 100 bags, 8,000 kg loaded and 3,000 kg empty. */
export async function weighIn(api: Api, m: Masters, patch: Record<string, unknown> = {}) {
  const path = '/api/inward-weigh-bridge-entries';
  return api.post<any>(path, {
    wbi_id: await nextNo(api, path, 'wbi_id'),
    date: new Date().toISOString(),
    vehicle_no: 'RJ-19-GK-7259',
    driver_name: name('Shyam'),
    mobile_no: '9876500002',
    drivers_license_no: '',
    rc_copy_no: '',
    weight_fully_loaded: 8000,
    empty_weight: 3000,
    net_weight: 5000,
    source_location_id: m.source._id,
    weigh_bridge_id: m.weighBridge._id,
    slip_number: 'S-9',
    commodity_ids: [m.commodity._id],
    total_bags: 100,
    images: [],
    ...patch,
  });
}

/** A GRN of a weighed truck: 60 bags of Bold in Alpha row 1 and 40 in row 2, unless `lines` say otherwise. */
export async function receive(api: Api, m: Masters, wbi: any, lines?: Record<string, unknown>[]) {
  const path = '/api/generate-grn-entries';
  const line = {
    commodity_id: m.commodity._id,
    grade_id: m.bold._id,
    bag_type_id: m.jute50._id,
    location_id: m.warehouse._id,
    sample_collected: true,
    remarks: '',
  };
  return api.post<any>(path, {
    grn_id: await nextNo(api, path, 'grn_id'),
    wbi_id: wbi.wbi_id,
    date: new Date().toISOString(),
    total_bags: wbi.total_bags,
    entries: (
      lines ?? [
        { bags_used: 60, sub_location_id: `Alpha-${RUN}-1` },
        { bags_used: 40, sub_location_id: `Alpha-${RUN}-2` },
      ]
    ).map((patch) => ({ ...line, ...patch })),
  });
}

/** Old stock put straight into the inventory: 100 bags of Bold and 50 of MCQ, 50 kg each. */
export async function stockUp(api: Api, m: Masters, patch: Record<string, unknown> = {}) {
  return api.post<any>('/api/initial-stocks', {
    lot_ref: `OLD-${RUN}`,
    commodity_id: m.commodity._id,
    company_group_id: m.group._id,
    company_id: m.company._id,
    location_id: m.warehouse._id,
    sub_location_id: `Alpha-${RUN}-1`,
    source: 'INWARD',
    lines: [
      { grade_id: m.bold._id, bag_type_id: m.jute50._id, bags: 100, weight: 5000, amount: 1000000 },
      { grade_id: m.mcq._id, bag_type_id: m.jute50._id, bags: 50, weight: 2500, amount: 250000 },
    ],
    confirm_duplicate_lot_ref: true,
    ...patch,
  });
}

/** Empty bags to pack lot outputs in. */
export const emptyBags = (api: Api, config: Id, qty: number) =>
  api.post('/api/bag-stock/manual-entry', { bag_type_config_id: config._id, qty, status: 'EMPTY', remarks: '' });

/** Stock of one company and of the whole group, reserved for a sale order: 60 bags of Bold and 50 of MCQ. */
export async function reserve(api: Api, m: Masters, lot_ref: string) {
  const stock = await stockUp(api, m, { lot_ref });
  const own = await api.get<any[]>('/api/stock-ledger');
  const [bold, moved] = [1, 2].map((line) => own.find((entry) => entry.entry_no === `IS-${stock.stock_no}-${line}`));
  await api.post('/api/transfer-challans', {
    no_weighbridge: true,
    to_company_group_id: m.group._id,
    to_location_id: m.godown._id,
    to_sub_location_id: `Beta-${RUN}-1`,
    rows: [{ from_stock_ledger_id: moved._id, bags: 50, weight: 2500, date: new Date().toISOString() }],
  });
  const mcq = (await api.get<any[]>('/api/stock-ledger')).find(
    (entry) => entry.source_type === 'TRANSFER' && entry.lot_ref === lot_ref
  );
  const item = (grade: Id, bags: number, rate: number) => ({
    commodity_id: m.commodity._id,
    grade_id: grade._id,
    bags,
    total_weight: bags * 50,
    rate,
  });
  const order = await api.post<any>('/api/sale-orders', {
    date: new Date().toISOString(),
    vendor_id: m.buyer._id,
    orders: [item(m.bold, 60, 320), item(m.mcq, 50, 290)],
  });
  const take = (entry: any, bags: number) => ({
    stock_ledger_id: entry._id,
    bags_allocated: bags,
    allocated_weight: bags * 50,
    date: new Date().toISOString(),
  });
  const preOutward = await api.post<any>('/api/pre-outwards', {
    date: new Date().toISOString(),
    company_group_id: m.group._id,
    sale_order_id: order._id,
    allocations: [take(bold, 60), take(mcq, 50)],
  });
  return { order, preOutward, bold, mcq };
}
