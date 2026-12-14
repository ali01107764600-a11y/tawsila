import { CATEGORIES, ensureSchema, q, calc, sessionSecret } from './db.js';
import { CSS } from './style.js';
import { makeCookie, getSession, clearCookie } from './auth.js';
import * as V from './views.js';
import * as V2 from './views2.js';
import * as V3 from './views3.js';

const html = (body, status = 200, headers = {}) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

const redirect = (location, cookie) => {
  const h = { Location: location };
  if (cookie) h['Set-Cookie'] = cookie;
  return new Response(null, { status: 303, headers: h });
};

const notFound = () =>
  html('<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:60px">الصفحة مش موجودة · <a href="/">الرئيسية</a></body></html>', 404);

function gateFor(driver, order) {
  if (!driver) return { ok: false, reason: 'لازم تدخل الأول.' };
  if (order.status !== 'new') {
    if (order.driver_id === driver.id) return { ok: true };
    return { ok: false, reason: 'الطلب ده استمله مندوب تاني.' };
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

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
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
<p class="muted">الخطأ: ${V.esc(reason)}</p>
<ol><li>افتح الـ Worker في داشبورد Cloudflare</li><li>Settings → Bindings → Add → D1 database</li>
<li>Variable name: <code>DB</code> — واختار قاعدة <code>tawsila</code></li><li>Save ثم Deploy</li></ol>
<p class="muted">بعد كده الصفحة دي هتبقى الموقع على طول.</p></div></body></html>`, 500);
}

async function handle(request, env) {
    await ensureSchema(env);
    const url = new URL(request.url);
    const p = url.pathname;
    const method = request.method;
    const secret = env.SESSION_SECRET || (await sessionSecret(env));
    const secure = url.protocol === 'https:';
    const ADMIN_PASSWORD = env.ADMIN_PASSWORD || '';
    const DEMO = env.DEMO_MODE !== '0';

    if (p === '/app.css') {
      return new Response(CSS, { headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
    }

    const session = await getSession(request, secret);
    const driver = session && session.role === 'driver' ? await q.driver(env, session.driverId) : null;

    if (p === '/' && method === 'GET') {
      const shops = await q.shops(env);
      return html(V.home(shops.results, DEMO));
    }

    if (p.startsWith('/c/') && method === 'GET') {
      const key = p.slice(3);
      const cat = CATEGORIES.find((c) => c.key === key);
      if (!cat) return notFound();
      const shops = await q.shopsByCat(env, key);
      return html(V.categoryPage(cat, shops.results));
    }

    if (p.startsWith('/shop/') && method === 'GET') {
      const shop = await q.shop(env, Number(p.split('/')[2]));
      if (!shop) return notFound();
      const cat = CATEGORIES.find((c) => c.key === shop.category) || { name: shop.category };
      return html(V.shopPage(shop, cat));
    }

    if (p === '/order/new' && method === 'GET') {
      const shop = await q.shop(env, Number(url.searchParams.get('shop')));
      if (!shop) return notFound();
      if (!shop.is_open) return redirect(`/shop/${shop.id}`);
      return html(V2.orderForm(shop, url.searchParams.get('err')));
    }

    if (p === '/order' && method === 'POST') {
      const form = await request.formData();
      const shop = await q.shop(env, Number(form.get('shop_id')));
      if (!shop) return notFound();
      const item = String(form.get('item_name') || '').trim();
      const name = String(form.get('customer_name') || '').trim();
      const phone = String(form.get('customer_phone') || '').trim();
      const address = String(form.get('address') || '').trim();
      if (!item || !name || !phone || !address) {
        return redirect(`/order/new?shop=${shop.id}&err=${encodeURIComponent('لازم تكتب اسم الطلب والاسم والموبايل والعنوان.')}`);
      }
      const delivery = shop.inside ? 15 : 25;
      const money = calc(form.get('product_price'), delivery);
      const qty = Math.max(1, Math.min(50, Number(form.get('qty')) || 1));
      const code = 'TMP-' + crypto.randomUUID();
      const res = await env.DB.prepare(
        `INSERT INTO orders (code, shop_id, customer_name, customer_phone, address, item_name, item_qty, notes, product_price, commission, delivery, total, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'new')`
      )
        .bind(code, shop.id, name, phone, address, item, qty, String(form.get('notes') || '').trim(), money.product_price, money.commission, delivery, money.total)
        .run();
      const id = res.meta.last_row_id;
      await env.DB.prepare('UPDATE orders SET code = ? WHERE id = ?').bind(String(1000 + id), id).run();

      const photo = form.get('photo');
      if (photo && typeof photo === 'object' && photo.size > 0 && photo.size <= 3 * 1024 * 1024) {
        const buf = await photo.arrayBuffer();
        await env.DB.prepare('INSERT OR REPLACE INTO photos (order_id, mime, data) VALUES (?,?,?)')
          .bind(id, photo.type || 'image/jpeg', toBase64(buf))
          .run();
      }
      return redirect(`/order/${id}`);
    }

    const orderMatch = p.match(/^\/order\/(\d+)$/);
    if (orderMatch && method === 'GET') {
      const order = await q.order(env, Number(orderMatch[1]));
      if (!order) return notFound();
      const shop = await q.shop(env, order.shop_id);
      const photo = await q.photo(env, order.id);
      return html(V2.confirmation({ ...order, photo: photo ? `/photo/${order.id}` : null }, shop));
    }

    const photoMatch = p.match(/^\/photo\/(\d+)$/);
    if (photoMatch && method === 'GET') {
      const row = await q.photo(env, Number(photoMatch[1]));
      if (!row) return notFound();
      const bin = atob(row.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Response(bytes, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=600' } });
    }

    if (p === '/driver' && method === 'GET') {
      if (!driver) {
        const list = await q.drivers(env);
        return html(V2.driverLogin(list.results));
      }
      const tab = url.searchParams.get('tab') === 'mine' ? 'mine' : 'new';
      const orders = tab === 'new' ? await q.newOrders(env) : await q.driverOrders(env, driver.id);
      return html(V2.driverHome(driver, orders.results, tab));
    }

    if (p === '/driver/login' && method === 'GET') {
      const d = await q.driverByPhone(env, url.searchParams.get('phone') || '');
      if (!d) return redirect('/driver');
      const cookie = await makeCookie(secret, { role: 'driver', driverId: d.id }, secure);
      return redirect('/driver', cookie);
    }

    if (p === '/driver/logout') return redirect('/driver', clearCookie(secure));

    const dOrder = p.match(/^\/driver\/order\/(\d+)(?:\/(price|accept|bought|delivered))?$/);
    if (dOrder) {
      if (!driver) return redirect('/driver');
      const order = await q.order(env, Number(dOrder[1]));
      if (!order) return notFound();
      const shop = await q.shop(env, order.shop_id);
      const photo = await q.photo(env, order.id);
      const withPhoto = { ...order, photo: photo ? `/photo/${order.id}` : null };

      if (method === 'GET') return html(V2.driverOrder(driver, withPhoto, shop, gateFor(driver, order)));

      const action = dOrder[2];
      const form = await request.formData();

      if (action === 'price') {
        const price = Number(form.get('product_price'));
        if (Number.isNaN(price) || price < 0) return redirect(`/driver/order/${order.id}`);
        const m = calc(price, order.delivery);
        await env.DB.prepare('UPDATE orders SET product_price = ?, commission = ?, total = ? WHERE id = ?')
          .bind(m.product_price, m.commission, m.total, order.id)
          .run();
        return redirect(`/driver/order/${order.id}`);
      }

      if (action === 'accept') {
        const fresh = await q.order(env, order.id);
        const gate = gateFor(driver, fresh);
        if (!gate.ok) return redirect(`/driver/order/${order.id}`);
        const upd = await env.DB.prepare(
          "UPDATE orders SET status = 'accepted', driver_id = ?, accepted_at = datetime('now') WHERE id = ? AND status = 'new'"
        )
          .bind(driver.id, fresh.id)
          .run();
        if (upd.meta.changes === 1) {
          await env.DB.prepare('UPDATE drivers SET wallet = wallet - ? WHERE id = ?').bind(fresh.commission, driver.id).run();
          await env.DB.prepare('INSERT INTO wallet_tx (driver_id, amount, reason, order_id) VALUES (?,?,?,?)')
            .bind(driver.id, -fresh.commission, 'عمولة الموقع على الطلب ' + fresh.code, fresh.id)
            .run();
        }
        return redirect(`/driver/order/${order.id}`);
      }

      if (action === 'bought') {
        if (order.driver_id !== driver.id) return redirect(`/driver/order/${order.id}`);
        await env.DB.prepare("UPDATE orders SET status = 'bought', bought_at = datetime('now') WHERE id = ? AND status = 'accepted'")
          .bind(order.id)
          .run();
        return redirect(`/driver/order/${order.id}`);
      }

      if (action === 'delivered') {
        if (order.driver_id !== driver.id) return redirect(`/driver/order/${order.id}`);
        await env.DB.prepare("UPDATE orders SET status = 'delivered', delivered_at = datetime('now') WHERE id = ? AND status = 'bought'")
          .bind(order.id)
          .run();
        return redirect(`/driver/order/${order.id}`);
      }
    }

    if (p === '/admin' && method === 'GET') {
      if (!ADMIN_PASSWORD) return html(V3.adminLocked());
      if (!session || session.role !== 'admin') return html(V3.adminLogin());
      const tab = url.searchParams.get('tab') || 'orders';
      const orders = await q.allOrders(env);
      const shops = await q.shops(env);
      const drivers = await q.drivers(env);
      return html(
        V3.adminHome({
          tab,
          orders: orders.results,
          shops: shops.results,
          drivers: drivers.results,
          msg: url.searchParams.get('msg'),
        })
      );
    }

    if (p === '/admin/login' && method === 'POST') {
      if (!ADMIN_PASSWORD) return html(V3.adminLocked());
      const form = await request.formData();
      if (String(form.get('password') || '') !== ADMIN_PASSWORD) return html(V3.adminLogin('كلمة السر غلط.'), 401);
      const cookie = await makeCookie(secret, { role: 'admin' }, secure);
      return redirect('/admin', cookie);
    }

    if (p === '/admin/logout') return redirect('/admin', clearCookie(secure));

    if (p === '/admin/shop/new' && method === 'GET') {
      if (!session || session.role !== 'admin') return redirect('/admin');
      return html(V3.shopForm(null));
    }

    const editShop = p.match(/^\/admin\/shop\/(\d+)$/);
    if (editShop && method === 'GET') {
      if (!session || session.role !== 'admin') return redirect('/admin');
      const shop = await q.shop(env, Number(editShop[1]));
      if (!shop) return notFound();
      return html(V3.shopForm(shop));
    }

    if (p === '/admin/shop/save' && method === 'POST') {
      if (!session || session.role !== 'admin') return redirect('/admin');
      const form = await request.formData();
      const f = {
        name: String(form.get('name') || '').trim(),
        category: String(form.get('category') || 'pharmacy'),
        area: String(form.get('area') || '').trim(),
        inside: form.get('inside') === '0' ? 0 : 1,
        rating: Math.max(0, Math.min(5, Number(form.get('rating')) || 4.5)),
        is_open: form.get('is_open') === '0' ? 0 : 1,
        note: String(form.get('note') || '').trim(),
      };
      if (!f.name || !f.area) return html(V3.shopForm(null, 'الاسم والمنطقة مطلوبين.'), 400);
      const id = form.get('id');
      if (id) {
        await env.DB.prepare('UPDATE shops SET name=?, category=?, area=?, inside=?, rating=?, is_open=?, note=? WHERE id=?')
          .bind(f.name, f.category, f.area, f.inside, f.rating, f.is_open, f.note, Number(id))
          .run();
      } else {
        await env.DB.prepare('INSERT INTO shops (name, category, area, inside, rating, is_open, note) VALUES (?,?,?,?,?,?,?)')
          .bind(f.name, f.category, f.area, f.inside, f.rating, f.is_open, f.note)
          .run();
      }
      return redirect('/admin?tab=shops&msg=' + encodeURIComponent('تم حفظ المحل.'));
    }

    if (p === '/admin/driver/new' && method === 'GET') {
      if (!session || session.role !== 'admin') return redirect('/admin');
      return html(V3.driverForm(null));
    }

    const editDriver = p.match(/^\/admin\/driver\/(\d+)$/);
    if (editDriver && method === 'GET') {
      if (!session || session.role !== 'admin') return redirect('/admin');
      const d = await q.driver(env, Number(editDriver[1]));
      if (!d) return notFound();
      return html(V3.driverForm(d));
    }

    if (p === '/admin/driver/save' && method === 'POST') {
      if (!session || session.role !== 'admin') return redirect('/admin');
      const form = await request.formData();
      const name = String(form.get('name') || '').trim();
      const phone = String(form.get('phone') || '').trim();
      const wallet = Math.max(0, Math.round(Number(form.get('wallet')) || 0));
      if (!name || !phone) return html(V3.driverForm(null, 'الاسم والموبايل مطلوبين.'), 400);
      const id = form.get('id');
      if (id) {
        const before = await q.driver(env, Number(id));
        await env.DB.prepare('UPDATE drivers SET name=?, phone=?, wallet=? WHERE id=?').bind(name, phone, wallet, Number(id)).run();
        if (before && wallet !== before.wallet) {
          await env.DB.prepare('INSERT INTO wallet_tx (driver_id, amount, reason) VALUES (?,?,?)')
            .bind(Number(id), wallet - before.wallet, 'تعديل رصيد من الإدارة')
            .run();
        }
      } else {
        await env.DB.prepare('INSERT INTO drivers (name, phone, wallet) VALUES (?,?,?)').bind(name, phone, wallet).run();
      }
      return redirect('/admin?tab=drivers&msg=' + encodeURIComponent('تم حفظ المندوب.'));
    }

    return notFound();
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      console.error('worker error', msg);
      if (!env || !env.DB) return setupPage('قاعدة البيانات (DB) مش موجودة في الـ bindings');
      return setupPage(msg);
    }
  },
};
