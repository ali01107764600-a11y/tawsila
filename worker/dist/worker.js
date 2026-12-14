// src/db.js
var CATEGORIES = [
  { key: "pharmacy", name: "صيدليات" },
  { key: "restaurants", name: "مطاعم" },
  { key: "supermarket", name: "سوبر ماركت" },
  { key: "produce", name: "خضار وفاكهة" },
  { key: "sweets", name: "حلويات" },
  { key: "household", name: "أدوات منزلية" }
];
var SCHEMA = [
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
  )`
];
var SEED_SHOPS = [
  ["صيدلية أحمد سعد", "pharmacy", "انشاص الرمل", 1, 4.8, 1, "من 9 ص لحد 12 بالليل"],
  ["صيدلية النور", "pharmacy", "انشاص الرمل", 1, 4.5, 1, "من 10 ص لحد 11 بالليل"],
  ["مطعم البركة", "restaurants", "انشاص الرمل", 1, 4.6, 1, "مشويات ووجبات جاهزة"],
  ["سوبر ماركت الأمانة", "supermarket", "انشاص الرمل", 1, 4.4, 1, "بقالة ومنظفات"],
  ["خضار أبو خالد", "produce", "انشاص الرمل", 1, 4.7, 1, "خضار وفاكهة طازة كل يوم"],
  ["حلواني الصفا", "sweets", "انشاص الرمل", 1, 4.3, 1, "كحك وبسكويت وكنافة"],
  ["أدوات منزلية النصر", "household", "فايد", 0, 4.2, 1, "بره انشاص — توصيل 25 ج"],
  ["صيدلية الشفاء", "pharmacy", "أبو حماد", 0, 4, 0, "مقفولة مؤقتًا"]
];
var SEED_DRIVERS = [
  ["محمد سعيد", "01000000001", 120],
  ["كريم فتحي", "01000000002", 3]
];
var ready = null;
var cachedSecret = null;
async function sessionSecret(env) {
  if (cachedSecret) return cachedSecret;
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key = 'session_secret'").first();
  if (row && row.value) {
    cachedSecret = row.value;
    return cachedSecret;
  }
  const fresh = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
  await env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('session_secret', ?)").bind(fresh).run();
  const again = await env.DB.prepare("SELECT value FROM meta WHERE key = 'session_secret'").first();
  cachedSecret = again ? again.value : fresh;
  return cachedSecret;
}
function ensureSchema(env) {
  if (!ready) {
    ready = (async () => {
      for (const sql of SCHEMA) await env.DB.prepare(sql).run();
      const shops = await env.DB.prepare("SELECT COUNT(*) AS n FROM shops").first();
      if (!shops || shops.n === 0) {
        for (const s of SEED_SHOPS) {
          await env.DB.prepare(
            "INSERT INTO shops (name, category, area, inside, rating, is_open, note) VALUES (?,?,?,?,?,?,?)"
          ).bind(...s).run();
        }
      }
      const drivers = await env.DB.prepare("SELECT COUNT(*) AS n FROM drivers").first();
      if (!drivers || drivers.n === 0) {
        for (const d of SEED_DRIVERS) {
          await env.DB.prepare("INSERT INTO drivers (name, phone, wallet) VALUES (?,?,?)").bind(...d).run();
        }
      }
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
var q = {
  shops: (env) => env.DB.prepare("SELECT * FROM shops ORDER BY is_open DESC, rating DESC").all(),
  shop: (env, id) => env.DB.prepare("SELECT * FROM shops WHERE id = ?").bind(id).first(),
  shopsByCat: (env, key) => env.DB.prepare("SELECT * FROM shops WHERE category = ? ORDER BY is_open DESC, rating DESC").bind(key).all(),
  drivers: (env) => env.DB.prepare("SELECT * FROM drivers ORDER BY id").all(),
  driver: (env, id) => env.DB.prepare("SELECT * FROM drivers WHERE id = ?").bind(id).first(),
  driverByPhone: (env, phone) => env.DB.prepare("SELECT * FROM drivers WHERE phone = ?").bind(phone).first(),
  order: (env, id) => env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first(),
  newOrders: (env) => env.DB.prepare(
    `SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id
       WHERE o.status = 'new' ORDER BY o.id DESC LIMIT 100`
  ).all(),
  driverOrders: (env, id) => env.DB.prepare(
    `SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id
       WHERE o.driver_id = ? ORDER BY (o.status = 'delivered'), o.id DESC LIMIT 60`
  ).bind(id).all(),
  allOrders: (env) => env.DB.prepare(
    `SELECT o.*, s.name AS shop_name, d.name AS driver_name FROM orders o
       JOIN shops s ON s.id = o.shop_id LEFT JOIN drivers d ON d.id = o.driver_id
       ORDER BY o.id DESC LIMIT 200`
  ).all(),
  photo: (env, orderId) => env.DB.prepare("SELECT mime, data FROM photos WHERE order_id = ?").bind(orderId).first()
};
function calc(price, delivery) {
  if (price === null || price === void 0 || price === "" || Number.isNaN(Number(price))) {
    return { product_price: null, commission: null, total: null };
  }
  const p = Math.round(Number(price));
  const commission = Math.round(p * 0.1);
  return { product_price: p, commission, total: p + commission + delivery };
}

// src/style.js
var CSS = ':root{\n  --bg:#f2f4f6; --card:#fff; --ink:#0f172a; --muted:#667085; --line:#e7eaef;\n  --brand:#0f7a5a; --brand-dark:#0b5c43; --brand-soft:#e8f4ef;\n  --amber-soft:#fef3e2; --red:#b42318; --red-soft:#fdecea;\n  --radius:18px; --shadow:0 1px 2px rgba(16,24,40,.06),0 1px 3px rgba(16,24,40,.04);\n}\n*{box-sizing:border-box}\nhtml,body{margin:0;padding:0}\nbody{font-family:"Noto Sans Arabic","Segoe UI",system-ui,sans-serif;background:#e9edf1;color:var(--ink);line-height:1.6;-webkit-font-smoothing:antialiased}\na{color:inherit;text-decoration:none}\n.app{max-width:460px;margin:0 auto;min-height:100vh;background:var(--bg);padding-bottom:36px;position:relative}\n.top{padding:18px 18px 10px;display:flex;align-items:center;gap:12px}\n.brand{display:flex;align-items:center;gap:10px}\n.mark{width:40px;height:40px;border-radius:13px;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:700;font-size:20px;box-shadow:var(--shadow)}\n.brand h1{font-size:20px;margin:0;font-weight:700}\n.brand p{margin:0;font-size:12px;color:var(--muted)}\n.top .spacer{flex:1}\n.pill{font-size:11px;padding:4px 10px;border-radius:999px;background:var(--brand-soft);color:var(--brand-dark);font-weight:600}\n.wrap{padding:0 16px}\n.card{background:var(--card);border-radius:var(--radius);box-shadow:var(--shadow);padding:16px}\n.fee-strip{margin:14px 0 4px;background:linear-gradient(135deg,#0f7a5a,#127f5f 60%,#0b5c43);color:#fff;border-radius:16px;padding:12px 14px;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;box-shadow:0 6px 16px rgba(15,122,90,.18)}\n.fee-strip .dot{width:6px;height:6px;border-radius:50%;background:#8ef0c8;flex:none}\nh2.sec{font-size:15px;margin:22px 0 10px;font-weight:700}\n.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n.cat{background:var(--card);border-radius:16px;padding:14px 12px;display:flex;flex-direction:column;gap:8px;box-shadow:var(--shadow);border:1px solid transparent}\n.cat .ico{width:40px;height:40px;border-radius:12px;background:var(--brand-soft);color:var(--brand-dark);display:grid;place-items:center}\n.cat .nm{font-size:14px;font-weight:700}\n.cat .sub{font-size:11px;color:var(--muted);margin-top:-4px}\n.shop{display:flex;gap:12px;align-items:flex-start;background:var(--card);border-radius:16px;padding:14px;box-shadow:var(--shadow);margin-bottom:10px}\n.avatar{width:44px;height:44px;border-radius:13px;background:#eef2f6;display:grid;place-items:center;font-weight:700;color:#475467;flex:none;font-size:17px}\n.shop .body{flex:1;min-width:0}\n.shop .nm{font-weight:700;font-size:15px}\n.shop .meta{font-size:12px;color:var(--muted);display:flex;gap:8px;flex-wrap:wrap;margin-top:2px}\n.badge{font-size:11px;padding:2px 8px;border-radius:999px;font-weight:600}\n.badge.open{background:var(--brand-soft);color:var(--brand-dark)}\n.badge.closed{background:#f2f4f7;color:#667085}\n.rate{color:#b54708;font-weight:600}\n.back{display:inline-flex;align-items:center;gap:6px;color:var(--muted);font-size:13px;padding:14px 18px 0}\n.hdr{padding:6px 16px 0}\n.hdr h2{margin:8px 0 2px;font-size:22px}\n.hdr p{margin:0;color:var(--muted);font-size:13px}\n.hero{background:var(--card);border-radius:var(--radius);padding:16px;box-shadow:var(--shadow);margin-top:12px}\n.hero .row{display:flex;align-items:center;gap:12px}\n.hero h3{margin:0;font-size:18px}\n.howto{background:var(--amber-soft);border:1px solid #f7dfb8;border-radius:14px;padding:12px 14px;margin-top:12px;font-size:13px;color:#7a4405}\n.howto b{display:block;margin-bottom:4px;color:#8a4b06}\n.howto p{margin:0}\n.btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:0;border-radius:14px;padding:14px 16px;font-size:15px;font-weight:700;font-family:inherit;background:var(--brand);color:#fff;cursor:pointer;margin-top:14px}\n.btn:disabled{background:#cfd6dd;color:#7c8794;cursor:not-allowed}\n.btn.ghost{background:#fff;color:var(--brand-dark);border:1.5px solid var(--brand)}\n.btn.small{padding:9px 12px;font-size:13px;border-radius:11px;margin-top:0;width:auto}\n.btn.dark{background:#1d2939}\n.field{margin-top:12px}\n.field label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}\n.field .hint{font-size:11px;color:var(--muted);font-weight:400;margin-inline-start:6px}\ninput[type=text],input[type=tel],input[type=number],input[type=password],textarea,select{width:100%;border:1px solid var(--line);background:#fbfcfd;border-radius:12px;padding:12px 14px;font-size:15px;font-family:inherit;color:var(--ink)}\ninput:focus,textarea:focus,select:focus{outline:2px solid #bfe6d7;border-color:var(--brand)}\ntextarea{min-height:74px;resize:vertical}\n.file{background:#fbfcfd;border:1px dashed #cbd5e1;border-radius:12px;padding:12px;font-size:13px;color:var(--muted);width:100%}\n.line{display:flex;justify-content:space-between;gap:12px;padding:9px 0;font-size:14px;border-bottom:1px dashed var(--line)}\n.line:last-child{border-bottom:0}\n.line .k{color:var(--muted)}\n.line .v{font-weight:600}\n.total{display:flex;justify-content:space-between;align-items:center;background:var(--brand-soft);border-radius:14px;padding:14px;margin-top:12px}\n.total .k{font-weight:700;color:var(--brand-dark);font-size:14px}\n.total .v{font-weight:800;font-size:22px;color:var(--brand-dark)}\n.note{font-size:12px;color:var(--muted);margin-top:10px;line-height:1.7}\n.banner{border-radius:14px;padding:12px 14px;font-size:13px;margin-top:12px}\n.banner.warn{background:var(--amber-soft);color:#7a4405;border:1px solid #f7dfb8}\n.banner.err{background:var(--red-soft);color:var(--red);border:1px solid #f5c6c2}\n.banner.ok{background:var(--brand-soft);color:var(--brand-dark);border:1px solid #c7e8db}\n.wallet{background:linear-gradient(135deg,#1d2939,#101828);color:#fff;border-radius:18px;padding:16px;margin-top:12px}\n.wallet .lbl{font-size:12px;color:#98a2b3}\n.wallet .amt{font-size:28px;font-weight:800;margin-top:2px}\n.wallet .amt small{font-size:14px;font-weight:600;color:#98a2b3}\n.wallet .sub{font-size:11px;color:#98a2b3;margin-top:2px}\n.chip{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px}\n.chip.new{background:#eef2ff;color:#3538cd}\n.chip.accepted{background:#fef3e2;color:#b45309}\n.chip.bought{background:#e8f4ef;color:#0b5c43}\n.chip.delivered{background:#f2f4f7;color:#475467}\n.order{background:var(--card);border-radius:16px;padding:14px;box-shadow:var(--shadow);margin-bottom:10px;display:block}\n.order .r1{display:flex;justify-content:space-between;align-items:center;gap:8px}\n.order .code{font-size:12px;color:var(--muted);font-weight:600}\n.order .nm{font-weight:700;font-size:15px;margin-top:4px}\n.order .meta{font-size:12px;color:var(--muted);margin-top:2px}\n.order .money{font-weight:800;font-size:16px;color:var(--brand-dark);margin-top:6px}\n.kv{display:flex;justify-content:space-between;gap:10px;padding:8px 0;font-size:14px;border-bottom:1px solid #f1f4f7}\n.kv:last-child{border-bottom:0}\n.kv .k{color:var(--muted);font-size:13px}\n.kv .v{font-weight:600;text-align:left;direction:ltr;unicode-bidi:plaintext}\n.actions{padding:12px 16px 4px;margin-top:14px}\n.timeline{display:flex;flex-direction:column;gap:0;margin-top:6px}\n.step{display:flex;gap:10px;align-items:flex-start;font-size:13px;color:var(--muted);padding:5px 0}\n.step .d{width:16px;height:16px;border-radius:50%;border:2px solid #cfd6dd;flex:none;margin-top:4px}\n.step.done{color:var(--ink);font-weight:600}\n.step.done .d{background:var(--brand);border-color:var(--brand)}\n.step.now .d{border-color:var(--brand);box-shadow:0 0 0 3px var(--brand-soft)}\n.thumb{width:100%;max-height:240px;object-fit:cover;object-position:top;border-radius:14px;border:1px solid var(--line);margin-top:12px;display:block}\n.tabs{display:flex;gap:6px;background:#e7ebef;border-radius:12px;padding:4px;margin:12px 16px 0}\n.tabs a{flex:1;text-align:center;font-size:13px;font-weight:600;padding:8px;border-radius:9px;color:#475467}\n.tabs a.on{background:#fff;color:var(--ink);box-shadow:var(--shadow)}\n.adminrow{display:flex;gap:10px;align-items:center;justify-content:space-between;background:var(--card);border-radius:14px;padding:12px 14px;box-shadow:var(--shadow);margin-bottom:8px}\n.adminrow .nm{font-weight:700;font-size:14px}\n.adminrow .meta{font-size:11px;color:var(--muted)}\n.tag{font-size:10px;padding:2px 7px;border-radius:6px;background:#f2f4f7;color:#475467;font-weight:600}\n.footer{text-align:center;font-size:11px;color:#98a2b3;padding:22px 16px 6px}\n.link{color:var(--brand-dark);font-weight:600;font-size:13px}\n.stack{display:flex;flex-direction:column;gap:8px}\n.two{display:flex;gap:10px}\n.two>*{flex:1}\n\ninput[type=number]{-moz-appearance:textfield}\ninput[type=number]::-webkit-outer-spin-button,input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}\ninput[type=file]{font-family:inherit}\n\n.demo-bar{background:#1d2939;color:#ffd98a;font-size:11px;font-weight:600;text-align:center;padding:7px 12px;line-height:1.5}\n';

// src/auth.js
var enc = new TextEncoder();
function b64url(bytes) {
  let s = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - s.length % 4) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function sign(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return b64url(sig);
}
async function makeCookie(secret, data, secure) {
  const payload = b64url(enc.encode(JSON.stringify(data)));
  const sig = await sign(secret, payload);
  const attrs = `Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? "; Secure" : ""}`;
  return `sess=${payload}.${sig}; ${attrs}`;
}
function readCookie(request, name = "sess") {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}
async function getSession(request, secret) {
  const value = readCookie(request);
  if (!value || !value.includes(".")) return null;
  const [payload, sig] = value.split(".");
  const expected = await sign(secret, payload);
  if (expected !== sig) return null;
  try {
    return JSON.parse(new TextDecoder().decode(fromB64url(payload)));
  } catch {
    return null;
  }
}
function clearCookie(secure) {
  return `sess=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

// src/views.js
var money = (n) => n === null || n === void 0 || n === "" ? "—" : `${Number(n).toLocaleString("en-US")} ج`;
var esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var svg = (d, extra = "") => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
var pin = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg>';
var CAT_META = {
  pharmacy: {
    sub: "دوا وروشتة",
    icon: svg('<path d="M10.5 20.5 20.5 10.5a4.95 4.95 0 0 0-7-7L3.5 13.5a4.95 4.95 0 0 0 7 7Z"/><path d="M7 17 17 7"/>')
  },
  restaurants: {
    sub: "أكل جاهز",
    icon: svg('<path d="M6 3v7a2 2 0 0 0 4 0V3"/><path d="M8 10v11"/><path d="M16 3c-1.5 1.5-2 3-2 5v4h4V3"/><path d="M16 12v9"/>')
  },
  supermarket: {
    sub: "بقالة ومنظفات",
    icon: svg('<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h2l2.6 12.4A2 2 0 0 0 8.6 17H19a2 2 0 0 0 2-1.6L22 8H5"/>')
  },
  produce: {
    sub: "طازة كل يوم",
    icon: svg('<path d="M12 21c-4 0-7-3-7-7 0-5 4-9 7-9s7 4 7 9c0 4-3 7-7 7Z"/><path d="M12 21V9"/><path d="M12 9c0-3 2-5 5-5"/>')
  },
  sweets: {
    sub: "حلويات ومناسبات",
    icon: svg('<path d="M4 21h16"/><path d="M5 21v-8a7 7 0 0 1 14 0v8"/><path d="M12 6V4"/><path d="M9 13h6"/>')
  },
  household: {
    sub: "أدوات البيت",
    icon: svg('<path d="M4 20h16"/><path d="M7 20V9l5-5 5 5v11"/><path d="M10 20v-5h4v5"/>')
  }
};
var STATUS = {
  new: { label: "طلب جديد", cls: "new" },
  accepted: { label: "المندوب استلم", cls: "accepted" },
  bought: { label: "اتشترى من المحل", cls: "bought" },
  delivered: { label: "اتوصل", cls: "delivered" }
};
var DEMO_BANNER = `<div class="demo-bar">نسخة تجريبية للتجربة بس · البيانات بتتحفظ في قاعدة بيانات · متحطش بيانات أو صور روشتة حقيقية</div>`;
function layout({ title, body, top = true, driver = null, demo = true }) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>${esc(title)} · توصيله</title>
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="data:,">
</head>
<body>
<div class="app">
${demo ? DEMO_BANNER : ""}
${top ? topBar(driver) : ""}
${body}
<div class="footer">توصيله · انشاص الرمل · <a href="/driver">للمندوبين</a> · <a href="/admin">الإدارة</a></div>
</div>
</body>
</html>`;
}
function topBar(driver) {
  return `<div class="top">
  <a class="brand" href="/">
    <div class="mark">ت</div>
    <div><h1>توصيله</h1><p>انشاص الرمل</p></div>
  </a>
  <div class="spacer"></div>
  ${driver ? `<a class="pill" href="/driver">${esc(driver.name)}</a>` : `<span class="pill">توصيل محلي</span>`}
</div>`;
}
function home(shops, demo = true) {
  const counts = {};
  for (const s of shops) counts[s.category] = (counts[s.category] || 0) + 1;
  const tiles = CATEGORIES.map(
    (c) => `<a class="cat" href="/c/${c.key}">
      <div class="ico">${CAT_META[c.key].icon}</div>
      <div class="nm">${c.name}</div>
      <div class="sub">${counts[c.key] || 0} ${(counts[c.key] || 0) === 1 ? "متجر" : "متاجر"} · ${CAT_META[c.key].sub}</div>
    </a>`
  ).join("");
  const body = `<div class="wrap">
    <div class="fee-strip"><span class="dot"></span> التوصيل 15 ج جوه انشاص · 25 ج بره انشاص</div>
    <h2 class="sec">اختار من إيه؟</h2>
    <div class="grid">${tiles}</div>
    <div class="card" style="margin-top:18px">
      <div style="font-weight:700;font-size:14px">إزاي بيشتغل؟</div>
      <div class="note">اختار المتجر واكتب طلبك. المندوب بيروح المحل، بيشتري طلبك بنفسه زي أي زبون، وبيوصله لك. الدفع كاش عند التسليم.</div>
    </div>
  </div>`;
  return layout({ title: "الرئيسية", body, demo });
}
function categoryPage(cat, shops) {
  const list = shops.map(
    (s) => `<a class="shop" href="/shop/${s.id}">
      <div class="avatar">${esc(s.name.replace(/^(صيدلية|مطعم|سوبر ماركت|حلواني|خضار|أدوات منزلية)\s*/, "").slice(0, 2))}</div>
      <div class="body">
        <div class="nm">${esc(s.name)}</div>
        <div class="meta">
          <span>${pin} ${esc(s.area)}</span>
          <span class="rate">★ ${s.rating.toFixed(1)}</span>
          <span class="badge ${s.is_open ? "open" : "closed"}">${s.is_open ? "مفتوح" : "مقفول"}</span>
        </div>
        <div class="meta">${s.inside ? "توصيل 15 ج" : "توصيل 25 ج"}${s.note ? " · " + esc(s.note) : ""}</div>
      </div>
    </a>`
  ).join("");
  const body = `<a class="back" href="/">→ الرئيسية</a>
  <div class="hdr"><h2>${cat.name}</h2><p>${shops.length} ${shops.length === 1 ? "متجر متاح" : "متاجر متاحة"} في انشاص الرمل</p></div>
  <div class="wrap" style="margin-top:12px">${list || '<div class="card">مفيش متاجر هنا لسه.</div>'}</div>`;
  return layout({ title: cat.name, body });
}
function shopPage(shop, cat) {
  const body = `<a class="back" href="/c/${shop.category}">→ ${cat.name}</a>
  <div class="wrap">
    <div class="hero">
      <div class="row">
        <div class="avatar">${esc(shop.name.replace(/^(صيدلية|مطعم|سوبر ماركت|حلواني|خضار|أدوات منزلية)\s*/, "").slice(0, 2))}</div>
        <div style="flex:1">
          <h3>${esc(shop.name)}</h3>
          <div class="meta" style="font-size:12px;color:#667085">
            ${pin} ${esc(shop.area)} · <span class="rate">★ ${shop.rating.toFixed(1)}</span> ·
            <span class="badge ${shop.is_open ? "open" : "closed"}">${shop.is_open ? "مفتوح" : "مقفول"}</span>
          </div>
        </div>
      </div>
      ${shop.note ? `<div class="note">${esc(shop.note)}</div>` : ""}
    </div>
    <div class="howto">
      <b>طريقة الطلب</b>
      <p>المندوب بيشتري من المحل زي أي زبون عادي. مش بنتواصل مع المحل، ولا المحل بيعرف إن الطلب من الموقع. أنت بتكتب طلبك والمندوب هو اللي بيكلمك ويوصلك.</p>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="line"><span class="k">رسوم التوصيل</span><span class="v">${shop.inside ? "15 ج" : "25 ج"}</span></div>
      <div class="line"><span class="k">الدفع</span><span class="v">كاش عند التسليم</span></div>
      <div class="line"><span class="k">عمولة الموقع</span><span class="v">10% من سعر المنتجات</span></div>
    </div>
    ${shop.is_open ? `<a class="btn" href="/order/new?shop=${shop.id}">اطلب من ${esc(shop.name)}</a>` : `<button class="btn" disabled>المحل مقفول حاليًا</button>`}
  </div>`;
  return layout({ title: shop.name, body });
}

// src/views2.js
function orderForm(shop, err) {
  const body = `<a class="back" href="/shop/${shop.id}">→ ${esc(shop.name)}</a>
  <div class="hdr"><h2>طلب من ${esc(shop.name)}</h2><p>اكتب اللي محتاجه والمندوب هيجيبه لك</p></div>
  <form class="wrap" method="post" action="/order" enctype="multipart/form-data" style="margin-top:12px">
    <input type="hidden" name="shop_id" value="${shop.id}">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ""}
    <div class="card">
      <div class="field">
        <label>اسم الدوا أو الطلب <span class="hint">مثال: بنادول 500</span></label>
        <input type="text" name="item_name" required placeholder="اكتب اسم المنتج أو الطلب">
      </div>
      <div class="field">
        <label>صورة الروشتة أو الطلب <span class="hint">اختياري — في النسخة التجريبية ارفع صورة عادية مش روشتة حقيقية</span></label>
        <input class="file" type="file" name="photo" accept="image/*">
      </div>
      <div class="field">
        <label>الكمية</label>
        <input type="number" name="qty" value="1" min="1" max="50" inputmode="numeric">
      </div>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="field">
        <label>اسمك</label>
        <input type="text" name="customer_name" required placeholder="الاسم">
      </div>
      <div class="field">
        <label>رقم الموبايل</label>
        <input type="tel" name="customer_phone" required placeholder="01xxxxxxxxx" inputmode="tel">
      </div>
      <div class="field">
        <label>عنوان التوصيل</label>
        <textarea name="address" required placeholder="الشارع، علامة مميزة، الدور"></textarea>
      </div>
      <div class="field">
        <label>ملاحظات <span class="hint">اختياري</span></label>
        <textarea name="notes" placeholder="أي تفاصيل تساعد المندوب"></textarea>
      </div>
      <div class="field">
        <label>سعر المنتجات <span class="hint">اختياري — سيبها فاضية والمندوب هيحددها في المحل</span></label>
        <input type="number" name="product_price" min="0" step="1" inputmode="numeric" placeholder="مثال: 60">
      </div>
    </div>
    <button class="btn" type="submit">تأكيد الطلب</button>
    <div class="note">الدفع كاش للمندوب عند التسليم. رسوم التوصيل ${shop.inside ? "15 ج" : "25 ج"} + عمولة الموقع 10% من سعر المنتجات.</div>
  </form>`;
  return layout({ title: "طلب جديد", body });
}
function confirmation(order, shop) {
  const productsLine = order.product_price == null ? `<div class="line"><span class="k">سعر المنتجات</span><span class="v" style="color:#b45309">المندوب هيحدده في المحل</span></div>` : `<div class="line"><span class="k">سعر المنتجات</span><span class="v">${money(order.product_price)}</span></div>`;
  const commLine = order.commission == null ? `<div class="line"><span class="k">عمولة الموقع 10%</span><span class="v" style="color:#b45309">بتتحسب بعد السعر</span></div>` : `<div class="line"><span class="k">عمولة الموقع 10%</span><span class="v">${money(order.commission)}</span></div>`;
  const total = order.total == null ? `<div class="total"><span class="k">الإجمالي اللي المندوب بيحصّله</span><span class="v" style="font-size:16px">+ ${money(order.delivery)} توصيل</span></div>` : `<div class="total"><span class="k">الإجمالي اللي المندوب بيحصّله</span><span class="v">${money(order.total)}</span></div>`;
  const body = `<div class="hdr"><h2>تم استلام طلبك</h2><p>طلب رقم ${esc(order.code)} · ${esc(shop.name)}</p></div>
  <div class="wrap">
    <div class="banner ok">المندوب هيكلمك على ${esc(order.customer_phone)} قبل ما يروح المحل.</div>
    <div class="card" style="margin-top:12px">
      <div style="font-weight:700;font-size:14px;margin-bottom:6px">تفاصيل الطلب</div>
      <div class="kv"><span class="k">المنتج</span><span class="v">${esc(order.item_name)} × ${order.item_qty}</span></div>
      <div class="kv"><span class="k">المحل</span><span class="v">${esc(shop.name)} — ${esc(shop.area)}</span></div>
      <div class="kv"><span class="k">العنوان</span><span class="v">${esc(order.address)}</span></div>
      ${order.notes ? `<div class="kv"><span class="k">ملاحظات</span><span class="v">${esc(order.notes)}</span></div>` : ""}
      <div class="kv"><span class="k">الحالة</span><span class="v">${STATUS[order.status].label}</span></div>
      ${order.photo ? `<img class="thumb" src="${esc(order.photo)}" alt="صورة الطلب">` : ""}
    </div>
    <div class="card" style="margin-top:12px">
      <div style="font-weight:700;font-size:14px;margin-bottom:4px">الحساب</div>
      ${productsLine}
      ${commLine}
      <div class="line"><span class="k">التوصيل (${shop.inside ? "جوه انشاص" : "بره انشاص"})</span><span class="v">${money(order.delivery)}</span></div>
      ${total}
      <div class="note">الحساب النهائي بيتم في المحل: المندوب بيشتري المنتجات بالسعر الفعلي، والعمولة بتتحسب 10% من السعر ده وتتقرب لأقرب جنيه. الإجمالي اللي بتدفعه كاش للمندوب = سعر المنتجات + العمولة + التوصيل.</div>
    </div>
    <a class="btn ghost" href="/">رجوع للرئيسية</a>
  </div>`;
  return layout({ title: "تأكيد الطلب", body });
}
function driverLogin(drivers) {
  const list = drivers.map((d) => `<a class="adminrow" href="/driver/login?phone=${encodeURIComponent(d.phone)}">
      <div><div class="nm">${esc(d.name)}</div><div class="meta">${esc(d.phone)}</div></div>
      <span class="tag">دخول</span></a>`).join("");
  const body = `<div class="hdr"><h2>دخول المندوبين</h2><p>التسجيل بيتم عن طريق الإدارة — مفيش تسجيل مفتوح</p></div>
  <div class="wrap" style="margin-top:12px">${list || '<div class="card">مفيش مناديب مضافين.</div>'}
  <div class="note">نسخة تجريبية: الدخول برقم الموبايل. في النسخة اللي هتطلع للناس هيكون برقم سري أو كود.</div></div>`;
  return layout({ title: "المندوبين", body });
}
function driverHome(driver, orders, tab) {
  const wallet = `<div class="wallet">
    <div class="lbl">رصيد المحفظة</div>
    <div class="amt">${Number(driver.wallet).toLocaleString("en-US")} <small>ج</small></div>
    <div class="sub">لازم الرصيد يغطي عمولة الموقع قبل ما تستلم طلب</div>
  </div>`;
  const cards = orders.map((o) => `<a class="order" href="/driver/order/${o.id}">
      <div class="r1"><span class="chip ${STATUS[o.status].cls}">${STATUS[o.status].label}</span><span class="code">${esc(o.code)}</span></div>
      <div class="nm">${esc(o.shop_name)}</div>
      <div class="meta">${esc(o.item_name)} × ${o.item_qty} · ${esc(o.customer_name)}</div>
      <div class="meta">${pin} ${esc(o.address)}</div>
      <div class="money">${o.total == null ? "الحساب لسه" : money(o.total)}</div>
    </a>`).join("");
  const body = `<div class="hdr"><h2>أهلًا ${esc(driver.name)}</h2><p>طلبات انشاص الرمل</p></div>
  <div class="wrap" style="margin-top:12px">${wallet}</div>
  <div class="tabs">
    <a class="${tab === "new" ? "on" : ""}" href="/driver?tab=new">طلبات جديدة</a>
    <a class="${tab === "mine" ? "on" : ""}" href="/driver?tab=mine">طلباتي</a>
  </div>
  <div class="wrap" style="margin-top:12px">${cards || '<div class="card">مفيش طلبات هنا دلوقتي.</div>'}</div>`;
  return layout({ title: "المندوب", body, driver });
}
function driverOrder(driver, order, shop, gate) {
  const steps = [
    ["new", "الطلب اتسجل"],
    ["accepted", "المندوب استلم الطلب"],
    ["bought", "اتشترى من المحل"],
    ["delivered", "اتوصل للعميل"]
  ];
  const order_idx = ["new", "accepted", "bought", "delivered"].indexOf(order.status);
  const timeline = steps.map(([k, label], i) => `<div class="step ${i <= order_idx ? "done" : ""} ${i === order_idx ? "now" : ""}"><div class="d"></div><div>${label}</div></div>`).join("");
  const moneyBlock = `<div class="card" style="margin-top:12px">
    <div style="font-weight:700;font-size:14px;margin-bottom:4px">الحساب</div>
    <div class="line"><span class="k">سعر المنتجات</span><span class="v">${order.product_price == null ? "لسه" : money(order.product_price)}</span></div>
    <div class="line"><span class="k">عمولة الموقع 10%</span><span class="v">${order.commission == null ? "لسه" : money(order.commission)}</span></div>
    <div class="line"><span class="k">التوصيل</span><span class="v">${money(order.delivery)}</span></div>
    <div class="total"><span class="k">الإجمالي اللي بيحصّله</span><span class="v">${order.total == null ? "لسه" : money(order.total)}</span></div>
    <div class="line" style="margin-top:8px"><span class="k">هتاخد أنت (التوصيل)</span><span class="v" style="color:#0b5c43">${money(order.delivery)}</span></div>
    <div class="note">العمولة بتتخصم من محفظتك وقت استلام الطلب. فلوس المنتجات بتروح للمحل، والتوصيل بيبقى لك.</div>
  </div>`;
  const priceForm = order.product_price == null ? `<form method="post" action="/driver/order/${order.id}/price" class="card" style="margin-top:12px">
        <div class="field" style="margin-top:0">
          <label>سعر المنتجات في المحل <span class="hint">اكتبه بعد ما تشتري</span></label>
          <div class="two"><input type="number" name="product_price" min="0" step="1" required inputmode="numeric" placeholder="بالجنيه"><button class="btn small" type="submit">حفظ</button></div>
        </div>
      </form>` : "";
  let action = "";
  if (order.status === "new") {
    action = `<form method="post" action="/driver/order/${order.id}/accept">
      <button class="btn" ${gate.ok ? "" : "disabled"}>استلام الطلب</button>
    </form>`;
  } else if (order.status === "accepted") {
    action = `<form method="post" action="/driver/order/${order.id}/bought">
      <button class="btn" ${order.driver_id === driver.id ? "" : "disabled"}>اشتريت الطلب من المحل</button>
    </form>`;
  } else if (order.status === "bought") {
    action = `<form method="post" action="/driver/order/${order.id}/delivered">
      <button class="btn" ${order.driver_id === driver.id ? "" : "disabled"}>تم التوصيل</button>
    </form>`;
  } else {
    action = `<button class="btn" disabled>الطلب اتوصل</button>`;
  }
  const body = `<a class="back" href="/driver">→ طلباتي</a>
  <div class="hdr"><h2>${esc(order.customer_name)}</h2><p>${esc(order.code)} · ${esc(shop.name)} · ${esc(shop.area)}</p></div>
  <div class="wrap" style="margin-top:12px">
    ${gate.ok ? "" : `<div class="banner err">${esc(gate.reason)}</div>`}
    <div class="card">
      <div class="kv"><span class="k">الموبايل</span><span class="v"><a href="tel:${esc(order.customer_phone)}">${esc(order.customer_phone)}</a></span></div>
      <div class="kv"><span class="k">العنوان</span><span class="v">${esc(order.address)}</span></div>
      <div class="kv"><span class="k">خريطة</span><span class="v"><a class="link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address + " انشاص الرمل")}" target="_blank" rel="noopener">افتح اللوكيشن</a></span></div>
      <div class="kv"><span class="k">الطلب</span><span class="v">${esc(order.item_name)} × ${order.item_qty}</span></div>
      ${order.notes ? `<div class="kv"><span class="k">ملاحظات</span><span class="v">${esc(order.notes)}</span></div>` : ""}
      <div class="kv"><span class="k">الحالة</span><span class="v">${STATUS[order.status].label}</span></div>
      ${order.photo ? `<img class="thumb" src="${esc(order.photo)}" alt="صورة الطلب">` : ""}
    </div>
    ${priceForm}
    ${moneyBlock}
    <div class="card" style="margin-top:12px"><div style="font-weight:700;font-size:14px;margin-bottom:6px">حالة الطلب</div><div class="timeline">${timeline}</div></div>
  </div>
  <div class="actions">${action}</div>`;
  return layout({ title: "تفاصيل الطلب", body, driver });
}

// src/views3.js
function adminLocked() {
  const body = `<div class="hdr"><h2>الإدارة مقفولة</h2><p>مفيش كلمة سر متظبطة على النسخة دي</p></div>
  <div class="wrap" style="margin-top:12px"><div class="card"><div class="note" style="margin-top:0">
  لوحة الإدارة بتفتح بس لما يتحط ADMIN_PASSWORD في إعدادات الاستضافة. النسخة التجريبية دي مفتوحة للعملاء والمناديب بس.
  </div></div><a class="btn ghost" href="/">الرئيسية</a></div>`;
  return layout({ title: "الإدارة", body });
}
function adminLogin(err) {
  const body = `<div class="hdr"><h2>دخول الإدارة</h2><p>علي ومحمد بس</p></div>
  <form class="wrap" method="post" action="/admin/login" style="margin-top:12px">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ""}
    <div class="card"><div class="field" style="margin-top:0">
      <label>كلمة السر</label>
      <input type="password" name="password" required autocomplete="current-password">
    </div></div>
    <button class="btn" type="submit">دخول</button>
  </form>`;
  return layout({ title: "الإدارة", body });
}
function adminHome({ tab, orders, shops, drivers, msg }) {
  const tabs = `<div class="tabs">
    <a class="${tab === "orders" ? "on" : ""}" href="/admin?tab=orders">الطلبات</a>
    <a class="${tab === "shops" ? "on" : ""}" href="/admin?tab=shops">المحلات</a>
    <a class="${tab === "drivers" ? "on" : ""}" href="/admin?tab=drivers">المناديب</a>
  </div>`;
  let content = "";
  if (tab === "orders") {
    content = orders.map(
      (o) => `<div class="adminrow">
        <div>
          <div class="nm">${esc(o.code)} · ${esc(o.customer_name)}</div>
          <div class="meta">${esc(o.shop_name)} · ${esc(o.item_name)} × ${o.item_qty}</div>
          <div class="meta">${esc(o.customer_phone)} · ${esc(o.address)}</div>
          <div class="meta">${o.driver_name ? "المندوب: " + esc(o.driver_name) : "مفيش مندوب"} · ${o.total == null ? "الحساب لسه" : money(o.total)}</div>
        </div>
        <span class="chip ${STATUS[o.status].cls}">${STATUS[o.status].label}</span>
      </div>`
    ).join("") || '<div class="card">مفيش طلبات لسه.</div>';
  } else if (tab === "shops") {
    content = shops.map(
      (s) => `<div class="adminrow">
        <div>
          <div class="nm">${esc(s.name)}</div>
          <div class="meta">${esc(catName(s.category))} · ${esc(s.area)} · ★ ${s.rating.toFixed(1)} · ${s.is_open ? "مفتوح" : "مقفول"} · ${s.inside ? "15 ج" : "25 ج"}</div>
        </div>
        <a class="tag" href="/admin/shop/${s.id}">تعديل</a>
      </div>`
    ).join("") + `<a class="btn ghost" href="/admin/shop/new" style="margin-top:6px">+ إضافة محل</a>`;
  } else {
    content = drivers.map(
      (d) => `<div class="adminrow">
        <div>
          <div class="nm">${esc(d.name)}</div>
          <div class="meta">${esc(d.phone)} · محفظة ${Number(d.wallet).toLocaleString("en-US")} ج</div>
        </div>
        <a class="tag" href="/admin/driver/${d.id}">تعديل</a>
      </div>`
    ).join("") + `<a class="btn ghost" href="/admin/driver/new" style="margin-top:6px">+ إضافة مندوب</a>`;
  }
  const body = `<div class="hdr"><h2>لوحة الإدارة</h2><p>إدارة المحلات والمناديب والطلبات</p></div>
  ${tabs}
  <div class="wrap" style="margin-top:12px">
    ${msg ? `<div class="banner ok">${esc(msg)}</div>` : ""}
    ${content}
    <a class="btn dark" href="/admin/logout" style="margin-top:14px">خروج</a>
  </div>`;
  return layout({ title: "الإدارة", body });
}
function catName(key) {
  const c = CATEGORIES.find((x) => x.key === key);
  return c ? c.name : key;
}
function shopForm(shop, err) {
  const isNew = !shop;
  const s = shop || { name: "", category: "pharmacy", area: "انشاص الرمل", inside: 1, rating: 4.5, is_open: 1, note: "" };
  const opts = CATEGORIES.map((c) => `<option value="${c.key}" ${c.key === s.category ? "selected" : ""}>${c.name}</option>`).join("");
  const body = `<a class="back" href="/admin?tab=shops">→ المحلات</a>
  <div class="hdr"><h2>${isNew ? "إضافة محل" : "تعديل محل"}</h2><p>${isNew ? "المحل هيظهر للناس على طول" : esc(s.name)}</p></div>
  <form class="wrap" method="post" action="/admin/shop/save" style="margin-top:12px">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ""}
    <input type="hidden" name="id" value="${isNew ? "" : s.id}">
    <div class="card">
      <div class="field" style="margin-top:0"><label>اسم المحل</label><input type="text" name="name" value="${esc(s.name)}" required></div>
      <div class="field"><label>القسم</label><select name="category">${opts}</select></div>
      <div class="field"><label>المنطقة</label><input type="text" name="area" value="${esc(s.area)}" required></div>
      <div class="field"><label>التوصيل</label>
        <select name="inside">
          <option value="1" ${s.inside ? "selected" : ""}>جوه انشاص — 15 ج</option>
          <option value="0" ${!s.inside ? "selected" : ""}>بره انشاص — 25 ج</option>
        </select>
      </div>
      <div class="field"><label>التقييم</label><input type="number" name="rating" value="${s.rating}" min="0" max="5" step="0.1"></div>
      <div class="field"><label>مفتوح؟</label>
        <select name="is_open"><option value="1" ${s.is_open ? "selected" : ""}>مفتوح</option><option value="0" ${!s.is_open ? "selected" : ""}>مقفول</option></select>
      </div>
      <div class="field"><label>ملاحظة قصيرة</label><input type="text" name="note" value="${esc(s.note)}" placeholder="مواعيد العمل مثلًا"></div>
    </div>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  return layout({ title: isNew ? "إضافة محل" : "تعديل محل", body });
}
function driverForm(driver, err) {
  const isNew = !driver;
  const d = driver || { name: "", phone: "", wallet: 0 };
  const body = `<a class="back" href="/admin?tab=drivers">→ المناديب</a>
  <div class="hdr"><h2>${isNew ? "إضافة مندوب" : "تعديل مندوب"}</h2><p>${isNew ? "المندوب بيدخل برقم موبايله" : esc(d.name)}</p></div>
  <form class="wrap" method="post" action="/admin/driver/save" style="margin-top:12px">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ""}
    <input type="hidden" name="id" value="${isNew ? "" : d.id}">
    <div class="card">
      <div class="field" style="margin-top:0"><label>الاسم</label><input type="text" name="name" value="${esc(d.name)}" required></div>
      <div class="field"><label>الموبايل</label><input type="tel" name="phone" value="${esc(d.phone)}" required inputmode="tel"></div>
      <div class="field"><label>الرصيد في المحفظة <span class="hint">بالجنيه</span></label><input type="number" name="wallet" value="${d.wallet}" min="0" step="1"></div>
    </div>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  return layout({ title: isNew ? "إضافة مندوب" : "تعديل مندوب", body });
}

// src/index.js
var html = (body, status = 200, headers = {}) => new Response(body, {
  status,
  headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...headers }
});
var redirect = (location, cookie) => {
  const h = { Location: location };
  if (cookie) h["Set-Cookie"] = cookie;
  return new Response(null, { status: 303, headers: h });
};
var notFound = () => html('<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:60px">الصفحة مش موجودة · <a href="/">الرئيسية</a></body></html>', 404);
function gateFor(driver, order) {
  if (!driver) return { ok: false, reason: "لازم تدخل الأول." };
  if (order.status !== "new") {
    if (order.driver_id === driver.id) return { ok: true };
    return { ok: false, reason: "الطلب ده استمله مندوب تاني." };
  }
  if (order.product_price === null) {
    return { ok: false, reason: "اكتب سعر المنتجات الأول عشان نحسب عمولة الموقع قبل الاستلام." };
  }
  if (Number(driver.wallet) < Number(order.commission)) {
    return {
      ok: false,
      reason: `رصيد محفظتك ${driver.wallet} ج، وعمولة الموقع على الطلب ${order.commission} ج. لازم تشحن المحفظة ${order.commission - driver.wallet} ج على الأقل قبل ما تستلم.`
    };
  }
  return { ok: true };
}
function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 32768;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
function setupPage(reason) {
  return html(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>توصيله — ناقص إعداد</title>
<style>body{font-family:"Noto Sans Arabic",system-ui,sans-serif;background:#f2f4f6;margin:0;padding:28px 18px;color:#0f172a;line-height:1.8}
.card{max-width:520px;margin:0 auto;background:#fff;border-radius:18px;padding:22px;box-shadow:0 1px 3px rgba(16,24,40,.08)}
h1{font-size:20px;margin:0 0 6px}.muted{color:#667085;font-size:13px}ol{padding-inline-start:20px;font-size:14px}
code{background:#f2f4f7;padding:2px 6px;border-radius:6px;font-size:13px}</style></head><body>
<div class="card"><h1>الموقع اترفع، بس قاعدة البيانات مش مربوطة</h1>
<p class="muted">الخطأ: ${esc(reason)}</p>
<ol><li>افتح الـ Worker في داشبورد Cloudflare</li><li>Settings → Bindings → Add → D1 database</li>
<li>Variable name: <code>DB</code> — واختار قاعدة <code>tawsila</code></li><li>Save ثم Deploy</li></ol>
<p class="muted">بعد كده الصفحة دي هتبقى الموقع على طول.</p></div></body></html>`, 500);
}
async function handle(request, env) {
  await ensureSchema(env);
  const url = new URL(request.url);
  const p = url.pathname;
  const method = request.method;
  const secret = env.SESSION_SECRET || await sessionSecret(env);
  const secure = url.protocol === "https:";
  const ADMIN_PASSWORD = env.ADMIN_PASSWORD || "";
  const DEMO = env.DEMO_MODE !== "0";
  if (p === "/app.css") {
    return new Response(CSS, { headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=300" } });
  }
  const session = await getSession(request, secret);
  const driver = session && session.role === "driver" ? await q.driver(env, session.driverId) : null;
  if (p === "/" && method === "GET") {
    const shops = await q.shops(env);
    return html(home(shops.results, DEMO));
  }
  if (p.startsWith("/c/") && method === "GET") {
    const key = p.slice(3);
    const cat = CATEGORIES.find((c) => c.key === key);
    if (!cat) return notFound();
    const shops = await q.shopsByCat(env, key);
    return html(categoryPage(cat, shops.results));
  }
  if (p.startsWith("/shop/") && method === "GET") {
    const shop = await q.shop(env, Number(p.split("/")[2]));
    if (!shop) return notFound();
    const cat = CATEGORIES.find((c) => c.key === shop.category) || { name: shop.category };
    return html(shopPage(shop, cat));
  }
  if (p === "/order/new" && method === "GET") {
    const shop = await q.shop(env, Number(url.searchParams.get("shop")));
    if (!shop) return notFound();
    if (!shop.is_open) return redirect(`/shop/${shop.id}`);
    return html(orderForm(shop, url.searchParams.get("err")));
  }
  if (p === "/order" && method === "POST") {
    const form = await request.formData();
    const shop = await q.shop(env, Number(form.get("shop_id")));
    if (!shop) return notFound();
    const item = String(form.get("item_name") || "").trim();
    const name = String(form.get("customer_name") || "").trim();
    const phone = String(form.get("customer_phone") || "").trim();
    const address = String(form.get("address") || "").trim();
    if (!item || !name || !phone || !address) {
      return redirect(`/order/new?shop=${shop.id}&err=${encodeURIComponent("لازم تكتب اسم الطلب والاسم والموبايل والعنوان.")}`);
    }
    const delivery = shop.inside ? 15 : 25;
    const money2 = calc(form.get("product_price"), delivery);
    const qty = Math.max(1, Math.min(50, Number(form.get("qty")) || 1));
    const code = "TMP-" + crypto.randomUUID();
    const res = await env.DB.prepare(
      `INSERT INTO orders (code, shop_id, customer_name, customer_phone, address, item_name, item_qty, notes, product_price, commission, delivery, total, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'new')`
    ).bind(code, shop.id, name, phone, address, item, qty, String(form.get("notes") || "").trim(), money2.product_price, money2.commission, delivery, money2.total).run();
    const id = res.meta.last_row_id;
    await env.DB.prepare("UPDATE orders SET code = ? WHERE id = ?").bind(String(1e3 + id), id).run();
    const photo = form.get("photo");
    if (photo && typeof photo === "object" && photo.size > 0 && photo.size <= 3 * 1024 * 1024) {
      const buf = await photo.arrayBuffer();
      await env.DB.prepare("INSERT OR REPLACE INTO photos (order_id, mime, data) VALUES (?,?,?)").bind(id, photo.type || "image/jpeg", toBase64(buf)).run();
    }
    return redirect(`/order/${id}`);
  }
  const orderMatch = p.match(/^\/order\/(\d+)$/);
  if (orderMatch && method === "GET") {
    const order = await q.order(env, Number(orderMatch[1]));
    if (!order) return notFound();
    const shop = await q.shop(env, order.shop_id);
    const photo = await q.photo(env, order.id);
    return html(confirmation({ ...order, photo: photo ? `/photo/${order.id}` : null }, shop));
  }
  const photoMatch = p.match(/^\/photo\/(\d+)$/);
  if (photoMatch && method === "GET") {
    const row = await q.photo(env, Number(photoMatch[1]));
    if (!row) return notFound();
    const bin = atob(row.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": row.mime, "Cache-Control": "private, max-age=600" } });
  }
  if (p === "/driver" && method === "GET") {
    if (!driver) {
      const list = await q.drivers(env);
      return html(driverLogin(list.results));
    }
    const tab = url.searchParams.get("tab") === "mine" ? "mine" : "new";
    const orders = tab === "new" ? await q.newOrders(env) : await q.driverOrders(env, driver.id);
    return html(driverHome(driver, orders.results, tab));
  }
  if (p === "/driver/login" && method === "GET") {
    const d = await q.driverByPhone(env, url.searchParams.get("phone") || "");
    if (!d) return redirect("/driver");
    const cookie = await makeCookie(secret, { role: "driver", driverId: d.id }, secure);
    return redirect("/driver", cookie);
  }
  if (p === "/driver/logout") return redirect("/driver", clearCookie(secure));
  const dOrder = p.match(/^\/driver\/order\/(\d+)(?:\/(price|accept|bought|delivered))?$/);
  if (dOrder) {
    if (!driver) return redirect("/driver");
    const order = await q.order(env, Number(dOrder[1]));
    if (!order) return notFound();
    const shop = await q.shop(env, order.shop_id);
    const photo = await q.photo(env, order.id);
    const withPhoto = { ...order, photo: photo ? `/photo/${order.id}` : null };
    if (method === "GET") return html(driverOrder(driver, withPhoto, shop, gateFor(driver, order)));
    const action = dOrder[2];
    const form = await request.formData();
    if (action === "price") {
      const price = Number(form.get("product_price"));
      if (Number.isNaN(price) || price < 0) return redirect(`/driver/order/${order.id}`);
      const m = calc(price, order.delivery);
      await env.DB.prepare("UPDATE orders SET product_price = ?, commission = ?, total = ? WHERE id = ?").bind(m.product_price, m.commission, m.total, order.id).run();
      return redirect(`/driver/order/${order.id}`);
    }
    if (action === "accept") {
      const fresh = await q.order(env, order.id);
      const gate = gateFor(driver, fresh);
      if (!gate.ok) return redirect(`/driver/order/${order.id}`);
      const upd = await env.DB.prepare(
        "UPDATE orders SET status = 'accepted', driver_id = ?, accepted_at = datetime('now') WHERE id = ? AND status = 'new'"
      ).bind(driver.id, fresh.id).run();
      if (upd.meta.changes === 1) {
        await env.DB.prepare("UPDATE drivers SET wallet = wallet - ? WHERE id = ?").bind(fresh.commission, driver.id).run();
        await env.DB.prepare("INSERT INTO wallet_tx (driver_id, amount, reason, order_id) VALUES (?,?,?,?)").bind(driver.id, -fresh.commission, "عمولة الموقع على الطلب " + fresh.code, fresh.id).run();
      }
      return redirect(`/driver/order/${order.id}`);
    }
    if (action === "bought") {
      if (order.driver_id !== driver.id) return redirect(`/driver/order/${order.id}`);
      await env.DB.prepare("UPDATE orders SET status = 'bought', bought_at = datetime('now') WHERE id = ? AND status = 'accepted'").bind(order.id).run();
      return redirect(`/driver/order/${order.id}`);
    }
    if (action === "delivered") {
      if (order.driver_id !== driver.id) return redirect(`/driver/order/${order.id}`);
      await env.DB.prepare("UPDATE orders SET status = 'delivered', delivered_at = datetime('now') WHERE id = ? AND status = 'bought'").bind(order.id).run();
      return redirect(`/driver/order/${order.id}`);
    }
  }
  if (p === "/admin" && method === "GET") {
    if (!ADMIN_PASSWORD) return html(adminLocked());
    if (!session || session.role !== "admin") return html(adminLogin());
    const tab = url.searchParams.get("tab") || "orders";
    const orders = await q.allOrders(env);
    const shops = await q.shops(env);
    const drivers = await q.drivers(env);
    return html(
      adminHome({
        tab,
        orders: orders.results,
        shops: shops.results,
        drivers: drivers.results,
        msg: url.searchParams.get("msg")
      })
    );
  }
  if (p === "/admin/login" && method === "POST") {
    if (!ADMIN_PASSWORD) return html(adminLocked());
    const form = await request.formData();
    if (String(form.get("password") || "") !== ADMIN_PASSWORD) return html(adminLogin("كلمة السر غلط."), 401);
    const cookie = await makeCookie(secret, { role: "admin" }, secure);
    return redirect("/admin", cookie);
  }
  if (p === "/admin/logout") return redirect("/admin", clearCookie(secure));
  if (p === "/admin/shop/new" && method === "GET") {
    if (!session || session.role !== "admin") return redirect("/admin");
    return html(shopForm(null));
  }
  const editShop = p.match(/^\/admin\/shop\/(\d+)$/);
  if (editShop && method === "GET") {
    if (!session || session.role !== "admin") return redirect("/admin");
    const shop = await q.shop(env, Number(editShop[1]));
    if (!shop) return notFound();
    return html(shopForm(shop));
  }
  if (p === "/admin/shop/save" && method === "POST") {
    if (!session || session.role !== "admin") return redirect("/admin");
    const form = await request.formData();
    const f = {
      name: String(form.get("name") || "").trim(),
      category: String(form.get("category") || "pharmacy"),
      area: String(form.get("area") || "").trim(),
      inside: form.get("inside") === "0" ? 0 : 1,
      rating: Math.max(0, Math.min(5, Number(form.get("rating")) || 4.5)),
      is_open: form.get("is_open") === "0" ? 0 : 1,
      note: String(form.get("note") || "").trim()
    };
    if (!f.name || !f.area) return html(shopForm(null, "الاسم والمنطقة مطلوبين."), 400);
    const id = form.get("id");
    if (id) {
      await env.DB.prepare("UPDATE shops SET name=?, category=?, area=?, inside=?, rating=?, is_open=?, note=? WHERE id=?").bind(f.name, f.category, f.area, f.inside, f.rating, f.is_open, f.note, Number(id)).run();
    } else {
      await env.DB.prepare("INSERT INTO shops (name, category, area, inside, rating, is_open, note) VALUES (?,?,?,?,?,?,?)").bind(f.name, f.category, f.area, f.inside, f.rating, f.is_open, f.note).run();
    }
    return redirect("/admin?tab=shops&msg=" + encodeURIComponent("تم حفظ المحل."));
  }
  if (p === "/admin/driver/new" && method === "GET") {
    if (!session || session.role !== "admin") return redirect("/admin");
    return html(driverForm(null));
  }
  const editDriver = p.match(/^\/admin\/driver\/(\d+)$/);
  if (editDriver && method === "GET") {
    if (!session || session.role !== "admin") return redirect("/admin");
    const d = await q.driver(env, Number(editDriver[1]));
    if (!d) return notFound();
    return html(driverForm(d));
  }
  if (p === "/admin/driver/save" && method === "POST") {
    if (!session || session.role !== "admin") return redirect("/admin");
    const form = await request.formData();
    const name = String(form.get("name") || "").trim();
    const phone = String(form.get("phone") || "").trim();
    const wallet = Math.max(0, Math.round(Number(form.get("wallet")) || 0));
    if (!name || !phone) return html(driverForm(null, "الاسم والموبايل مطلوبين."), 400);
    const id = form.get("id");
    if (id) {
      const before = await q.driver(env, Number(id));
      await env.DB.prepare("UPDATE drivers SET name=?, phone=?, wallet=? WHERE id=?").bind(name, phone, wallet, Number(id)).run();
      if (before && wallet !== before.wallet) {
        await env.DB.prepare("INSERT INTO wallet_tx (driver_id, amount, reason) VALUES (?,?,?)").bind(Number(id), wallet - before.wallet, "تعديل رصيد من الإدارة").run();
      }
    } else {
      await env.DB.prepare("INSERT INTO drivers (name, phone, wallet) VALUES (?,?,?)").bind(name, phone, wallet).run();
    }
    return redirect("/admin?tab=drivers&msg=" + encodeURIComponent("تم حفظ المندوب."));
  }
  return notFound();
}
var index_default = {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      console.error("worker error", msg);
      if (!env || !env.DB) return setupPage("قاعدة البيانات (DB) مش موجودة في الـ bindings");
      return setupPage(msg);
    }
  }
};
export {
  index_default as default
};
