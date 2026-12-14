#!/usr/bin/env bash
# نشر توصيله على Cloudflare Workers + D1
# محتاج: CLOUDFLARE_API_TOKEN و CLOUDFLARE_ACCOUNT_ID
set -euo pipefail
cd "$(dirname "$0")"
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"

echo "== 1/4 database =="
if ! npx wrangler d1 list --json 2>/dev/null | grep -q '"name": *"tawsila"'; then
  npx wrangler d1 create tawsila
fi
DB_ID=$(npx wrangler d1 list --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);const r=(Array.isArray(j)?j:[]).find(x=>x.name==='tawsila');process.stdout.write(r?(r.uuid||r.id||''):'')}catch(e){process.stdout.write('')}})")
if [ -z "$DB_ID" ]; then echo "could not read database id"; exit 1; fi
python3 - "$DB_ID" <<'PY'
import re,sys
p='wrangler.toml'
s=open(p).read()
s=re.sub(r'database_id = ".*"', 'database_id = "%s"' % sys.argv[1], s)
open(p,'w').write(s)
PY
echo "database ready"

echo "== 2/4 session secret =="
SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
printf '%s' "$SECRET" | npx wrangler secret put SESSION_SECRET >/dev/null
echo "secret set"

echo "== 3/4 deploy =="
npx wrangler deploy

echo "== 4/4 done =="
echo "الموقع على https://tawsila.<account>.workers.dev"
