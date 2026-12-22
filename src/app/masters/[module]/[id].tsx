import { useLocalSearchParams } from 'expo-router';

import { getErrorMessage } from '@/api/request';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { MasterFields } from '@/features/masters/master-form';
import { useReferenceNames } from '@/features/masters/reference';
import { getMasterConfig, type MasterConfig } from '@/features/masters/registry';
import { useMasterForm } from '@/features/masters/use-master-form';
import { useResourceItem, type MasterRecord } from '@/features/masters/use-resource';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useGoBack } from '@/hooks/use-go-back';

/** Create/edit screen for every master. */
export default function MasterFormRoute() {
  const { module, id } = useLocalSearchParams<{ module: string; id: string }>();
  const config = getMasterConfig(module);

  if (!config || (id === 'new' && config.editOnly)) {
    return (
      <Screen>
        <Header title="Not found" />
        <EmptyState
          icon="help-circle-outline"
          title="Unknown master"
          description="This link does not lead to a form."
        />
      </Screen>
    );
  }
  return <MasterFormScreen key={`${config.key}:${id}`} config={config} id={id} />;
}

function MasterFormScreen({ config, id }: { config: MasterConfig; id: string }) {
  const goBack = useGoBack(`/masters/${config.key}`);
  const isNew = id === 'new';
  const existing = useResourceItem<MasterRecord>(config.resource, isNew ? null : id);
  const names = useReferenceNames(config.references ?? []);

  const form = useMasterForm({
    config,
    record: isNew ? null : existing.data,
    onSaved: () => {
      allowLeave();
      goBack();
    },
  });
  const { allowLeave, dialog } = useDiscardGuard(form.dirty && !form.saving);

  const title = isNew ? `New ${config.noun}` : `Edit ${config.noun}`;

  if (!isNew && !existing.data) {
    return (
      <Screen>
        <Header title={title} />
        {existing.isError ? (
          <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
        ) : (
          <Loading label="Loading record…" />
        )}
      </Screen>
    );
  }

  return (
    <Screen edges={['top']}>
      <Header
        title={title}
        subtitle={isNew || !existing.data ? config.description : config.primary(existing.data, names)}
      />

      <Body>
        <MasterFields config={config} form={form} />
      </Body>

      <ActionBar>
        <Button
          label="Cancel"
          variant="outline"
          style={{ flex: 1 }}
          disabled={form.saving}
          onPress={goBack}
        />
        <Button
          label={isNew ? `Add ${config.noun}` : 'Save changes'}
          style={{ flex: 2 }}
          loading={form.saving}
          onPress={form.submit}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
