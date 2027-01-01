import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';

// Keep the last good registry mounted. A local save, navigation or editor
// opening invalidates any older read, even if the transport ignores abort.
export default function useCashRefresh(active, paused, raw, setRegistry) {
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const refresh = useRef(null);
  const suspendedRegistry = useRef(null);

  useEffect(() => {
    const resume = suspendedRegistry.current === raw;
    suspendedRegistry.current = null;
    setLoading(false);
    if (!active || paused || !raw) {
      suspendedRegistry.current = raw;
      if (!active || !raw) setFailed(false);
      return;
    }

    let disposed = false;
    let request = null;
    async function read() {
      if (request || document.hidden) return;
      const controller = new AbortController();
      request = controller;
      setLoading(true);
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const next = await api.getRentals(controller.signal);
        if (disposed) return;
        if (controller.signal.aborted || next.company_id !== raw.company_id ||
            next.operator_id !== raw.operator_id) {
          setFailed(true);
          return;
        }
        setFailed(false);
        setRegistry(current => current === raw ? next : current);
      } catch {
        if (!disposed) setFailed(true);
      } finally {
        clearTimeout(timeout);
        request = null;
        if (!disposed) setLoading(false);
      }
    }
    refresh.current = read;
    // A direct visit already has a fresh initial GET. Recheck a registry
    // inherited from another section or from before a modal was opened.
    if (resume) read();
    const timer = setInterval(read, 15000);
    window.addEventListener('focus', read);
    window.addEventListener('online', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      disposed = true;
      refresh.current = null;
      request?.abort();
      clearInterval(timer);
      window.removeEventListener('focus', read);
      window.removeEventListener('online', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [active, paused, raw, setRegistry]);

  return { failed, loading, refresh: () => refresh.current?.() };
}
