import { useCallback, useEffect, useState } from 'react';

/** Carga datos al montar y permite repetir la carga. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    setFailed(false);
    try {
      setData(await load());
    } catch (error) {
      console.warn('[support] No se pudo cargar', error);
      setFailed(true);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, failed, reload };
}
