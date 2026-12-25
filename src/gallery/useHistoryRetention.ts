import { useEffect, useMemo, useState } from 'react';
import type { HistoryRecord } from '../shared/types';

const storageKey = 'x-media-library-history-days';
const dayMs = 24 * 60 * 60 * 1000;
export type HistoryDays = 0 | 30 | 90 | 365;

export function parseHistoryDays(value: string | null): HistoryDays {
  const days = Number(value);
  return days === 30 || days === 90 || days === 365 ? days : 0;
}

export function useHistoryRetention(history: HistoryRecord[]) {
  const [days, updateDays] = useState(() => parseHistoryDays(localStorage.getItem(storageKey)));
  const [now, setNow] = useState(Date.now);
  const retainedHistory = useMemo(() => history.filter(item =>
    !item.hidden && (!days || item.downloadedAt + days * dayMs > now)
  ).sort((a, b) => b.downloadedAt - a.downloadedAt), [history, days, now]);

  useEffect(() => {
    const sync = () => {
      updateDays(parseHistoryDays(localStorage.getItem(storageKey)));
      setNow(Date.now());
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) sync();
    };
    window.addEventListener('focus', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    const oldest = retainedHistory.at(-1);
    if (!days || !oldest) return;

    const delay = oldest.downloadedAt + days * dayMs - Date.now();
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(delay, 2_147_483_647)));
    return () => window.clearTimeout(timer);
  }, [days, retainedHistory]);

  const setDays = (value: HistoryDays) => {
    localStorage.setItem(storageKey, String(value));
    updateDays(value);
    setNow(Date.now());
  };

  return { days, setDays, retainedHistory };
}
