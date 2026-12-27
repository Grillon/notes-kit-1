// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { expect, it, vi } from 'vitest';
import { useObjectURLs } from '../app/hooks/useObjectURLs';

it('libère chaque URL créée, sauf celles encore affichées', () => {
  const live = new Set<string>();
  let n = 0;
  vi.stubGlobal('URL', {
    createObjectURL: () => { const url = `blob:${++n}`; live.add(url); return url; },
    revokeObjectURL: (url: string) => live.delete(url),
  });
  const items = (...ids: number[]) => ids.map((id) => ({ id, data: new Blob() }));
  const { result, rerender, unmount } = renderHook(({ list }) => useObjectURLs(list), {
    initialProps: { list: items(1, 2) },
    wrapper: StrictMode,
  });
  expect(new Set(result.current.values())).toEqual(live);
  rerender({ list: items(2) });
  expect([...result.current.keys()]).toEqual([2]);
  expect(new Set(result.current.values())).toEqual(live);
  unmount();
  expect(live.size).toBe(0);
  vi.unstubAllGlobals();
});
