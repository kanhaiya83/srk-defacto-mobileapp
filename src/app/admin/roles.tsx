import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useCreateRole, useDeleteRole, usePermissionCatalogue, useRoles, useUpdateRole } from '@/api/admin-queries';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { Callout, CheckboxRow } from '@/components/ui/misc';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet, Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import {
  ALL_ACTIONS,
  CATEGORY_LABELS,
  groupModules,
  permissionsOf,
  restrictionPermission,
  toggleAction,
  toggleAll,
} from '@/features/admin/permission-matrix';
import { useModulePermissions } from '@/hooks/use-permissions';
import type { ModuleCategory, PermissionModule, Role } from '@/types/auth';
import { useTheme } from '@/theme';

type Editing = Role | 'new' | null;

const deleteLock = (role: Role) =>
  role.isSystem
    ? 'System roles cannot be deleted'
    : (role.userCount ?? 0) > 0
      ? `Still assigned to ${role.userCount} user${role.userCount === 1 ? '' : 's'}`
      : undefined;

export default function RolesScreen() {
  const roles = useRoles();
  const remove = useDeleteRole();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('role');

  const [editing, setEditing] = useState<Editing>(null);
  const [menuFor, setMenuFor] = useState<Role | null>(null);
  const [deleteFor, setDeleteFor] = useState<Role | null>(null);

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
      <Header title="Roles & Permissions" subtitle={roles.data ? `${roles.data.length} roles` : undefined} />

      <ListBody<Role>
        items={roles.data ?? []}
        isLoading={roles.isLoading}
        isError={roles.isError}
        errorMessage={roles.error ? getErrorMessage(roles.error) : undefined}
        onRefresh={() => void roles.refetch()}
        refreshing={roles.isRefetching}
        keyExtractor={(item) => item._id}
        searchFields={(item) => [item.name, item.description]}
        searchPlaceholder="Search roles…"
        sorts={[
          { key: 'name', label: 'Name', value: (item) => item.name },
          { key: 'users', label: 'Users', value: (item) => item.userCount ?? 0 },
        ]}
        emptyTitle="No roles yet"
        emptyDescription="A role bundles the permissions a group of people needs."
        emptyActionLabel={canCreate ? 'Add role' : undefined}
        onEmptyAction={canCreate ? () => setEditing('new') : undefined}
        renderItem={(item) => (
          <RecordCard
            title={item.name}
            subtitle={item.description || undefined}
            icon={item.isSystem ? 'lock-closed-outline' : 'shield-checkmark-outline'}
            badge={
              item.isSystem
                ? { label: 'System', tone: 'info' }
                : item.isActive
                  ? undefined
                  : { label: 'Inactive', tone: 'neutral' }
            }
            fields={[
              { label: 'Permissions', value: item.isSystem ? 'All' : item.permissions.length },
              { label: 'Users', value: item.userCount ?? 0 },
            ]}
            // System roles still open, so what they grant can be seen.
            onPress={() => setEditing(item)}
            onMenu={canUpdate || canDelete ? () => setMenuFor(item) : undefined}
          />
        )}
      />

      {canCreate && <Fab label="Add role" onPress={() => setEditing('new')} />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={[
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate || Boolean(menuFor?.isSystem),
            disabledReason: menuFor?.isSystem ? 'System roles always have full access' : undefined,
            onPress: () => menuFor && setEditing(menuFor),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || Boolean(menuFor && deleteLock(menuFor)),
            disabledReason: menuFor ? deleteLock(menuFor) : undefined,
            onPress: () => menuFor && setDeleteFor(menuFor),
          },
        ]}
      />

      {editing && (
        <RoleSheet
          role={editing === 'new' ? null : editing}
          readOnly={editing === 'new' ? !canCreate : !canUpdate || editing.isSystem}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={doDelete}
        loading={remove.isPending}
        title={`Delete the role “${deleteFor?.name}”?`}
        description="This cannot be undone."
      />
    </Screen>
  );
}

/**
 * The role editor. Built entirely from the server's module catalogue, so a
 * module added there appears here with no change to the app.
 *
 * The grid is one category at a time: with some 40 modules, an always-open one
 * is unusable on a phone.
 */
function RoleSheet({ role, readOnly, onClose }: { role: Role | null; readOnly: boolean; onClose: () => void }) {
  const theme = useTheme();
  const catalogue = usePermissionCatalogue();
  const create = useCreateRole();
  const update = useUpdateRole();

  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [permissions, setPermissions] = useState<string[]>(role?.permissions ?? []);
  const [openCategory, setOpenCategory] = useState<ModuleCategory | null>('master');

  const { categories, restrictions } = useMemo(() => groupModules(catalogue.data ?? []), [catalogue.data]);
  const selected = useMemo(
    () => new Set(role?.isSystem ? permissionsOf(categories.flatMap((group) => group.modules)) : permissions),
    [permissions, role?.isSystem, categories]
  );

  const saving = create.isPending || update.isPending;

  const submit = async () => {
    const payload = { name: name.trim(), description, permissions };
    try {
      if (role) await update.mutateAsync({ id: role._id, payload });
      else await create.mutateAsync(payload);
      onClose();
    } catch {
      // Surfaced by the mutation's onError.
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={!role ? 'Create role' : readOnly ? role.name : 'Edit role'}
      subtitle={role?.isSystem ? 'All permissions' : `${permissions.length} permissions granted`}
      footer={
        readOnly ? (
          <Button label="Close" variant="outline" style={{ flex: 1 }} onPress={onClose} />
        ) : (
          <>
            <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={onClose} />
            <Button
              label={role ? 'Save changes' : 'Create role'}
              style={{ flex: 2 }}
              loading={saving}
              disabled={!name.trim()}
              onPress={submit}
            />
          </>
        )
      }
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}
      >
        {role?.isSystem ? (
          <Callout
            tone="warning"
            title="This is a system role"
            description="It always has full access and cannot be modified."
          />
        ) : (
          !readOnly && (
            <Callout
              title="Choose exactly what this role may do"
              description="Changes take effect the next time an affected user signs in."
            />
          )
        )}

        <Field label="Role name" required>
          <Input
            value={name}
            onChangeText={setName}
            placeholder="e.g. Warehouse Supervisor"
            autoCapitalize="words"
            readOnly={readOnly}
          />
        </Field>
        <Field label="Description">
          <Input
            value={description}
            onChangeText={setDescription}
            placeholder="What is this role for?"
            readOnly={readOnly}
          />
        </Field>

        <Text variant="heading" accessibilityRole="header">
          Permissions
        </Text>
        {catalogue.isLoading && <Skeleton height={48} radius={theme.radius.md} />}
        {catalogue.isError && (
          <Callout
            tone="danger"
            title="Could not load the permission list"
            description={getErrorMessage(catalogue.error)}
          />
        )}

        {categories.map(({ category, modules }) => {
          const all = permissionsOf(modules);
          const granted = all.filter((permission) => selected.has(permission)).length;
          const isOpen = openCategory === category;
          return (
            <View key={category} style={{ gap: theme.spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${CATEGORY_LABELS[category]} ${granted} of ${all.length}`}
                  aria-expanded={isOpen}
                  onPress={() => setOpenCategory(isOpen ? null : category)}
                  style={({ pressed }) => ({
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.md,
                    minHeight: 48,
                    paddingHorizontal: theme.spacing.md,
                    borderRadius: theme.radius.md,
                    backgroundColor: pressed ? theme.colors.surfaceActive : theme.colors.surfaceAlt,
                  })}
                >
                  <Text variant="bodyStrong" style={{ flex: 1 }}>
                    {CATEGORY_LABELS[category]}
                  </Text>
                  <Badge
                    label={`${granted} of ${all.length}`}
                    tone={granted > 0 ? 'primary' : 'neutral'}
                    style={{ alignSelf: 'center' }}
                  />
                  <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={17} color={theme.colors.faintText} />
                </Pressable>
              </View>

              {isOpen && (
                <>
                  {!readOnly && (
                    <Button
                      label={granted === all.length ? 'Clear all' : 'Select all'}
                      accessibilityLabel={`${granted === all.length ? 'Clear' : 'Select'} all ${CATEGORY_LABELS[category]}`}
                      size="sm"
                      variant="ghost"
                      style={{ alignSelf: 'flex-end' }}
                      onPress={() => setPermissions(toggleAll(permissions, modules))}
                    />
                  )}
                  {modules.map((module) => (
                    <ModuleRow
                      key={module.key}
                      module={module}
                      selected={selected}
                      readOnly={readOnly}
                      permissions={permissions}
                      onChange={setPermissions}
                    />
                  ))}
                </>
              )}
            </View>
          );
        })}

        {/* Restrictions limit a user instead of granting access, so they sit
            apart, off by default and outside every "select all". */}
        {restrictions.length > 0 && !role?.isSystem && (
          <View
            style={{
              gap: theme.spacing.sm,
              padding: theme.spacing.md,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.warning,
            }}
          >
            <Text variant="bodyStrong" accessibilityRole="header">
              {CATEGORY_LABELS.restriction}
            </Text>
            <Text variant="caption" tone="muted">
              Turning one on limits users with this role. Super Admins are never limited.
            </Text>
            {restrictions.map((module) => {
              const permission = restrictionPermission(module);
              return (
                <CheckboxRow
                  key={module.key}
                  label={module.label}
                  description={module.description}
                  checked={permissions.includes(permission)}
                  disabled={readOnly}
                  onChange={(on) =>
                    setPermissions(on ? [...permissions, permission] : permissions.filter((p) => p !== permission))
                  }
                />
              );
            })}
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

function ModuleRow({
  module,
  selected,
  permissions,
  readOnly,
  onChange,
}: {
  module: PermissionModule;
  selected: Set<string>;
  permissions: string[];
  readOnly: boolean;
  onChange: (permissions: string[]) => void;
}) {
  const theme = useTheme();
  const hasAll = permissionsOf([module]).every((permission) => selected.has(permission));

  return (
    <View
      style={{
        gap: theme.spacing.xs,
        paddingLeft: theme.spacing.sm,
        paddingBottom: theme.spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text variant="label" style={{ flex: 1 }}>
          {module.label}
        </Text>
        {!readOnly && module.actions.length > 1 && (
          <Button
            label={hasAll ? 'None' : 'All'}
            accessibilityLabel={`${hasAll ? 'Remove' : 'Grant'} all on ${module.label}`}
            size="sm"
            variant="ghost"
            onPress={() => onChange(toggleAll(permissions, [module]))}
          />
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {ALL_ACTIONS.filter((action) => module.actions.includes(action)).map((action) => {
          const on = selected.has(`${module.key}:${action}`);
          return (
            <Pressable
              key={action}
              accessibilityRole="checkbox"
              aria-checked={on}
              aria-disabled={readOnly}
              accessibilityLabel={`${module.label} ${action}`}
              disabled={readOnly}
              onPress={() => onChange(toggleAction(permissions, module.key, action))}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                minHeight: 40,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.pill,
                borderWidth: 1,
                borderColor: on ? theme.colors.primary : theme.colors.borderStrong,
                backgroundColor: on ? theme.colors.primarySoft : 'transparent',
              }}
            >
              {on && <Ionicons name="checkmark" size={14} color={theme.colors.primary} />}
              <Text variant="label" tone={on ? 'primary' : 'muted'} style={{ textTransform: 'capitalize' }}>
                {action}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
