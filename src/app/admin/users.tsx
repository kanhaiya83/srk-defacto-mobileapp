import { keepPreviousData } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  useCreateUser,
  useDeleteUser,
  useResetUserPassword,
  useRoles,
  useSetUserStatus,
  useUpdateUser,
  useUsers,
} from '@/api/admin-queries';
import { getErrorMessage } from '@/api/request';
import { PasswordStrength } from '@/components/auth/password-strength';
import { ActionSheet, Fab, ListBody, Pager } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/field';
import { Callout, SwitchRow } from '@/components/ui/misc';
import { Select } from '@/components/ui/select';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet, Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useModulePermissions } from '@/hooks/use-permissions';
import { formatDateTime } from '@/lib/format';
import { isPasswordValid } from '@/lib/password-policy';
import { useAuthStore } from '@/store/auth-store';
import type { ManagedUser } from '@/types/auth';
import { useTheme } from '@/theme';

type Filter = 'all' | 'active' | 'inactive';

const PAGE_SIZE = 25;

interface UserForm {
  id?: string;
  name: string;
  username: string;
  email: string;
  role: string;
  isActive: boolean;
  sendWelcomeEmail: boolean;
  ownPassword: boolean;
  password: string;
}

const NEW_USER: UserForm = {
  name: '',
  username: '',
  email: '',
  role: '',
  isActive: true,
  sendWelcomeEmail: true,
  ownPassword: false,
  password: '',
};

const roleNameOf = (user: ManagedUser) => (typeof user.role === 'string' ? '—' : user.role.name);

/** Holds a value back until typing pauses, so each key is not its own request. */
function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * User administration. Everyone starts on a temporary password — generated, or
 * chosen here — and must replace it at first sign-in.
 */
export default function UsersScreen() {
  const currentUser = useAuthStore((s) => s.user);
  const { canCreate, canUpdate, canDelete } = useModulePermissions('user');

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search.trim());

  const list = useUsers(
    {
      page,
      limit: PAGE_SIZE,
      search: debounced || undefined,
      isActive: filter === 'all' ? undefined : filter === 'active',
    },
    { placeholderData: keepPreviousData }
  );
  const setStatus = useSetUserStatus();
  const resetPassword = useResetUserPassword();
  const remove = useDeleteUser();

  const [form, setForm] = useState<UserForm | null>(null);
  const [menuFor, setMenuFor] = useState<ManagedUser | null>(null);
  const [deleteFor, setDeleteFor] = useState<ManagedUser | null>(null);
  const [resetFor, setResetFor] = useState<ManagedUser | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);

  const users = list.data?.data ?? [];
  const meta = list.data?.meta;
  const menuIsSelf = menuFor?._id === currentUser?.id;

  const openCreate = () => setForm(NEW_USER);
  const openEdit = (user: ManagedUser) =>
    setForm({
      ...NEW_USER,
      id: user._id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: typeof user.role === 'string' ? user.role : user.role._id,
      isActive: user.isActive,
    });

  const doReset = async () => {
    if (!resetFor) return;
    try {
      const result = await resetPassword.mutateAsync({ id: resetFor._id, payload: { notifyUser: true } });
      setResetFor(null);
      toast.success('Password reset', {
        description: result.message ?? 'A new temporary password has been emailed to the user.',
      });
    } catch {
      // Handled by the mutation's onError.
    }
  };

  const doDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      setDeleteFor(null);
    } catch {
      // Handled by the mutation's onError.
    }
  };

  return (
    <Screen>
      <Header
        title="Users"
        subtitle={meta ? `${meta.total} ${meta.total === 1 ? 'account' : 'accounts'}` : undefined}
      />

      <ListBody<ManagedUser, Filter>
        items={users}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(item) => item._id}
        query={search}
        onQueryChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Search name, username, email…"
        sortable={false}
        filters={[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Inactive' },
        ]}
        filterValue={filter}
        onFilterChange={(next) => {
          setFilter(next);
          setPage(1);
        }}
        emptyTitle="No users found"
        emptyDescription="Add the people who need access to the system."
        emptyActionLabel={canCreate ? 'Add user' : undefined}
        onEmptyAction={canCreate ? openCreate : undefined}
        footer={<Pager meta={meta} noun="users" onChange={setPage} />}
        renderItem={(item) => (
          <RecordCard
            title={item._id === currentUser?.id ? `${item.name} (you)` : item.name}
            subtitle={`${item.username} · ${item.email}`}
            icon="person-outline"
            badges={[
              item.isActive ? { label: 'Active', tone: 'success' } : { label: 'Inactive', tone: 'neutral' },
              ...(item.mustChangePassword ? [{ label: 'Pending reset', tone: 'warning' as const }] : []),
            ]}
            fields={[
              { label: 'Role', value: roleNameOf(item) },
              { label: 'Last login', value: item.lastLoginAt ? formatDateTime(item.lastLoginAt) : 'Never' },
            ]}
            onPress={canUpdate ? () => openEdit(item) : undefined}
            onMenu={canUpdate || canDelete ? () => setMenuFor(item) : undefined}
          />
        )}
      />

      {canCreate && <Fab label="Add user" onPress={openCreate} />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={[
          { label: 'Edit', icon: 'create-outline', disabled: !canUpdate, onPress: () => menuFor && openEdit(menuFor) },
          {
            label: 'Reset password',
            icon: 'key-outline',
            disabled: !canUpdate,
            onPress: () => menuFor && setResetFor(menuFor),
          },
          {
            label: menuFor?.isActive ? 'Deactivate' : 'Activate',
            icon: menuFor?.isActive ? 'pause-circle-outline' : 'play-circle-outline',
            disabled: !canUpdate || menuIsSelf,
            disabledReason: menuIsSelf ? 'You cannot deactivate yourself' : undefined,
            onPress: () => menuFor && setStatus.mutate({ id: menuFor._id, isActive: !menuFor.isActive }),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || menuIsSelf,
            disabledReason: menuIsSelf ? 'You cannot delete yourself' : undefined,
            onPress: () => menuFor && setDeleteFor(menuFor),
          },
        ]}
      />

      {form && <UserFormSheet initial={form} onClose={() => setForm(null)} onGenerated={setTemporaryPassword} />}
      <TemporaryPasswordSheet password={temporaryPassword} onClose={() => setTemporaryPassword(null)} />

      <ConfirmSheet
        open={resetFor !== null}
        onClose={() => setResetFor(null)}
        onConfirm={doReset}
        loading={resetPassword.isPending}
        tone="primary"
        icon="key-outline"
        confirmLabel="Reset password"
        title="Reset password?"
        description={`A new temporary password will be emailed to ${resetFor?.name}, and all their sessions will end.`}
      />

      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={doDelete}
        loading={remove.isPending}
        title={`Delete ${deleteFor?.name}?`}
        description="Their audit history is preserved, but they will no longer be able to sign in."
      />
    </Screen>
  );
}

function UserFormSheet({
  initial,
  onClose,
  onGenerated,
}: {
  initial: UserForm;
  onClose: () => void;
  onGenerated: (password: string) => void;
}) {
  const theme = useTheme();
  const roles = useRoles();
  const create = useCreateUser();
  const update = useUpdateUser();
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<UserForm>) => setForm((current) => ({ ...current, ...patch }));

  const isEdit = Boolean(form.id);
  const saving = create.isPending || update.isPending;
  const canSubmit = Boolean(
    form.name.trim() &&
    form.email.trim() &&
    form.role &&
    (isEdit || form.username.trim()) &&
    (!form.ownPassword || isPasswordValid(form.password))
  );

  const roleOptions = (roles.data ?? [])
    // A role switched off after it was given still shows on the people who have it.
    .filter((role) => role.isActive || role._id === initial.role)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((role) => ({
      value: role._id,
      label: role.name,
      description: role.isActive ? role.description || undefined : 'Inactive role',
    }));

  const submit = async () => {
    try {
      if (form.id) {
        await update.mutateAsync({
          id: form.id,
          payload: { name: form.name, email: form.email, role: form.role, isActive: form.isActive },
        });
      } else {
        const result = await create.mutateAsync({
          name: form.name,
          username: form.username,
          email: form.email,
          role: form.role,
          isActive: form.isActive,
          ...(form.ownPassword ? { password: form.password } : {}),
          sendWelcomeEmail: form.sendWelcomeEmail,
        });
        // Returned once, and only when it was not emailed.
        if (!form.sendWelcomeEmail && result.temporaryPassword) onGenerated(result.temporaryPassword);
      }
      onClose();
    } catch {
      // `admin-queries` already surfaces the error as a toast.
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={isEdit ? 'Edit user' : 'Create user'}
      subtitle={isEdit ? undefined : 'They must change their password at first sign-in'}
      footer={
        <>
          <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={onClose} />
          <Button
            label={isEdit ? 'Save changes' : 'Create user'}
            style={{ flex: 2 }}
            loading={saving}
            disabled={!canSubmit}
            onPress={submit}
          />
        </>
      }
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}
      >
        <Field label="Full name" required>
          <Input value={form.name} onChangeText={(name) => set({ name })} autoCapitalize="words" editable={!saving} />
        </Field>

        <Field label="Username" required hint={isEdit ? 'Username cannot be changed' : 'Used to sign in'}>
          <Input
            value={form.username}
            // Usernames are stored in lower case.
            onChangeText={(username) => set({ username: username.toLowerCase() })}
            placeholder="jdoe"
            autoCapitalize="none"
            autoCorrect={false}
            readOnly={isEdit}
          />
        </Field>

        <Field label="Email" required>
          <Input
            value={form.email}
            onChangeText={(email) => set({ email })}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>

        <Field label="Role" required>
          <Select
            value={form.role}
            options={roleOptions}
            onChange={(role) => set({ role })}
            placeholder="Select a role"
          />
        </Field>

        <SwitchRow
          label="Account is active"
          description="Inactive users cannot sign in"
          value={form.isActive}
          onValueChange={(isActive) => set({ isActive })}
        />

        {!isEdit && (
          <>
            <SwitchRow
              label="Email credentials to the user"
              description="When off, the temporary password is shown to you once"
              value={form.sendWelcomeEmail}
              onValueChange={(sendWelcomeEmail) => set({ sendWelcomeEmail })}
            />
            <SwitchRow
              label="Set the initial password myself"
              description="Otherwise a strong temporary password is generated"
              value={form.ownPassword}
              onValueChange={(ownPassword) => set({ ownPassword })}
            />
            {form.ownPassword && (
              <View style={{ gap: theme.spacing.md }}>
                <Field label="Temporary password" required>
                  <PasswordInput
                    value={form.password}
                    onChangeText={(password) => set({ password })}
                    autoComplete="new-password"
                  />
                </Field>
                <PasswordStrength value={form.password} />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

function TemporaryPasswordSheet({ password, onClose }: { password: string | null; onClose: () => void }) {
  const theme = useTheme();
  return (
    <Sheet
      open={password !== null}
      onClose={onClose}
      title="User created"
      footer={<Button label="Done" style={{ flex: 1 }} onPress={onClose} />}
    >
      <View style={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
        <Callout
          tone="warning"
          title="Share this temporary password securely"
          description="It will not be shown again, and the user must change it at first sign-in."
        />
        <View
          style={{
            padding: theme.spacing.lg,
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.surfaceAlt,
            alignItems: 'center',
          }}
        >
          <Text variant="title" numeric selectable>
            {password}
          </Text>
        </View>
        <Button
          label="Copy password"
          icon="copy-outline"
          variant="outline"
          fullWidth
          onPress={async () => {
            if (!password) return;
            await Clipboard.setStringAsync(password);
            toast.success('Copied to clipboard');
          }}
        />
      </View>
    </Sheet>
  );
}
