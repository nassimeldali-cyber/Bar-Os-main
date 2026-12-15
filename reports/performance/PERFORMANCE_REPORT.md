# PERFORMANCE_REPORT — BarLounge SaaS

**Date :** 2026-12-15 · **Méthode :** benchmark réel exécuté (`scripts/benchmark.mjs`, 50 itérations, concurrence 5) depuis la machine locale vers le projet Supabase live et le backend local (NestJS :3001).

## Baseline mesurée (exécution réelle)

| Endpoint | Moy | p50 | p95 | p99 | max | Erreurs |
|---|---:|---:|---:|---:|---:|---|
| `GET /api/v1/health` (NestJS local) | 138 ms | 114 ms | 248 ms | 318 ms | 318 ms | 0/50 |
| `GET /api/v1/auth/me` (chemin 401) | 2.8 ms | 2.5 ms | 6.0 ms | 7.2 ms | 7 ms | 0/50 |
| anon `SELECT categories` (public) | 132 ms | 111 ms | 271 ms | 305 ms | 305 ms | 0/50 |
| anon RPC `get_qr_table_context` (jeton invalide) | 116 ms | 101 ms | 277 ms | 316 ms | 316 ms | 0/50 |
| anon RPC `place_qr_order` (jeton invalide) | 104 ms | 96 ms | 177 ms | 197 ms | 197 ms | 0/50 |

**Interprétation honnête :**
- Le backend local répond en **~3 ms** quand la requête est rejetée par le guard (pas de hit DB) et ~138 ms sur `/health` qui ping Supabase — la latence est dominée par le réseau vers Supabase (projet hébergé, région distante probable).
- Les lectures anon Supabase directes : **p95 ≈ 270–305 ms**, légèrement au-dessus de la cible p95 < 400 ms ✅ mais au-dessus de la cible "cached menu < 200 ms" — d'où le cache Upstash Edge Functions (non déployé → pas encore mesurable).
- Les requêtes invalides sont rapides (~100–115 ms) : la validation JWT + lookup du jeton QR échoue tôt — bon signe, pas de coût DB inutile.

## Optimisations en place (vérifiées statiquement)

| Optimisation | Statut | Preuve |
|---|---|---|
| 14 index DB (`20261220000001`) | ✅ migration prête | orders(restaurant_id), order_items(order_id), sessions(restaurant_id,table_id,opened_at), FK composites dashboard/statut — tous `IF NOT EXISTS` |
| RPC agrégés dashboard (pas de N+1) | ✅ | `get_dashboard_stats` côté SQL |
| Cache-aside menu/categories via Upstash | ✅ code prêt | `qr-context` : menu statique 120 s, **jamais** session/orders |
| Rate limiting sliding-window Upstash | ✅ code prêt | `qr-mutate` : par action + par IP |
| Clés cache tenant-scopées | ✅ testé | `baros:qr:menu:{restaurantId}` — test arch `tenant-safe keys` |
| Pagination `orders`/`notifications` | ✅ | `page`/`pageSize` backend + `.limit()` frontend |
| Realtime scopé par restaurant | ✅ | canaux filtrés `restaurant_id=eq` |

## Ce qui N'A PAS pu être mesuré (honnêteté)

| Mesure | Statut | Raison |
|---|---|---|
| Cache hit rate / latence Redis | **NOT TESTED** | Upstash non provisionné (`UPSTASH_*` absents) → Edge Functions en fail-open |
| Dashboard authentifié p95 | **NOT TESTED** | credentials staff invalides sur le projet live |
| k6 scenarios A–D (20/50/100 VUs) | **Harness prêt, non exécuté** | k6 non installé ; `performance/k6/*.js` prêts pour staging |
| Race conditions (double paiement, double commande) | **NOT TESTED live** | nécessite 2 sessions authentifiées ; **mitigation statique vérifiée** : `orders.idempotency_key` + `order_number_seq` + index unique session ouverte + RPC atomiques `SECURITY DEFINER` |
| Frontend LCP/INP/CLS | **NOT TESTED** | pas de Lighthouse exécuté ; bundle Vite build ✅ |
| EXPLAIN ANALYZE | **NOT TESTED** | nécessite accès SQL direct au projet |

## Optimisations frontend récentes (cleanup décembre 2026)

| Optimisation | Avant | Après | Preuve |
|---|---|---|---|
| Bundle principal (JS) | 575.70 kB / 160.07 kB gzip | **327.17 kB / 92.66 kB gzip** | `npm run build` |
| Chunk > 500 kB | ⚠️ warning actif | ✅ plus de warning | sortie build |
| ServerView | inclus dans main | chunk lazy 22.77 kB / 5.32 kB gzip | `assets/ServerView-*.js` |
| ManagerView | inclus dans main | chunk lazy 87.84 kB / 24.04 kB gzip | `assets/ManagerView-*.js` |
| `@supabase/supabase-js` | inclus dans main | chunk vendor 229.25 kB / 60.48 kB gzip | `assets/supabase-*.js` |
| `lucide-react` | inclus dans main | chunk vendor 22.05 kB / 8.35 kB gzip | `assets/icons-*.js` |

Effet : le chemin de chargement initial (root → ClientView) ne télécharge plus ManagerView (88 kB) ni le Supabase client dans le même paquet ; ils sont chargés à la demande. Le bundle initial est divisé en 7 chunks, aucun > 500 kB.

## Optimisations de code supprimées (dead code)

- État mort `onlyAvailable`/`setOnlyAvailable` dans `ClientView` (jamais défini à `true` ; filtre inatteignable) supprimé + retiré du `useMemo`.
- Import `Info` inutilisé (`ClientView`), `LogOut` inutilisé (`ManagerView`) supprimés.
- `firstOrderId` non lu (`testRunner.ts`) supprimé.
- Bindings `catch (e)`/`catch (err)` non référencés convertis en `catch {}` optionnel (RealtimeContext, testRunner) — zéro variante silencieuse ajoutée.
- Corrections typecheck backend : `auth.guard.spec.ts` mock `Reflector` casté proprement (3 erreurs TS2345 résolues).

**Tests après optimisation :** 15/15 business, 11/11 arch, 17/17 backend, 7/7 vitest — tous verte.

## Recommandations

1. **Provisionner Upstash** puis déployer `qr-context`/`qr-mutate`/`menu-invalidate` → re-mesurer : attendu menu caché p95 < 200 ms.
2. **Exécuter k6 en staging** : `k6 run performance/k6/menu.js` (anon), `dashboard.js` (staff, credentials via env), `orders.js` (QR token valide), `stress-test.js` (trouve la limite).
3. **Créer un 2e restaurant + comptes test** pour les tests cross-tenant et charge multi-tenant.
4. Régler `PGOPTIONS`/pool côté Supabase si p95 anon reste > 400 ms sous charge.
5. Ajouter `pg_stat_statements` et surveiller les requêtes > 100 ms.
6. Re-mesurer le bundle après toute ajout de dépendance statique dans `ClientView` (le chunk initial doit rester < 400 kB).
