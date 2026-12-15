# PERFORMANCE_REPORT — BarLounge SaaS

**Date :** 2026-12-15
**Méthode :** mix de mesures réelles (build Vite, `scripts/benchmark.mjs` contre Supabase live + NestJS local) et de vérifications statiques (builds, tests, typecheck). Aucune amélioration n'est revendiquée sans mesure ou preuve.

---

## 1. Frontend — taille des bundles (mesuré)

Build Vite (`npm run build`), production, avant/après le cleanup/perf (commit `072fcf5`) :

| Chunk | Avant | Après | gzip Après |
|---|---|---|---|
| JS principal (`index-*.js`) | 575.70 kB | **327.17 kB** | 92.66 kB |
| `@supabase/supabase-js` (vendor) | inclus dans main | 229.25 kB | 60.48 kB |
| `lucide-react` (vendor) | inclus dans main | 22.05 kB | 8.35 kB |
| `ServerView` (lazy) | inclus dans main | 22.77 kB | 5.32 kB |
| `ManagerView` (lazy) | inclus dans main | 87.84 kB | 24.04 kB |
| CSS | 57.56 kB | 57.56 kB | 9.81 kB |

- **Chemin initial** (root → ClientView) ne télécharge plus ManagerView (88 kB) ni le client Supabase dans le même paquet ; chargement à la demande.
- Plus de chunk > 500 kB (warning build éliminé). 7 chunks au total.

Mécanismes : `React.lazy` + `<Suspense>` pour les vues Serveur/Gérant ; `build.rollupOptions.output.manualChunks` pour séparer les vendors.

## 2. API / Supabase — latence mesurée (baseline)

`scripts/benchmark.mjs` (50 itérations, concurrence 5) contre le projet Supabase live et le backend NestJS local :3001 :

| Endpoint | Moy | p50 | p95 | p99 | max | Erreurs |
|---|---:|---:|---:|---:|---:|---|
| `GET /api/v1/health` (NestJS local, ping Supabase) | 138 ms | 114 ms | 248 ms | 318 ms | 318 ms | 0/50 |
| `GET /api/v1/auth/me` (chemin 401, pas de hit DB) | 2.8 ms | 2.5 ms | 6.0 ms | 7.2 ms | 7 ms | 0/50 |
| anon `SELECT categories` (public) | 132 ms | 111 ms | 271 ms | 305 ms | 305 ms | 0/50 |
| anon RPC `get_qr_table_context` (jeton invalide) | 116 ms | 101 ms | 277 ms | 316 ms | 316 ms | 0/50 |
| anon RPC `place_qr_order` (jeton invalide) | 104 ms | 96 ms | 177 ms | 197 ms | 197 ms | 0/50 |

Interprétation :
- Rejet par guard ≈ 2.8 ms (pas de coût DB) ; `/health` domine par le réseau Supabase (~138 ms).
- Lectures anon directes p95 ≈ 270–305 ms (< cible 400 ms ✅, au-dessus de la cible "menu caché < 200 ms" → d'où le cache Upstash, non encore déployé/mesurable).
- Requêtes invalides rapides (~100–115 ms) : validation JWT + lookup jeton échoue tôt, sans coût DB inutile.

## 3. Optimisations en place (vérifiées)

| Optimisation | Statut | Preuve |
|---|---|---|
| 14 index DB (`20261220000001`) | ✅ migration prête | `orders(restaurant_id)`, `order_items(order_id)`, sessions composites, FK — tous `IF NOT EXISTS` |
| RPC agrégés dashboard (pas de N+1) | ✅ | `get_dashboard_stats` côté SQL |
| Cache-aside menu/categories via Upstash | ✅ code prêt | `qr-context` : menu statique 120 s, **jamais** session/orders |
| Rate limiting sliding-window Upstash | ✅ code prêt | `qr-mutate` : par action + par IP (2 limiteurs anti-bypass) |
| Clés cache tenant-scopées | ✅ testé | `baros:qr:menu:{restaurantId}` — test arch |
| Realtime scopé par restaurant | ✅ | canaux filtrés `restaurant_id=eq` (SEC-02) |
| Pagination `orders`/`notifications` | ✅ | backend `page/pageSize`, frontend `.limit()` |

## 4. Ce qui N'A PAS pu être mesuré (honnêteté)

| Mesure | Statut | Raison |
|---|---|---|
| Cache hit rate / latence Redis | **NOT TESTED** | Upstash non provisionné → Edge Functions en fail-open |
| Dashboard authentifié p95 | **NOT TESTED** | credentials staff invalides sur le projet live |
| k6 A–D (20/50/100 VUs) | **Harness prêt, non exécuté** | k6 non installé ; `performance/k6/*.js` prêts pour staging |
| Race conditions (double paiement/commande) | **NOT TESTED live** | nécessite 2 sessions authentifiées ; mitigation statique vérifiée (`idempotency_key`, index unique session ouverte, RPC atomiques `SECURITY DEFINER`) |
| Frontend LCP/INP/CLS (Lighthouse) | **NOT TESTED** | pas de Lighthouse exécuté ; bundle build ✅ |
| EXPLAIN ANALYZE | **NOT TESTED** | nécessite accès SQL direct |

## 5. Tests après optimisation (tous verts)

- `npm test` (15 scénarios métier) — 15/15 ✅
- `npm run test:arch` (11 arch) — 11/11 ✅
- `cd backend && npm test` (17 unit) — 17/17 ✅
- `cd frontend && npm test` (vitest 7) — 7/7 ✅
- builds: frontend ✅ (7 chunks, >500kB warning éliminé), backend ✅

## 6. Recommandations

1. **Provisionner Upstash** puis déployer `qr-context`/`qr-mutate`/`menu-invalidate` → re-mesurer : attendu menu caché p95 < 200 ms.
2. **Exécuter k6 en staging** : `k6 run performance/k6/menu.js` (anon), `dashboard.js` (staff), `orders.js` (QR token valide), `stress-test.js` (trouve la limite).
3. **Créer un 2e restaurant + comptes test** pour cross-tenant et charge multi-tenant.
4. Régler `PGOPTIONS`/pool côté Supabase si p95 anon reste > 400 ms sous charge.
5. Ajouter `pg_stat_statements` et surveiller les requêtes > 100 ms.
6. Re-mesurer le bundle après tout ajout de dépendance statique dans `ClientView` (le chunk initial doit rester < 400 kB).
