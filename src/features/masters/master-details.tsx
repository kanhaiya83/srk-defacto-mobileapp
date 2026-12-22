import { View } from 'react-native';

import type { MasterConfig, MasterField, NameOf } from './registry';
import { stateName } from './registry';
import type { MasterRecord } from './use-resource';
import { Button } from '@/components/ui/button';
import { DetailRow } from '@/components/ui/misc';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { formatDate, formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme';

/** One stored value as text; lists are handled by the sheet itself. */
function display(field: MasterField, value: unknown, names: NameOf): string {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'reference' && field.source) return names(field.source, value);
  if (field.type === 'reference-multi' && field.source) {
    return (value as string[]).map((id) => names(field.source!, id)).join(', ');
  }
  if (field.type === 'date') return formatDate(String(value));
  if (field.key === 'state') return stateName(value);
  if (Array.isArray(value)) {
    return value
      .map((entry) => field.options?.find((option) => option.value === entry)?.label ?? String(entry))
      .join(', ');
  }
  return field.suffix === '₹' ? `₹${value}` : [value, field.suffix].filter(Boolean).join(' ');
}

/** Everything a master record holds, for reading rather than editing. */
export function MasterDetailsSheet({
  config,
  item,
  names,
  onClose,
  onEdit,
}: {
  config: MasterConfig;
  item: MasterRecord | null;
  names: NameOf;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const theme = useTheme();
  if (!item) return null;
  const simple = config.fields.filter((field) => field.type !== 'object-list');
  const lists = config.fields.filter((field) => field.type === 'object-list');

  return (
    <Sheet
      open
      onClose={onClose}
      title={config.primary(item, names)}
      subtitle={config.singular}
      footer={
        <>
          <Button label="Close" variant="outline" style={{ flex: 1 }} onPress={onClose} />
          {onEdit && <Button label="Edit" icon="create-outline" style={{ flex: 1 }} onPress={onEdit} />}
        </>
      }
    >
      <SheetBody>
        <View>
          {simple.map((field) => (
            <DetailRow key={field.key} label={field.label} value={display(field, item[field.key], names)} />
          ))}
        </View>

        {lists.map((field) => {
          const rows = (item[field.key] as Record<string, string>[] | undefined) ?? [];
          const subs = field.itemFields ?? [];
          return (
            <View key={field.key} style={{ gap: theme.spacing.sm }}>
              <Text variant="heading" accessibilityRole="header">
                {field.label}
              </Text>
              {rows.length === 0 && <Text tone="muted">None added.</Text>}
              {rows.map((row, index) => (
                <View
                  key={index}
                  style={{
                    paddingHorizontal: theme.spacing.md,
                    paddingVertical: theme.spacing.xs,
                    borderRadius: theme.radius.md,
                    backgroundColor: theme.colors.surfaceAlt,
                  }}
                >
                  {subs.map((sub) => (
                    <DetailRow key={sub.key} label={sub.label} value={row[sub.key]} />
                  ))}
                </View>
              ))}
            </View>
          );
        })}

        <View>
          <DetailRow label="Created" value={formatDateTime(item.createdAt)} />
          <DetailRow label="Updated" value={formatDateTime(item.updatedAt)} />
        </View>
      </SheetBody>
    </Sheet>
  );
}
