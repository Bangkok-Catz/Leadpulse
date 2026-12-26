'use client';

import { createContext, useContext } from 'react';

/** Opens the find-or-add box (components/FindOrAdd.tsx) from anywhere. */
export const FindContext = createContext<{ openFind: () => void }>({ openFind: () => {} });
export const useFind = () => useContext(FindContext);
