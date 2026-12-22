import { useState } from 'react';
import { View } from 'react-native';

import { MOVEMENT_LABEL, yearExcel } from './exports';
import { fmtCurrency } from './helpers';
import { currentFy, recentFys } from './period';
import { useUnits } from './use-units';
import { FY_MOVEMENTS, fyLabel, useFinancialYearReport, type FyMovement, type Qty } from '@/api/inventory-reports-api';
import { getErrorMessage } from '@/api/request';
import { PagedCards } from '@/components/paged-cards';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field } from '@/components/ui/field';
import { DetailRow, Segmented } from '@/components/ui/misc';
import { Select } from '@/components/ui/select';
import { Text } from '@/components/ui/text';
import { ExportButton } from '@/features/export/export-button';
import type { MasterLookups } from '@/features/operations/lookups';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

type Metric = 'bags' | 'weight' | 'amount';
const RECEIPTS: FyMovement[] = ['inward', 'opening_entry', 'lot_output', 'transfer_in'];

/** Stock over one financial year: what there was, what came and went, and what is left. */
export function YearTab({ lookups }: { lookups: MasterLookups }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [fy, setFy] = useState(currentFy());
  const [group, setGroup] = useState('');
  const [commodity, setCommodity] = useState('');
  const [metric, setMetric] = useState<Metric>('bags');
  const { data, error, isFetching, refetch } = useFinancialYearReport({
    fy,
    company_group_id: group || undefined,
    commodity_id: commodity || undefined,
  });

  const show = (qty: Qty) =>
    metric === 'bags' ? formatNumber(qty.bags) : metric === 'weight' ? weight(qty.weight) : fmtCurrency(qty.amount);
  const whole = (qty: Qty) => `${formatNumber(qty.bags)} bags · ${weight(qty.weight)} · ${fmtCurrency(qty.amount)}`;
  const scope = [
    group ? lookups.companyGroupName(group) : 'All company groups',
    commodity ? lookups.commodityName(commodity) : 'All commodities',
  ].join(' · ');

  return (
    <View style={{ gap: theme.spacing.lg }}>
      <View style={{ gap: theme.spacing.md }}>
        <Field label="Financial year">
          <Select
            value={String(fy)}
            options={recentFys(data?.years).map((year) => ({ value: String(year), label: fyLabel(year) }))}
            onChange={(year) => setFy(Number(year))}
            title="Financial year"
          />
        </Field>
        <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
          <Field label="Company group" style={{ flex: 1 }}>
            <Select
              value={group}
              options={lookups.companyGroupOptions}
              onChange={setGroup}
              title="Company group"
              placeholder="All"
              clearable
            />
          </Field>
          <Field label="Commodity" style={{ flex: 1 }}>
            <Select
              value={commodity}
              options={lookups.commodityOptions}
              onChange={setCommodity}
              title="Commodity"
              placeholder="All"
              clearable
            />
          </Field>
        </View>
        <Text variant="caption" tone="muted">
          Each movement counts on its own date. Value is what the stock cost, before GST.
        </Text>
        <View style={{ alignItems: 'flex-start' }}>
          <ExportButton
            what="financial year report"
            disabled={!data || isFetching}
            excel={() => yearExcel(data!, scope)}
          />
        </View>
      </View>

      {!data ? (
        error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading report…" />
        )
      ) : (
        <>
          <Card>
            <SectionHeader title={data.label} caption={scope} />
            <Balance label={`On 1 April ${data.fy}`} value={whole(data.totals.opening)} />
            {FY_MOVEMENTS.filter((key) => data.totals[key].bags || data.totals[key].weight).map((key) => (
              <Balance
                key={key}
                label={`${RECEIPTS.includes(key) ? '+' : '−'} ${MOVEMENT_LABEL[key]}`}
                value={whole(data.totals[key])}
              />
            ))}
            <Balance label={`On 31 March ${data.fy + 1}`} value={whole(data.totals.closing)} strong />
          </Card>
          <Segmented<Metric>
            value={metric}
            onChange={setMetric}
            options={[
              { value: 'bags', label: 'Bags' },
              { value: 'weight', label: 'Weight' },
              { value: 'amount', label: 'Value' },
            ]}
          />
          <PagedCards
            items={data.lines}
            keyOf={(line) => `${line.commodity_id}:${line.grade_id}`}
            empty={`No stock in ${data.label}.`}
            placeholder="Search commodity, grade…"
            searchFields={(line) => [line.commodity_name, line.grade_name]}
            render={(line) => (
              <Card>
                <Text variant="bodyStrong">{`${line.commodity_name || '—'} · ${line.grade_name || '—'}`}</Text>
                <DetailRow label="Opening" value={show(line.opening)} />
                {FY_MOVEMENTS.filter((key) => line[key].bags || line[key].weight).map((key) => (
                  <DetailRow
                    key={key}
                    label={`${RECEIPTS.includes(key) ? '+' : '−'} ${MOVEMENT_LABEL[key]}`}
                    value={show(line[key])}
                  />
                ))}
                <DetailRow label="Closing" value={show(line.closing)} emphasis />
              </Card>
            )}
          />
        </>
      )}
    </View>
  );
}

function Balance({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View accessible style={{ paddingVertical: 7, gap: 1 }}>
      <Text variant={strong ? 'label' : 'caption'} tone={strong ? 'default' : 'muted'}>
        {label}
      </Text>
      <Text variant={strong ? 'bodyStrong' : 'body'} numeric>
        {value}
      </Text>
    </View>
  );
}
