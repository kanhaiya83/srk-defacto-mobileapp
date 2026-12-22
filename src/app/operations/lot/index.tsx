import { useRouter } from 'expo-router';

import { Fab } from '@/components/list-screen';
import { Header, Screen } from '@/components/ui/screen';
import { LotList } from '@/features/stock/lot-list';
import { useModulePermissions } from '@/hooks/use-permissions';

/** Lot input: what each lot takes from its pre-lot. */
export default function LotInputScreen() {
  const router = useRouter();
  const { canCreate } = useModulePermissions('lot');
  const add = canCreate ? () => router.push('/operations/lot/form') : undefined;
  return (
    <Screen>
      <Header title="Lot Input" subtitle="Bags going from pre-lots into processing" />
      <LotList
        storageKey="lots"
        openLabel="Edit"
        onOpen={(lot) => router.push(`/operations/lot/form?id=${lot._id}`)}
        onAdd={add}
        deletable
      />
      {add && <Fab onPress={add} label="New lot" />}
    </Screen>
  );
}
