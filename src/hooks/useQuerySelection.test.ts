import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const nav = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(nav.query) }));

import { useQuerySelection } from './useQuerySelection';

beforeEach(() => {
  nav.query = '';
  // Next keeps useSearchParams in step with replaceState.
  vi.spyOn(window.history, 'replaceState').mockImplementation((_state, _title, url) => { nav.query = new URL(String(url)).search; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('useQuerySelection', () => {
  it('opens what the link asks for, and lets Pat close it', () => {
    nav.query = '?company=a';
    const { result, rerender } = renderHook(() => useQuerySelection('company'));
    expect(result.current[0]).toBe('a');
    act(() => result.current[1](null));
    rerender();
    expect(result.current[0]).toBeNull();
  });

  it('opens the same record again when a link asks a second time', () => {
    nav.query = '?company=a';
    const { result, rerender } = renderHook(() => useQuerySelection('company'));
    act(() => result.current[1](null));
    rerender();
    nav.query = '?company=a';
    rerender();
    expect(result.current[0]).toBe('a');
  });

  it('lets a new link win over a record opened by hand', () => {
    const { result, rerender } = renderHook(() => useQuerySelection('company'));
    act(() => result.current[1]('by-hand'));
    expect(result.current[0]).toBe('by-hand');
    nav.query = '?company=b';
    rerender();
    expect(result.current[0]).toBe('b');
  });
});
