#!/usr/bin/env bash
# Skydev, version de TEST (v2.branshee.com, port 3050) : données fictives, base à part, aucun envoi extérieur.
#   bash deploy/essai.sh setup    installe      |  bash deploy/essai.sh update   reprend la dernière version de la branche nouveau-design
# N'utilise ni la base, ni le dossier, ni le processus du vrai Skydev.
set -euo pipefail
DIR=/var/www/skydev-essai; BRANCH=nouveau-design; PORT=3050; DB=skydev_essai; ENVF="$DIR/.env.production"
build() {
  cd "$DIR"; set -a; . "$ENVF"; set +a
  npm ci --include=dev --no-audit --no-fund; npm run db:migrate
  nice -n 15 npm run build
}
case "${1:-}" in
setup)
  ss -ltn | grep -q ":$PORT " && { echo "port $PORT occupé"; exit 1; }
  [ -f "$ENVF" ] && { echo "déjà installé : utilisez update"; exit 1; }
  P=$(openssl rand -hex 24)
  sudo -n -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
CREATE ROLE $DB LOGIN PASSWORD '$P';
SQL
  sudo -n -u postgres createdb -O $DB $DB
  sudo -n -u postgres psql -q -d $DB -c "create extension if not exists btree_gist" || true
  umask 077
  cat > "$ENVF" <<ENV
# Version de test : volontairement aucune clé (paiement, IA, banque, SMS, WhatsApp, e-mail).
NODE_ENV=production
STAGING=1
PORT=$PORT
APP_URL=https://v2.branshee.com
SKYDEV_APP_URL=https://v2.branshee.com
SKYDEV_HOSTS=v2.branshee.com
FORCE_BRAND=skydev
DATABASE_URL=postgres://$DB:$P@localhost:5432/$DB
DATA_ENCRYPTION_KEY=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 24)
STORAGE_DIR=$DIR/storage
PEPPYRUS_API_URL=http://127.0.0.1:9
ENABLEBANKING_API_URL=http://127.0.0.1:9
ANTHROPIC_BASE_URL=http://127.0.0.1:9
ENV
  umask 022; mkdir -p "$DIR/storage"
  build
  npm run db:seed 2>&1 | grep -v "mot de passe" || true
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/deploy/essai.sql"
  # Un mot de passe à toi, à la place de celui des démos.
  (umask 077; python3 -c "import secrets; print('essai-'+''.join(secrets.choice('abcdefghjkmnpqrstuvwxyz23456789') for _ in range(9)))" > ~/.essai-pass)
  cat > "$DIR/scripts/essai-pass.ts" <<'TS'
import postgres from "postgres";
import { hashPassword } from "../src/server/auth/password";
async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`delete from users where email = 'admin@branshee.example'`;
  const h = await hashPassword(process.env.ESSAI_PASS!);
  await sql`update users set password_hash = ${h}`;
  await sql.end();
}
main();
TS
  ESSAI_PASS=$(cat ~/.essai-pass) npx tsx scripts/essai-pass.ts; rm scripts/essai-pass.ts
  pm2 start npm --name skydev-essai --cwd "$DIR" --max-memory-restart 700M -- start -- -p $PORT -H 127.0.0.1
  pm2 save >/dev/null; echo FINI ;;
update) cd "$DIR" && git pull -q --ff-only origin $BRANCH; build; pm2 restart skydev-essai --update-env; echo FINI ;;
*) echo "setup | update" ;;
esac
