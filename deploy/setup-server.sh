#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu cloud server (Oracle Cloud Always Free works) for Crazy Tycoon World.
# You don't run this by hand: `npm run deploy -- setup` uploads it and runs it for you.
#   sudo bash setup-server.sh [domain]
# With a domain (e.g. mytycoon.duckdns.org, pointed at this server's IP) the game gets https://domain.
# Without one it is served on http://<server ip>.
# Safe to run again (e.g. to add a domain later).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
DOMAIN="${1:-}"
APP=/opt/crazy-tycoon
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
if [ -n "$DOMAIN" ]; then SITE="$DOMAIN"; else SITE=":80"; fi
cat > /etc/caddy/Caddyfile <<EOF
# Crazy Tycoon World: everything (pages + WebSocket) goes to the game server on port 3001
$SITE {
	encode gzip
	@static_media path /models/* /music/* /sfx/* /tex/* /ui/*
	header @static_media Cache-Control "public, max-age=2592000"
	reverse_proxy localhost:3001
}
EOF
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

echo "==> Firewall (Oracle's Ubuntu image blocks everything except SSH; open web ports 80 and 443)"
for p in 80 443; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport "$p" -j ACCEPT
done
netfilter-persistent save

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

echo
echo "SETUP DONE"
