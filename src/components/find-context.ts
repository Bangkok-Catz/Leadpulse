'use client';

import { createContext, useContext } from 'react';

interface FindActions {
  /** the find-or-add box */
  openFind: () => void;
  /** the new deal form; without an account it asks who first */
  openDeal: (companyId?: string) => void;
}

/** Opens find-or-add and the new deal form (components/FindOrAdd.tsx) from anywhere. */
export const FindContext = createContext<FindActions>({ openFind: () => {}, openDeal: () => {} });
export const useFind = () => useContext(FindContext);
