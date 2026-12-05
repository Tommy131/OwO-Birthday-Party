import { useEffect, useRef, useState } from "react";

/**
 * Counts the times the cake countdown reached zero while this page watched it. A page opened
 * after the moment starts at zero, so the show is not replayed at every reload.
 */
export function useCakeArrival(remaining: number | null): number {
  const [arrivals, setArrivals] = useState(0);
  const previous = useRef<number | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = remaining;
    if (remaining === 0 && before !== null && before > 0) setArrivals((n) => n + 1);
  }, [remaining]);

  return arrivals;
}
