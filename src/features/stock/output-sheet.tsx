import { useState } from 'react';
import { View } from 'react-native';

import { outputProblem, weightOf, type OutputProblem } from './lot-output';
import type { LotOutput } from '@/api/operations-api';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Field, NumberInput } from '@/components/ui/field';
import { DetailRow } from '@/components/ui/misc';
import { Select } from '@/components/ui/select';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { MasterSelect } from '@/features/masters/master-select';
import type { MasterLookups } from '@/features/operations/lookups';
import { formatNumber, today } from '@/lib/format';
import { useTheme } from '@/theme';

/** One batch that came out of a lot: what it is, how it is bagged, and where it went. */
export function OutputSheet({
  initial,
  commodityId,
  lotDate,
  lookups,
  saving,
  onSave,
  onClose,
}: {
  initial?: LotOutput;
  commodityId: string;
  lotDate: string;
  lookups: MasterLookups;
  saving: boolean;
  onSave: (output: LotOutput) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const isNew = !initial;
  const [output, setOutput] = useState<LotOutput>(
    initial ?? {
      grade_id: '',
      bag_type_id: '',
      bags: 0,
      avg_weight_per_bag: 0,
      total_amount: 0,
      location_id: '',
      sub_location_id: '',
      date: today(),
    }
  );
  const [bagType, setBagType] = useState(
    () => lookups.raw.bagTypeConfigs.find((config) => config._id === initial?.bag_type_id)?.bag_type_id ?? ''
  );
  const [problem, setProblem] = useState<OutputProblem | null>(null);

  const set = (patch: Partial<LotOutput>) => {
    setProblem(null);
    setOutput((current) => ({ ...current, ...patch }));
  };
  const fill = (key: keyof LotOutput) =>
    isNew ? (id: string) => setOutput((current) => ({ ...current, [key]: id })) : undefined;
  const errorOf = (field: keyof LotOutput) => (problem?.field === field ? problem.message : undefined);

  const submit = () => {
    const failure = outputProblem(output, lotDate);
    setProblem(failure);
    if (!failure) onSave(output);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'Add output' : 'Edit output'}
      footer={
        <Button
          label={isNew ? 'Add output' : 'Save changes'}
          accessibilityLabel={isNew ? 'Save output' : undefined}
          fullWidth
          size="lg"
          loading={saving}
          onPress={submit}
        />
      }
    >
      <SheetBody>
        <MasterSelect
          module="grade"
          label="Grade"
          required
          value={output.grade_id}
          options={lookups.gradeOptionsFor(commodityId)}
          initial={{ commodity_id: commodityId }}
          onChange={(grade_id) => set({ grade_id })}
          onDefault={fill('grade_id')}
          error={errorOf('grade_id')}
        />
        <MasterSelect
          module="bag-type"
          label="Bag type"
          required
          value={bagType}
          options={lookups.bagTypeOptions}
          onChange={(id) => {
            setBagType(id);
            set({ bag_type_id: '' });
          }}
          onDefault={isNew ? setBagType : undefined}
        />
        <MasterSelect
          module="bag-type-config"
          label="Bag configuration"
          required
          value={output.bag_type_id}
          options={bagType ? lookups.bagConfigOptionsFor(bagType) : lookups.bagConfigOptions}
          initial={bagType ? { bag_type_id: bagType } : undefined}
          onChange={(bag_type_id) => {
            set({ bag_type_id });
            const config = lookups.raw.bagTypeConfigs.find((item) => item._id === bag_type_id);
            if (config) setBagType(config.bag_type_id);
          }}
          onDefault={bagType ? fill('bag_type_id') : undefined}
          error={errorOf('bag_type_id')}
        />
        <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
          <Field label="Bags" required style={{ flex: 1 }} error={errorOf('bags')}>
            <NumberInput integer value={output.bags || ''} onChangeValue={(bags) => set({ bags: bags || 0 })} />
          </Field>
          <Field label="Kg per bag" required style={{ flex: 1 }} error={errorOf('avg_weight_per_bag')}>
            <NumberInput
              value={output.avg_weight_per_bag || ''}
              onChangeValue={(weight) => set({ avg_weight_per_bag: weight || 0 })}
            />
          </Field>
        </View>
        <DetailRow label="Total weight" value={`${formatNumber(weightOf(output))} kg`} emphasis />
        <MasterSelect
          module="warehouse-location"
          label="Warehouse"
          required
          value={output.location_id}
          options={lookups.locationOptions}
          onChange={(location_id) => set({ location_id, sub_location_id: '' })}
          onDefault={fill('location_id')}
          error={errorOf('location_id')}
        />
        <Field label="Sub-location" required error={errorOf('sub_location_id')}>
          <Select
            value={output.sub_location_id}
            options={lookups.subLocationOptionsFor(output.location_id)}
            onChange={(sub_location_id) => set({ sub_location_id })}
            title="Sub-location"
            disabled={!output.location_id}
            placeholder={output.location_id ? 'Select' : 'Choose a warehouse first'}
            emptyText="This warehouse has no sub-locations"
          />
        </Field>
        <Field label="Date" required error={errorOf('date')}>
          <DateField value={output.date} min={lotDate} onChange={(date) => set({ date })} />
        </Field>
      </SheetBody>
    </Sheet>
  );
}
