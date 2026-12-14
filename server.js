const http = require('http');
const path = require('path');
const fs = require('fs');
const { openDb, CATEGORIES } = require('./db');
const V = require('./views');
const V2 = require('./views2');
const V3 = require('./views3');
const L = require('./lib');

const db = openDb();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const DEMO = process.env.DEMO_MODE !== '0';
const BASE = process.env.BASE_URL || `http://localhost:${PORT}`;

const q = {
  shops: db.prepare('SELECT * FROM shops ORDER BY is_open DESC, rating DESC'),
  shop: db.prepare('SELECT * FROM shops WHERE id = ?'),
  shopsByCat: db.prepare('SELECT * FROM shops WHERE category = ? ORDER BY is_open DESC, rating DESC'),
  drivers: db.prepare('SELECT * FROM drivers ORDER BY id'),
  driver: db.prepare('SELECT * FROM drivers WHERE id = ?'),
  driverByPhone: db.prepare('SELECT * FROM drivers WHERE phone = ?'),
  order: db.prepare('SELECT * FROM orders WHERE id = ?'),
  orderByCode: db.prepare('SELECT * FROM orders WHERE code = ?'),
  newOrders: db.prepare(
    `SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id
     WHERE o.status = 'new' ORDER BY o.id DESC`
  ),
  driverOrders: db.prepare(
    `SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id
     WHERE o.driver_id = ? ORDER BY (o.status = 'delivered'), o.id DESC LIMIT 40`
  ),
  allOrders: db.prepare(
    `SELECT o.*, s.name AS shop_name, d.name AS driver_name FROM orders o
     JOIN shops s ON s.id = o.shop_id LEFT JOIN drivers d ON d.id = o.driver_id
     ORDER BY o.id DESC LIMIT 200`
  ),
};

function calc(price, delivery) {
  if (price === null || price === undefined || price === '' || Number.isNaN(Number(price))) {
    return { product_price: null, commission: null, total: null };
  }
  const p = Math.round(Number(price));
  const commission = Math.round(p * 0.1);
  return { product_price: p, commission, total: p + commission + delivery };
}

function gateFor(driver, order) {
  if (!driver) return { ok: false, reason: 'لازم تدخل الأول.' };
  if (order.status !== 'new') {
    if (order.driver_id === driver.id) return { ok: true };
    return { ok: false, reason: 'الطلب ده استلمه مندوب تاني.' };
  }
  if (order.product_price === null) {
    return { ok: false, reason: 'اكتب سعر المنتجات الأول عشان نحسب عمولة الموقع قبل الاستلام.' };
  }
  if (Number(driver.wallet) < Number(order.commission)) {
    return {
      ok: false,
      reason: `رصيد محفظتك ${driver.wallet} ج، وعمولة الموقع على الطلب ${order.commission} ج. لازم تشحن المحفظة ${order.commission - driver.wallet} ج على الأقل قبل ما تستلم.`,
    };
  }
  return { ok: true };
}

function requireDriver(req, res) {
  const s = L.getSession(req);
  if (!s || s.role !== 'driver') {
    L.redirect(res, '/driver');
    return null;
  }
  const d = q.driver.get(s.driverId);
  if (!d) {
    L.redirect(res, '/driver');
    return null;
  }
  return d;
}
function requireAdmin(req, res) {
  const s = L.getSession(req);
  if (!s || s.role !== 'admin') {
    L.redirect(res, '/admin');
    return false;
  }
  return true;
}

async function handle(req, res) {
  const url = new URL(req.url, BASE);
  const p = url.pathname;
  const method = req.method;

  if (p === '/app.css') return L.serveStatic(res, path.join(__dirname, 'public', 'app.css'), 'text/css; charset=utf-8');
  if (p.startsWith('/uploads/')) {
    const name = path.basename(p);
    const ext = path.extname(name).toLowerCase();
    const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
    return L.serveStatic(res, path.join(L.UPLOADS, name), type);
  }

  // ---------- customer ----------
  if (p === '/' && method === 'GET') return L.send(res, 200, V.home(q.shops.all(), DEMO));

  if (p.startsWith('/c/') && method === 'GET') {
    const key = p.slice(3);
    const cat = CATEGORIES.find((c) => c.key === key);
    if (!cat) return L.notFound(res);
    return L.send(res, 200, V.categoryPage(cat, q.shopsByCat.all(key)));
  }

  if (p.startsWith('/shop/') && method === 'GET') {
    const shop = q.shop.get(Number(p.split('/')[2]));
    if (!shop) return L.notFound(res);
    const cat = CATEGORIES.find((c) => c.key === shop.category) || { name: shop.category };
    return L.send(res, 200, V.shopPage(shop, cat));
  }

  if (p === '/order/new' && method === 'GET') {
    const shop = q.shop.get(Number(url.searchParams.get('shop')));
    if (!shop) return L.notFound(res);
    if (!shop.is_open) return L.redirect(res, `/shop/${shop.id}`);
    return L.send(res, 200, V2.orderForm(shop, url.searchParams.get('err')));
  }

  if (p === '/order' && method === 'POST') {
    const buf = await L.readBody(req);
    const { fields, files } = L.parseForm(req, buf);
    const shop = q.shop.get(Number(fields.shop_id));
    if (!shop) return L.notFound(res);
    const item = (fields.item_name || '').trim();
    const name = (fields.customer_name || '').trim();
    const phone = (fields.customer_phone || '').trim();
    const address = (fields.address || '').trim();
    if (!item || !name || !phone || !address) {
      return L.redirect(res, `/order/new?shop=${shop.id}&err=${encodeURIComponent('لازم تكتب اسم الطلب والاسم والموبايل والعنوان.')}`);
    }
    const delivery = shop.inside ? 15 : 25;
    const money = calc(fields.product_price, delivery);
    const qty = Math.max(1, Math.min(50, Number(fields.qty) || 1));
    const info = db
      .prepare(
        `INSERT INTO orders (code, shop_id, customer_name, customer_phone, address, item_name, item_qty, photo, notes, product_price, commission, delivery, total, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'new')`
      )
      .run(require('crypto').randomUUID(), shop.id, name, phone, address, item, qty, files.photo || null, (fields.notes || '').trim(), money.product_price, money.commission, delivery, money.total);
    const id = Number(info.lastInsertRowid);
    const code = String(1000 + id);
    db.prepare('UPDATE orders SET code = ? WHERE id = ?').run(code, id);
    return L.redirect(res, `/order/${id}`);
  }

  const orderMatch = p.match(/^\/order\/(\d+)$/);
  if (orderMatch && method === 'GET') {
    const order = q.order.get(Number(orderMatch[1]));
    if (!order) return L.notFound(res);
    const shop = q.shop.get(order.shop_id);
    return L.send(res, 200, V2.confirmation(order, shop));
  }

  // ---------- driver ----------
  if (p === '/driver' && method === 'GET') {
    const s = L.getSession(req);
    if (!s || s.role !== 'driver') {
      return L.send(res, 200, V2.driverLogin(q.drivers.all()));
    }
    const driver = q.driver.get(s.driverId);
    if (!driver) return L.send(res, 200, V2.driverLogin(q.drivers.all()));
    const tab = url.searchParams.get('tab') === 'mine' ? 'mine' : 'new';
    const orders = tab === 'new' ? q.newOrders.all() : q.driverOrders.all(driver.id);
    return L.send(res, 200, V2.driverHome(driver, orders, tab));
  }

  if (p === '/driver/login' && method === 'GET') {
    const d = q.driverByPhone.get(url.searchParams.get('phone') || '');
    if (!d) return L.redirect(res, '/driver');
    const token = L.newSession({ role: 'driver', driverId: d.id });
    return L.redirect(res, '/driver', `sess=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
  }

  if (p === '/driver/logout') {
    L.killSession(req);
    return L.redirect(res, '/driver');
  }

  const dOrder = p.match(/^\/driver\/order\/(\d+)(?:\/(price|accept|bought|delivered))?$/);
  if (dOrder) {
    const driver = requireDriver(req, res);
    if (!driver) return;
    const order = q.order.get(Number(dOrder[1]));
    if (!order) return L.notFound(res);
    const shop = q.shop.get(order.shop_id);

    if (method === 'GET') {
      return L.send(res, 200, V2.driverOrder(driver, order, shop, gateFor(driver, order)));
    }

    const action = dOrder[2];
    const buf = await L.readBody(req);
    const { fields } = L.parseForm(req, buf);

    if (action === 'price') {
      const price = Number(fields.product_price);
      if (Number.isNaN(price) || price < 0) return L.redirect(res, `/driver/order/${order.id}`);
      const m = calc(price, order.delivery);
      db.prepare('UPDATE orders SET product_price = ?, commission = ?, total = ? WHERE id = ?').run(m.product_price, m.commission, m.total, order.id);
      return L.redirect(res, `/driver/order/${order.id}`);
    }

    if (action === 'accept') {
      const fresh = q.order.get(order.id);
      const gate = gateFor(driver, fresh);
      if (!gate.ok) return L.redirect(res, `/driver/order/${order.id}`);
      db.prepare(`UPDATE orders SET status = ?, driver_id = ?, accepted_at = datetime('now') WHERE id = ? AND status = 'new'`).run('accepted', driver.id, fresh.id);
      db.prepare('UPDATE drivers SET wallet = wallet - ? WHERE id = ?').run(fresh.commission, driver.id);
      db.prepare('INSERT INTO wallet_tx (driver_id, amount, reason, order_id) VALUES (?,?,?,?)').run(driver.id, -fresh.commission, 'عمولة الموقع على الطلب ' + fresh.code, fresh.id);
      return L.redirect(res, `/driver/order/${order.id}`);
    }

    if (action === 'bought') {
      if (order.driver_id !== driver.id) return L.redirect(res, `/driver/order/${order.id}`);
      db.prepare(`UPDATE orders SET status = ?, bought_at = datetime('now') WHERE id = ? AND status = 'accepted'`).run('bought', order.id);
      return L.redirect(res, `/driver/order/${order.id}`);
    }

    if (action === 'delivered') {
      if (order.driver_id !== driver.id) return L.redirect(res, `/driver/order/${order.id}`);
      db.prepare(`UPDATE orders SET status = ?, delivered_at = datetime('now') WHERE id = ? AND status = 'bought'`).run('delivered', order.id);
      return L.redirect(res, `/driver/order/${order.id}`);
    }
  }

  // ---------- admin ----------
  if (p === '/admin' && method === 'GET') {
    if (!ADMIN_PASSWORD) return L.send(res, 200, V3.adminLocked());
    const sess = L.getSession(req);
    if (!sess || sess.role !== 'admin') return L.send(res, 200, V3.adminLogin());
    const tab = url.searchParams.get('tab') || 'orders';
    return L.send(res, 200, V3.adminHome({
      tab,
      orders: q.allOrders.all(),
      shops: q.shops.all(),
      drivers: q.drivers.all(),
      msg: url.searchParams.get('msg'),
    }));
  }

  if (p === '/admin/login' && method === 'POST') {
    if (!ADMIN_PASSWORD) return L.send(res, 200, V3.adminLocked());
    const buf = await L.readBody(req);
    const { fields } = L.parseForm(req, buf);
    if ((fields.password || '') !== ADMIN_PASSWORD) {
      return L.send(res, 401, V3.adminLogin('كلمة السر غلط.'));
    }
    const token = L.newSession({ role: 'admin' });
    return L.redirect(res, '/admin', `sess=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
  }

  if (p === '/admin/logout') {
    L.killSession(req);
    return L.redirect(res, '/admin');
  }

  if (p === '/admin/shop/new' && method === 'GET') {
    if (!requireAdmin(req, res)) return;
    return L.send(res, 200, V3.shopForm(null));
  }

  const editShop = p.match(/^\/admin\/shop\/(\d+)$/);
  if (editShop && method === 'GET') {
    if (!requireAdmin(req, res)) return;
    const shop = q.shop.get(Number(editShop[1]));
    if (!shop) return L.notFound(res);
    return L.send(res, 200, V3.shopForm(shop));
  }

  if (p === '/admin/shop/save' && method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const buf = await L.readBody(req);
    const { fields } = L.parseForm(req, buf);
    const f = {
      name: (fields.name || '').trim(),
      category: fields.category || 'pharmacy',
      area: (fields.area || '').trim(),
      inside: fields.inside === '0' ? 0 : 1,
      rating: Math.max(0, Math.min(5, Number(fields.rating) || 4.5)),
      is_open: fields.is_open === '0' ? 0 : 1,
      note: (fields.note || '').trim(),
    };
    if (!f.name || !f.area) return L.send(res, 400, V3.shopForm(fields.id ? q.shop.get(Number(fields.id)) : null, 'الاسم والمنطقة مطلوبين.'));
    if (fields.id) {
      db.prepare('UPDATE shops SET name=?, category=?, area=?, inside=?, rating=?, is_open=?, note=? WHERE id=?')
        .run(f.name, f.category, f.area, f.inside, f.rating, f.is_open, f.note, Number(fields.id));
    } else {
      db.prepare('INSERT INTO shops (name, category, area, inside, rating, is_open, note) VALUES (?,?,?,?,?,?,?)')
        .run(f.name, f.category, f.area, f.inside, f.rating, f.is_open, f.note);
    }
    return L.redirect(res, `/admin?tab=shops&msg=${encodeURIComponent('تم حفظ المحل.')}`);
  }

  if (p === '/admin/driver/new' && method === 'GET') {
    if (!requireAdmin(req, res)) return;
    return L.send(res, 200, V3.driverForm(null));
  }

  const editDriver = p.match(/^\/admin\/driver\/(\d+)$/);
  if (editDriver && method === 'GET') {
    if (!requireAdmin(req, res)) return;
    const d = q.driver.get(Number(editDriver[1]));
    if (!d) return L.notFound(res);
    return L.send(res, 200, V3.driverForm(d));
  }

  if (p === '/admin/driver/save' && method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const buf = await L.readBody(req);
    const { fields } = L.parseForm(req, buf);
    const name = (fields.name || '').trim();
    const phone = (fields.phone || '').trim();
    const wallet = Math.max(0, Math.round(Number(fields.wallet) || 0));
    if (!name || !phone) return L.send(res, 400, V3.driverForm(fields.id ? q.driver.get(Number(fields.id)) : null, 'الاسم والموبايل مطلوبين.'));
    if (fields.id) {
      const before = q.driver.get(Number(fields.id));
      db.prepare('UPDATE drivers SET name=?, phone=?, wallet=? WHERE id=?').run(name, phone, wallet, Number(fields.id));
      if (before && wallet !== before.wallet) {
        db.prepare('INSERT INTO wallet_tx (driver_id, amount, reason) VALUES (?,?,?)').run(Number(fields.id), wallet - before.wallet, 'تعديل رصيد من الإدارة');
      }
    } else {
      db.prepare('INSERT INTO drivers (name, phone, wallet) VALUES (?,?,?)').run(name, phone, wallet);
    }
    return L.redirect(res, `/admin?tab=drivers&msg=${encodeURIComponent('تم حفظ المندوب.')}`);
  }

  return L.notFound(res);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('ERR', req.method, req.url, err);
    L.send(res, 500, '<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;padding:40px">حصل خطأ · <a href="/">الرئيسية</a></body></html>');
  });
});

const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`توصيله شغال على http://${HOST}:${PORT}`);
});
