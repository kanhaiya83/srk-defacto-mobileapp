import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { pinnedThen, type MasterFlags } from '@/lib/master-flags';
import request from '@/api/request';
import { usePermissions } from '@/hooks/use-permissions';

/**
 * Generic REST bindings for the master collections.
 *
 * Every master endpoint is a plain `/api/{resource}` CRUD surface, so one set
 * of hooks serves all fifteen. The query key is the bare resource name — the
 * same key the entity-specific hooks in `masters-api.ts` use — so a create here
 * refreshes a picker elsewhere without either side knowing about the other.
 */

export type MasterRecord = Record<string, unknown> &
  MasterFlags & { _id: string; createdAt?: string; updatedAt?: string };

export const useResourceList = <T = MasterRecord>(resource: string, enabled = true) =>
  useQuery({
    queryKey: [resource],
    queryFn: () => request.get<T[]>(`/api/${resource}`).then((res) => res.data),
    enabled,
  });

/** Collection and name field of each master, by permission module. */
export const MASTER_SOURCES = {
  agent: { resource: 'agents', label: 'agent_name' },
  commodity: { resource: 'commodities', label: 'commodity_name' },
  grade: { resource: 'grades', label: 'grade_name' },
  company: { resource: 'companies', label: 'company_name' },
  'company-group': { resource: 'company-groups', label: 'group_name' },
  'bag-type': { resource: 'bag-types', label: 'bag_type_name' },
  'bag-grade': { resource: 'bag-grades', label: 'title' },
  'bag-type-config': { resource: 'bag-type-configurations', label: '_id' },
  vendor: { resource: 'vendors', label: 'vendor_name' },
  machine: { resource: 'machines', label: 'machine_name' },
  'source-location': { resource: 'source-locations', label: 'source_location_name' },
  'warehouse-location': { resource: 'warehouse-locations', label: 'location_name' },
  'weigh-bridge': { resource: 'weigh-bridges', label: 'name' },
} as const;

export type MasterSource = keyof typeof MASTER_SOURCES;

/**
 * A master as dropdowns list it: pinned entries first, then by name.
 *
 * Only asked for when the role may read that master, so a form never sets off
 * requests the server is bound to refuse.
 */
export const useMasterList = <T = MasterRecord>(source: MasterSource, enabled = true) => {
  const { can } = usePermissions();
  const { resource, label } = MASTER_SOURCES[source];
  return useQuery({
    queryKey: [resource],
    queryFn: () => request.get<T[]>(`/api/${resource}`).then((res) => res.data),
    enabled: enabled && can(`${source}:read`),
    // Forms list a dozen masters each; asking again on every screen would use up the server's request limit.
    staleTime: 2 * 60_000,
    select: SORTERS[label] as (rows: T[]) => T[],
  });
};

/** One stable function per name field, so React Query can reuse the sorted list. */
const SORTERS = Object.fromEntries(
  Object.values(MASTER_SOURCES).map(({ label }) => [
    label,
    (rows: Record<string, unknown>[]) =>
      label === '_id'
        ? [...rows].sort(pinnedThen(() => 0))
        : [...rows].sort(
            pinnedThen((a, b) => {
              const x = String(a[label] ?? '').toLowerCase();
              const y = String(b[label] ?? '').toLowerCase();
              return x < y ? -1 : x > y ? 1 : 0;
            })
          ),
  ])
);

export const useResourceItem = <T = MasterRecord>(resource: string, id?: string | null) =>
  useQuery({
    queryKey: [resource, id],
    queryFn: () => request.get<T>(`/api/${resource}/${id}`).then((res) => res.data),
    enabled: Boolean(id) && id !== 'new',
    // Seeds a form, so it must be what is stored now, never an earlier copy.
    gcTime: 0,
    staleTime: Infinity,
  });

export const useCreateResource = (resource: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      request.post<MasterRecord>(`/api/${resource}`, payload).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [resource] }),
  });
};

export const useUpdateResource = (resource: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      request.put(`/api/${resource}/${id}`, payload).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [resource] }),
  });
};

export const useDeleteResource = (resource: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request.delete(`/api/${resource}/${id}`).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [resource] }),
  });
};
