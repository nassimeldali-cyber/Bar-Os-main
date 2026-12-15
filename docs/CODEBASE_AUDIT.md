# CODEBASE_AUDIT — BarLounge SaaS

**Date :** 2026-12-15
**Périmètre :** dépôt entier (application racine Vite/React `frontend/` + fonctions serverless `api/` + backend NestJS `backend/` + Supabase migrations/fonctions Edge + scripts + configs)
**Méthode :** inspection statique complète + typecheck (`tsc --noEmit`) + lint + builds + suites de tests. Aucune suppression sans preuve.

## 1. Structure observée

- **Actif / intégré**
  - `frontend/` — SPA React 19 + Vite 7 + Tailwind 4, `dbEngine` (mode local & remote Supabase), contexts Auth/Realtime, 3 vues (Client/Server/Manager), tests vitest.
  - `api/` — fonctions serverless Vercel (`health`, `staff`, `qr-rotate`).
  - `backend/` — API NestJS (`/api/v1`), Supabase user-client, Upstash (cache + rate limit), guards/pipes/filters, guards, modules métier, tests jest.
  - `supabase/` — 14 migrations SQL (schema, RLS, RPC, triggers, seeds, hardening, perf), fonctions Edge (`qr-context`, `qr-mutate`, `menu-invalidate`), `_shared` (http/keys/upstash).
  - `scripts/` — runner tests métier, arch tests, security-checks live, benchmark, supabase-setup, live-smoke.
  - `performance/k6/` — scénarios de charge (harness prêts).
  - `api/` typecheck séparé via `tsconfig.json` racine (`include: api, scripts`).

- **Dormant / retiré**
  - `restaurant-saas/` — projet Prisma + Next.js séparé, non déployé, schémas divergents avec les migrations Supabase, template Next.js générique côté front. **Supprimé** (voir `DELETED_FILES.md`).

## 2. Constats (avant actions)

### 2.1 Dépendances & config
- `package.json` racine : `@supabase/supabase-js`, `dotenv` + devDeps `tsx`, `typescript`, `vite` — cohérent avec l'usage (scripts + api/).
- `frontend/package.json` : react, react-dom, @supabase/supabase-js, lucide-react, qrcode (+ devDeps vitest/eslint/tailwind/vite/typescript). **Aucune dépendance inutilisée détectée** (qrcode utilisé par QRCodeModal).
- `backend/package.json` : deps NestJS + supabase-js + @upstash/* + class-validator/transformer + helmet + throttler. **Aucune dépendance inutilisée détectée.**
- `tsconfig.json` racine : `include: api, scripts`, exclude frontend/backend (chacun a son tsconfig). Après removal : exclude mis à jour.
- `vite.config.ts` (frontend) : alias `@`, plugins react/tailwind, hmr/preview hosts. `build.rollupOptions.output.manualChunks` ajouté (supabase/icons) + lazy loading des vues.

### 2.2 Code mort / duplication
- `ClientView.tsx` : état mort `onlyAvailable`/`setOnlyAvailable` (jamais défini à `true`, filtre inatteignable) → supprimé. Import `Info` inutilisé → supprimé.
- `ManagerView.tsx` : import `LogOut` inutilisé → supprimé.
- `testRunner.ts` : variable morte `firstOrderId` → supprimée ; bindings `catch (e)`/`catch (err)` non référencés → `catch {}` optionnel.
- `RealtimeContext.tsx` : binding `catch (e)` non référencé → `catch {}`.
- `dbEngine.ts` : destructuring mort `const { id, role, ...safeUpdates }` → `const { ...safeUpdates }`.
- `backend/src/common/guards/auth.guard.spec.ts` : mock `Reflector` non typé → 3 erreurs TS2345 ; corrigé via `as any` conservant le mock.
- Aucune duplication de logique métier détectée entre frontend/backend : le backend délègue aux RPC `SECURITY DEFINER` (source de vérité SQL), le frontend appelle les mêmes RPC — volontaire (DDoS/validation serveur), pas un doublon.

### 2.3 Type & qualité
- `tsconfig` frontend/backend : `strict` partiel (backend `noImplicitAny:false`, `strictNullChecks:true`). `frontend` n'active pas `strict` non plus — **recommandation** (non bloquant, voir §5).
- **Typage des requêtes (Phase 7)** : ajout de `AuthenticatedRequest` dans `auth.guard.ts` ; `@Req() req: any` (35 occ.) remplacé par le type + `import type` (évitait TS1272 sur paramètres décorés). Comportement runtime identique.
- `any` restants (acceptés aux frontières, non bloquant) : réponses Supabase/Edge (`unwrap` générique, `data: any`), `import.meta.env`, mocks Jest, et `catch (err: any)` **utilisés** (`alert(err?.message)`) — pas de catch vide/silencieux. Supprimer ces `any` casserait les contrats de réponse externes (risque > bénéfice).
- Warnings lint restants (0 erreur) : `react-hooks/exhaustive-deps` sur `useEffect`/`useMemo` (dépendances intentionnelles pour invalidation temps réel via `lastEventTimestamp`), `react-refresh/only-export-components` sur les contexts (pattern légitime : composant + hook/constantes).

### 2.4 Performance
- Bundle initial Vite : **575 kB** (avant) → **327 kB** (après) avec code splitting des vues + chunks vendor supabase/icons. Aucun chunk > 500 kB.
- Realtime : canaux filtrés par `restaurant_id` (SECURITY, cf. SEC-02 sécurité).
- `useMemo`/`useCallback` déjà utilisés sur les données dérivées (tables/orders/sessions) ; pas de sur-mémoïsation ajoutée (profiling non requis pour ces cas).
- Images : produits `loading="lazy"` + fallback placeholder (déjà en place).

### 2.5 Sécurité (résumé)
- RLS sur 14 tables ; RPC `SECURITY DEFINER` avec validation JWT + membership ; secrets hors bundle ; rate limiting IP+token (2 limiteurs pour éviter le bypass par rotation de jeton).
- **Correctif cleanup** : suppression du sous-projet `restaurant-saas/` qui contenait un `.env` gitignoreé avec un service role key (jamais tracké), réduisant la surface.

## 3. Actions exécutées (résumé)
Voir `DELETED_FILES.md` (suppressions) et `REFACTORING_REPORT.md` (refactor/typecheck/lint/build/tests). Aucune migration SQL active supprimée ; aucun test modifié pour masquer une régression.

## 4. Tests de vérification (tous verts)
- `npm test` (15 scénarios métier) — 15/15 ✅
- `npm run test:arch` (11 arch) — 11/11 ✅
- `cd backend && npm test` (17 unit) — 17/17 ✅
- `cd frontend && npm test` (vitest 7) — 7/7 ✅
- `npx tsc --noEmit` (racine) — ✅
- `cd backend && npx tsc --noEmit` — ✅
- `cd frontend && npm run typecheck` — ✅
- `npm run build` (frontend) — ✅ (chunking optimisé)
- `cd backend && npm run build` — ✅

## 5. Recommandations (non bloquantes, non appliquées ici)
1. Activer `strict: true` sur `frontend/tsconfig.json` et `noImplicitAny: true` sur `backend/tsconfig.json`, puis corriger les `any` restants progressivement.
2. Extraire les constantes/hooks des contexts (`AuthContext`, `RealtimeContext`) dans des fichiers séparés pour éliminer le warning `react-refresh/only-export-components`.
3. Remplacer les `useEffect` à dépendance manquante (`loadData`, `clientTableId`, `currentView`) par `useCallback`/`useMemo` explicite si la profilation montre un coût ; les warning sont actuellement **intentionnels** (dépendance à `lastEventTimestamp` pour invalidation temps réel).
4. Provisionner Upstash et déployer les Edge Functions pour mesurer le cache (p95 menu caché < 200 ms).
5. Exécuter `security-checks.mjs` et le benchmark en CI (équipes/démo dédiées).
