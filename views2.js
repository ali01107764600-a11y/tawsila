const { layout, money, esc, STATUS, pin } = require('./views');
const { CATEGORIES } = require('./db');

function orderForm(shop, err) {
  const body = `<a class="back" href="/shop/${shop.id}">→ ${esc(shop.name)}</a>
  <div class="hdr"><h2>طلب من ${esc(shop.name)}</h2><p>اكتب اللي محتاجه والمندوب هيجيبه لك</p></div>
  <form class="wrap" method="post" action="/order" enctype="multipart/form-data" style="margin-top:12px">
    <input type="hidden" name="shop_id" value="${shop.id}">
    ${err ? `<div class="banner err">${esc(err)}</div>` : ''}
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
    <div class="note">الدفع كاش للمندوب عند التسليم. رسوم التوصيل ${shop.inside ? '15 ج' : '25 ج'} + عمولة الموقع 10% من سعر المنتجات.</div>
  </form>`;
  return layout({ title: 'طلب جديد', body });
}

function confirmation(order, shop) {
  const productsLine = order.product_price == null
    ? `<div class="line"><span class="k">سعر المنتجات</span><span class="v" style="color:#b45309">المندوب هيحدده في المحل</span></div>`
    : `<div class="line"><span class="k">سعر المنتجات</span><span class="v">${money(order.product_price)}</span></div>`;
  const commLine = order.commission == null
    ? `<div class="line"><span class="k">عمولة الموقع 10%</span><span class="v" style="color:#b45309">بتتحسب بعد السعر</span></div>`
    : `<div class="line"><span class="k">عمولة الموقع 10%</span><span class="v">${money(order.commission)}</span></div>`;
  const total = order.total == null
    ? `<div class="total"><span class="k">الإجمالي اللي المندوب بيحصّله</span><span class="v" style="font-size:16px">+ ${money(order.delivery)} توصيل</span></div>`
    : `<div class="total"><span class="k">الإجمالي اللي المندوب بيحصّله</span><span class="v">${money(order.total)}</span></div>`;
  const body = `<div class="hdr"><h2>تم استلام طلبك</h2><p>طلب رقم ${esc(order.code)} · ${esc(shop.name)}</p></div>
  <div class="wrap">
    <div class="banner ok">المندوب هيكلمك على ${esc(order.customer_phone)} قبل ما يروح المحل.</div>
    <div class="card" style="margin-top:12px">
      <div style="font-weight:700;font-size:14px;margin-bottom:6px">تفاصيل الطلب</div>
      <div class="kv"><span class="k">المنتج</span><span class="v">${esc(order.item_name)} × ${order.item_qty}</span></div>
      <div class="kv"><span class="k">المحل</span><span class="v">${esc(shop.name)} — ${esc(shop.area)}</span></div>
      <div class="kv"><span class="k">العنوان</span><span class="v">${esc(order.address)}</span></div>
      ${order.notes ? `<div class="kv"><span class="k">ملاحظات</span><span class="v">${esc(order.notes)}</span></div>` : ''}
      <div class="kv"><span class="k">الحالة</span><span class="v">${STATUS[order.status].label}</span></div>
      ${order.photo ? `<img class="thumb" src="/uploads/${esc(order.photo)}" alt="صورة الطلب">` : ''}
    </div>
    <div class="card" style="margin-top:12px">
      <div style="font-weight:700;font-size:14px;margin-bottom:4px">الحساب</div>
      ${productsLine}
      ${commLine}
      <div class="line"><span class="k">التوصيل (${shop.inside ? 'جوه انشاص' : 'بره انشاص'})</span><span class="v">${money(order.delivery)}</span></div>
      ${total}
      <div class="note">الحساب النهائي بيتم في المحل: المندوب بيشتري المنتجات بالسعر الفعلي، والعمولة بتتحسب 10% من السعر ده وتتقرب لأقرب جنيه. الإجمالي اللي بتدفعه كاش للمندوب = سعر المنتجات + العمولة + التوصيل.</div>
    </div>
    <a class="btn ghost" href="/">رجوع للرئيسية</a>
  </div>`;
  return layout({ title: 'تأكيد الطلب', body });
}

function driverLogin(drivers) {
  const list = drivers
    .map((d) => `<a class="adminrow" href="/driver/login?phone=${encodeURIComponent(d.phone)}">
      <div><div class="nm">${esc(d.name)}</div><div class="meta">${esc(d.phone)}</div></div>
      <span class="tag">دخول</span></a>`)
    .join('');
  const body = `<div class="hdr"><h2>دخول المندوبين</h2><p>التسجيل بيتم عن طريق الإدارة — مفيش تسجيل مفتوح</p></div>
  <div class="wrap" style="margin-top:12px">${list || '<div class="card">مفيش مناديب مضافين.</div>'}
  <div class="note">نسخة تجريبية: الدخول برقم الموبايل. في النسخة اللي هتطلع للناس هيكون برقم سري أو كود.</div></div>`;
  return layout({ title: 'المندوبين', body });
}

function driverHome(driver, orders, tab) {
  const wallet = `<div class="wallet">
    <div class="lbl">رصيد المحفظة</div>
    <div class="amt">${Number(driver.wallet).toLocaleString('en-US')} <small>ج</small></div>
    <div class="sub">لازم الرصيد يغطي عمولة الموقع قبل ما تستلم طلب</div>
  </div>`;
  const cards = orders
    .map((o) => `<a class="order" href="/driver/order/${o.id}">
      <div class="r1"><span class="chip ${STATUS[o.status].cls}">${STATUS[o.status].label}</span><span class="code">${esc(o.code)}</span></div>
      <div class="nm">${esc(o.shop_name)}</div>
      <div class="meta">${esc(o.item_name)} × ${o.item_qty} · ${esc(o.customer_name)}</div>
      <div class="meta">${pin} ${esc(o.address)}</div>
      <div class="money">${o.total == null ? 'الحساب لسه' : money(o.total)}</div>
    </a>`)
    .join('');
  const body = `<div class="hdr"><h2>أهلًا ${esc(driver.name)}</h2><p>طلبات انشاص الرمل</p></div>
  <div class="wrap" style="margin-top:12px">${wallet}</div>
  <div class="tabs">
    <a class="${tab === 'new' ? 'on' : ''}" href="/driver?tab=new">طلبات جديدة</a>
    <a class="${tab === 'mine' ? 'on' : ''}" href="/driver?tab=mine">طلباتي</a>
  </div>
  <div class="wrap" style="margin-top:12px">${cards || '<div class="card">مفيش طلبات هنا دلوقتي.</div>'}</div>`;
  return layout({ title: 'المندوب', body, driver });
}

function driverOrder(driver, order, shop, gate) {
  const steps = [
    ['new', 'الطلب اتسجل'],
    ['accepted', 'المندوب استلم الطلب'],
    ['bought', 'اتشترى من المحل'],
    ['delivered', 'اتوصل للعميل'],
  ];
  const order_idx = ['new', 'accepted', 'bought', 'delivered'].indexOf(order.status);
  const timeline = steps
    .map(([k, label], i) => `<div class="step ${i <= order_idx ? 'done' : ''} ${i === order_idx ? 'now' : ''}"><div class="d"></div><div>${label}</div></div>`)
    .join('');

  const moneyBlock = `<div class="card" style="margin-top:12px">
    <div style="font-weight:700;font-size:14px;margin-bottom:4px">الحساب</div>
    <div class="line"><span class="k">سعر المنتجات</span><span class="v">${order.product_price == null ? 'لسه' : money(order.product_price)}</span></div>
    <div class="line"><span class="k">عمولة الموقع 10%</span><span class="v">${order.commission == null ? 'لسه' : money(order.commission)}</span></div>
    <div class="line"><span class="k">التوصيل</span><span class="v">${money(order.delivery)}</span></div>
    <div class="total"><span class="k">الإجمالي اللي بيحصّله</span><span class="v">${order.total == null ? 'لسه' : money(order.total)}</span></div>
    <div class="line" style="margin-top:8px"><span class="k">هتاخد أنت (التوصيل)</span><span class="v" style="color:#0b5c43">${money(order.delivery)}</span></div>
    <div class="note">العمولة بتتخصم من محفظتك وقت استلام الطلب. فلوس المنتجات بتروح للمحل، والتوصيل بيبقى لك.</div>
  </div>`;

  const priceForm = order.product_price == null
    ? `<form method="post" action="/driver/order/${order.id}/price" class="card" style="margin-top:12px">
        <div class="field" style="margin-top:0">
          <label>سعر المنتجات في المحل <span class="hint">اكتبه بعد ما تشتري</span></label>
          <div class="two"><input type="number" name="product_price" min="0" step="1" required inputmode="numeric" placeholder="بالجنيه"><button class="btn small" type="submit">حفظ</button></div>
        </div>
      </form>`
    : '';

  let action = '';
  if (order.status === 'new') {
    action = `<form method="post" action="/driver/order/${order.id}/accept">
      <button class="btn" ${gate.ok ? '' : 'disabled'}>استلام الطلب</button>
    </form>`;
  } else if (order.status === 'accepted') {
    action = `<form method="post" action="/driver/order/${order.id}/bought">
      <button class="btn" ${order.driver_id === driver.id ? '' : 'disabled'}>اشتريت الطلب من المحل</button>
    </form>`;
  } else if (order.status === 'bought') {
    action = `<form method="post" action="/driver/order/${order.id}/delivered">
      <button class="btn" ${order.driver_id === driver.id ? '' : 'disabled'}>تم التوصيل</button>
    </form>`;
  } else {
    action = `<button class="btn" disabled>الطلب اتوصل</button>`;
  }

  const body = `<a class="back" href="/driver">→ طلباتي</a>
  <div class="hdr"><h2>${esc(order.customer_name)}</h2><p>${esc(order.code)} · ${esc(shop.name)} · ${esc(shop.area)}</p></div>
  <div class="wrap" style="margin-top:12px">
    ${gate.ok ? '' : `<div class="banner err">${esc(gate.reason)}</div>`}
    <div class="card">
      <div class="kv"><span class="k">الموبايل</span><span class="v"><a href="tel:${esc(order.customer_phone)}">${esc(order.customer_phone)}</a></span></div>
      <div class="kv"><span class="k">العنوان</span><span class="v">${esc(order.address)}</span></div>
      <div class="kv"><span class="k">خريطة</span><span class="v"><a class="link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address + ' انشاص الرمل')}" target="_blank" rel="noopener">افتح اللوكيشن</a></span></div>
      <div class="kv"><span class="k">الطلب</span><span class="v">${esc(order.item_name)} × ${order.item_qty}</span></div>
      ${order.notes ? `<div class="kv"><span class="k">ملاحظات</span><span class="v">${esc(order.notes)}</span></div>` : ''}
      <div class="kv"><span class="k">الحالة</span><span class="v">${STATUS[order.status].label}</span></div>
      ${order.photo ? `<img class="thumb" src="/uploads/${esc(order.photo)}" alt="صورة الطلب">` : ''}
    </div>
    ${priceForm}
    ${moneyBlock}
    <div class="card" style="margin-top:12px"><div style="font-weight:700;font-size:14px;margin-bottom:6px">حالة الطلب</div><div class="timeline">${timeline}</div></div>
  </div>
  <div class="actions">${action}</div>`;
  return layout({ title: 'تفاصيل الطلب', body, driver });
}

module.exports = { orderForm, confirmation, driverLogin, driverHome, driverOrder };
