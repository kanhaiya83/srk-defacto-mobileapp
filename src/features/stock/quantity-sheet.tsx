import { useState } from 'react';
import { View } from 'react-native';

import { quantityProblem, suggestWeight, type Quantity, type QuantityLimits, type QuantityProblem } from './rows';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Field, NumberInput } from '@/components/ui/field';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { formatNumber, today } from '@/lib/format';
import { useTheme } from '@/theme';

export interface QuantitySheetProps extends QuantityLimits {
  title: string;
  subtitle?: string;
  /** What the row holds now, when it is being changed rather than added. */
  initial?: { bags: number; weight: number; date: string };
  /** The day a new row starts with; today when left out. */
  date?: string;
  /** Leave out the date, where it cannot be changed. */
  noDate?: boolean;
  submitLabel: string;
  /** Resolves false when the quantity was not taken, to keep the sheet open. */
  onSubmit: (quantity: { bags: number; weight: number; date: string }) => void | Promise<boolean>;
  onClose: () => void;
}

/**
 * How many bags, what they weigh, and when. Any two of bags, kilos per bag and
 * total weight give the third, as in the web client's rows.
 */
export function QuantitySheet({
  title,
  subtitle,
  initial,
  date = today(),
  noDate,
  submitLabel,
  onSubmit,
  onClose,
  ...limits
}: QuantitySheetProps) {
  const theme = useTheme();
  const [quantity, setQuantity] = useState<Quantity>(initial ?? { bags: '', weight: '', date });
  // Kilos per bag as typed; until then it is the average of the row, or of what is left.
  const [typedPerBag, setTypedPerBag] = useState<number | ''>('');
  const [problem, setProblem] = useState<QuantityProblem | null>(null);
  const [busy, setBusy] = useState(false);

  const { max } = limits;
  const average =
    typedPerBag || (initial && initial.bags > 0 ? initial.weight / initial.bags : max.bags ? max.weight / max.bags : 0);
  const bags = Number(quantity.bags) || 0;
  const perBag = bags > 0 && quantity.weight !== '' ? Number(quantity.weight) / bags : average;

  const change = (patch: Partial<Quantity>) => {
    setProblem(null);
    setQuantity((current) => ({ ...current, ...patch }));
  };
  const changeBags = (value: number | '') => {
    const count = Number(value) || 0;
    const back = initial && count === initial.bags && !typedPerBag;
    change({
      bags: value,
      weight:
        value === ''
          ? ''
          : back
            ? initial.weight
            : suggestWeight(count, max, typedPerBag || (initial ? average : undefined)),
    });
  };
  const errorOf = (field: keyof Quantity) => (problem?.field === field ? problem.message : undefined);

  const submit = async () => {
    const failure = quantityProblem(quantity, limits);
    setProblem(failure);
    if (failure) return;
    setBusy(true);
    const taken = await onSubmit({ bags, weight: Number(quantity.weight) || 0, date: quantity.date });
    setBusy(false);
    if (taken !== false) onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={<Button label={submitLabel} size="lg" style={{ flex: 1 }} loading={busy} onPress={() => void submit()} />}
    >
      <SheetBody>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.md }}
        >
          <Text variant="caption" tone="muted" style={{ flex: 1 }}>
            {`${formatNumber(max.bags)} bags, ${formatNumber(max.weight)} kg available`}
          </Text>
          <Button
            label="Take all"
            accessibilityLabel={`Take all ${max.bags} bags`}
            variant="outline"
            size="sm"
            onPress={() => {
              setTypedPerBag('');
              change({ bags: max.bags, weight: Number(max.weight.toFixed(2)) });
            }}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
          <Field label="Bags" required style={{ flex: 1 }} error={errorOf('bags')}>
            <NumberInput integer autoFocus={!initial} value={quantity.bags} onChangeValue={changeBags} />
          </Field>
          <Field label="Kg per bag" style={{ flex: 1 }}>
            <NumberInput
              digits={2}
              value={perBag || ''}
              onChangeValue={(value) => {
                setTypedPerBag(value);
                if (value !== '' && bags > 0) change({ weight: Number((bags * value).toFixed(2)) });
              }}
            />
          </Field>
        </View>
        <Field label="Total weight" required error={errorOf('weight')} hint="In kg">
          <NumberInput
            value={quantity.weight}
            onChangeValue={(weight) => {
              setTypedPerBag('');
              change({ weight });
            }}
          />
        </Field>
        {!noDate && (
          <Field label="Date" required error={errorOf('date')}>
            <DateField value={quantity.date} min={limits.from?.day} onChange={(date) => change({ date })} />
          </Field>
        )}
      </SheetBody>
    </Sheet>
  );
}
