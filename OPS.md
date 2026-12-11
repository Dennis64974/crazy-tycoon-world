# Cloud Deploy, Backups & Player Admin

## Cloud Deploy (`npm run deploy`)

- `npm run deploy` — cloud server (Oracle Ubuntu VM): uses `deploy/deploy.json` (gitignored; example next to it), runs
  `npm run check`, tars `server.js`/`package*`/`public`/`shared`/`scripts`, uploads, and swaps files live if only client
  files changed (otherwise: stop → swap → `npm ci` if lockfile changed → start).
  - Subcommands:
    - `setup` — runs `deploy/setup-server.sh` (Node 20, systemd `crazy-tycoon`, Caddy reverse proxy `:80` or domain with
      auto-HTTPS, iptables `80/443`, 6-hourly backups).
    - `upload-save` — asks `YES`; backs up the cloud save first. **Never run `upload-save` without the user asking.**
    - `download-save` — downloads the cloud save into `data/backups/` only.
    - `daily-backup` — saves into `data/backups/daily/` (one per day, keeps 5 days; the Windows scheduled task
      "Crazy Tycoon daily backup" runs it at 12:00, configured via `schedule-backup`).
    - `status` / `logs` / `restart` / `ssh` — manage the cloud service.
  - The cloud save lives at `/opt/crazy-tycoon/data/world3.json`.
- `npm run deploy -- feedback` — download players' feedback (Menu → 💌 Send feedback) from the cloud into `feedback.txt`
  here. The server appends it to `data/feedback.txt` next to the save (one line each: time, category, player, where, text).

## Player & Save Admin Scripts

*Always stop the server first; every script writes a backup to `data/backups/`. On the cloud VM:
`sudo systemctl stop crazy-tycoon` → run on `/opt/crazy-tycoon/data/world3.json` → start.*

- `node scripts/reset-players.js <save> <name>...` — reset players to a fresh start (keeps login/plot).
- `node scripts/reset-password.js <save> <name> <newPassword>` — set a new password for a player who lost it AND has no
  recovery code (only when that player asks). Logs them out everywhere and removes their old recovery code. Passwords and
  recovery codes are stored only as scrypt hashes: nobody can read a player's password, only replace it.
- `node scripts/grant-floors.js <save> <name> <floors>` — give a player a finished tower (every line built to its floor's
  requirement).
