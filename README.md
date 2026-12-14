# توصيله — local delivery app for انشاص الرمل

First working version. Server-rendered, mobile-first, Arabic RTL. Zero npm dependencies.

## Run it

```bash
cd tawsila
npm start            # node --experimental-sqlite server.js
# open http://localhost:3000
```

Needs Node 22.5+ (uses the built-in `node:sqlite` module behind `--experimental-sqlite`).

Demo mode: `DEMO_MODE=0` hides the demo banner (it is on by default).

Env vars:

| var | default | what |
| --- | --- | --- |
| `PORT` | `3000` | port |
| `ADMIN_PASSWORD` | (unset) | admin panel password. Unset means the admin panel is closed entirely: there is no default password |
| `DB_PATH` | `data/tawsila.db` | SQLite file |
| `BASE_URL` | `http://localhost:PORT` | only used to parse incoming URLs |

First run creates the DB and seeds shops and drivers. Delete `data/tawsila.db*` to reset.

## Demo logins

- Drivers: `/driver` → pick a driver (login by phone, demo only). محمد سعيد `01000000001` (wallet 120 ج), كريم فتحي `01000000002` (wallet 3 ج — used to show the blocked accept).
- Admin: `/admin`, opens only when `ADMIN_PASSWORD` is set in the environment.

## Flow

Customer: `/` → category → shop → `/order/new?shop=ID` → `/order/ID` (breakdown).
Driver: `/driver` → order → price (if missing) → استلام الطلب → اشتريت الطلب من المحل → تم التوصيل.
Admin: `/admin?tab=orders|shops|drivers`, add/edit shops and drivers, set wallet balances.

## Money rules (implemented in `server.js: calc()`)

- `سعر المنتجات`: entered by the customer at order time or by the driver at the shop; may be empty until then.
- `عمولة الموقع = round(10% of سعر المنتجات)` — `Math.round`, whole pounds.
- `التوصيل` = 15 ج if the shop is inside انشاص, 25 ج otherwise (a per-shop `inside` flag).
- `الإجمالي اللي المندوب بيحصّله = المنتجات + العمولة + التوصيل` — cash on delivery.
- Driver keeps the delivery fee; the site commission is deducted from the driver's wallet at accept time (`wallet_tx` records it).
- A driver can't accept an order unless `wallet >= commission`. If the product price isn't known yet, accept stays disabled and asks for the price first.

No payment integration anywhere: cash on delivery only. No contact-the-shop button anywhere; the driver buys from the shop as an ordinary customer.

## Files

```
server.js    routes, money math, wallet gate
db.js        schema + seed
lib.js       sessions, multipart uploads, static files
views.js     layout, home, category, shop
views2.js    order form, confirmation, driver screens
views3.js    admin screens
public/app.css
uploads/     order photos
data/        sqlite
```

## Notes / known gaps for v1

- Driver login is by phone with no code: demo only, must become an OTP or a per-driver PIN before real use.
- One shared admin password, no per-user accounts, no audit log beyond `wallet_tx`.
- Photos live on the local disk (`uploads/`).
- No push/SMS notifications: the driver has to open the list to see new orders.
- No order cancellation, no delivery-time estimate, no ratings capture, no search.
- Inside/outside is a per-shop flag, not a per-address zone check.
