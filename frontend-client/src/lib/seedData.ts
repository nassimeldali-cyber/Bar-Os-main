/**
 * Seed data for local demo mode (Zoo Bar).
 *
 * Categories & products match the full Zoo Bar menu from:
 *   https://kmandi-app.tn/kmenu/?user=1360834843
 *   (2 sections: Kitchen & Bar, 10 categories, 79 items)
 *
 * All identifiers are valid RFC 4122 UUIDs compatible with PostgreSQL UUID columns.
 * When Supabase IS configured and hydration succeeds, this seed data is replaced
 * in-memory by the real database rows during tryHydrateFromSupabase() / hydrateQrTable().
 */

import { DbState } from './dbEngine';

const NOW = new Date().toISOString();

const RESTAURANT_ID = 'a0000000-0000-0000-0000-000000000001';

const PROFILE_IDS = {
  manager: 'b0000000-0000-4000-8000-000000000101',
  karim: 'b0000000-0000-4000-8000-000000000102',
  sarra: 'b0000000-0000-4000-8000-000000000103',
  nabil: 'b0000000-0000-4000-8000-000000000104',
};

const TABLE_IDS = Array.from({ length: 10 }, (_, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  return `d0000000-0000-0000-0000-0000000000${num}`;
});

const QR_TOKENS = Array.from({ length: 10 }, (_, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  return `e1000000-0000-4000-8000-0000000000${num}`;
});

const CAT_IDS = {
  tapas: 'c1000000-0000-4000-8000-000000000001',
  plat: 'c1000000-0000-4000-8000-000000000002',
  pizza: 'c1000000-0000-4000-8000-000000000003',
  soft: 'c1000000-0000-4000-8000-000000000004',
  redWine: 'c1000000-0000-4000-8000-000000000005',
  whiteWine: 'c1000000-0000-4000-8000-000000000006',
  roseWine: 'c1000000-0000-4000-8000-000000000007',
  shoots: 'c1000000-0000-4000-8000-000000000008',
  mocktails: 'c1000000-0000-4000-8000-000000000009',
  cocktail: 'c1000000-0000-4000-8000-000000000010',
};

const rawProducts: Array<{
  categoryId: string;
  name: string;
  description: string;
  price: number;
  displayOrder: number;
}> = [
  // Kitchen: Tapas (12)
  { categoryId: CAT_IDS.tapas, name: 'Crevettes pannées', description: '', price: 17, displayOrder: 1 },
  { categoryId: CAT_IDS.tapas, name: 'Crevettes Sautteés', description: '', price: 17, displayOrder: 2 },
  { categoryId: CAT_IDS.tapas, name: 'Brochette mixte', description: '', price: 20, displayOrder: 3 },
  { categoryId: CAT_IDS.tapas, name: 'Brochettes escalopes', description: '', price: 17, displayOrder: 4 },
  { categoryId: CAT_IDS.tapas, name: 'Boulettes de poulet panées', description: '', price: 17, displayOrder: 5 },
  { categoryId: CAT_IDS.tapas, name: 'Boulettes de bœuf panées', description: '', price: 17, displayOrder: 6 },
  { categoryId: CAT_IDS.tapas, name: 'Escalope panée', description: '', price: 17, displayOrder: 7 },
  { categoryId: CAT_IDS.tapas, name: 'Ailes de poulet grillées', description: '', price: 14, displayOrder: 8 },
  { categoryId: CAT_IDS.tapas, name: 'Bnadek', description: '', price: 17, displayOrder: 9 },
  { categoryId: CAT_IDS.tapas, name: 'Patatas', description: '', price: 14, displayOrder: 10 },
  { categoryId: CAT_IDS.tapas, name: 'Assiette fruits', description: '', price: 25, displayOrder: 11 },
  { categoryId: CAT_IDS.tapas, name: 'Assiette fromages', description: '', price: 35, displayOrder: 12 },

  // Kitchen: Plat (15)
  { categoryId: CAT_IDS.plat, name: 'Foie grillé', description: '', price: 20, displayOrder: 1 },
  { categoryId: CAT_IDS.plat, name: 'Merguez grillées', description: '', price: 17, displayOrder: 2 },
  { categoryId: CAT_IDS.plat, name: 'Calamars farcie', description: '', price: 20, displayOrder: 3 },
  { categoryId: CAT_IDS.plat, name: 'kamounia mixte', description: '', price: 29, displayOrder: 4 },
  { categoryId: CAT_IDS.plat, name: 'kamounia poulpe', description: '', price: 34, displayOrder: 5 },
  { categoryId: CAT_IDS.plat, name: 'kamounia fruit de mer', description: '', price: 34, displayOrder: 6 },
  { categoryId: CAT_IDS.plat, name: 'methawma', description: '', price: 27, displayOrder: 7 },
  { categoryId: CAT_IDS.plat, name: 'klaya mixte', description: '', price: 32, displayOrder: 8 },
  { categoryId: CAT_IDS.plat, name: 'jelbana seiche', description: '', price: 29, displayOrder: 9 },
  { categoryId: CAT_IDS.plat, name: 'akod', description: '', price: 27, displayOrder: 10 },
  { categoryId: CAT_IDS.plat, name: 'plat crevette', description: '', price: 35, displayOrder: 11 },
  { categoryId: CAT_IDS.plat, name: 'plat thon/espadon', description: '', price: 27, displayOrder: 12 },
  { categoryId: CAT_IDS.plat, name: 'spaghetti fruit de mer', description: '', price: 34, displayOrder: 13 },
  { categoryId: CAT_IDS.plat, name: 'madfouna', description: '', price: 32, displayOrder: 14 },
  { categoryId: CAT_IDS.plat, name: 'plat sardine', description: '', price: 22, displayOrder: 15 },

  // Kitchen: Pizza (8)
  { categoryId: CAT_IDS.pizza, name: 'Demi mazzia pepperoni', description: '', price: 25, displayOrder: 1 },
  { categoryId: CAT_IDS.pizza, name: 'Demi mazzia anchois', description: '', price: 25, displayOrder: 2 },
  { categoryId: CAT_IDS.pizza, name: 'Demi mazzia thon', description: '', price: 25, displayOrder: 3 },
  { categoryId: CAT_IDS.pizza, name: 'Demi mazzia 3 formage', description: '', price: 27, displayOrder: 4 },
  { categoryId: CAT_IDS.pizza, name: 'Mazzia anchois', description: '', price: 49, displayOrder: 5 },
  { categoryId: CAT_IDS.pizza, name: 'Mazzia pepperoni', description: '', price: 49, displayOrder: 6 },
  { categoryId: CAT_IDS.pizza, name: 'Mazzia thon', description: '', price: 49, displayOrder: 7 },
  { categoryId: CAT_IDS.pizza, name: 'Mazzia 3 formage', description: '', price: 52, displayOrder: 8 },

  // Bar: Soft (5)
  { categoryId: CAT_IDS.soft, name: 'Eau 1l', description: '', price: 8, displayOrder: 1 },
  { categoryId: CAT_IDS.soft, name: 'Soda', description: '', price: 9, displayOrder: 2 },
  { categoryId: CAT_IDS.soft, name: 'Boisson énergétique', description: '', price: 13, displayOrder: 3 },
  { categoryId: CAT_IDS.soft, name: 'Café', description: '', price: 8, displayOrder: 4 },
  { categoryId: CAT_IDS.soft, name: 'Garçi', description: '', price: 8, displayOrder: 5 },

  // Bar: Red Wine (6)
  { categoryId: CAT_IDS.redWine, name: 'Magon 3/4', description: '', price: 56, displayOrder: 1 },
  { categoryId: CAT_IDS.redWine, name: 'Magon 1/2', description: '', price: 32, displayOrder: 2 },
  { categoryId: CAT_IDS.redWine, name: 'Magnifique', description: '', price: 72, displayOrder: 3 },
  { categoryId: CAT_IDS.redWine, name: 'Selian', description: '', price: 63, displayOrder: 4 },
  { categoryId: CAT_IDS.redWine, name: 'Jour et nuit', description: '', price: 62, displayOrder: 5 },
  { categoryId: CAT_IDS.redWine, name: 'Soltane', description: '', price: 71, displayOrder: 6 },

  // Bar: White Wine (11)
  { categoryId: CAT_IDS.whiteWine, name: 'Chardonnay', description: '', price: 64, displayOrder: 1 },
  { categoryId: CAT_IDS.whiteWine, name: 'Magnifique', description: '', price: 70, displayOrder: 2 },
  { categoryId: CAT_IDS.whiteWine, name: 'Selian', description: '', price: 64, displayOrder: 3 },
  { categoryId: CAT_IDS.whiteWine, name: 'Muscat kelibia 3/4', description: '', price: 63, displayOrder: 4 },
  { categoryId: CAT_IDS.whiteWine, name: 'Verdejo', description: '', price: 91, displayOrder: 5 },
  { categoryId: CAT_IDS.whiteWine, name: 'GIOIA', description: '', price: 73, displayOrder: 6 },
  { categoryId: CAT_IDS.whiteWine, name: 'Jour et nuit', description: '', price: 66, displayOrder: 7 },
  { categoryId: CAT_IDS.whiteWine, name: 'Soltane', description: '', price: 71, displayOrder: 8 },
  { categoryId: CAT_IDS.whiteWine, name: 'Magon 1/2', description: '', price: 32, displayOrder: 9 },
  { categoryId: CAT_IDS.whiteWine, name: 'Jour et nuit 1/2', description: '', price: 35, displayOrder: 10 },
  { categoryId: CAT_IDS.whiteWine, name: 'Magon 3/4', description: '', price: 54, displayOrder: 11 },

  // Bar: Rosé wine (11)
  { categoryId: CAT_IDS.roseWine, name: 'Magon 3/4', description: '', price: 54, displayOrder: 1 },
  { categoryId: CAT_IDS.roseWine, name: 'Magon 1/2', description: '', price: 32, displayOrder: 2 },
  { categoryId: CAT_IDS.roseWine, name: 'Selian', description: '', price: 64, displayOrder: 3 },
  { categoryId: CAT_IDS.roseWine, name: 'désir', description: '', price: 64, displayOrder: 4 },
  { categoryId: CAT_IDS.roseWine, name: 'GIOIA', description: '', price: 73, displayOrder: 5 },
  { categoryId: CAT_IDS.roseWine, name: 'Soltane', description: '', price: 71, displayOrder: 6 },
  { categoryId: CAT_IDS.roseWine, name: 'Jour et nuit', description: '', price: 66, displayOrder: 7 },
  { categoryId: CAT_IDS.roseWine, name: 'Jour et nuit 1/2', description: '', price: 35, displayOrder: 8 },
  { categoryId: CAT_IDS.roseWine, name: 'Magnifique 1/2', description: '', price: 37, displayOrder: 9 },
  { categoryId: CAT_IDS.roseWine, name: 'Magnifique', description: '', price: 70, displayOrder: 10 },
  { categoryId: CAT_IDS.roseWine, name: 'Graizy', description: '', price: 83, displayOrder: 11 },

  // Bar: Shoots (4)
  { categoryId: CAT_IDS.shoots, name: 'TGV', description: 'Tequila Mexicain / Gin Lemon / Vodka Strawberry', price: 12, displayOrder: 1 },
  { categoryId: CAT_IDS.shoots, name: 'Cocaïne Liquide', description: 'Couraco Bleu / Vodka Nature / Triple Sec', price: 16, displayOrder: 2 },
  { categoryId: CAT_IDS.shoots, name: 'Kamikaze', description: 'Energy Drink / Vodka Nature / Bombon Haribo', price: 12, displayOrder: 3 },
  { categoryId: CAT_IDS.shoots, name: 'taquilla', description: '', price: 16, displayOrder: 4 },

  // Bar: Mocktails (1)
  { categoryId: CAT_IDS.mocktails, name: 'Orange Is the New Passion', description: 'Jus mange/ Fruit de passion/ Jus d’orange', price: 18, displayOrder: 1 },

  // Bar: Cocktail (6)
  { categoryId: CAT_IDS.cocktail, name: 'Orange Is the New Passion', description: 'Jus mange/ Fruit de passion/ jus d’orange', price: 18, displayOrder: 1 },
  { categoryId: CAT_IDS.cocktail, name: 'CHAMELEON', description: 'Gin/ jus de citron/ Basilic/ Concombre', price: 18, displayOrder: 2 },
  { categoryId: CAT_IDS.cocktail, name: 'Hakuna Matata', description: 'jus ananas/ vanille vodka/ jus de citron/ fruit de passion', price: 20, displayOrder: 3 },
  { categoryId: CAT_IDS.cocktail, name: 'Pink Panther', description: 'Campari/ jus de pamplemousse/ rose/ gin floral/ jus de citron', price: 22, displayOrder: 4 },
  { categoryId: CAT_IDS.cocktail, name: 'RANGO', description: 'Crème de menthe/ pastis/ vodka/ jus d’ananas/ noix de coco/ Jus de citron', price: 18, displayOrder: 5 },
  { categoryId: CAT_IDS.cocktail, name: 'Grizzy', description: 'sirops hibiscus home made tequila/ Jus de citron/ Pamplemousse', price: 18, displayOrder: 6 },
];

export const SEED_STATE: DbState = {
  restaurants: [
    {
      id: RESTAURANT_ID,
      name: 'Zoo Bar',
      slug: 'zoo-bar',
      tagline: 'Lounge, Tapas & Mixologie',
      logo_url: undefined,
      address: 'Tunis, Tunisie',
      phone: '+216 71 000 000',
      currency: 'TND',
      tax_rate: 10,
      wifi_ssid: undefined,
      wifi_password: undefined,
      created_at: NOW,
      updated_at: NOW,
    },
  ],

  profiles: [
    {
      id: PROFILE_IDS.manager,
      email: 'manager@zoobar.tn',
      full_name: 'Yassine Gérant',
      username: 'MANAGER_01',
      role: 'MANAGER',
      avatar_url: undefined,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: PROFILE_IDS.karim,
      email: 'karim@zoobar.tn',
      full_name: 'Karim Serveur',
      username: 'U873',
      role: 'SERVER',
      avatar_url: undefined,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: PROFILE_IDS.sarra,
      email: 'sarra@zoobar.tn',
      full_name: 'Sarra Serveuse',
      username: 'U874',
      role: 'SERVER',
      avatar_url: undefined,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: PROFILE_IDS.nabil,
      email: 'nabil@zoobar.tn',
      full_name: 'Nabil Serveur',
      username: 'NABIL',
      role: 'SERVER',
      avatar_url: undefined,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
  ],

  restaurantUsers: [
    {
      id: 'e0000000-0000-4000-8000-000000000101',
      restaurant_id: RESTAURANT_ID,
      user_id: PROFILE_IDS.manager,
      role: 'MANAGER',
      created_at: NOW,
    },
    {
      id: 'e0000000-0000-4000-8000-000000000102',
      restaurant_id: RESTAURANT_ID,
      user_id: PROFILE_IDS.karim,
      role: 'SERVER',
      created_at: NOW,
    },
    {
      id: 'e0000000-0000-4000-8000-000000000103',
      restaurant_id: RESTAURANT_ID,
      user_id: PROFILE_IDS.sarra,
      role: 'SERVER',
      created_at: NOW,
    },
    {
      id: 'e0000000-0000-4000-8000-000000000104',
      restaurant_id: RESTAURANT_ID,
      user_id: PROFILE_IDS.nabil,
      role: 'SERVER',
      created_at: NOW,
    },
  ],

  tables: [
    { id: TABLE_IDS[0], restaurant_id: RESTAURANT_ID, table_number: '01', zone: 'Terrasse', status: 'AVAILABLE', is_active: true, qr_code_url: undefined, qr_token: QR_TOKENS[0], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[1], restaurant_id: RESTAURANT_ID, table_number: '02', zone: 'Terrasse', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[1], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[2], restaurant_id: RESTAURANT_ID, table_number: '03', zone: 'Terrasse', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[2], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[3], restaurant_id: RESTAURANT_ID, table_number: '04', zone: 'Salle Lounge', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[3], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[4], restaurant_id: RESTAURANT_ID, table_number: '05', zone: 'Salle Lounge', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[4], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[5], restaurant_id: RESTAURANT_ID, table_number: '06', zone: 'Salle Lounge', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[5], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[6], restaurant_id: RESTAURANT_ID, table_number: '07', zone: 'Salle Lounge', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[6], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[7], restaurant_id: RESTAURANT_ID, table_number: '08', zone: 'Bar VIP', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[7], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[8], restaurant_id: RESTAURANT_ID, table_number: '09', zone: 'Bar VIP', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[8], created_at: NOW, updated_at: NOW },
    { id: TABLE_IDS[9], restaurant_id: RESTAURANT_ID, table_number: '10', zone: 'Bar VIP', status: 'AVAILABLE', is_active: true, qr_token: QR_TOKENS[9], created_at: NOW, updated_at: NOW },
  ],

  tableSessions: [],

  serverAssignments: [
    { id: 'f0000000-0000-4000-8000-000000000001', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.karim, table_id: TABLE_IDS[0], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000002', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.karim, table_id: TABLE_IDS[1], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000003', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.karim, table_id: TABLE_IDS[2], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000004', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.karim, table_id: TABLE_IDS[6], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000005', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.sarra, table_id: TABLE_IDS[3], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000006', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.sarra, table_id: TABLE_IDS[4], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000007', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.sarra, table_id: TABLE_IDS[5], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000008', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.sarra, table_id: TABLE_IDS[7], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000009', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.nabil, table_id: TABLE_IDS[8], assigned_at: NOW },
    { id: 'f0000000-0000-4000-8000-000000000010', restaurant_id: RESTAURANT_ID, server_id: PROFILE_IDS.nabil, table_id: TABLE_IDS[9], assigned_at: NOW },
  ],

  categories: [
    { id: CAT_IDS.tapas, restaurant_id: RESTAURANT_ID, name: 'Tapas', icon: 'UtensilsCrossed', section: 'Kitchen', display_order: 1, is_active: true, created_at: NOW },
    { id: CAT_IDS.plat, restaurant_id: RESTAURANT_ID, name: 'Plat', icon: 'Flame', section: 'Kitchen', display_order: 2, is_active: true, created_at: NOW },
    { id: CAT_IDS.pizza, restaurant_id: RESTAURANT_ID, name: 'Pizza', icon: 'Flame', section: 'Kitchen', display_order: 3, is_active: true, created_at: NOW },
    { id: CAT_IDS.soft, restaurant_id: RESTAURANT_ID, name: 'Soft', icon: 'Coffee', section: 'Bar', display_order: 4, is_active: true, created_at: NOW },
    { id: CAT_IDS.redWine, restaurant_id: RESTAURANT_ID, name: 'Red Wine', icon: 'Wine', section: 'Bar', display_order: 5, is_active: true, created_at: NOW },
    { id: CAT_IDS.whiteWine, restaurant_id: RESTAURANT_ID, name: 'White Wine', icon: 'Wine', section: 'Bar', display_order: 6, is_active: true, created_at: NOW },
    { id: CAT_IDS.roseWine, restaurant_id: RESTAURANT_ID, name: 'Rosé wine', icon: 'Wine', section: 'Bar', display_order: 7, is_active: true, created_at: NOW },
    { id: CAT_IDS.shoots, restaurant_id: RESTAURANT_ID, name: 'Shoots', icon: 'Zap', section: 'Bar', display_order: 8, is_active: true, created_at: NOW },
    { id: CAT_IDS.mocktails, restaurant_id: RESTAURANT_ID, name: 'Mocktails', icon: 'Sparkles', section: 'Bar', display_order: 9, is_active: true, created_at: NOW },
    { id: CAT_IDS.cocktail, restaurant_id: RESTAURANT_ID, name: 'Cocktail', icon: 'Wine', section: 'Bar', display_order: 10, is_active: true, created_at: NOW },
  ],

  products: rawProducts.map((p, idx) => ({
    id: `11000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    restaurant_id: RESTAURANT_ID,
    category_id: p.categoryId,
    name: p.name,
    description: p.description,
    price: p.price,
    image_url: undefined,
    available: true,
    display_order: p.displayOrder,
    created_at: NOW,
    updated_at: NOW,
  })),

  orders: [],
  orderItems: [],
  payments: [],
  serviceRequests: [],
  notifications: [],
  auditLogs: [],

  counters: {
    orderSeq: 1,
    sessionSeq: 1,
  },
};
