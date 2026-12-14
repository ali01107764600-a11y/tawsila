import { CATEGORIES } from './db.js';

const money = (n) => (n === null || n === undefined || n === '' ? '—' : `${Number(n).toLocaleString('en-US')} ج`);
const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const svg = (d, extra = '') =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;

const pin = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg>';

const CAT_META = {
  pharmacy: {
    sub: 'دوا وروشتة',
    icon: svg('<path d="M10.5 20.5 20.5 10.5a4.95 4.95 0 0 0-7-7L3.5 13.5a4.95 4.95 0 0 0 7 7Z"/><path d="M7 17 17 7"/>'),
  },
  restaurants: {
    sub: 'أكل جاهز',
    icon: svg('<path d="M6 3v7a2 2 0 0 0 4 0V3"/><path d="M8 10v11"/><path d="M16 3c-1.5 1.5-2 3-2 5v4h4V3"/><path d="M16 12v9"/>'),
  },
  supermarket: {
    sub: 'بقالة ومنظفات',
    icon: svg('<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h2l2.6 12.4A2 2 0 0 0 8.6 17H19a2 2 0 0 0 2-1.6L22 8H5"/>'),
  },
  produce: {
    sub: 'طازة كل يوم',
    icon: svg('<path d="M12 21c-4 0-7-3-7-7 0-5 4-9 7-9s7 4 7 9c0 4-3 7-7 7Z"/><path d="M12 21V9"/><path d="M12 9c0-3 2-5 5-5"/>'),
  },
  sweets: {
    sub: 'حلويات ومناسبات',
    icon: svg('<path d="M4 21h16"/><path d="M5 21v-8a7 7 0 0 1 14 0v8"/><path d="M12 6V4"/><path d="M9 13h6"/>'),
  },
  household: {
    sub: 'أدوات البيت',
    icon: svg('<path d="M4 20h16"/><path d="M7 20V9l5-5 5 5v11"/><path d="M10 20v-5h4v5"/>'),
  },
};

const STATUS = {
  new: { label: 'طلب جديد', cls: 'new' },
  accepted: { label: 'المندوب استلم', cls: 'accepted' },
  bought: { label: 'اتشترى من المحل', cls: 'bought' },
  delivered: { label: 'اتوصل', cls: 'delivered' },
};

const DEMO_BANNER = `<div class="demo-bar">نسخة تجريبية للتجربة بس · البيانات بتتحفظ في قاعدة بيانات · متحطش بيانات أو صور روشتة حقيقية</div>`;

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
${demo ? DEMO_BANNER : ''}
${top ? topBar(driver) : ''}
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
      <div class="sub">${counts[c.key] || 0} ${(counts[c.key] || 0) === 1 ? 'متجر' : 'متاجر'} · ${CAT_META[c.key].sub}</div>
    </a>`
  ).join('');
  const body = `<div class="wrap">
    <div class="fee-strip"><span class="dot"></span> التوصيل 15 ج جوه انشاص · 25 ج بره انشاص</div>
    <h2 class="sec">اختار من إيه؟</h2>
    <div class="grid">${tiles}</div>
    <div class="card" style="margin-top:18px">
      <div style="font-weight:700;font-size:14px">إزاي بيشتغل؟</div>
      <div class="note">اختار المتجر واكتب طلبك. المندوب بيروح المحل، بيشتري طلبك بنفسه زي أي زبون، وبيوصله لك. الدفع كاش عند التسليم.</div>
    </div>
  </div>`;
  return layout({ title: 'الرئيسية', body, demo });
}

function categoryPage(cat, shops) {
  const list = shops
    .map(
      (s) => `<a class="shop" href="/shop/${s.id}">
      <div class="avatar">${esc(s.name.replace(/^(صيدلية|مطعم|سوبر ماركت|حلواني|خضار|أدوات منزلية)\s*/, '').slice(0, 2))}</div>
      <div class="body">
        <div class="nm">${esc(s.name)}</div>
        <div class="meta">
          <span>${pin} ${esc(s.area)}</span>
          <span class="rate">★ ${s.rating.toFixed(1)}</span>
          <span class="badge ${s.is_open ? 'open' : 'closed'}">${s.is_open ? 'مفتوح' : 'مقفول'}</span>
        </div>
        <div class="meta">${s.inside ? 'توصيل 15 ج' : 'توصيل 25 ج'}${s.note ? ' · ' + esc(s.note) : ''}</div>
      </div>
    </a>`
    )
    .join('');
  const body = `<a class="back" href="/">→ الرئيسية</a>
  <div class="hdr"><h2>${cat.name}</h2><p>${shops.length} ${shops.length === 1 ? 'متجر متاح' : 'متاجر متاحة'} في انشاص الرمل</p></div>
  <div class="wrap" style="margin-top:12px">${list || '<div class="card">مفيش متاجر هنا لسه.</div>'}</div>`;
  return layout({ title: cat.name, body });
}

function shopPage(shop, cat) {
  const body = `<a class="back" href="/c/${shop.category}">→ ${cat.name}</a>
  <div class="wrap">
    <div class="hero">
      <div class="row">
        <div class="avatar">${esc(shop.name.replace(/^(صيدلية|مطعم|سوبر ماركت|حلواني|خضار|أدوات منزلية)\s*/, '').slice(0, 2))}</div>
        <div style="flex:1">
          <h3>${esc(shop.name)}</h3>
          <div class="meta" style="font-size:12px;color:#667085">
            ${pin} ${esc(shop.area)} · <span class="rate">★ ${shop.rating.toFixed(1)}</span> ·
            <span class="badge ${shop.is_open ? 'open' : 'closed'}">${shop.is_open ? 'مفتوح' : 'مقفول'}</span>
          </div>
        </div>
      </div>
      ${shop.note ? `<div class="note">${esc(shop.note)}</div>` : ''}
    </div>
    <div class="howto">
      <b>طريقة الطلب</b>
      <p>المندوب بيشتري من المحل زي أي زبون عادي. مش بنتواصل مع المحل، ولا المحل بيعرف إن الطلب من الموقع. أنت بتكتب طلبك والمندوب هو اللي بيكلمك ويوصلك.</p>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="line"><span class="k">رسوم التوصيل</span><span class="v">${shop.inside ? '15 ج' : '25 ج'}</span></div>
      <div class="line"><span class="k">الدفع</span><span class="v">كاش عند التسليم</span></div>
      <div class="line"><span class="k">عمولة الموقع</span><span class="v">10% من سعر المنتجات</span></div>
    </div>
    ${
      shop.is_open
        ? `<a class="btn" href="/order/new?shop=${shop.id}">اطلب من ${esc(shop.name)}</a>`
        : `<button class="btn" disabled>المحل مقفول حاليًا</button>`
    }
  </div>`;
  return layout({ title: shop.name, body });
}

export { layout, home, categoryPage, shopPage, money, esc, STATUS, CAT_META, pin, svg };
