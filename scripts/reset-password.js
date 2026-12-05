// Set a new password for a player who forgot theirs and has no recovery code (server owner only).
//   node scripts/reset-password.js <save.json> <name> <newPassword>
// STOP THE GAME SERVER FIRST (it would overwrite the file on its next autosave). A backup is written next to the save.
// Logs the player out everywhere and removes their old recovery code (they can make a new one in Your Base → Account security).
// Only do this when the player asked for it: tell them the new password privately and ask them to change it.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [file, name, pass] = process.argv.slice(2);
if (!file || !name || !pass) { console.error('usage: node scripts/reset-password.js <save.json> <name> <newPassword>'); process.exit(1); }
if (pass.length < 6 || pass.length > 64) { console.error('The password must be 6–64 characters.'); process.exit(1); }
const db = JSON.parse(fs.readFileSync(file, 'utf8'));
const acct = db.accounts[name.toLowerCase()], p = acct && db.players[acct.id];
if (!acct || !p) { console.error(`No account called "${name}".`); process.exit(1); }
const backup = path.join(path.dirname(file), 'backups', `world3-before-password-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);
fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.copyFileSync(file, backup); console.log('backup:', backup);
acct.salt = crypto.randomBytes(16).toString('hex'); acct.hash = crypto.scryptSync(pass, acct.salt, 64).toString('hex');
delete acct.rsalt; delete acct.rhash; delete acct.rAt;
p.tokens = [];
fs.writeFileSync(file, JSON.stringify(db)); console.log(`${p.name}: new password set, logged out everywhere, old recovery code removed. Saved ${file}`);
