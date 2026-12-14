export const CATEGORIES = [
  { key: 'pharmacy', name: 'صيدليات' },
  { key: 'restaurants', name: 'مطاعم' },
  { key: 'supermarket', name: 'سوبر ماركت' },
  { key: 'produce', name: 'خضار وفاكهة' },
  { key: 'sweets', name: 'حلويات' },
  { key: 'household', name: 'أدوات منزلية' },
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS shops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    area TEXT NOT NULL,
    inside INTEGER NOT NULL DEFAULT 1,
    rating REAL NOT NULL DEFAULT 4.5,
    is_open INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS drivers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    wallet INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    shop_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    address TEXT NOT NULL,
    item_name TEXT NOT NULL DEFAULT '',
    item_qty INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    product_price INTEGER,
    commission INTEGER,
    delivery INTEGER NOT NULL,
    total INTEGER,
    status TEXT NOT NULL DEFAULT 'new',
    driver_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    accepted_at TEXT,
    bought_at TEXT,
    delivered_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS photos (
    order_id INTEGER PRIMARY KEY,
    mime TEXT NOT NULL,
    data TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS wallet_tx (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    driver_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    order_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
];

const SEED_SHOPS = [
  ['صيدلية أحمد سعد', 'pharmacy', 'انشاص الرمل', 1, 4.8, 1, 'من 9 ص لحد 12 بالليل'],
  ['صيدلية النور', 'pharmacy', 'انشاص الرمل', 1, 4.5, 1, 'من 10 ص لحد 11 بالليل'],
  ['مطعم البركة', 'restaurants', 'انشاص الرمل', 1, 4.6, 1, 'مشويات ووجبات جاهزة'],
  ['سوبر ماركت الأمانة', 'supermarket', 'انشاص الرمل', 1, 4.4, 1, 'بقالة ومنظفات'],
  ['خضار أبو خالد', 'produce', 'انشاص الرمل', 1, 4.7, 1, 'خضار وفاكهة طازة كل يوم'],
  ['حلواني الصفا', 'sweets', 'انشاص الرمل', 1, 4.3, 1, 'كحك وبسكويت وكنافة'],
  ['أدوات منزلية النصر', 'household', 'فايد', 0, 4.2, 1, 'بره انشاص — توصيل 25 ج'],
  ['صيدلية الشفاء', 'pharmacy', 'أبو حماد', 0, 4.0, 0, 'مقفولة مؤقتًا'],
];

const SEED_DRIVERS = [
  ['محمد سعيد', '01000000001', 120],
  ['كريم فتحي', '01000000002', 3],
];

let ready = null;
let cachedSecret = null;

export async function sessionSecret(env) {
  if (cachedSecret) return cachedSecret;
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key = 'session_secret'").first();
  if (row && row.value) {
    cachedSecret = row.value;
    return cachedSecret;
  }
  const fresh = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
  await env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('session_secret', ?)").bind(fresh).run();
  const again = await env.DB.prepare("SELECT value FROM meta WHERE key = 'session_secret'").first();
  cachedSecret = again ? again.value : fresh;
  return cachedSecret;
}

export function ensureSchema(env) {
  if (!ready) {
    ready = (async () => {
      for (const sql of SCHEMA) await env.DB.prepare(sql).run();
      const shops = await env.DB.prepare('SELECT COUNT(*) AS n FROM shops').first();
      if (!shops || shops.n === 0) {
        for (const s of SEED_SHOPS) {
          await env.DB.prepare(
            'INSERT INTO shops (name, category, area, inside, rating, is_open, note) VALUES (?,?,?,?,?,?,?)'
          )
            .bind(...s)
            .run();
        }
      }
      const drivers = await env.DB.prepare('SELECT COUNT(*) AS n FROM drivers').first();
      if (!drivers || drivers.n === 0) {
        for (const d of SEED_DRIVERS) {
          await env.DB.prepare('INSERT INTO drivers (name, phone, wallet) VALUES (?,?,?)')
            .bind(...d)
            .run();
        }
      }
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export const q = {
  shops: (env) => env.DB.prepare('SELECT * FROM shops ORDER BY is_open DESC, rating DESC').all(),
  shop: (env, id) => env.DB.prepare('SELECT * FROM shops WHERE id = ?').bind(id).first(),
  shopsByCat: (env, key) =>
    env.DB.prepare('SELECT * FROM shops WHERE category = ? ORDER BY is_open DESC, rating DESC').bind(key).all(),
  drivers: (env) => env.DB.prepare('SELECT * FROM drivers ORDER BY id').all(),
  driver: (env, id) => env.DB.prepare('SELECT * FROM drivers WHERE id = ?').bind(id).first(),
  driverByPhone: (env, phone) => env.DB.prepare('SELECT * FROM drivers WHERE phone = ?').bind(phone).first(),
  order: (env, id) => env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first(),
  newOrders: (env) =>
    env.DB.prepare(
      `SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id
       WHERE o.status = 'new' ORDER BY o.id DESC LIMIT 100`
    ).all(),
  driverOrders: (env, id) =>
    env.DB.prepare(
      `SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id
       WHERE o.driver_id = ? ORDER BY (o.status = 'delivered'), o.id DESC LIMIT 60`
    )
      .bind(id)
      .all(),
  allOrders: (env) =>
    env.DB.prepare(
      `SELECT o.*, s.name AS shop_name, d.name AS driver_name FROM orders o
       JOIN shops s ON s.id = o.shop_id LEFT JOIN drivers d ON d.id = o.driver_id
       ORDER BY o.id DESC LIMIT 200`
    ).all(),
  photo: (env, orderId) => env.DB.prepare('SELECT mime, data FROM photos WHERE order_id = ?').bind(orderId).first(),
};

export function calc(price, delivery) {
  if (price === null || price === undefined || price === '' || Number.isNaN(Number(price))) {
    return { product_price: null, commission: null, total: null };
  }
  const p = Math.round(Number(price));
  const commission = Math.round(p * 0.1);
  return { product_price: p, commission, total: p + commission + delivery };
}
