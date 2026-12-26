'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';

/**
 * Which record's detail panel is open, seeded from `?<param>=<id>` so links like
 * `/deals?deal=<id>` land with that record open. Once the user picks or closes a
 * record, their choice wins over the URL, until a link asks for a record again.
 *
 * Uses useSearchParams, so the calling page must render under a <Suspense> boundary.
 */
export function useQuerySelection(param: string): [string | null, (id: string | null) => void] {
  const requested = useSearchParams().get(param);
  // `over` is the request the choice replaced; any other request is a new one.
  const [chosen, setChosen] = useState<{ id: string | null; over: string | null } | null>(null);
  // The answered request has left the URL, so the same record can be asked for again.
  if (chosen?.over && requested === null) setChosen({ id: chosen.id, over: null });

  const choose = (id: string | null) => {
    setChosen({ id, over: requested });
    if (requested === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(null, '', url);
  };
  return [chosen && (requested === null || requested === chosen.over) ? chosen.id : requested, choose];
}
