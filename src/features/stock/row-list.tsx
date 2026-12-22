import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { QuantitySheet, type QuantitySheetProps } from './quantity-sheet';
import { floorOf, takenByEntry, valueOf, type StockRow, type StockSource } from './rows';
import { StockTags } from './stock-tags';
import type { StockRows } from './use-stock-rows';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { Field } from '@/components/ui/field';
import { Text } from '@/components/ui/text';
import type { Qty } from '@/lib/edit-modes';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/**
 * What may be done to the rows:
 * - `edit`: anything, for rows not saved yet;
 * - `reduce`: take bags out of saved rows, or delete them;
 * - `date`: only the day of each row;
 * - `read`: nothing.
 */
export type RowMode = 'edit' | 'reduce' | 'date' | 'read';

const NONE = new Map<string, Qty>();

/** The rows of a pre-lot, a lot, a transfer or an outward, with what this mode of editing allows. */
export function RowList({
  title,
  caption,
  mode,
  rows,
  editor,
  stock,
  used = NONE,
  from,
  empty,
  usedBy = 'Lots have used',
  noDate,
  footer,
}: {
  title: string;
  caption?: string;
  mode: RowMode;
  /** The rows to show; the editor may hold more. */
  rows: StockRow[];
  editor?: StockRows;
  stock: StockSource[];
  /** Bags of each entry that later steps have used, and so have to stay. */
  used?: Map<string, Qty>;
  from?: QuantitySheetProps['from'];
  empty?: string;
  /** Who the bags in `used` went to, as the start of a sentence. */
  usedBy?: string;
  /** The rows have no day of their own. */
  noDate?: boolean;
  /** More about a row, at the foot of its card. */
  footer?: (row: StockRow) => ReactNode;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState<StockRow | null>(null);
  const counted = editor ? rows.filter((row) => !editor.isRemoved(row)) : rows;
  const total = takenByEntry(counted.map((row) => ({ ...row, ledger: '' }))).get('');
  const entryOf = (row: StockRow) => stock.find((entry) => entry.id === row.ledger);
  const nameOf = (row: StockRow) => {
    const entry = entryOf(row);
    return entry ? `#${entry.entryNo} · ${entry.grade}` : 'Stock entry';
  };

  const limitsOf = (row: StockRow): Pick<QuantitySheetProps, 'max' | 'min' | 'from'> => {
    const floor = floorOf(row, editor!.kept, used);
    const min = floor.bags > 0 || floor.weight > 0 ? { ...floor, reason: `${usedBy} this entry` } : undefined;
    if (mode === 'reduce') return { max: editor!.savedRow(row) ?? row, min };
    const left = entryOf(row)?.left ?? row;
    const others = takenByEntry(editor!.kept.filter((other) => other.key !== row.key)).get(row.ledger);
    return {
      max: { bags: left.bags - (others?.bags ?? 0), weight: left.weight - (others?.weight ?? 0) },
      min,
      from,
    };
  };

  return (
    <View style={{ gap: theme.spacing.md }}>
      <SectionHeader title={title} caption={caption} />
      {rows.length === 0 && (
        <Card>
          <Text tone="muted">{empty ?? 'Nothing here yet.'}</Text>
        </Card>
      )}
      {!!total && rows.length > 1 && (
        <SummaryStrip bags={total.bags} weight={total.weight} amount={valueOf(counted, stock)} />
      )}
      {rows.map((row) => {
        const entry = entryOf(row);
        const name = nameOf(row);
        const removed = editor?.isRemoved(row) ?? false;
        const base = mode === 'reduce' ? editor?.savedRow(row) : undefined;
        const reduced = base && (row.bags < base.bags || row.weight < base.weight - 0.005);
        const changing = mode === 'reduce' || mode === 'edit';
        const usedHere = changing ? used.get(row.ledger) : undefined;
        const floor = usedHere && !removed ? floorOf(row, editor!.kept, used) : undefined;
        const canDelete = !floor || (floor.bags <= 0 && floor.weight <= 0.01);

        return (
          <Card
            key={row.key}
            style={removed || reduced ? { borderColor: theme.colors.danger, borderWidth: 1.5 } : undefined}
          >
            <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text variant="bodyStrong" style={removed ? styles.struck : undefined}>
                  {name}
                </Text>
                {!!(entry?.company || entry?.place) && (
                  <Text variant="caption" tone="muted">
                    {[entry.company, entry.place].filter(Boolean).join(' · ')}
                  </Text>
                )}
                <Text numeric style={removed ? styles.struck : undefined}>
                  {`${formatNumber(row.bags)} bags · ${formatNumber(row.weight)} kg`}
                </Text>
                <Text variant="caption" tone="muted" numeric>
                  {[
                    row.bags > 0 && `${formatNumber(row.weight / row.bags)} kg each`,
                    entry && entry.rate > 0 && `${formatCurrency(entry.rate)}/kg`,
                    mode !== 'date' && !noDate && formatDate(row.date),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {reduced && !removed && (
                  <Text variant="caption" tone="danger">
                    {`Was ${formatNumber(base.bags)} bags, ${formatNumber(base.weight)} kg`}
                  </Text>
                )}
                {!!usedHere && (
                  <Text variant="caption" tone="muted">
                    {`${usedBy} ${formatNumber(usedHere.bags)} bags of this entry`}
                  </Text>
                )}
                {removed && <Badge label="Will be deleted" tone="danger" style={{ marginTop: 4 }} />}
                {entry && (
                  <StockTags id={entry.id} entryNo={entry.entryNo} source={entry.source} lotRef={entry.lotRef} />
                )}
              </View>
              {changing &&
                (removed ? (
                  <Button
                    label="Undo"
                    accessibilityLabel={`Keep ${name}`}
                    icon="arrow-undo"
                    variant="outline"
                    size="sm"
                    onPress={() => editor!.toggleRemoved(row.key)}
                  />
                ) : (
                  <View style={{ flexDirection: 'row' }}>
                    <IconButton
                      icon="create-outline"
                      size={44}
                      accessibilityLabel={`${mode === 'reduce' ? 'Reduce' : 'Change'} ${name}`}
                      onPress={() => setOpen(row)}
                    />
                    <IconButton
                      icon="trash-outline"
                      size={44}
                      tone="danger"
                      disabled={!canDelete}
                      accessibilityLabel={
                        canDelete
                          ? `Remove ${name}`
                          : `${name} cannot be removed, ${usedBy.toLowerCase()} it. Reduce it instead`
                      }
                      onPress={() => (mode === 'reduce' ? editor!.toggleRemoved(row.key) : editor!.drop(row.key))}
                    />
                  </View>
                ))}
            </View>
            {footer?.(row)}
            {mode === 'date' && (
              <Field label={`Date of ${name}`} style={{ marginTop: theme.spacing.md }}>
                <DateField
                  value={row.date}
                  min={from?.day}
                  onChange={(date) => date && editor!.change(row.key, { date })}
                />
              </Field>
            )}
          </Card>
        );
      })}

      {open && (
        <QuantitySheet
          title={`${mode === 'reduce' ? 'Reduce' : 'Change'} ${nameOf(open)}`}
          subtitle={[entryOf(open)?.company, entryOf(open)?.place].filter(Boolean).join(' · ')}
          initial={open}
          noDate={noDate || mode === 'reduce'}
          {...limitsOf(open)}
          submitLabel="Done"
          onSubmit={(quantity) => editor!.change(open.key, quantity)}
          onClose={() => setOpen(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ struck: { textDecorationLine: 'line-through', opacity: 0.7 } });
