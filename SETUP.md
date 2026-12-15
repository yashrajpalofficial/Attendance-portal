# CloudWorks Support Portal — Setup

Everything you need to go from an empty Vercel/GitHub to a live portal with a customer logged in, an agent installed, and a remote session running. **~30 minutes end to end** if you follow this top to bottom.

---

## 0. What you need before you start

- The GitHub repository (**yashrajpalofficial/Attendance-portal**) — you already have it.
- A **Vercel** account (free tier is fine to start).
- Node 22 locally **only if** you want to run the portal on your own computer. If you're deploying to Vercel directly, you don't need Node on your machine.

That's it. You don't need a domain, you don't need an SMTP/email provider, you don't need Docker.

---

## 1. Merge this branch into `main`

1. On GitHub, open a PR from `claude/multi-user-customer-support-6hq0e0` → `main`.
2. Merge it. (CI will try to type-check — it's fine if it fails the first time since there's no `package-lock.json` yet; keep going.)

---

## 2. Create the Postgres database

1. Open **Vercel → Storage → Create database → Marketplace → Neon (Postgres)**. Free tier.
2. Pick a region near you. Call it `cloudworks-prod`.
3. Click **Connect to project** and pick the project you'll create in step 3 — or come back here after step 3.
4. Vercel automatically writes `DATABASE_URL`, `POSTGRES_URL`, etc. into your project's env vars. We only need `DATABASE_URL`.

---

## 3. Deploy the portal to Vercel

1. Vercel → **New Project** → import `yashrajpalofficial/Attendance-portal`.
2. **Root directory**: `portal` (very important — the portal lives in that subfolder).
3. **Framework preset**: Next.js (auto-detected).
4. Click **Deploy**. The first build will **fail** — that's expected; we haven't set env vars yet. Continue to step 4.

---

## 4. Set required environment variables

In Vercel → Project → **Settings → Environment Variables**, add these for **Production, Preview, and Development**:

| Name | Value | Notes |
|---|---|---|
| `JWT_SECRET` | 48+ random characters | Run `openssl rand -base64 48` locally, or just mash the keyboard |
| `NEXT_PUBLIC_PORTAL_URL` | `https://<your-vercel-url>.vercel.app` | Your actual deployed URL |
| `DATABASE_URL` | (auto from Neon) | Already set if step 2 worked |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | (see below) | For Web Push |
| `VAPID_PRIVATE_KEY` | (see below) | Pairs with the public key |
| `VAPID_SUBJECT` | `mailto:Earl@cloudworksetup.com` | Your contact email |

**Generating VAPID keys** (one-time). In your browser's DevTools console on any page:
```js
await (async () => {
  const k = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const pub = await crypto.subtle.exportKey('raw', k.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', k.privateKey);
  const b64url = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  console.log('PUBLIC: ', b64url(pub));
  console.log('PRIVATE:', priv.d);
})();
```
Or run `npx web-push generate-vapid-keys` if you have Node locally.

**Optional for now** (you can skip these and add later):

| Name | When to add |
|---|---|
| `GITHUB_MAIL_REPO` | After step 8 (staff email alerts) |
| `GITHUB_MAIL_TOKEN` | After step 8 |
| `TURN_SERVER_URL` / `_USERNAME` / `_CREDENTIAL` | If customers are behind strict corporate NAT and the remote session won't connect |
| `AGENT_RELEASES_OWNER` / `_REPO` / `_LATEST_TAG` | After step 9 (agent downloads) |

---

## 5. Run the first migration + seed the first admin

You need to run `prisma migrate deploy` and `prisma db seed` against your Neon database once. Easiest way: a one-shot locally.

```bash
# On your laptop (requires Node 22)
git clone https://github.com/yashrajpalofficial/Attendance-portal.git
cd Attendance-portal/portal
npm install

# Copy your DATABASE_URL from Vercel into a local .env file
echo 'DATABASE_URL="postgresql://..."' > .env
echo 'JWT_SECRET="anything-at-least-32-chars-long-for-this-command"' >> .env
echo 'SEED_ADMIN_EMAIL="Earl@cloudworksetup.com"' >> .env
echo 'SEED_ADMIN_PASSWORD="pick-a-strong-one-and-remember-it"' >> .env
echo 'SEED_ADMIN_NAME="Earl"' >> .env

# Create tables
npx prisma migrate deploy
# (first time only — if migrate deploy says "no migrations", run:)
#   npx prisma migrate dev --name init
#   git add prisma/migrations && git commit -m "init migration" && git push

# Seed your admin user
npm run db:seed
```

**Don't have Node locally?** You can do this entirely on Vercel too:
- Use Vercel's **Build Logs → Run Command** on any failed deploy to run `npx prisma migrate deploy` once.
- Or push a one-liner `postinstall` into `portal/package.json` temporarily that calls `prisma migrate deploy`.

Easiest though: 10 minutes with Node on your laptop, one time only.

---

## 6. Redeploy and log in

1. Back in Vercel, **Redeploy** your project (now that env vars + DB are ready).
2. Open `https://<your-vercel-url>.vercel.app`.
3. Click **Admin sign in**.
4. Email = `Earl@cloudworksetup.com`, password = whatever you set in `SEED_ADMIN_PASSWORD`.
5. You're in the admin dashboard.

**Change the seed password immediately** — I haven't built a "change password" page yet; for now change `SEED_ADMIN_PASSWORD` in your local `.env` and re-run `npm run db:seed` (it updates the existing user). I'll add a proper change-password page next session if you want.

---

## 7. Add your first customer

1. In the admin sidebar: **Customers → Add customer**.
2. Fill in their name + company. Toggle "Permanent customer" if they'll have a permanent unattended agent install.
3. Click **Create & generate link**.
4. You get an **invite URL** and a **one-time key** on screen, each with a copy button.
5. Send them the URL by one channel (email, Slack, WhatsApp) and the **key by a different channel** (SMS or phone call). This way neither alone can log them in.

### What the customer does

1. They open the invite URL.
2. The page already has the one-time key filled in (it's in the URL). If they only got the key separately, they paste it.
3. They choose their name, email, and a password.
4. They're logged in. Their customer portal has Tickets, Chat, Files, Notifications, and Download agent.

---

## 8. (Optional) Turn on staff email alerts

If you want **yourself** to get an email every time a customer opens a ticket:

1. On GitHub, create a **new private repo** — call it `cloudworks-mail` under your own account.
2. In that repo's Settings → Collaborators, add every staff member who should receive emails (they must each have a GitHub account).
3. Go to GitHub → Settings → Developer Settings → **Fine-grained personal access tokens** → **Generate new token**.
   - Repository access: **Only select repositories** → `cloudworks-mail`
   - Permissions: **Issues: Read and write**
   - Expiration: 1 year
4. Copy the token (starts with `github_pat_…`).
5. In Vercel → Settings → Environment Variables:
   - `GITHUB_MAIL_REPO` = `yashrajpalofficial/cloudworks-mail`
   - `GITHUB_MAIL_TOKEN` = the token
6. Redeploy.
7. In the portal: **Settings → Mail notifications**. Enter your GitHub username (e.g. `yashrajpalofficial`) and click **Save**. Then click **Send test mail** — you should get a GitHub notification email within a minute.

Customers don't receive these — they get in-app + browser push + desktop agent notifications instead.

---

## 9. (Optional, big step) Build the desktop agent

Without this, the portal works for tickets/chat/files but can't do remote desktop. The agent is a signed Windows/macOS/Linux installer that CI builds for you.

### 9a. First build

1. On your laptop, in the repo:
   ```bash
   git tag agent-v0.1.0
   git push origin agent-v0.1.0
   ```
2. GitHub Actions runs the **Build Agent Installers** workflow. Wait ~10 minutes.
3. A **Release** appears at `github.com/yashrajpalofficial/Attendance-portal/releases/tag/agent-v0.1.0` with three installers attached.

### 9b. Point the portal at the release

In Vercel env vars, add:

- `AGENT_RELEASES_OWNER` = `yashrajpalofficial`
- `AGENT_RELEASES_REPO` = `Attendance-portal`
- `AGENT_RELEASES_LATEST_TAG` = `agent-v0.1.0`

Redeploy.

### 9c. Customer installs the agent

The customer goes to **Portal → Download agent → Windows**. The portal gives them a tiny `.bat` file that:
- downloads the installer,
- runs it silently with the customer's enrollment token baked in,
- enrolls the agent with the portal automatically,
- starts it in their system tray.

They never type a token. Takes about 30 seconds end to end.

### 9d. About the Windows SmartScreen warning

Because the installer isn't code-signed yet, Windows will show a blue SmartScreen warning the first time the customer runs it. They have to click **More info → Run anyway**. To remove the warning permanently, buy a code-signing certificate (~$200-400/year from Sectigo, DigiCert, SSL.com) and add the secrets to GitHub Actions — then the CI workflow signs installers automatically. Until then, tell customers "you may see a Windows warning — click More info → Run anyway."

---

## 10. Start a remote session

1. Admin dashboard → **Remote sessions**.
2. You'll see the customer's installed agent listed with status **ONLINE**.
3. Click **Connect →**. Pick **View** or **View & control**.
4. The customer sees a consent prompt (unless unattended mode). They click **Allow**.
5. Their screen appears in your browser. Click/type if you picked **control**.
6. Click **End session** when done.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Deploy fails with "Prisma Client is not generated" | Add `prisma generate && next build` as the build command. Mine already does. |
| Login fails with "Invalid email or password" | Check SEED_ADMIN_* env and re-run `npm run db:seed`. |
| `Session.findUnique` / tables missing | Migrations weren't applied. Run `npx prisma migrate deploy`. |
| Customer "Allow notifications" button does nothing | Browser push needs HTTPS. Works on vercel.app URLs; won't work on `http://localhost`. |
| Agent stuck on "Connecting…" | Check that `NEXT_PUBLIC_PORTAL_URL` matches your real deployed URL exactly (no trailing slash). |
| Remote session shows black video | TURN server probably needed — add TURN env vars. |
| "Not configured" on Mail Notifications | `GITHUB_MAIL_REPO` + `_TOKEN` env vars missing. See step 8. |

---

## Daily use after setup

- **Add a customer:** Customers → Add customer → send URL + key → done.
- **Answer a ticket:** Tickets → click the ticket → reply.
- **Start a remote session:** Remote sessions → click agent → Connect.
- **Send a notification:** Notifications → design it in the live preview → Send.
- **Check files:** Files → pick a customer → browse their folders.

That's the whole product.
