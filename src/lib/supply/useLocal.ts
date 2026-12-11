"use client";

import { useCallback, useEffect, useState } from "react";

/** Read local station data once mounted, with a reload for after a change. */
export function useLocal<T>(read: () => T): [T | null, () => void] {
  const [v, setV] = useState<T | null>(null);
  const reload = useCallback(() => setV(read()), [read]);
  // Station data lives in the browser (lib/local/kv): read it after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => reload(), [reload]);
  return [v, reload];
}
