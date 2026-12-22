import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { msUntilNextISTMidnight, todayIST, type Day } from '@/lib/ist-date';

/** Today's IST day, moving on by itself at IST midnight. */
export function useTodayIST(): Day {
  const [today, setToday] = useState<Day>(() => todayIST());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setToday(todayIST());
        schedule();
      }, msUntilNextISTMidnight() + 1000);
    };
    schedule();
    // Timers stop while the phone sleeps; check again when the app is reopened.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(todayIST());
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return today;
}
