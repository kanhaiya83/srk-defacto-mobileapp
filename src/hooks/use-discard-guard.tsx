import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ConfirmSheet } from '@/components/ui/sheet';

interface LeaveEvent {
  preventDefault: () => void;
  data: { action: unknown };
}

interface GuardedNavigation {
  addListener: (type: 'beforeRemove', callback: (e: LeaveEvent) => void) => () => void;
  dispatch: (action: unknown) => void;
}

/**
 * Asks before unsaved work is dropped — by the header's back button, the
 * phone's back button or swipe, or an action on the screen itself (`guard`).
 *
 * `allowLeave` lets the next exit through; call it after a successful save.
 */
export function useDiscardGuard(dirty: boolean, discard?: () => void) {
  const navigation = useNavigation() as unknown as GuardedNavigation;
  const pending = useRef<(() => void) | null>(null);
  const allowed = useRef(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    allowed.current = false;
    return navigation.addListener('beforeRemove', (e) => {
      if (allowed.current) return;
      e.preventDefault();
      pending.current = () => navigation.dispatch(e.data.action);
      setOpen(true);
    });
  }, [dirty, navigation]);

  const guard = useCallback(
    (action: () => void) => {
      if (!dirty) {
        action();
        return;
      }
      pending.current = action;
      setOpen(true);
    },
    [dirty]
  );

  const allowLeave = useCallback(() => {
    allowed.current = true;
  }, []);

  const dialog = (
    <ConfirmSheet
      open={open}
      onClose={() => {
        pending.current = null;
        setOpen(false);
      }}
      onConfirm={() => {
        const action = pending.current;
        pending.current = null;
        allowed.current = true;
        setOpen(false);
        discard?.();
        action?.();
      }}
      icon="alert-circle-outline"
      title="Discard unsaved changes?"
      description="You have changes that are not saved yet. Save them first, or discard them and continue."
      confirmLabel="Discard changes"
    />
  );

  return { guard, allowLeave, dialog };
}
