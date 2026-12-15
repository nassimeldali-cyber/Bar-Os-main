# REFACTORING_REPORT.md — BarLounge SaaS cleanup & optimization

**Date :** 2026-12-15

## 1. Objectif
Nettoyer, dédupliquer, sécuriser le typage et optimiser le build du codebase actif, sans casser les fonctionnalités. Travail incrémental, checkpoint git avant les changements destructifs, vérification après chaque phase.

## 2. Changements appliqués

### 2.1 Corrections de build (bloquantes)
- **Backend typecheck** : `backend/src/common/guards/auth.guard.spec.ts` — le mock de `Reflector` n'était pas assignable et l'import de `Reflector` confliggeait avec le type décorateur. Retiré l'import inutilisé et casté le mock (`as any`) pour conserver `mockReturnValueOnce`. Résultat : `tsc --noEmit` backend → vert (0 erreur).
- **Vite config** : `manualChunks` placé sous `build.rollupOptions.output.manualChunks` (Vite 7 types) → build typé + optimisé.

### 2.2 Code splitting & bundle (performance)
- `frontend/src/App.tsx` : `ServerView` et `ManagerView` passés en `React.lazy` avec `<Suspense>` (fallback de chargement explicites). L'authentification et les vues Auth restent statiques (chemin critique).
- `frontend/vite.config.ts` : `build.rollupOptions.output.manualChunks` → `supabase` (@supabase/supabase-js) et `icons` (lucide-react) dans leurs propres chunks cachés.
- Mesure build : JS principal **575.70 → 327.17 kB** (gzip 160 → 92.66 kB) ; plus de chunk > 500 kB. ServerView (22.77 kB) et ManagerView (87.84 kB) chargés à la demande ; supabase (229 kB) et icons (22 kB) en vendor séparés.

### 2.3 Nettoyage dead code (voir DELETED_FILES.md)
- Suppression de l'état mort `onlyAvailable`/`setOnlyAvailable` + filtre inatteignable dans `ClientView` (`filteredProducts` simplifié, dépendances `useMemo` corrigées).
- Suppression des imports inutilisés `Info` (ClientView) et `LogOut` (ManagerView).
- Suppression de `firstOrderId` (non lu) dans `testRunner.ts`.
- Binding `catch {}` optionnel (RealtimeContext, testRunner) au lieu de `catch (e/err)` non référencés — même comportement, zéro suppression de gestion d'erreur.
- Suppression du destructuring mort `id, role` dans `dbEngine.updateProfile`.

### 2.4 Retrait du sous-projet dormant
- Suppression de `restaurant-saas/` (Prisma/Next.js non déployé, schémas divergents, template Next.js générique) — voir `DELETED_FILES.md`.
- `scripts/supabase-setup.ts` : suppression de la lecture du `.env` legacy (`restaurant-saas/backend/.env`); source du service role key = `.env` racine / env.
- `tsconfig.json` racine : `exclude` simplifié.
- Docs (`README`, `PRODUCTION_READINESS`, `SECURITY_REPORT`) mises à jour.

### 2.5 Accessible / UX (priorité téléphone, maintenu)
- `index.css` : focus rings `:focus-visible`, `catch`/safe-area, tap-highlight, prévention zoom iOS, `dvh`.
- `index.html` : manifest, meta iOS/standalone, `theme-color`.
- Touch targets & aria-labels (ClientView/Navbar/ServerView) de la session précédente conservés.

## 3. Principes appliqués (SOLID / clean code, pragmatique)
- **SRP** : les vues/hooks conservent une responsabilité ; le dead code retiré n'empêchait aucune découpe plus fine, donc pas d'abstraction forcée.
- **OCP** : le lazy loading et les chunks vendor sont configurables sans modifier le code de chaque vue.
- **DIP** : les contrats de repos (`frontend/src/lib/repositories/interfaces.ts`) restent la frontière ; les tests backend n'ont pas introduit de dépendance cachée (mock local).
- **Pas d'over-engineering** : pas de nouvelle bibliothèque d'état, pas de couche d'abstraction supplémentaire ; uniquement du splitting + retrait de code mort prouvé.

## 4. Ce qui n'a PAS été changé (raison)
- Migrations SQL actives : non supprimées/modifiées (source de vérité).
- Tests métier/arch/vitest/backend : aucun assert modifié pour masquer une régression (les seules edits de test = typage mock + removal de variable morte).
- Architecture d'inférence temps réel (`lastEventTimestamp` en dépendance `useMemo`/`useEffect`) : warning lint **intentionnel** (invalidation sur événement temps réel), laissé tel quel pour éviter une régression de fraîcheur.
- `any` aux frontières (responses Edge/backend) : acceptés (données externes non typées à l'entrée).

## 5. Vérification (après tous les changements)
- `npx tsc --noEmit` (racine) ✅
- `cd backend && npx tsc --noEmit` ✅
- `cd backend && npm run build` ✅
- `cd frontend && npm run typecheck` ✅
- `cd frontend && npm run build` ✅ (7 chunks, >500kB warning éliminé)
- `cd frontend && npm run lint` : 0 erreur, 22 warnings (intentionnels, §4)
- `npm test` (15) ✅ · `npm run test:arch` (11) ✅
- `cd backend && npm test` (17) ✅ · `cd frontend && npm test` (7) ✅
- `scripts/supabase-setup.ts` exécutable (a provisionné les comptes demo) ✅

## 6. Phase 7 — TypeScript & qualité (typage des contrôleurs)

- **Typage des requêtes authentifiées** : ajout de `AuthenticatedRequest` (`{ user: AuthUser; headers: { authorization?: string } }`) dans `backend/src/common/guards/auth.guard.ts`. Remplacé `@Req() req: any` (35 occurrences sur 13 contrôleurs) par `@Req() req: AuthenticatedRequest`, avec `import type` (obligatoire pour les paramètres décorés avec `isolatedModules`/`emitDecoratorMetadata` — évite le TS1272). Aucun changement de comportement runtime.
- **Évaluation honnête du `any` restant** (accepté aux frontières, non bloquant) : réponses Supabase/Edge (`data: any`, `unwrap` genériques), `import.meta.env` (typé via `vite/client` mais accès dynamique), mocks Jest dans les specs, et `catch (err: any)` où l'erreur est **utilisée** (`alert(err?.message)`) — pas de bloc vide/silencieux. Le supprimer partiellement casserait les contrats de réponse externes ; risque > bénéfice.

**Tests après Phase 7 :** 15/15 business, 11/11 arch, 17/17 backend, 7/7 vitest, builds frontend/backend ✅.
