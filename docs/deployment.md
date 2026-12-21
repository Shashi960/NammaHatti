# Deployment & Production Architecture

## 1. Environment Configurations
In production, provide the following environment variables:

```bash
# Production MongoDB Cluster URI (Atlas or replica set rs0 — required for ACID transactions)
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/waybasket?retryWrites=true&w=majority
REQUIRE_DB_TRANSACTIONS=true

# Cryptographically Secure JWT Secret (min 32 random characters)
JWT_SECRET=production-secret-random-32-character-crypto-string-here

# Platform Brand
BRAND_NAME=WayBasket
NEXT_PUBLIC_BRAND_NAME=WayBasket
BRAND_TAGLINE=Local Shops. Smarter Routes.
NEXT_PUBLIC_BRAND_TAGLINE=Local Shops. Smarter Routes.

# Google Maps API Credentials (optional if OpenStreetMap fallback is acceptable)
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=AIzaSy... (HTTP referrer restricted)
GOOGLE_MAPS_API_KEY=AIzaSy... (IP address restricted)

# Node Environment
NODE_ENV=production
ALLOW_HTTP_LOCAL=false
ALLOW_MOCK_INTEGRATIONS=false
```

### Enabling Replica Set (`rs0`) for Transactions
- **Docker:** `docker compose up -d` starts `mongo:8.0` with `--replSet rs0` and initiates `rs0` automatically.
- **Self-hosted Windows/Linux:** Add `replication:\n  replSetName: "rs0"` to `mongod.cfg`, restart MongoDB, and run `rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })`, then set `REQUIRE_DB_TRANSACTIONS=true` and `MONGODB_URI=mongodb://127.0.0.1:27017/localmesh?replicaSet=rs0`.
- Verify readiness at `GET /api/health` (`"transactionsSupported": true`).

---

## 2. Docker / Container Deployment
A simple multi-stage Dockerfile:

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

EXPOSE 3000
CMD ["npm", "start"]
```

---

## 3. Vercel / Railway / Render Deployment
1. Connect repository.
2. Configure environment variables in project settings.
3. Build command: `npm run build`
4. Start command: `npm start`
5. Ensure MongoDB Atlas network access allows outgoing connections from the deployment provider.
