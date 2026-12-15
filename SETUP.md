# CloudWorks Support Portal — Setup Guide

Yeh portal ab **portable** hai. ZIP upload karo, extract karo, chalu.
Database SQLite hai (ek file `data/database.db`), storage local disk pe.
Shift karna ho toh `data/` folder zip karke naye server pe copy — bas.

---

## 1. VPS kaunsa lo

Yeh three options India ke liye best hain. Sabhi pe Ubuntu 22.04/24.04
chalega aur Node.js chalti hai.

| Provider | Plan | Price (approx) | Notes |
|---|---|---|---|
| **Hostinger KVM 1** | 1 vCPU, 4 GB RAM, 50 GB NVMe | ₹449/month | India location, 1-click Ubuntu, best value start |
| **Hostinger KVM 2** | 2 vCPU, 8 GB RAM, 100 GB | ₹699/month | When 1-2 agents per customer × 10+ customers |
| **DigitalOcean** | Regular 2 GB | $12/month (~₹1,000) | Bangalore data center, excellent docs |
| **Linode** | Nanode 1 GB | $5/month | Minimal, fine for 5-10 customers |
| **AWS Lightsail** | 2 GB | $7/month | Mumbai available |

**Recommended for start:** Hostinger KVM 1, Ubuntu 24.04, Mumbai location.
₹449/month. Scale up without reinstall when you need.

**Domain name alag se:** `.com` / `.in` ~₹700-1000/year from Namecheap,
Hostinger, GoDaddy, or BigRock. Not required to start — you can use the
VPS IP directly for initial testing. Required for HTTPS (SSL certificate
needs a domain).

---

## 2. Pehli baar VPS setup — ek baar ka kaam (~15 min)

SSH se connect karo (Hostinger gives root password; use PuTTY on Windows
or `ssh root@YOUR-IP` on macOS/Linux):

```bash
# ---- system update ----
apt update && apt upgrade -y
apt install -y curl git unzip nginx ufw

# ---- Node.js 22 LTS ----
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
node --version   # should show v22.x

# ---- pm2 (keeps app running + auto-restart) ----
npm install -g pm2

# ---- firewall ----
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

# ---- make a place for the app + data ----
mkdir -p /var/www/cloudworks
mkdir -p /var/lib/cloudworks
```

**Done.** Yeh ek-baar ka kaam hai.

---

## 3. Build the ZIP

If you have Node installed anywhere (your laptop, GitHub Codespaces,
or a cloud IDE on your phone like replit.com):

```bash
git clone https://github.com/yashrajpalofficial/Attendance-portal.git
cd Attendance-portal/portal
npm install
npm run package
```

This produces `portal/dist/cloudworks-portal-0.1.0.zip` — ~15 MB.

**Alternative — skip local build entirely:** GitHub Actions can build the
ZIP for you. Push a tag starting with `portal-v` (e.g. `portal-v0.1.0`)
and the ZIP appears as a Release asset you can download from the GitHub
web UI on your phone.

---

## 4. Upload + run on the VPS (~5 min first time)

```bash
# ---- From your machine ----
scp cloudworks-portal-0.1.0.zip root@YOUR-IP:/var/www/cloudworks/

# ---- On the VPS ----
cd /var/www/cloudworks
unzip cloudworks-portal-0.1.0.zip -d app
cd app

# install dependencies (no dev deps, no scripts)
npm install --omit=dev --ignore-scripts
npx prisma generate

# ---- write the env file ----
cat > .env <<EOF
JWT_SECRET=$(openssl rand -hex 32)
CW_DATA_DIR=/var/lib/cloudworks
PORT=3000
HOSTNAME=127.0.0.1
EOF
chmod 600 .env

# ---- start with pm2 ----
pm2 start server.js --name cloudworks
pm2 save
pm2 startup systemd -u root --hp /root
# pm2 prints a line — run it exactly as shown, so pm2 comes back after reboot
```

**Check it's alive:**
```bash
curl http://127.0.0.1:3000
```
Expect HTML output. If you see `ECONNREFUSED`, look at logs:
`pm2 logs cloudworks`.

---

## 5. Put it behind nginx + HTTPS (~5 min)

Replace `support.yourdomain.com` below with your actual domain. Point an
A record at the VPS IP in your domain registrar first (DNS takes 5–30 min
to propagate).

```bash
cat > /etc/nginx/sites-available/cloudworks <<'EOF'
server {
    listen 80;
    server_name support.yourdomain.com;
    client_max_body_size 5G;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket upgrade for /api/ws and /api/agent/ws
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
EOF

ln -s /etc/nginx/sites-available/cloudworks /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```

**SSL / HTTPS — Let's Encrypt (free):**
```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d support.yourdomain.com --agree-tos \
  -m you@example.com --non-interactive --redirect
```
Done. HTTPS on, auto-renew installed.

---

## 6. First visit — admin account

Open `https://support.yourdomain.com` in a browser. Since no user exists
yet, you'll be redirected to `/setup`.

Fill in:
- Your name
- Admin email (just for sign-in; **no mail is sent from it**)
- Password (10+ characters; store in a password manager)
- Portal URL (pre-filled, leave it)
- Company name (optional)

Submit. You're logged in as admin. The `/setup` page now refuses to run
again — nobody else can land on it.

---

## 7. From now on — Admin → Settings

Everything else is configured from inside the portal. No SSH needed:

- **Mail notifications** (GitHub Issues as mail transport) — Admin →
  Settings → Mail. Paste a mailer repo + fine-grained PAT. Tickets
  automatically email the assigned staff member.
- **Web Push** (customer browser notifications) — Admin → Settings →
  Notifications → **Generate VAPID keys** button.
- **Agent releases** (download EXE for customers) — Admin → Settings →
  Agent → **GitHub repo / release tag**. Customers click Download and
  the portal fetches the installer from your GitHub release.
- **TURN** (remote desktop through tight NATs) — Admin → Settings →
  Remote. Only needed if you have corporate customers behind strict
  firewalls.

---

## 8. Backup — the ONE thing to copy

**Everything the portal stores lives in `/var/lib/cloudworks`.** That's:
- `database.db` — all users, tickets, chats, notifications, agents, shares
- `uploads/<customerId>/<yyyy>/<mm>/…` — every uploaded file
- `database.db-wal`, `database.db-shm` — SQLite write-ahead log (copy with
  the main file, not separately)

**Daily backup — one line in cron:**
```bash
mkdir -p /root/backups
crontab -e
# add this one line:
0 3 * * * tar -czf /root/backups/cw-$(date +\%F).tar.gz /var/lib/cloudworks
```
Then `scp` that `.tar.gz` off the VPS to your laptop or cloud storage.

---

## 9. Shifting to another hosting (the point of this build)

Suppose next year you want to move from Hostinger to DigitalOcean. Zero
code changes needed:

```bash
# On OLD server
pm2 stop cloudworks
tar -czf cloudworks-move.tar.gz /var/lib/cloudworks
scp cloudworks-move.tar.gz you@NEW-VPS:/root/

# On NEW server — do steps 2-5 of this guide fresh, then:
cd /
tar -xzf /root/cloudworks-move.tar.gz
# this puts /var/lib/cloudworks back exactly as it was

pm2 restart cloudworks
```

Point the DNS A record at the new IP. Done. The portal has no idea it
moved — same URL, same logins, every customer's file still there.

---

## 10. Updating the portal (new version)

When you build a new ZIP (step 3):

```bash
# On the VPS
cd /var/www/cloudworks
mv app app-old
unzip cloudworks-portal-0.X.X.zip -d app
cp app-old/.env app/.env
cd app
npm install --omit=dev --ignore-scripts
npx prisma generate
npx prisma db push
pm2 restart cloudworks
# if all looks good: rm -rf app-old
```

The `data/` folder is untouched because `CW_DATA_DIR=/var/lib/cloudworks`
points outside the app directory.

---

## 11. Troubleshooting

| Problem | Check |
|---|---|
| `502 Bad Gateway` from nginx | `pm2 status` — is cloudworks running? `pm2 logs cloudworks --lines 50` |
| `/setup` won't open after install | A user already exists. Either sign in at `/login`, or wipe the DB: `pm2 stop cloudworks && rm /var/lib/cloudworks/database.db* && pm2 start cloudworks` |
| Agent won't connect | Check the portal URL in `/admin/settings` has no trailing slash. nginx must forward WebSocket upgrades (see the config above). |
| Uploads fail | `client_max_body_size` in nginx must match or exceed the portal's cap (5 GB default). |
| High memory | `pm2 restart cloudworks --max-memory-restart 1024M` |
| `disk full` on uploads | `df -h /var/lib/cloudworks` — resize volume or move old uploads off |

---

## That's it

- Local database — no Postgres/MySQL setup
- Local storage — no S3/Blob service
- No domain needed for email (GitHub Issues as mail)
- Admin GUI for every post-install setting
- One folder (`/var/lib/cloudworks`) to backup and to migrate
