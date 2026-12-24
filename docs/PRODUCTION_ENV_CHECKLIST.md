# NammaPete — Production Environment Variable Checklist

Use `.env.production.example` as the template. Never commit real `.env.production` files.

- [ ] `NODE_ENV=production` and `APP_ENV=production`
- [ ] `MONGODB_URI` points to replica-set `rs0` with TLS/auth enabled
- [ ] `REQUIRE_DB_TRANSACTIONS=true`
- [ ] `JWT_SECRET` >= 64 random chars (unique)
- [ ] `PIN_SECRET` >= 64 random chars (strictly different from `JWT_SECRET`)
- [ ] `ALLOW_HTTP_LOCAL=false`
- [ ] `NEXT_PUBLIC_ENABLE_DEMO_LOGIN=false`
- [ ] `ALLOW_MOCK_INTEGRATIONS=false`
- [ ] `RATE_LIMIT_DRIVER=redis`, `REDIS_URL` configured, `RATE_LIMIT_FAIL_CLOSED=true`
- [ ] `STORAGE_DRIVER=s3`, `ALLOW_LOCAL_UPLOADS=false`, R2/S3 credentials & buckets configured
- [ ] `APP_BASE_URL` and `NEXT_PUBLIC_APP_URL` set to `https://...`
- [ ] `BACKUP_ENCRYPTION_KEY` >= 64 random chars stored outside the database host
- [ ] `NEXT_PUBLIC_SUPPORT_WHATSAPP` and `NEXT_PUBLIC_SUPPORT_EMAIL` configured
