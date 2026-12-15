import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();

vi.mock('../src/lib/supabaseClient', () => ({
  supabase: { auth: { getSession: (...args: unknown[]) => getSession(...args) } },
}));

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('backendClient', () => {
  beforeEach(() => {
    vi.resetModules();
    getSession.mockReset();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('is not configured without VITE_API_BASE_URL / VITE_API_URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubEnv('VITE_API_URL', '');
    const mod = await import('../src/lib/api/backendClient');
    expect(mod.isBackendConfigured).toBe(false);
  });

  it('sends the Supabase access token as Bearer and returns parsed JSON', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://api.test/api/v1');
    getSession.mockResolvedValue({ data: { session: { access_token: 'jwt-123' } } });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const { backend } = await import('../src/lib/api/backendClient');
    const result = await backend.restaurants.get('r1');

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/restaurants/r1');
    expect(init.headers.Authorization).toBe('Bearer jwt-123');
  });

  it('throws BackendError with status and message on non-2xx', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://api.test/api/v1');
    getSession.mockResolvedValue({ data: { session: null } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(403, { message: 'Forbidden' })));

    const { backend, BackendError } = await import('../src/lib/api/backendClient');
    await expect(backend.auth.me()).rejects.toMatchObject({ status: 403, message: 'Forbidden' });
    await expect(backend.auth.me()).rejects.toBeInstanceOf(BackendError);
  });
});
