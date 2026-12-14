const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'tawsila.db');

const CATEGORIES = [
  { key: 'pharmacy', name: 'صيدليات' },
  { key: 'restaurants', name: 'مطاعم' },
  { key: 'supermarket', name: 'سوبر ماركت' },
  { key: 'produce', name: 'خضار وفاكهة' },
  { key: 'sweets', name: 'حلويات' },
  { key: 'household', name: 'أدوات منزلية' },
];

function openDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS shops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      area TEXT NOT NULL,
      inside INTEGER NOT NULL DEFAULT 1,
      rating REAL NOT NULL DEFAULT 4.5,
      is_open INTEGER NOT NULL DEFAULT 1,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS drivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      wallet INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      shop_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      address TEXT NOT NULL,
      item_name TEXT NOT NULL DEFAULT '',
      item_qty INTEGER NOT NULL DEFAULT 1,
      photo TEXT,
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
    );
    CREATE TABLE IF NOT EXISTS wallet_tx (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      reason TEXT NOT NULL,
      order_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const count = db.prepare('SELECT COUNT(*) AS n FROM shops').get().n;
  if (count === 0) seed(db);
  return db;
}

function seed(db) {
  const addShop = db.prepare(
    'INSERT INTO shops (name, category, area, inside, rating, is_open, note) VALUES (?,?,?,?,?,?,?)'
  );
  const shops = [
    ['صيدلية أحمد سعد', 'pharmacy', 'انشاص الرمل', 1, 4.8, 1, 'من 9 ص لحد 12 بالليل'],
    ['صيدلية النور', 'pharmacy', 'انشاص الرمل', 1, 4.5, 1, 'من 10 ص لحد 11 بالليل'],
    ['مطعم البركة', 'restaurants', 'انشاص الرمل', 1, 4.6, 1, 'مشويات ووجبات جاهزة'],
    ['سوبر ماركت الأمانة', 'supermarket', 'انشاص الرمل', 1, 4.4, 1, 'بقالة ومنظفات'],
    ['خضار أبو خالد', 'produce', 'انشاص الرمل', 1, 4.7, 1, 'خضار وفاكهة طازة كل يوم'],
    ['حلواني الصفا', 'sweets', 'انشاص الرمل', 1, 4.3, 1, 'كحك وبسكويت وكنافة'],
    ['أدوات منزلية النصر', 'household', 'فايد', 0, 4.2, 1, 'بره انشاص - توصيل 25 ج'],
    ['صيدلية الشفاء', 'pharmacy', 'أبو حماد', 0, 4.0, 0, 'مقفولة مؤقتًا'],
  ];
  for (const s of shops) addShop.run(...s);

  const addDriver = db.prepare('INSERT INTO drivers (name, phone, wallet) VALUES (?,?,?)');
  addDriver.run('محمد سعيد', '01000000001', 120);
  addDriver.run('كريم فتحي', '01000000002', 3);
}

module.exports = { openDb, CATEGORIES, DB_PATH };
