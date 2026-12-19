# BarLounge Frontend (`frontend-client/`)

SPA React + TypeScript + Vite — couche présentation/interaction uniquement.
La logique métier et les opérations sensibles passent par le backend NestJS
(`../backend`) ou, en mode migration, par Supabase via `src/lib/dbEngine.ts`.

## Stack

React 19 · TypeScript (strict via `tsc --noEmit`) · Vite 7 · Tailwind CSS 4 ·
Lucide icons · Supabase JS (anon key uniquement) ·
ESLint (flat config) + Prettier.

> Note : TanStack Query / React Router / React Hook Form ne sont **pas**
> installés — l'application actuelle est une SPA à état interne (`App.tsx` +
> `dbEngine`) sans routes URL. Ils seront introduits lors de la migration
> routing par feature, pas avant (évite les dépendances inutilisées).

## Commandes

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # → dist/
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run format     # prettier --write
```

Note : aucune suite de test automatisée (supprimée).

## Variables d'environnement

Voir `.env.example`. Publiques uniquement (`VITE_*`) :

- `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` — client Supabase (anon = safe).
- `VITE_API_BASE_URL` — backend NestJS, ex. `http://localhost:3001/api/v1`.
  Quand défini, `src/lib/api/backendClient.ts` est actif (JWT Supabase en
  `Authorization: Bearer`). Quand absent, l'app utilise le chemin
  Supabase/Edge Functions existant.

Jamais de service-role key, token Upstash ou secret dans cet environnement.

## Structure

```
src/
  components/client/ClientView.tsx   # QR ordering (customer)
  context/                          # AuthContext, RealtimeContext
  lib/
    api/          # backendClient (NestJS), edgeFunctions (Supabase Edge)
    domain/       # orderStatus — machine à états pure
    observability/# logger JSON + métriques
    dbEngine.ts   # façade dual-mode (localStorage démo / Supabase live)
    supabaseClient.ts
    seedData.ts   # données de démo
  types/database.ts
public/           # manifest, icônes PWA
```

## Tests

Aucune suite de test automatisée n'est fournie (supprimée). Vérification manuelle
via l'application démarrée (`npm run dev`).
