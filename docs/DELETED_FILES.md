# DELETED_FILES.md — BarLounge SaaS cleanup

**Date :** 2026-12-15
**Règle :** aucune suppression sans preuve d'usage inutilisé. Aucune migration SQL active, aucun test, aucun contrôle de sécurité supprimé.

## 1. Sous-projet dormant `restaurant-saas/` — supprimé

**Justification (preuve) :**
- `README.md` (racine) : « `restaurant-saas/` (NestJS + Next.js) n'est pas déployé … c'est un squelette séparé et incomplet. Seule l'application racine est servie. »
- `docs/PRODUCTION_READINESS.md` : « Le dossier `restaurant-saas/frontend` est encore le modèle Next.js par défaut et le backend NestJS est incomplet. Les trois parties ne forment pas une application intégrée. » et « il faut le retirer ou le réaligner ».
- `restaurant-saas/frontend/src/app/page.tsx` = template `create-next-app` générique (« To get started, edit the page.tsx file »), sans logique métier.
- `restaurant-saas/database/` schéma divergents avec `supabase/migrations/` (noms/statuts/relations différents).
- Aucune référence d'import/code depuis `frontend/`, `api/`, `backend/`, `scripts/`, `supabase/` vers `restaurant-seass/` source (seule dépendance : `.env` gitignoreé lu en fallback par `scripts/supabase-setup.ts`).
- Fichiers `.env` / `.env.example` de `restaurant-saas/` non trackés par git (inclus dans `.gitignore`), donc jamais publiés ; leur suppression n'affecte pas le repo versionné.

**Contenu supprimé (~60 fichiers trackés) :** `restaurant-saas/README.md`, `docker-compose.yml`, `backend/**` (NestJS/Prisma générique + skills agent), `frontend/**` (Next.js template + UI shadcn par défaut), `database/**` (sql + migrations + seeds), configs (Dockerfile, tsconfig, package-lock, etc.).

**Conséquences :**
- `tsconfig.json` racine : `"exclude"` mis à jour (retiré `restaurant-saas` — devenu inutile).
- `scripts/supabase-setup.ts` : supprimé le `config({ path: resolve('restaurant-saas/backend/.env') })` (fallback legacy) ; le service role key se lit via `.env` racine / env var. Vérifié : le script tourne toujours (a provisionné les comptes demo).
- `README.md` : note mise à jour (« sous-projet retiré »).
- `docs/PRODUCTION_READINESS.md` : « État constaté » et section P1 mises à jour (source de vérité = Supabase uniquement).
- `reports/security/SECURITY_REPORT.md` : R5 passée de « à supprimer » à « fermé — retiré ».

**Rien d'autre :** le projet actif (`frontend/`, `backend/`, `api/`, `supabase/`, `scripts/`) n'a pas été touché fonctionnellement ; toutes les suites de tests passent après suppression.

## 2. Code mort supprimé (fichiers/modifications intra-projet)

| Fichier | Élément supprimé | Preuve d'inutilisation |
|---|---|---|
| `frontend/src/components/client/ClientView.tsx` | état `const [onlyAvailable, setOnlyAvailable] = useState(false)` + filtre `if (onlyAvailable) list = list.filter(p => p.available)` + entrée `onlyAvailable` dans le `useMemo` | `onlyAvailable` jamais écrit (aucun setter/UI) ; le filtre était donc inatteignable ; `setOnlyAvailable` jamais appelé. `filteredProducts` ne dépendait plus de cette valeur. |
| `frontend/src/components/client/ClientView.tsx` | import `Info` (lucide) | import non référencé (lint `no-unused-vars`) |
| `frontend/src/components/manager/ManagerView.tsx` | import `LogOut` (lucide) | import non référencé (lint) ; l'icône logout réelle est dans `Navbar.tsx` |
| `frontend/src/lib/testRunner.ts` | `let firstOrderId = ''` et affectation `firstOrderId = order.id` | variable jamais lue (lint) ; le test utilise `order.id` directement |
| `frontend/src/lib/dbEngine.ts` | destructuring mort `const { id, role, ...safeUpdates }` dans `updateProfile` | `id`/`role` non lus (lint) ; `safeUpdates` suffit pour le `Object.assign`/Remote |
| `frontend/src/lib/testRunner.ts` | `catch (e)` / `catch (err: any)` non référencés | variable non utilisée dans le bloc (lint) → `catch {}` optionnel |
| `frontend/src/context/RealtimeContext.tsx` | `catch (e)` non référencé | variable non utilisée (lint) → `catch {}` optionnel |

**Notes :**
- Les `catch {}` optionnels n'ajoutent aucune suppression de logique d'erreur : le `blocked`/`orderBlocked`/`failed` reste assigné, le comportement identique.
- Aucune dépendance (`package.json`) supprimée : toutes sont utilisées (vérifié via imports).
- Aucune migration `supabase/migrations/` supprimée.
- Aucun test modifié pour masquer une régression (les corrections de tests backend concernaient uniquement le typage du mock `Reflector`, pas l'assertion).
