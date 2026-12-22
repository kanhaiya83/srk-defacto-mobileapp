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
