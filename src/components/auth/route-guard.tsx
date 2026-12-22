import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';

import { EmptyState } from '@/components/ui/feedback';
import { Header, Screen } from '@/components/ui/screen';
import { permissionsForRoute } from '@/config/route-permissions';
import { usePermissions } from '@/hooks/use-permissions';

/**
 * Stands in front of every screen in the root stack. A screen the user may not
 * open is never mounted, so none of its requests are sent.
 */
export function RouteGuard({ name, params, children }: { name: string; params?: object; children: ReactNode }) {
  const router = useRouter();
  const { user, canAny } = usePermissions();
  const needed = permissionsForRoute(name, params as Record<string, unknown>);

  // Signed out: AuthProvider is already on its way to the sign-in screen.
  if (needed === null || !user || canAny(...needed)) return <>{children}</>;

  return (
    <Screen>
      <Header title="No access" />
      <EmptyState
        icon="lock-closed-outline"
        title="You don’t have access to this screen"
        description="Your role does not include it. Ask an administrator if you think that is wrong."
        actionLabel="Go to Home"
        actionIcon="home-outline"
        onAction={() => router.dismissTo('/')}
      />
    </Screen>
  );
}
