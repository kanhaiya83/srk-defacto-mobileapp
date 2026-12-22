import { View } from 'react-native';

import { challanFigures, type ChallanDetailsKey, type ChallanDetailsValues } from './challan-details';
import { differenceTone } from './transfer';
import { Card, SectionHeader } from '@/components/ui/card';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { CheckboxRow, DetailRow } from '@/components/ui/misc';
import { MasterSelect } from '@/features/masters/master-select';
import type { MasterLookups } from '@/features/operations/lookups';
import { VehicleFields } from '@/features/operations/vehicle-fields';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const kg = (value: number | null) => (value === null || Number.isNaN(value) ? null : `${formatNumber(value)} kg`);

/** The vehicle, driver and weigh bridge part of a transfer challan. */
export function ChallanFields({
  values,
  onChange,
  onDefault,
  lookups,
  sheetWeight,
  bagWeight,
  problem,
}: {
  values: ChallanDetailsValues;
  onChange: (patch: Partial<ChallanDetailsValues>) => void;
  /** Given on a new challan, to start with the default weigh bridge. */
  onDefault?: (patch: Partial<ChallanDetailsValues>) => void;
  lookups: MasterLookups;
  /** What the rows on the challan weigh. */
  sheetWeight: number;
  /** What their empty bags weigh, taken off when nothing is typed for it. */
  bagWeight: number;
  problem?: [ChallanDetailsKey, string] | null;
}) {
  const theme = useTheme();
  const errorOf = (key: ChallanDetailsKey) => (problem?.[0] === key ? problem[1] : undefined);
  const figures = challanFigures(values, sheetWeight, bagWeight);

  const input = (key: 'eway_no' | 'transporter' | 'bilty_no' | 'book_no', label: string, placeholder?: string) => (
    <Field label={label}>
      <Input value={values[key]} onChangeText={(value) => onChange({ [key]: value })} placeholder={placeholder} />
    </Field>
  );
  const weight = (key: 'weight_fully_loaded' | 'empty_weight', label: string) => (
    <Field label={label} required hint="In kg" error={errorOf(key)} style={{ flex: 1 }}>
      <NumberInput value={values[key]} onChangeValue={(value) => onChange({ [key]: String(value) })} />
    </Field>
  );

  return (
    <>
      <Card>
        <SectionHeader title="Vehicle" caption="All optional" />
        <View style={{ gap: theme.spacing.lg }}>
          <VehicleFields
            values={{ ...values, drivers_license_no: '', rc_copy_no: '' }}
            onChange={({ vehicle_no, driver_name, mobile_no }) =>
              onChange({
                ...(vehicle_no !== undefined && { vehicle_no }),
                ...(driver_name !== undefined && { driver_name }),
                ...(mobile_no !== undefined && { mobile_no }),
              })
            }
            history="transfer"
            fields={['vehicle_no', 'driver_name', 'mobile_no']}
          />
          {input('eway_no', 'E-way bill no')}
          {input('transporter', 'Transporter')}
          {input('bilty_no', 'Bilty no')}
          {input('book_no', 'Book challan no', 'e.g. IT/SRK/148')}
        </View>
      </Card>

      <Card>
        <SectionHeader title="Weigh bridge" />
        <View style={{ gap: theme.spacing.lg }}>
          <CheckboxRow
            label="Not weighed on a weigh bridge"
            checked={values.no_weighbridge}
            onChange={(no_weighbridge) => onChange({ no_weighbridge })}
          />
          {!values.no_weighbridge && (
            <>
              <MasterSelect
                module="weigh-bridge"
                label="Weigh bridge"
                required
                value={values.weigh_bridge_id}
                options={lookups.weighBridgeOptions}
                onChange={(weigh_bridge_id) => onChange({ weigh_bridge_id })}
                onDefault={onDefault && ((weigh_bridge_id) => onDefault({ weigh_bridge_id }))}
                error={errorOf('weigh_bridge_id')}
              />
              <Field label="Slip no" required error={errorOf('slip_number')}>
                <Input value={values.slip_number} onChangeText={(slip_number) => onChange({ slip_number })} />
              </Field>
              <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                {weight('weight_fully_loaded', 'Loaded truck')}
                {weight('empty_weight', 'Empty truck')}
              </View>
            </>
          )}
          <Field
            label="Less bardana"
            hint={`In kg. Left empty, it is ${formatNumber(bagWeight)} kg, the weight of the empty bags`}
            error={errorOf('less_bardana')}
          >
            <NumberInput
              value={values.less_bardana}
              onChangeValue={(value) => onChange({ less_bardana: String(value) })}
              placeholder={formatNumber(bagWeight)}
            />
          </Field>
          <View>
            <DetailRow label="Dharam kanta weight" value={kg(figures.kanta)} />
            <DetailRow label="Less bardana" value={kg(figures.bardana)} />
            <DetailRow label="Net" value={kg(figures.net)} />
            <DetailRow label="Sheet weight" value={kg(sheetWeight)} />
            <DetailRow
              label="Difference"
              value={kg(figures.difference)}
              tone={differenceTone(figures.difference)}
              emphasis
            />
          </View>
        </View>
      </Card>
    </>
  );
}
