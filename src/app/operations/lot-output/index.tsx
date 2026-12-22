import { useRouter } from 'expo-router';

import { Header, Screen } from '@/components/ui/screen';
import { LotList } from '@/features/stock/lot-list';

/** Lot output: what came out of each lot. */
export default function LotOutputListScreen() {
  const router = useRouter();
  return (
    <Screen>
      <Header title="Lot Output" subtitle="What came out of processing" />
      <LotList
        storageKey="lot-output"
        openLabel="Outputs"
        onOpen={(lot) => router.push(`/operations/lot-output/${lot._id}`)}
      />
    </Screen>
  );
}
