#!/usr/bin/env bash
# AgriChain NG — one-command Cloudflare Pages deploy
set -euo pipefail
cd "$(dirname "$0")/.."

echo "🌾 AgriChain NG — Cloudflare deploy"
echo "1/4 Building…"
npm run build

echo "2/4 Ensuring D1 database exists…"
if ! npx wrangler d1 list 2>/dev/null | grep -q "agrichain-ng-production"; then
  echo "  Creating D1 database (copy the database_id into wrangler.jsonc, then re-run):"
  npx wrangler d1 create agrichain-ng-production
  exit 0
fi

echo "3/4 Applying migrations to production…"
npx wrangler d1 migrations apply agrichain-ng-production

echo "4/4 Deploying Pages project…"
npx wrangler pages deploy dist --project-name agrichain-ng

echo "✅ Done. Set secrets if not yet done:"
echo "   npx wrangler pages secret put PAYSTACK_SECRET_KEY --project-name agrichain-ng"
echo "   npx wrangler pages secret put AT_API_KEY --project-name agrichain-ng"
echo "   npx wrangler pages secret put JWT_SECRET --project-name agrichain-ng"
