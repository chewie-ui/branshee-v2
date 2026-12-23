#!/usr/bin/env bash
# Skydev : l'ancienne et la nouvelle version côte à côte, sur la même base, jusqu'au 31 janvier 2027.
#   bash deux-versions.sh <essai|prod> preparer     installe et construit l'ancienne version (rien de visible)
#   bash deux-versions.sh <essai|prod> lancer       met la nouvelle en ligne ; les comptes d'avant gardent l'ancienne et reçoivent le message
#   bash deux-versions.sh <essai|prod> retour       remet TOUT LE MONDE sur l'ancienne (en quelques secondes)
#   bash deux-versions.sh <essai|prod> etat         qui tourne, et ce que Nginx répond
# Nouvelle = dossier et port habituels (paiements, tâches planifiées : rien ne change). Ancienne = branche skydev-ancienne, à part.
set -euo pipefail
ENVN="${1:-}"; CMD="${2:-}"; OLD_BRANCH=skydev-ancienne; REPO=https://github.com/chewie-ui/branshee-v2.git
case "$ENVN" in
  essai) NEW=/var/www/skydev-essai; P_NEW=3050; P_OLD=3051; PM=skydev-essai; SITES=(branshee-staging); HOST=v2.branshee.com; AUTH=(-u "quentin:$(cat ~/.essai-pass)");;
  prod) NEW=/var/www/skydev; P_NEW=3070; P_OLD=3071; PM=skydev; SITES=(skydev.be skydev-wildcard); HOST=skydev.be; AUTH=();;
  *) sed -n 2,7p "$0"; exit 1;;
esac
OLD="$NEW-ancienne"; V="sky_${ENVN}"; MAP="/etc/nginx/conf.d/skydev-versions-$ENVN.conf"; SNIP="/etc/nginx/snippets/skydev-versions-$ENVN.conf"; BK=~/backups/nginx
say() { printf '\n▶ %s\n' "$1"; }
code() { curl -s -o /dev/null -m 20 -w '%{http_code}' "$@" || true; }
attendre() { for _ in $(seq 1 40); do [ "$(code "http://127.0.0.1:$1/connexion" -H "Host: $HOST" -H 'X-Forwarded-Proto: https')" = 200 ] && return 0; sleep 1; done; echo "le port $1 ne répond pas"; return 1; }
poser() { # poser <fichier .env> <clé> <valeur>
  (umask 077; { grep -v "^$2=" "$1" || true; [ -z "$3" ] || echo "$2=$3"; } > "$1.tmp"; cat "$1.tmp" > "$1"; rm "$1.tmp"); }
aiguiller() { # aiguiller <port sans choix> <port nouvelle> <port ancienne>
  sudo -n tee "$MAP" >/dev/null <<M
# Écrit par deux-versions.sh : quel serveur répond, d'après la version choisie par la personne.
map \$cookie_sky_ui \$${V}_ici { default 127.0.0.1:$1; v2 127.0.0.1:$2; v1 127.0.0.1:$3; }
map \$cookie_sky_ui \$${V}_autre { default 127.0.0.1:$([ "$1" = "$P_NEW" ] && echo "$P_OLD" || echo "$P_NEW"); v2 127.0.0.1:$P_OLD; v1 127.0.0.1:$P_NEW; }
M
  recharger; }
recharger() { sudo -n nginx -t 2>/dev/null || { sudo -n nginx -t || true; echo "Nginx refuse la config : rien n'est rechargé"; return 1; }; sudo -n systemctl reload nginx; }
brancher() { # les sites passent par l'aiguillage (une seule fois ; copie de secours d'avant)
  mkdir -p "$BK"
  sudo -n tee "$SNIP" >/dev/null <<S
location ^~ /_next/static/ {
  proxy_pass http://\$${V}_ici;
  proxy_http_version 1.1;
  proxy_set_header Host \$host;
  proxy_set_header X-Forwarded-Proto \$scheme;
  proxy_intercept_errors on;
  error_page 404 502 = @${V}_autre;
}
location @${V}_autre {
  proxy_pass http://\$${V}_autre;
  proxy_http_version 1.1;
  proxy_set_header Host \$host;
  proxy_set_header X-Forwarded-Host \$host;
  proxy_set_header X-Real-IP \$remote_addr;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto \$scheme;
}
S
  local s f
  for s in "${SITES[@]}"; do
    f=$(readlink -f "/etc/nginx/sites-enabled/$s"); sudo -n grep -q "${V}_ici" "$f" && continue
    sudo -n cat "$f" > "$BK/$s.$(date +%F-%H%M%S)"
    sudo -n python3 - "$f" "$P_NEW" "$V" "$ENVN" <<'PY'
import re,sys
f,port,v,env=sys.argv[1:]; s=open(f).read(); a=f"proxy_pass http://127.0.0.1:{port};"
assert s.count(a)==1,(f,s.count(a))
s=re.sub(r"(\n[ \t]*)location / \{(\s*)"+re.escape(a),lambda m:f"{m[1]}include snippets/skydev-versions-{env}.conf;{m[1]}location / {{{m[2]}proxy_pass http://${v}_ici;{m[2]}error_page 502 = @{v}_autre;",s)
assert f"${v}_ici" in s
open(f,"w").write(s)
PY
  done
  if ! sudo -n nginx -t 2>/dev/null; then sudo -n nginx -t || true; for s in "${SITES[@]}"; do sudo -n tee "$(readlink -f "/etc/nginx/sites-enabled/$s")" < "$(ls -t "$BK/$s".* | head -1)" >/dev/null; done; echo "config remise comme avant"; exit 1; fi; }
demarrer_ancienne() { pm2 delete "$PM-ancienne" >/dev/null 2>&1 || true; (cd "$OLD"; pm2 start npm --name "$PM-ancienne" --cwd "$OLD" --max-memory-restart 700M -- start -- -p "$P_OLD" -H 127.0.0.1 >/dev/null); attendre "$P_OLD"; }
controle() {
  local v; for v in v1 v2; do echo "$HOST avec $v : $(code "${AUTH[@]}" -H "Cookie: sky_ui=$v" "https://$HOST/connexion")"; done
  echo "$HOST sans choix : $(code "${AUTH[@]}" "https://$HOST/connexion")"; }

case "$CMD" in
preparer)
  if [ -d "$OLD/.git" ]; then git -C "$OLD" fetch -q origin "$OLD_BRANCH"; git -C "$OLD" checkout -q "$OLD_BRANCH"; git -C "$OLD" merge -q --ff-only "origin/$OLD_BRANCH"
  else [ -d "$OLD" ] || { sudo -n mkdir -p "$OLD"; sudo -n chown "$USER" "$OLD"; }; git clone -q --branch "$OLD_BRANCH" "$REPO" "$OLD"; fi
  # Mêmes réglages, même base, mêmes fichiers ; seuls le port et la version changent.
  (umask 077; cat "$NEW/.env.production" > "$OLD/.env.production"); chmod 600 "$OLD/.env.production"
  poser "$OLD/.env.production" PORT "$P_OLD"; poser "$OLD/.env.production" SKYDEV_UI v1; poser "$OLD/.env.production" SKYDEV_V2_LAUNCH ""
  grep -q '^STORAGE_DIR=/' "$OLD/.env.production" || { echo "STORAGE_DIR doit être un chemin complet"; exit 1; }
  cd "$OLD"; npm ci --include=dev --no-audit --no-fund >/dev/null; (set -a; . ./.env.production; set +a; nice -n 15 npm run build >/dev/null)
  echo FINI ;;
lancer)
  [ -f "$OLD/.next/BUILD_ID" ] || { echo "Lancez d'abord : preparer"; exit 1; }
  say "Sauvegarde de la base"; mkdir -p ~/backups/skydev; B=~/backups/skydev/avant-v2-$ENVN-$(date +%F-%H%M).dump
  (umask 077; set -a; . "$NEW/.env.production"; set +a; pg_dump -Fc "$DATABASE_URL" > "$B"); pg_restore -l "$B" >/dev/null; ls -lh "$B" | awk '{print $5}'
  say "L'ancienne version prend le relais pendant la mise à jour"
  poser "$OLD/.env.production" SKYDEV_V2_LAUNCH ""; demarrer_ancienne
  # Premier passage : l'aiguillage d'abord (les fichiers de site s'en servent), tout le monde sur l'ancienne.
  sudo -n tee "$MAP" >/dev/null <<M
map \$cookie_sky_ui \$${V}_ici { default 127.0.0.1:$P_OLD; }
map \$cookie_sky_ui \$${V}_autre { default 127.0.0.1:$P_NEW; }
M
  brancher; recharger; controle
  say "Nouvelle version"
  L=$(date -u +%Y-%m-%dT%H:%M:%SZ); poser "$NEW/.env.production" SKYDEV_V2_LAUNCH "$L"
  if [ "$ENVN" = prod ]; then bash ~/skydev.sh update; else (cd "$NEW"; bash deploy/essai.sh update); fi
  attendre "$P_NEW"
  say "Ouverture"
  poser "$OLD/.env.production" SKYDEV_V2_LAUNCH "$L"; demarrer_ancienne; pm2 save >/dev/null
  aiguiller "$P_NEW" "$P_NEW" "$P_OLD"; controle; echo FINI ;;
retour)
  poser "$OLD/.env.production" SKYDEV_V2_LAUNCH ""; demarrer_ancienne; aiguiller "$P_OLD" "$P_OLD" "$P_OLD"; controle; echo FINI ;;
etat) pm2 jlist | python3 -c "import json,sys;[print(p['name'],p['pm2_env']['status'],p['monit']['memory']//2**20,'Mo') for p in json.load(sys.stdin) if p['name'] in ('$PM','$PM-ancienne')]"; controle ;;
*) sed -n 2,7p "$0"; exit 1 ;;
esac
