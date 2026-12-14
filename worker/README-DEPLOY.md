# نشر توصيله على Cloudflare Workers + D1

## اللي محتاجه (مرة واحدة)

1. حساب Cloudflare مجاني (إيميل + باسورد، من غير كارت).
2. من الداشبورد: My Profile → API Tokens → Create Token → Custom token، بثلاث صلاحيات على الحساب بس:
   - Account → Workers Scripts → Edit
   - Account → D1 → Edit
   - Account → Account Settings → Read
3. Account ID من صفحة Workers & Pages (على اليمين).

مفيش دومين مدفوع: الموقع بيطلع على `https://tawsila.<اسم-حسابك>.workers.dev`.

## النشر

```bash
cd tawsila-cf
export CLOUDFLARE_API_TOKEN=...
export CLOUDFLARE_ACCOUNT_ID=...
./deploy.sh
```

السكربت بيعمل: قاعدة D1 باسم tawsila (لو مش موجودة) → يحط الـ id في wrangler.toml → يظبط SESSION_SECRET عشوائي → ينشر.

## بعد النشر

- أول زيارة بتعمل الجداول وتزرع المتاجر والمناديب لوحدها (CREATE TABLE IF NOT EXISTS + seed).
- لوحة الإدارة مقفولة افتراضيًا. عشان تفتحها: `npx wrangler secret put ADMIN_PASSWORD` واكتب باسورد قوي.
- تحديث الكود: `npx wrangler deploy` تاني.

## اختبار محلي

```bash
npm install
npx wrangler dev --port 8787
```

بيستخدم D1 محلية في `.wrangler/state`. الأسرار المحلية في `.dev.vars`.

## حدود الخطة المجانية (Cloudflare)

- Workers: 100,000 طلب في اليوم.
- D1: 5 مليون قراءة صف و100,000 كتابة في اليوم، 5 جيجا تخزين.
- الصور بتتخزن base64 جوه D1، وصورة الطلب بتتصغر في المتصفح قبل الرفع (بحد أقصى 3 ميجا بعد التصغير).

## الفرق عن نسخة Node

- الجلسات بكوكي موقّع (HMAC) بدل الذاكرة، فبتشتغل على أي نسخة من الـ Worker.
- الصور في D1 مش على الديسك.
- مفيش ملف قاعدة على الديسك: كل حاجة في D1، فالبيانات بتفضل بين التليفونات وبين إعادة النشر.
