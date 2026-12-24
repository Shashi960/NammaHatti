# NammaPete — Backup and Recovery Procedures

## 1. Encrypted Database Backup (`scripts/db-backup.ts`)
- Exports all collections losslessly in MongoDB Extended JSON (`EJSON`) plus index definitions.
- Encrypts payload with AES-256-GCM (`WBENC1` header) using `BACKUP_ENCRYPTION_KEY` and writes SHA-256 checksums (`manifest.json`).
- Command: `BACKUP_ENCRYPTION_KEY="<64-char-secret>" npx tsx scripts/db-backup.ts --out=./backups/daily-$(date +%F)`

## 2. Isolated Restore & Verification (`scripts/db-restore.ts`)
- Never restore directly over production without taking a fresh pre-restore backup first.
- Verify checksums and restore into an isolated database (`nammamart_restore_test`):
  `BACKUP_ENCRYPTION_KEY="<64-char-secret>" MONGODB_URI="mongodb://127.0.0.1:27018/nammamart_restore_test?replicaSet=rs0" npx tsx scripts/db-restore.ts --from=./backups/<dir> --confirm-restore`

## 3. Measured Backup & Restore Timing (Stage 13B Test)
- Tested on `rs0` (`nammamart_phase12` dataset): encrypted backup, SHA-256 verification, and full isolated restore recorded in `scripts/test-phase13-pilot.ts`.

## 4. Rollback & Recovery
- **Deployment Rollback:** Redeploy previous Git tag (`git checkout <tag> && npm run build`) without dropping database collections.
- **Migration Recovery:** Run `scripts/db-backup.ts` before any `--apply` migration; restore from snapshot if rollback is required.
- **Object Storage Recovery:** Enable R2/S3 bucket versioning so accidental overwrites/deletes can be restored by object version.
