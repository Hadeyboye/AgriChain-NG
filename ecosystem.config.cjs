// PM2 config — AgriChain NG local dev (Cloudflare Pages + D1 local)
module.exports = {
  apps: [
    {
      name: 'agrichain-ng',
      script: 'npx',
      args: 'wrangler pages dev dist --ip 0.0.0.0 --port 3000',
      env: { NODE_ENV: 'development', PORT: 3000 },
      watch: false,
      instances: 1,
      exec_mode: 'fork',
    },
  ],
}
