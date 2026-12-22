import { useMemo } from 'react';

import type {
  Agent,
  BagGrade,
  BagType,
  BagTypeConfiguration,
  Commodity,
  Company,
  CompanyGroup,
  Grade,
  Machine,
  SourceLocation,
  Vendor,
  WarehouseLocation,
  WeighBridge,
} from '@/api/masters-api';
import type { Option } from '@/components/ui/select';
import { useMasterList } from '@/features/masters/use-resource';
import { EM_DASH } from '@/lib/format';
import type { MasterFlags } from '@/lib/master-flags';

const flagsOf = ({ is_pinned, is_default }: MasterFlags): MasterFlags => ({ is_pinned, is_default });

/**
 * Master lookups for the operations screens.
 *
 * Operations forms all reach for the same handful of collections, and every one
 * of them is small and cached by React Query — so they are fetched once here
 * and shared, rather than each screen assembling its own set of hooks. Options
 * come pinned first, then by name. A master the role may not read stays empty.
 */
export function useMasterLookups() {
  const commodities = useMasterList<Commodity>('commodity');
  const grades = useMasterList<Grade>('grade');
  const bagTypes = useMasterList<BagType>('bag-type');
  const bagGrades = useMasterList<BagGrade>('bag-grade');
  const bagTypeConfigs = useMasterList<BagTypeConfiguration>('bag-type-config');
  const locations = useMasterList<WarehouseLocation>('warehouse-location');
  const sourceLocations = useMasterList<SourceLocation>('source-location');
  const weighBridges = useMasterList<WeighBridge>('weigh-bridge');
  const companies = useMasterList<Company>('company');
  const companyGroups = useMasterList<CompanyGroup>('company-group');
  const vendors = useMasterList<Vendor>('vendor');
  const machines = useMasterList<Machine>('machine');
  const agents = useMasterList<Agent>('agent');

  return useMemo(() => {
    const commodityOptions: Option[] = (commodities.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.commodity_name,
    }));

    const gradeOptions: Option[] = (grades.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.grade_name,
    }));

    const bagTypeOptions: Option[] = (bagTypes.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.bag_type_name,
    }));

    const bagGradeOptions: Option[] = (bagGrades.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.title,
    }));

    /** "PP-A grade-50kg · tare 0.12 kg" — the label operators recognise. */
    const bagConfigOptions: Option[] = (bagTypeConfigs.data ?? []).map((config) => {
      const bagType = (bagTypes.data ?? []).find((type) => type._id === config.bag_type_id);
      const bagGrade = (bagGrades.data ?? []).find((grade) => grade._id === config.bag_grade_id);
      const parts = [bagType?.bag_type_name, bagGrade?.title, `${config.bag_size_kg}kg`].filter(Boolean);
      return {
        value: config._id,
        ...flagsOf(config),
        label: parts.join('-'),
        description: `Tare ${config.bag_weight ?? 0} kg`,
      };
    });

    const locationOptions: Option[] = (locations.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.location_name,
      description: `${item.sub_locations?.length ?? 0} sub-locations`,
    }));

    const subLocationOptionsFor = (locationId?: string | null): Option[] => {
      const location = (locations.data ?? []).find((item) => item._id === locationId);
      return (location?.sub_locations ?? []).map((sub) => ({ value: sub.id, label: sub.name }));
    };

    const sourceLocationOptions: Option[] = (sourceLocations.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.source_location_name,
    }));

    const weighBridgeOptions: Option[] = (weighBridges.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.name,
    }));

    const companyOptions: Option[] = (companies.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.company_name,
      description: item.gst_no || undefined,
    }));

    const companyGroupOptions: Option[] = (companyGroups.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.group_name,
      description: `${item.company_ids?.length ?? 0} companies`,
    }));

    const vendorOptions: Option[] = (vendors.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.vendor_name,
      description: (item.category ?? []).join(' · ') || undefined,
    }));

    const machineOptions: Option[] = (machines.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.machine_name,
      description: item.locked_in_lot ? `Locked in lot ${item.locked_in_lot.lot_no}` : undefined,
      disabled: Boolean(item.locked_in_lot),
    }));

    const agentOptions: Option[] = (agents.data ?? []).map((item) => ({
      value: item._id,
      ...flagsOf(item),
      label: item.agent_name,
    }));

    /** Resolves an id to its display label; falls back to an em dash. */
    const nameFrom = (options: Option[], id?: string | null) =>
      options.find((option) => option.value === id)?.label ?? EM_DASH;

    return {
      isLoading:
        commodities.isLoading ||
        grades.isLoading ||
        bagTypes.isLoading ||
        locations.isLoading ||
        companyGroups.isLoading,
      raw: {
        commodities: commodities.data ?? [],
        grades: grades.data ?? [],
        bagTypes: bagTypes.data ?? [],
        bagGrades: bagGrades.data ?? [],
        bagTypeConfigs: bagTypeConfigs.data ?? [],
        locations: locations.data ?? [],
        companies: companies.data ?? [],
        companyGroups: companyGroups.data ?? [],
        vendors: vendors.data ?? [],
        sourceLocations: sourceLocations.data ?? [],
        weighBridges: weighBridges.data ?? [],
        machines: machines.data ?? [],
        agents: agents.data ?? [],
      },
      commodityOptions,
      gradeOptions,
      /** Grades are always scoped to their commodity — never offer the rest. */
      gradeOptionsFor: (commodityId?: string | null): Option[] =>
        (grades.data ?? [])
          .filter((grade) => grade.commodity_id === commodityId)
          .map((grade) => ({ value: grade._id, label: grade.grade_name, ...flagsOf(grade) })),
      bagTypeOptions,
      bagGradeOptions,
      bagConfigOptions,
      bagConfigOptionsFor: (bagTypeId?: string | null): Option[] =>
        bagConfigOptions.filter((option) =>
          (bagTypeConfigs.data ?? []).some((config) => config._id === option.value && config.bag_type_id === bagTypeId)
        ),
      locationOptions,
      subLocationOptionsFor,
      sourceLocationOptions,
      weighBridgeOptions,
      companyOptions,
      companyGroupOptions,
      vendorOptions,
      machineOptions,
      agentOptions,
      commodityName: (id?: string | null) => nameFrom(commodityOptions, id),
      gradeName: (id?: string | null) => nameFrom(gradeOptions, id),
      bagTypeName: (id?: string | null) => nameFrom(bagTypeOptions, id),
      bagConfigName: (id?: string | null) => nameFrom(bagConfigOptions, id),
      locationName: (id?: string | null) => nameFrom(locationOptions, id),
      subLocationName: (locationId?: string | null, subId?: string | null) =>
        nameFrom(subLocationOptionsFor(locationId), subId),
      sourceLocationName: (id?: string | null) => nameFrom(sourceLocationOptions, id),
      weighBridgeName: (id?: string | null) => nameFrom(weighBridgeOptions, id),
      companyName: (id?: string | null) => nameFrom(companyOptions, id),
      companyGroupName: (id?: string | null) => nameFrom(companyGroupOptions, id),
      vendorName: (id?: string | null) => nameFrom(vendorOptions, id),
      machineName: (id?: string | null) => nameFrom(machineOptions, id),
      agentName: (id?: string | null) => nameFrom(agentOptions, id),
    };
  }, [
    commodities.data,
    commodities.isLoading,
    grades.data,
    grades.isLoading,
    bagTypes.data,
    bagTypes.isLoading,
    bagGrades.data,
    bagTypeConfigs.data,
    locations.data,
    locations.isLoading,
    sourceLocations.data,
    weighBridges.data,
    companies.data,
    companyGroups.data,
    companyGroups.isLoading,
    vendors.data,
    machines.data,
    agents.data,
  ]);
}

export type MasterLookups = ReturnType<typeof useMasterLookups>;
