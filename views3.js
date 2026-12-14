const { layout, money, esc, STATUS } = require('./views');
const { CATEGORIES } = require('./db');

function adminLocked() {
  const body = `<div class="hdr"><h2>الإدارة مقفولة</h2><p>مفيش كلمة سر متظبطة على النسخة دي</p></div>
  <div class="wrap" style="margin-top:12px"><div class="card"><div class="note" style="margin-top:0">
  لوحة الإدارة بتفتح بس لما يتحط ADMIN_PASSWORD في إعدادات الاستضافة. النسخة التجريبية دي مفتوحة للعملاء والمناديب بس.
  </div></div><a class="btn ghost" href="/">الرئيسية</a></div>`;
  return layout({ title: 'الإدارة', body });
}

function adminLogin(err) {
  const body = `<div class="hdr"><h2>دخول الإدارة</h2><p>علي ومحمد بس</p></div>
  <form class="wrap" method="post" action="/admin/login" style="margin-top:12px">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ''}
    <div class="card"><div class="field" style="margin-top:0">
      <label>كلمة السر</label>
      <input type="password" name="password" required autocomplete="current-password">
    </div></div>
    <button class="btn" type="submit">دخول</button>
  </form>`;
  return layout({ title: 'الإدارة', body });
}

function adminHome({ tab, orders, shops, drivers, msg }) {
  const tabs = `<div class="tabs">
    <a class="${tab === 'orders' ? 'on' : ''}" href="/admin?tab=orders">الطلبات</a>
    <a class="${tab === 'shops' ? 'on' : ''}" href="/admin?tab=shops">المحلات</a>
    <a class="${tab === 'drivers' ? 'on' : ''}" href="/admin?tab=drivers">المناديب</a>
  </div>`;
  let content = '';
  if (tab === 'orders') {
    content =
      orders
        .map(
          (o) => `<div class="adminrow">
        <div>
          <div class="nm">${esc(o.code)} · ${esc(o.customer_name)}</div>
          <div class="meta">${esc(o.shop_name)} · ${esc(o.item_name)} × ${o.item_qty}</div>
          <div class="meta">${esc(o.customer_phone)} · ${esc(o.address)}</div>
          <div class="meta">${o.driver_name ? 'المندوب: ' + esc(o.driver_name) : 'مفيش مندوب'} · ${o.total == null ? 'الحساب لسه' : money(o.total)}</div>
        </div>
        <span class="chip ${STATUS[o.status].cls}">${STATUS[o.status].label}</span>
      </div>`
        )
        .join('') || '<div class="card">مفيش طلبات لسه.</div>';
  } else if (tab === 'shops') {
    content =
      shops
        .map(
          (s) => `<div class="adminrow">
        <div>
          <div class="nm">${esc(s.name)}</div>
          <div class="meta">${esc(catName(s.category))} · ${esc(s.area)} · ★ ${s.rating.toFixed(1)} · ${s.is_open ? 'مفتوح' : 'مقفول'} · ${s.inside ? '15 ج' : '25 ج'}</div>
        </div>
        <a class="tag" href="/admin/shop/${s.id}">تعديل</a>
      </div>`
        )
        .join('') +
      `<a class="btn ghost" href="/admin/shop/new" style="margin-top:6px">+ إضافة محل</a>`;
  } else {
    content =
      drivers
        .map(
          (d) => `<div class="adminrow">
        <div>
          <div class="nm">${esc(d.name)}</div>
          <div class="meta">${esc(d.phone)} · محفظة ${Number(d.wallet).toLocaleString('en-US')} ج</div>
        </div>
        <a class="tag" href="/admin/driver/${d.id}">تعديل</a>
      </div>`
        )
        .join('') +
      `<a class="btn ghost" href="/admin/driver/new" style="margin-top:6px">+ إضافة مندوب</a>`;
  }
  const body = `<div class="hdr"><h2>لوحة الإدارة</h2><p>إدارة المحلات والمناديب والطلبات</p></div>
  ${tabs}
  <div class="wrap" style="margin-top:12px">
    ${msg ? `<div class="banner ok">${esc(msg)}</div>` : ''}
    ${content}
    <a class="btn dark" href="/admin/logout" style="margin-top:14px">خروج</a>
  </div>`;
  return layout({ title: 'الإدارة', body });
}

function catName(key) {
  const c = CATEGORIES.find((x) => x.key === key);
  return c ? c.name : key;
}

function shopForm(shop, err) {
  const isNew = !shop;
  const s = shop || { name: '', category: 'pharmacy', area: 'انشاص الرمل', inside: 1, rating: 4.5, is_open: 1, note: '' };
  const opts = CATEGORIES.map((c) => `<option value="${c.key}" ${c.key === s.category ? 'selected' : ''}>${c.name}</option>`).join('');
  const body = `<a class="back" href="/admin?tab=shops">→ المحلات</a>
  <div class="hdr"><h2>${isNew ? 'إضافة محل' : 'تعديل محل'}</h2><p>${isNew ? 'المحل هيظهر للناس على طول' : esc(s.name)}</p></div>
  <form class="wrap" method="post" action="/admin/shop/save" style="margin-top:12px">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ''}
    <input type="hidden" name="id" value="${isNew ? '' : s.id}">
    <div class="card">
      <div class="field" style="margin-top:0"><label>اسم المحل</label><input type="text" name="name" value="${esc(s.name)}" required></div>
      <div class="field"><label>القسم</label><select name="category">${opts}</select></div>
      <div class="field"><label>المنطقة</label><input type="text" name="area" value="${esc(s.area)}" required></div>
      <div class="field"><label>التوصيل</label>
        <select name="inside">
          <option value="1" ${s.inside ? 'selected' : ''}>جوه انشاص — 15 ج</option>
          <option value="0" ${!s.inside ? 'selected' : ''}>بره انشاص — 25 ج</option>
        </select>
      </div>
      <div class="field"><label>التقييم</label><input type="number" name="rating" value="${s.rating}" min="0" max="5" step="0.1"></div>
      <div class="field"><label>مفتوح؟</label>
        <select name="is_open"><option value="1" ${s.is_open ? 'selected' : ''}>مفتوح</option><option value="0" ${!s.is_open ? 'selected' : ''}>مقفول</option></select>
      </div>
      <div class="field"><label>ملاحظة قصيرة</label><input type="text" name="note" value="${esc(s.note)}" placeholder="مواعيد العمل مثلًا"></div>
    </div>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  return layout({ title: isNew ? 'إضافة محل' : 'تعديل محل', body });
}

function driverForm(driver, err) {
  const isNew = !driver;
  const d = driver || { name: '', phone: '', wallet: 0 };
  const body = `<a class="back" href="/admin?tab=drivers">→ المناديب</a>
  <div class="hdr"><h2>${isNew ? 'إضافة مندوب' : 'تعديل مندوب'}</h2><p>${isNew ? 'المندوب بيدخل برقم موبايله' : esc(d.name)}</p></div>
  <form class="wrap" method="post" action="/admin/driver/save" style="margin-top:12px">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ''}
    <input type="hidden" name="id" value="${isNew ? '' : d.id}">
    <div class="card">
      <div class="field" style="margin-top:0"><label>الاسم</label><input type="text" name="name" value="${esc(d.name)}" required></div>
      <div class="field"><label>الموبايل</label><input type="tel" name="phone" value="${esc(d.phone)}" required inputmode="tel"></div>
      <div class="field"><label>الرصيد في المحفظة <span class="hint">بالجنيه</span></label><input type="number" name="wallet" value="${d.wallet}" min="0" step="1"></div>
    </div>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  return layout({ title: isNew ? 'إضافة مندوب' : 'تعديل مندوب', body });
}

module.exports = { adminLogin, adminHome, shopForm, driverForm, adminLocked };
