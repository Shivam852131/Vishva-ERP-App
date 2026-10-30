// PERF-004 (Phase 5.4) — read-after-write returns fresh data.
//
// useFetch keeps a 60s in-memory cache keyed by request path. Before this
// phase no write ever touched it, so a screen mounted within the TTL after
// a mutation silently served pre-mutation data. api() now invalidates the
// mutated feature's cached reads (at request start and again after success)
// — the cache lives in useFetch, which registers its invalidator with the
// single fetch choke point (no import cycle; a suite that mocks ../api
// simply has nothing registered).

import { renderHook, waitFor } from '@testing-library/react-native';
import { useFetch, clearFetchCache } from '@/src/hooks/useFetch';
import { api, cacheFeaturesOf } from '@/src/api';

const jsonResponse = (body: any, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
});

describe('PERF-004: write-path cache invalidation', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    clearFetchCache();
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
  });

  it('serves a repeated read from cache inside the TTL (one network call)', async () => {
    fetchMock.mockResolvedValue(jsonResponse([{ id: 1 }]));

    const first = renderHook(() => useFetch('/fees/records'));
    await waitFor(() => expect(first.result.current.data).toEqual([{ id: 1 }]));
    first.unmount();

    const second = renderHook(() => useFetch('/fees/records'));
    await waitFor(() => expect(second.result.current.loading).toBe(false));
    expect(second.result.current.data).toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a write to the feature drops its cached reads — read-after-write is fresh', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 'old' }]));
    const before = renderHook(() => useFetch('/fees/records'));
    await waitFor(() => expect(before.result.current.data).toEqual([{ id: 'old' }]));
    before.unmount();

    // the mutation: PUT /fees/records/123 (same feature: 'fees')
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await api('/fees/records/123', { method: 'PUT' });

    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 'new' }]));
    const after = renderHook(() => useFetch('/fees/records'));
    await waitFor(() => expect(after.result.current.data).toEqual([{ id: 'new' }]));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('invalidates query-string variants of the mutated feature', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 'old' }]));
    const before = renderHook(() => useFetch('/fees/records?limit=20&page=1'));
    await waitFor(() => expect(before.result.current.data).toEqual([{ id: 'old' }]));
    before.unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await api('/fees/records', { method: 'POST', body: '{}' });

    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 'new' }]));
    const after = renderHook(() => useFetch('/fees/records?limit=20&page=1'));
    await waitFor(() => expect(after.result.current.data).toEqual([{ id: 'new' }]));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('drops only the mutated feature — other features stay cached', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 'f' }]));
    const fees = renderHook(() => useFetch('/fees/records'));
    await waitFor(() => expect(fees.result.current.data).toEqual([{ id: 'f' }]));
    fees.unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 'h' }]));
    const hostels = renderHook(() => useFetch('/hostels'));
    await waitFor(() => expect(hostels.result.current.data).toEqual([{ id: 'h' }]));
    hostels.unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await api('/fees/records/1', { method: 'DELETE' });

    // fees refetches (4 calls total: fees GET, hostels GET, DELETE, refetch)
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    const refetched = renderHook(() => useFetch('/fees/records'));
    await waitFor(() => expect(refetched.result.current.data).toEqual([]));

    // ...hostels is still cached: no fifth network call
    const stillCached = renderHook(() => useFetch('/hostels'));
    await waitFor(() => expect(stillCached.result.current.loading).toBe(false));
    expect(stillCached.result.current.data).toEqual([{ id: 'h' }]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('drops cross-path aliases: a /courses write invalidates /academic/subjects readers', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 's1' }]));
    const before = renderHook(() => useFetch('/academic/subjects'));
    await waitFor(() => expect(before.result.current.data).toEqual([{ id: 's1' }]));
    before.unmount();

    // courses and subjects are the same data (the `courses` collection)
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await api('/admin/courses/9', { method: 'PUT', body: '{}' });

    fetchMock.mockResolvedValueOnce(jsonResponse([{ id: 's2' }]));
    const after = renderHook(() => useFetch('/academic/subjects'));
    await waitFor(() => expect(after.result.current.data).toEqual([{ id: 's2' }]));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('cacheFeaturesOf strips the query string and /api prefix, keeps 2 segments + aliases', () => {
    expect(cacheFeaturesOf('/fees/records?limit=20').sort()).toEqual(['fees', 'records']);
    expect(cacheFeaturesOf('/api/fees/records').sort()).toEqual(['fees', 'records']);
    expect(cacheFeaturesOf('fees/records')).toEqual(['fees', 'records']);
    expect(cacheFeaturesOf('/hostels')).toEqual(['hostels']);
    expect(cacheFeaturesOf('/')).toEqual([]);
    // cross-path aliases: courses and academic/subjects are the same data
    expect(cacheFeaturesOf('/admin/courses/5').sort()).toEqual(['academic', 'admin', 'courses']);
    expect(cacheFeaturesOf('/academic/subjects?active=1').sort()).toEqual(['academic', 'courses', 'subjects']);
    expect(cacheFeaturesOf('/academic/assignments/9').sort()).toEqual(['academic', 'assignments', 'courses']);
  });
});
