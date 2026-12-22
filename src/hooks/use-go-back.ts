import { useRouter } from 'expo-router';
import { useCallback } from 'react';

/**
 * Goes back, or to `parent` when the screen was opened from a link and there is
 * nothing to go back to.
 */
export function useGoBack(parent: string) {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(parent as never);
  }, [router, parent]);
}
