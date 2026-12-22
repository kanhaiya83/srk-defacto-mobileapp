import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { originSourceLabel, useInitialStock, type InitialStockEntry } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { SummaryStrip } from '@/components/summary-strip';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { DeleteInitialStock } from '@/features/stock/delete-initial-stock';
import { entryTitle, gradesOf, lineNo, totalsOf, usedOfLine } from '@/features/stock/initial-stock';
import { StockTags } from '@/features/stock/stock-tags';
import { useGoBack } from '@/hooks/use-go-back';
import { useModulePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatDateTime, formatNumber, refId } from '@/lib/format';
import { useTheme } from '@/theme';

/** One old lot: where it lies, and each of its grades. */
export default function InitialStockDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const goBack = useGoBack('/operations/initial-stock');
  const lookups = useMasterLookups();
  const { canUpdate, canDelete } = useModulePermissions('initial-stock');
  const { data: entry, error, refetch } = useInitialStock(id);
  const [deleting, setDeleting] = useState<InitialStockEntry | null>(null);

  if (!entry) {
    return (
      <Screen>
        <Header title="Initial stock" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading initial stock…" />
        )}
      </Screen>
    );
  }

  const totals = totalsOf(entry);
  const location = refId(entry.location_id);

  return (
    <Screen>
      <Header title={entryTitle(entry)} subtitle={formatDate(entry.date)} onBack={goBack} />
      <Body>
        <Card>
          <DetailRow label="Commodity" value={lookups.commodityName(refId(entry.commodity_id))} emphasis />
          <DetailRow label="Company" value={lookups.companyName(refId(entry.company_id))} />
          <DetailRow label="Company group" value={lookups.companyGroupName(refId(entry.company_group_id))} />
          <DetailRow label="Warehouse" value={lookups.locationName(location)} />
          <DetailRow label="Sub-location" value={lookups.subLocationName(location, entry.sub_location_id)} />
          <DetailRow label="Source" value={originSourceLabel(entry.source)} />
          <DetailRow label="Bags used" value={formatNumber(totals.used)} />
          {!!entry.remarks && <DetailRow label="Remarks" value={entry.remarks} />}
          <DetailRow label="Created" value={formatDateTime(entry.createdAt)} />
          <DetailRow label="Updated" value={formatDateTime(entry.updatedAt)} />
        </Card>

        <SummaryStrip bags={totals.bags} weight={totals.weight} amount={totals.amount} />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Grades (${entry.lines.length})`} />
          {entry.lines.map((line) => (
            <Card key={line._id}>
              <View style={{ gap: 4, marginBottom: theme.spacing.sm }}>
                <Text variant="bodyStrong">
                  {`#${lineNo(entry, line)} · ${lookups.gradeName(refId(line.grade_id))}`}
                </Text>
                <Text variant="caption" tone="muted">
                  {lookups.bagConfigName(refId(line.bag_type_id))}
                </Text>
                {!!line.stock_ledger_id && <StockTags id={refId(line.stock_ledger_id)} entryNo={lineNo(entry, line)} />}
              </View>
              <DetailRow label="Bags" value={formatNumber(line.bags)} emphasis />
              <DetailRow label="Bags used" value={formatNumber(usedOfLine(line).bags)} />
              <DetailRow label="Weight" value={`${formatNumber(line.weight)} kg`} />
              <DetailRow label="Amount" value={formatCurrency(line.amount)} />
              {!!line.remarks && <DetailRow label="Remarks" value={line.remarks} />}
            </Card>
          ))}
        </View>

        <Card>
          <SectionHeader title="Memos" caption="Photos, videos, voice notes and notes, for the lot or one grade" />
          <ScopeMemos
            scopeType="INITIAL_STOCK"
            scopeId={entry._id}
            title={entryTitle(entry)}
            grades={gradesOf(entry, (gradeId) => lookups.gradeName(gradeId))}
          />
        </Card>
      </Body>
      {(canUpdate || canDelete) && (
        <ActionBar>
          {canDelete && (
            <Button
              label="Delete"
              icon="trash-outline"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => setDeleting(entry)}
            />
          )}
          {canUpdate && (
            <Button
              label="Edit"
              icon="create-outline"
              style={{ flex: 1 }}
              onPress={() => router.push(`/operations/initial-stock/form?id=${entry._id}`)}
            />
          )}
        </ActionBar>
      )}
      <DeleteInitialStock entry={deleting} onClose={() => setDeleting(null)} onDeleted={goBack} />
    </Screen>
  );
}
