import { useState } from 'react';

import { Segmented } from '@/components/ui/misc';
import { Header, Screen } from '@/components/ui/screen';
import { CreatedInwards } from '@/features/operations/created-inwards';
import { useMasterLookups } from '@/features/operations/lookups';
import { PendingInwards } from '@/features/operations/pending-inwards';
import { usePermissions } from '@/hooks/use-permissions';

type Tab = 'pending' | 'created';

/**
 * Inward entry: received goods on their way to billed stock, and the stock
 * already made from them.
 */
export default function InwardEntryScreen() {
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  // What is pending is worked out from the GRNs.
  const seesPending = can('grn:read');
  const [tab, setTab] = useState<Tab>(seesPending ? 'pending' : 'created');

  const tabs = seesPending && (
    <Segmented<Tab>
      value={tab}
      onChange={setTab}
      options={[
        { value: 'pending', label: 'Pending inward' },
        { value: 'created', label: 'Created inwards' },
      ]}
    />
  );

  return (
    <Screen>
      <Header title="Inward Entry" subtitle="Bill received goods and put them into stock" />
      {tab === 'pending' ? (
        <PendingInwards lookups={lookups} header={tabs} />
      ) : (
        <CreatedInwards lookups={lookups} header={tabs} />
      )}
    </Screen>
  );
}
