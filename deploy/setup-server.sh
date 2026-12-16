#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu cloud server (Oracle Cloud Always Free works) for Crazy Tycoon World.
# You don't run this by hand: `npm run deploy -- setup` uploads it and runs it for you.
#   sudo bash setup-server.sh [domain]
#   sudo bash setup-server.sh --staging [staging-domain]
#   sudo STAGING_DOMAIN=staging.example.com bash setup-server.sh [domain]
# With a domain (e.g. mytycoon.duckdns.org, pointed at this server's IP) the game gets https://domain.
# Without one it is served on http://<server ip>.
# Safe to run again (e.g. to add a domain or staging service later).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
echo "Arch: $(uname -m)"

STAGING_ONLY=0
STAGING_DOMAIN="${STAGING_DOMAIN:-}"
DOMAIN=""
while [ $# -gt 0 ]; do
  case "$1" in
    --staging)
      STAGING_ONLY=1
      shift
      if [ $# -gt 0 ] && [[ "$1" != --* ]]; then
        STAGING_DOMAIN="$1"
        shift
      fi
      ;;
    --staging-domain=*)
      STAGING_DOMAIN="${1#*=}"
      shift
      ;;
    --staging-domain)
      STAGING_DOMAIN="${2:-}"
      shift
      [ $# -gt 0 ] && shift
      ;;
    *)
      if [ -z "$DOMAIN" ]; then DOMAIN="$1"; fi
      shift
      ;;
  esac
done

APP=/opt/crazy-tycoon
STAGING_APP=/opt/crazy-tycoon-staging
RUNUSER="${SUDO_USER:-ubuntu}"

echo "==> Swap (small servers like the 1 GB E2.1.Micro need it so installs and busy moments don't run out of memory)"
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$MEM_MB" -lt 3000 ] && ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10; echo 'vm.swappiness=10' > /etc/sysctl.d/99-crazy-tycoon.conf
fi
free -h | head -2

echo "==> Packages"
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent netfilter-persistent

echo "==> Node.js 20"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
node --version

echo "==> Caddy (web server in front of the game; gets HTTPS certificates automatically)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi
if [ "$STAGING_ONLY" -eq 0 ]; then
  if [ -n "$DOMAIN" ]; then SITE="$DOMAIN"; else SITE=":80"; fi
  EXISTING_STAGING=""
  if [ -z "$STAGING_DOMAIN" ] && [ -f /etc/caddy/Caddyfile ]; then
    EXISTING_STAGING=$(awk '/^# BEGIN crazy-tycoon-staging$/,/^# END crazy-tycoon-staging$/' /etc/caddy/Caddyfile || true)
  fi
  cat > /etc/caddy/Caddyfile <<EOF
# Crazy Tycoon World: everything (pages + WebSocket) goes to the game server on port 3001
$SITE {
	encode gzip
	@static_media path /models/* /music/* /sfx/* /tex/* /ui/*
	header @static_media Cache-Control "public, max-age=2592000"
	reverse_proxy localhost:3001
}
EOF
  if [ -n "$EXISTING_STAGING" ]; then
    printf '\n%s\n' "$EXISTING_STAGING" >> /etc/caddy/Caddyfile
  fi
  systemctl enable caddy
  systemctl reload caddy || systemctl restart caddy
fi

echo "==> Firewall (Oracle's Ubuntu image blocks everything except SSH; open web ports 80 and 443)"
for p in 80 443; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport "$p" -j ACCEPT
done
netfilter-persistent save

if [ "$STAGING_ONLY" -eq 0 ]; then
  echo "==> Game folder $APP (owned by $RUNUSER)"
  mkdir -p "$APP/data/backups"
  chown -R "$RUNUSER":"$RUNUSER" "$APP"

  echo "==> Service: keeps the game running, restarts it if it crashes, starts it after a reboot"
  cat > /etc/systemd/system/crazy-tycoon.service <<EOF
[Unit]
Description=Crazy Tycoon World game server
After=network-online.target
Wants=network-online.target

[Service]
User=$RUNUSER
WorkingDirectory=$APP
Environment=PORT=3001
Environment=NODE_ENV=production
Environment=NODE_OPTIONS=--max-old-space-size=4096
LimitNOFILE=65535
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=2
# SIGTERM = the game's graceful shutdown (tells players, saves the world)
KillSignal=SIGTERM
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable crazy-tycoon
  if [ -f "$APP/server.js" ]; then systemctl restart crazy-tycoon; fi

  echo "==> Backups of the world every 6 hours (keeps the newest 60 in $APP/data/backups)"
  cat > /usr/local/bin/crazy-tycoon-backup <<EOF
#!/usr/bin/env bash
set -e
SAVE=$APP/data/world3.json; DIR=$APP/data/backups
[ -f "\$SAVE" ] || exit 0
cp "\$SAVE" "\$DIR/world3-\$(date +%Y-%m-%d-%H%M).json"
ls -1t "\$DIR"/world3-*.json | tail -n +61 | xargs -r rm --
EOF
  chmod +x /usr/local/bin/crazy-tycoon-backup
  echo "17 */6 * * * $RUNUSER /usr/local/bin/crazy-tycoon-backup" > /etc/cron.d/crazy-tycoon-backup
fi

if [ "$STAGING_ONLY" -eq 1 ] || [ -n "$STAGING_DOMAIN" ]; then
  echo "==> Staging folder $STAGING_APP (isolated data/, owned by $RUNUSER)"
  mkdir -p "$STAGING_APP/data/backups"
  chown -R "$RUNUSER":"$RUNUSER" "$STAGING_APP"

  echo "==> Staging service: crazy-tycoon-staging.service on PORT=3002"
  cat > /etc/systemd/system/crazy-tycoon-staging.service <<EOF
[Unit]
Description=Crazy Tycoon World staging server
After=network-online.target
Wants=network-online.target

[Service]
User=$RUNUSER
WorkingDirectory=$STAGING_APP
Environment=PORT=3002
Environment=NODE_ENV=production
Environment=NODE_OPTIONS=--max-old-space-size=4096
LimitNOFILE=65535
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=2
KillSignal=SIGTERM
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable crazy-tycoon-staging
  if [ -f "$STAGING_APP/server.js" ]; then systemctl restart crazy-tycoon-staging; fi

  if [ -n "$STAGING_DOMAIN" ]; then
    echo "==> Caddy staging reverse proxy ($STAGING_DOMAIN -> localhost:3002)"
    touch /etc/caddy/Caddyfile
    awk '/^# BEGIN crazy-tycoon-staging$/{skip=1;next} /^# END crazy-tycoon-staging$/{skip=0;next} !skip{print}' /etc/caddy/Caddyfile > /etc/caddy/Caddyfile.tmp
    mv /etc/caddy/Caddyfile.tmp /etc/caddy/Caddyfile
    cat >> /etc/caddy/Caddyfile <<EOF

# BEGIN crazy-tycoon-staging
$STAGING_DOMAIN {
	encode gzip
	@static_media path /models/* /music/* /sfx/* /tex/* /ui/*
	header @static_media Cache-Control "public, max-age=2592000"
	reverse_proxy localhost:3002
}
# END crazy-tycoon-staging
EOF
    systemctl enable caddy
    systemctl reload caddy || systemctl restart caddy
  else
    echo "⚠️  No STAGING_DOMAIN supplied; crazy-tycoon-staging is listening on localhost:3002 without a Caddy block."
  fi
fi

echo
echo "SETUP DONE"
