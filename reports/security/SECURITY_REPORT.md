# SECURITY_REPORT — BarLounge SaaS

**Date :** 2026-12-15 · **Scope :** frontend React/Vite, backend NestJS, Supabase PostgreSQL/RLS/RPC, Upstash Redis, Edge Functions, deployment config.
**Method :** revue statique complète + tests dynamiques live via clé anon (aucun credential staff requis) + audit dépendances + scan secrets.

## Executive summary

L'audit a identifié et corrigé **3 vulnérabilités réelles** (1 critique, 1 haute, 1 moyenne) introduites ou résiduelles dans les itérations précédentes. La posture globale est bonne : RLS activé sur les 14 tables, RPC `SECURITY DEFINER` avec validation JWT + membership, secrets jamais exposés au bundle, et **25/25 contrôles de sécurité live passent** sur le projet Supabase réel.

## Vulnérabilités trouvées et corrigées

### SEC-01 — CRITIQUE (corrigée) : fuite cross-table via cache menu Upstash
- **Où :** `supabase/functions/qr-context/index.ts`
- **Problème :** la charge statique cachée par restaurant incluait la ligne `tables` — or `table` est **par jeton QR**, pas par restaurant. Un client à la table B recevait la ligne de la table A, **y compris son `qr_token`** → usurpation de session de commande.
- **Fix :** `table` exclu du payload caché ; `get_qr_dynamic_context` retourne désormais `table` (migration `20261220000002` mise à jour) ; le cache ne stocke que `restaurant + categories + products`.
- **Vérification :** revue du code + test unitaire des clés (`archTests`).

### SEC-02 — ÉLEVÉE (corrigée) : subscriptions Realtime non filtrées
- **Où :** `src/lib/dbEngine.ts` `setupSupabaseRealtime`
- **Problème :** `.on('postgres_changes', {table})` **sans filtre** → chaque client (y compris QR anonyme) recevait les événements de **tous les restaurants** (payload `new` complet : montants, numéros de commande).
- **Fix :** canaux recréés avec `filter: restaurant_id=eq.<scope>` (et `id=eq` pour `restaurants`), rescopés via `syncRealtimeScope()` quand le restaurant actif est résolu ; aucun abonnement tant que le scope est inconnu.
- **Vérification :** `tsc` + 15/15 tests métier.

### SEC-03 — MOYENNE (corrigée) : contournement du rate limiting par rotation de jeton
- **Où :** `supabase/functions/qr-mutate/index.ts`
- **Problème :** la clé de limite `ip+token[0:8]` permettait à un attaquant de varier `qr_token` pour obtenir un nouveau bucket à chaque requête.
- **Fix :** second limiteur **par IP seule** (3× la limite par action) en plus du limiteur IP+token.

### SEC-04 — BASSE (corrigée) : mass assignment sur `POST /tables`
- **Où :** `backend/src/modules/tables/tables.controller.ts`
- **Problème :** `...body` brut permettait d'injecter `qr_token`, `id`, `restaurant_id` (RLS bloquait l'exploit, mais surface inutile).
- **Fix :** whitelist `table_number, zone, capacity, is_active` ; `categories.create` idem.

## Tests de sécurité exécutés (live, anon key)

`node scripts/security-checks.mjs` → **25/25 PASS** :

| Domaine | Résultat |
|---|---|
| SELECT anon sur orders/order_items/payments/sessions/service_requests/notifications/audit_logs/restaurant_users/profiles/assignments/tables | ✅ tous refusés (`permission denied`) |
| EXECUTE anon sur les 4 RPC staff | ✅ `permission denied for function` |
| `get_qr_table_context` / `place_qr_order` jeton inconnu | ✅ rejetés |
-sondes SQLi (`'; DROP TABLE`) sur paramètres RPC | ✅ erreur de parsing, aucune exécution |
| Lecture publique menu | ✅ uniquement `is_active`/`available` exposés |

## Points vérifiés sans anomalie

- **JWT backend :** `JwtAuthGuard` vérifie via `supabase.auth.getUser()` (signature + expiration côté Supabase) ; 401 propre sans token et token invalide (testé en live).
- **RBAC :** `RolesGuard` vérifie `restaurant_users.role` pour le `:restaurantId` — jamais le rôle client.
- **RLS :** politique d'écriture resserrée (20261215) : staff = lecture seule sur orders/payments/sessions/service_requests ; écritures via RPC `SECURITY DEFINER` avec check membership.
- **Secrets :** aucun secret dans le code tracké ni le bundle `dist/` (seules `VITE_SUPABASE_*` publiques) ; `.env` jamais commité ; `render.yaml` passés en `sync:false`.
- **Dépendances :** `npm audit` racine = **0 vuln** (zod high corrigé) ; backend = **0 vuln**.
- **XSS :** pas de `dangerouslySetInnerHTML` ; React échappe par défaut.
- **CSRF :** API bearer-token (pas de cookie de session) → non applicable.
- **CORS :** backend restreint à `FRONTEND_URL` ; edge functions `*` (données publiques QR uniquement — acceptable, documenté).

## Risques résiduels (non corrigés — nécessitent credentials/staging)

| # | Risque | Sévérité | Pourquoi non testé |
|---|---|---|---|
| R1 | Isolation cross-tenant **authentifiée** (SERVER de A lisant B) | À vérifier | comptes démo invalides sur le projet live ; RLS statique correcte mais non prouvée dynamiquement |
| R2 | Realtime `postgres_changes` : le respect RLS côté Supabase Realtime dépend de la config projet | Moyen | nécessite 2 sessions authentifiées |
| R3 | `notifications` UPDATE policy : un staff peut modifier le contenu d'une notification de son restaurant | Bas | portée limitée au restaurant |
| R4 | Mode démo localStorage ignore le mot de passe | Informationnel | assumé (démo explicite, pas de vraie auth) |
| R5 | Sous-projet dormant `restaurant-saas/` supprimé (retiré de `main`) | Fermé | Projet non déployé et hors périmètre actif ; retiré lors du cleanup de décembre 2026

## Recommandations

1. Exécuter `scripts/security-checks.mjs` en CI.
2. Créer 2 restaurants + comptes de test et rejouer les tests IDOR/cross-tenant (R1) — je peux préparer le script dès que les credentials sont valides.
3. Appliquer les migrations `20261220*` puis redéployer les edge functions.
4. Activer la vérification RLS Realtime côté projet Supabase si non déjà fait.
