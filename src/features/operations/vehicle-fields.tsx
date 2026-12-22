import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  dedupeByVehicle,
  formatVehicleNumber,
  toVehicleRecord,
  VEHICLE_FORMAT_HINT,
  vehicleSuggestions,
  type VehicleField,
  type VehicleRecord,
} from './vehicle';
import {
  useInwardWeighBridgeEntries,
  useOutwardWeighBridgeEntries,
  useTransferVehicleHistory,
} from '@/api/operations-api';
import { Field, Input, type InputProps } from '@/components/ui/field';
import { Text } from '@/components/ui/text';
import { usePermissions } from '@/hooks/use-permissions';
import { useTheme } from '@/theme';

const FIELDS: { key: VehicleField; label: string; short: string; input?: InputProps }[] = [
  {
    key: 'vehicle_no',
    label: 'Vehicle no',
    short: 'Vehicle',
    input: { autoCapitalize: 'characters', autoCorrect: false, placeholder: 'RJ-14-CA-1234' },
  },
  { key: 'driver_name', label: 'Driver name', short: 'Driver', input: { autoCapitalize: 'words' } },
  { key: 'mobile_no', label: 'Mobile no', short: 'Mobile', input: { keyboardType: 'phone-pad' } },
  { key: 'drivers_license_no', label: 'License no', short: 'License', input: { autoCapitalize: 'characters' } },
  { key: 'rc_copy_no', label: 'RC copy no', short: 'RC', input: { autoCapitalize: 'characters' } },
];

/** Whose trips count first when a truck has been in more than one place. */
type History = 'wbi' | 'wbo' | 'transfer';

/**
 * Every vehicle that has crossed either weigh bridge, with the driver of its
 * latest trip: drivers change, so the newest entry is the one worth offering.
 */
function useVehicleHistory(first: History) {
  const { can } = usePermissions();
  const { data: inward } = useInwardWeighBridgeEntries(null, first !== 'transfer' && can('wbi:read'));
  const { data: outward } = useOutwardWeighBridgeEntries(null, first !== 'transfer' && can('wbo:read'));
  // The server puts these together for people who may see neither weigh bridge.
  const { data: transfers } = useTransferVehicleHistory(first === 'transfer');
  return useMemo(() => {
    const newest = (entries: { createdAt?: string }[] = []) =>
      [...entries]
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
        .map((entry) => toVehicleRecord(entry as Partial<VehicleRecord>));
    if (first === 'transfer') return dedupeByVehicle((transfers ?? []).map(toVehicleRecord));
    const lists = [newest(inward), newest(outward)];
    return dedupeByVehicle((first === 'wbi' ? lists : lists.reverse()).flat());
  }, [inward, outward, transfers, first]);
}

/**
 * The vehicle and its driver, as the weigh bridge and transfer forms ask for
 * them. Typing in any of them offers past vehicles that match it, and choosing one
 * fills them all.
 */
export function VehicleFields({
  values,
  onChange,
  history,
  fields = FIELDS.map(({ key }) => key),
  error,
  disabled,
}: {
  values: VehicleRecord;
  onChange: (patch: Partial<VehicleRecord>) => void;
  history: History;
  /** Those to ask for, when not all five. */
  fields?: VehicleField[];
  /** For the vehicle number, the only one with a rule. */
  error?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const records = useVehicleHistory(history);
  const [typing, setTyping] = useState<VehicleField | null>(null);
  const suggestions = typing && !disabled ? vehicleSuggestions(records, typing, values[typing]) : [];

  const pick = (record: VehicleRecord) => {
    setTyping(null);
    // What the past trip did not record must not wipe what is already typed.
    onChange(Object.fromEntries(Object.entries(record).filter(([, value]) => value)));
  };

  return (
    <View style={{ gap: theme.spacing.lg }}>
      {FIELDS.filter(({ key }) => fields.includes(key)).map(({ key, label, input }) => (
        <View key={key} style={{ gap: theme.spacing.sm }}>
          <Field
            label={label}
            error={key === 'vehicle_no' ? error : undefined}
            hint={key === 'vehicle_no' && !disabled ? VEHICLE_FORMAT_HINT : undefined}
          >
            <Input
              {...input}
              value={values[key]}
              readOnly={disabled}
              onChangeText={(text) => {
                setTyping(key);
                onChange({ [key]: text });
              }}
              onFocus={() => setTyping((current) => (current === key ? current : null))}
              onBlur={() => {
                const tidy = formatVehicleNumber(values.vehicle_no);
                if (key === 'vehicle_no' && tidy !== values.vehicle_no) onChange({ vehicle_no: tidy });
              }}
            />
          </Field>
          {typing === key && suggestions.length > 0 && (
            <View
              style={{ borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceAlt, overflow: 'hidden' }}
            >
              <Text
                variant="micro"
                tone="muted"
                accessibilityLiveRegion="polite"
                style={{ paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm }}
              >
                {suggestions.length === 1 ? '1 PAST VEHICLE' : `${suggestions.length} PAST VEHICLES`}
              </Text>
              {suggestions.map((record) => {
                const rest = FIELDS.filter(
                  (field) => field.key !== key && fields.includes(field.key) && record[field.key]
                )
                  .map((field) => `${field.short} ${record[field.key]}`)
                  .join(' · ');
                return (
                  <Pressable
                    key={record.vehicle_no}
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${record[key]}, ${rest}`}
                    onPress={() => pick(record)}
                    style={({ pressed }) => ({
                      minHeight: 48,
                      justifyContent: 'center',
                      paddingVertical: theme.spacing.sm,
                      paddingHorizontal: theme.spacing.md,
                      backgroundColor: pressed ? theme.colors.surfaceActive : 'transparent',
                    })}
                  >
                    <Text variant="bodyStrong">{record[key]}</Text>
                    {!!rest && (
                      <Text variant="caption" tone="muted">
                        {rest}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}
