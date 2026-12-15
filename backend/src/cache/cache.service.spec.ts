import { CacheService } from './cache.service';

describe('CacheService (Redis disabled)', () => {
  const config: any = { get: () => '' }; // no Upstash env => disabled
  let cache: CacheService;

  beforeEach(() => { cache = new CacheService(config); });

  it('reports disabled without env', () => {
    expect(cache.enabled).toBe(false);
  });

  it('get returns null (miss) when disabled', async () => {
    await expect(cache.get('k')).resolves.toBeNull();
  });

  it('set/del are safe no-ops when disabled', async () => {
    await expect(cache.set('k', { a: 1 }, 60)).resolves.toBeUndefined();
    await expect(cache.del('k')).resolves.toBeUndefined();
  });

  it('rateLimit fails open when disabled', async () => {
    await expect(cache.rateLimit('x', 'id', 1, '1 m')).resolves.toBe(true);
  });

  it('ping returns false when disabled', async () => {
    await expect(cache.ping()).resolves.toBe(false);
  });

  it('menuKey is tenant-scoped', () => {
    expect(cache.menuKey('rest-a')).toContain('rest-a');
    expect(cache.menuKey('rest-a')).not.toBe(cache.menuKey('rest-b'));
  });
});
