# Politiques de Sécurité — Row Level Security (RLS)

> **État :** les politiques historiques de la migration `20261008000002_rls_policies.sql` accordaient un accès anonyme trop large. La migration `20261011000001_harden_anonymous_access.sql` retire ces accès directs et ne laisse publiques que les catégories actives et les produits disponibles. Les flux QR sont désormais routés via les RPC `SECURITY DEFINER` `get_qr_table_context`, `open_qr_table_session`, `place_qr_order`, `request_qr_bill`, `create_qr_service_request` (migration `20261205000001_secure_qr_rpcs_and_rls.sql`), qui valident le jeton QR et interdisent tout accès direct client. La migration `20261215000001_hardening_consistency_fixes.sql` ajoute : policy SELECT `restaurants` pour le personnel, validation des transitions de statut et des paiements dans les RPC staff, numérotation de commande côté serveur (`order_number_seq`), clé d'idempotence sur `orders`, et resserrement des policies d'écriture (`orders`, `payments`, `service_requests`, `notifications`, `audit_logs`).

## 1. Principes RLS fondamentaux

Chaque requête vers PostgreSQL passe par l'application stricte des règles RLS définies dans `supabase/migrations/20261008000002_rls_policies.sql`.

### Règles pour le MANAGER :
- Accès en lecture/écriture total et exclusif à toutes les entités rattachées à son `restaurant_id`.
- Interdiction totale de lire ou modifier les restaurants tiers (isolation multi-tenant stricte).

### Règles pour le SERVER :
- Lecture des tables du restaurant, avec restriction des mises à jour aux tables assignées via `server_table_assignments`.
- Gestion des commandes et transmission caisse pour son établissement.
- Interdiction de modifier les configurations du restaurant, les prix, les catégories ou de créer des serveurs.

### Règles pour le CLIENT :
- Lecture autorisée des données publiques du menu (`categories`, `products` avec `available = true`).
- Lecture autorisée de la table scannée et de la session active de cette table.
- Création de commande (`INSERT INTO orders`) uniquement sur une session `OPEN` valide.
- Mise à jour autorisée uniquement pour passer la session au statut `ADDITION_REQUESTED`.
- **Interdiction formelle** d'accéder aux données financières globales, aux dashboards staff, ou de modifier les paiements.
