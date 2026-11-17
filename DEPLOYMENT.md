# Deployment

Production runs on one Hetzner VPS that also hosts other services (`cold-calling-api`, its
staging copy, Postgres, Caddy). Everything here is added alongside them; nothing of theirs was
changed apart from two blocks appended to `/etc/caddy/Caddyfile`.

| What           | Value                                                                              |
| -------------- | ---------------------------------------------------------------------------------- |
| Host           | `deploy@91.98.173.178` (Ubuntu 26.04, x86_64, key-based SSH, passwordless sudo)    |
| Web app        | `https://mail.seefun.dev` → Caddy → `127.0.0.1:3160`                               |
| Marketing site | `https://atto.seefun.dev` → Caddy → static files in `/var/www/atto-site/current`   |
| Mail server    | `mx.seefun.dev`: SMTP 25, submission over TLS 465, IMAP over TLS 993               |
| DNS            | Cloudflare (nameservers `hassan` / `mia.ns.cloudflare.com`), records added by hand |

**Why two hostnames.** `mail.seefun.dev` is the address you open in a browser. `mx.seefun.dev` is
the mail server's own name: the MX target, what mail apps connect to, and what the IP's reverse
DNS should say. Keeping them apart means the web app can move or sit behind a proxy later without
touching mail delivery.

**Why port 3160.** 3150 and 3151 are taken by the cold-calling services.

## Layout on the host

```
/opt/seefun-mail/                 web app (systemd unit: seefun-mail, user: seefun-mail)
  releases/<timestamp>/           each deploy; the newest 5 are kept
  current -> releases/<...>       what is running
  shared/.env                     production settings (mode 600)
/var/lib/seefun-mail/mail.db      SQLite: owner login and the list of addresses

/opt/seefun-mail-server/          Stalwart (Docker container: seefun-mail-server)
  docker-compose.yml              image pinned by digest (v1.1.0)
  etc/                            Stalwart config and the TLS files it reads
  data/                           ALL MAIL lives here
  admin.env                       Stalwart admin login for the cert job (root, mode 600)
  cert-sync.py                    copies Caddy's certificate to Stalwart
```

Stalwart's HTTP port (JMAP and management) is bound to `127.0.0.1:8580` only. The web app is the
only thing that talks to it.

## The marketing site

`apps/site` is a separate Next.js app, built to static files. It has no server process: Caddy
serves the files directly, so there is nothing to keep running or restart.

```bash
bun run deploy:site        # build, upload, switch /var/www/atto-site/current to the new release
```

- **Addresses** are fixed at build time in `apps/site/src/config.ts`: the site's own address and
  the mail app's. Change them there when a domain changes, then redeploy both apps.
- **The access form** posts from the visitor's browser to the mail app
  (`/api/rpc/access/request`). The mail app allows that one endpoint from the origins listed in
  `SITE_ORIGINS` in `packages/api/src/plans.ts`; nothing else is reachable cross-site.
- **The mail app's root** has no page: signed-in people are sent to their inbox, everyone else to
  sign-in. The app asks search engines not to index it; the site is the page meant to be found.
- **Roll back** by pointing `current` at an older folder in `/var/www/atto-site/releases`.
- **DNS**: an A record for `atto` pointing to `91.98.173.178`, DNS only, like the others.

## TLS

Caddy already runs ACME on this host and owns ports 80 and 443, so it issues both certificates.
The `mx.seefun.dev` block in the Caddyfile exists only so Caddy keeps that certificate renewed.
`seefun-mail-cert-sync.timer` runs `cert-sync.py` hourly: when the certificate has changed it
copies it into `etc/tls/`, registers it with Stalwart on first run, and tells Stalwart to reload.

Both DNS names must point at the host as **DNS only** (grey cloud). A proxied record makes every
certificate request fail, and mail cannot go through Cloudflare's proxy at all.

## DNS records

Add these in Cloudflare for `seefun.dev`. The app's Domains page shows the same list with a live
check next to each one.

| Type | Name                             | Value                                                  | Notes       |
| ---- | -------------------------------- | ------------------------------------------------------ | ----------- |
| A    | `mail`                           | `91.98.173.178`                                        | DNS only    |
| A    | `mx`                             | `91.98.173.178`                                        | DNS only    |
| MX   | `@`                              | `mx.seefun.dev`                                        | priority 10 |
| TXT  | `@`                              | `v=spf1 mx -all`                                       |             |
| TXT  | `mx`                             | `v=spf1 a -all`                                        |             |
| TXT  | `_dmarc`                         | `v=DMARC1; p=reject; rua=mailto:postmaster@seefun.dev` |             |
| TXT  | `v1-ed25519-20261116._domainkey` | see below                                              |             |
| TXT  | `v1-rsa-20261116._domainkey`     | see below                                              |             |

Value for `v1-ed25519-20261116._domainkey` (paste only this line into the value field):

```
v=DKIM1; k=ed25519; h=sha256; p=x/Et0MDlUlSq20RYjfzrqAfprfAcAcn005g+HNt21KM=
```

Value for `v1-rsa-20261116._domainkey` (paste only this line into the value field):

```
v=DKIM1; k=rsa; h=sha256; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2tqCO9OhNLs7aZ4Udqp35AHA4AveJZAPg7p1z7zLH9WM+FuasJ0u3xfxjSvKkrLf6PGnj41XVKvKktrW+B1COMlBsVAzSvkVPe8FrPa2xjloP+PvKR/NCyLH+HlrcI/2QXv7Wr6HRDBDh5CBAbtmlonTxxi1WC6bPQXNGi18Kwfjk2TXNbBVYfrfb1CSVzkV8uugdY124+wjccfeTmHmB597lGzsY5wUxX/Pw8v5/E3+Xj8bDZB5LPkt4l5bucVQS6C81Gx7Bq6okAjIvdONOPN86aclrQMhCo7i1UClLNp6n9VJLHlN/UMwtiaHyZq3s9y2NIFH/+3NJFMy2QCkjwIDAQAB
```

Stalwart rotates DKIM keys every 90 days and the record names carry the date, so new records will
be needed then. The Domains page shows the current ones.

Leave out the `mta-sts` and autoconfig records the Domains page lists as optional: they need
extra HTTPS endpoints on those names that are not set up.

Also set the **reverse DNS** of `91.98.173.178` to `mx.seefun.dev` in the Hetzner console
(Server → Networking). Many mail servers reject mail from an IP whose reverse DNS does not match.

## Commands

All run from a workstation, in the repository root.

| Command                            | Does                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `bun run deploy:server`            | Build locally, upload, switch to the new release, health-check, roll back on failure                 |
| `bun run deploy:env`               | Push `.env.production` to the host and restart, restoring the old file if the app does not come back |
| `bun scripts/mail-setup-remote.ts` | First-time Stalwart setup (already done; safe to re-run)                                             |

The build never happens on the server. `scripts/build-bundle.sh` produces a bundle that needs
only Node.js there. The database schema is migrated when the app starts. The build fails if any
value from a local env file ends up inside the bundle: the env loader bakes non-secret values in
at build time, so settings must reach the code through `createMailConfig(ENV)` or similar, never
as a direct `ENV.SOMETHING` reference to a non-secret value.

### Settings

`.env.production` in the repository root is the source of truth and is not committed. Do not edit
`/opt/seefun-mail/shared/.env` on the host; the next `deploy:env` overwrites it.

`NODE_ENV`, `PORT`, `HOSTNAME`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `DATABASE_URL`,
`STALWART_URL`, `STALWART_ADMIN_USER`, `STALWART_ADMIN_PASSWORD`

Optional, for profile pictures (a Cloudflare R2 bucket with public access enabled):
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`.
Without them the app runs normally and picture uploads are switched off. Pictures live in the
bucket, not on the server, so the nightly backup does not include them.

`BETTER_AUTH_SECRET` also encrypts the stored mailbox passwords. If it is lost or changed, the app
can no longer open existing addresses. Keep a copy of `.env.production` somewhere safe.

### Roll back

```bash
ssh deploy@91.98.173.178
ls -1t /opt/seefun-mail/releases                      # pick the release to return to
sudo ln -sfn /opt/seefun-mail/releases/<name> /opt/seefun-mail/current.tmp
sudo mv -Tf /opt/seefun-mail/current.tmp /opt/seefun-mail/current
sudo systemctl restart seefun-mail
```

Tested on 2026-11-16 by switching between the first two releases and back.

### Looking at what is happening

```bash
sudo journalctl -u seefun-mail -n 50 --no-pager          # web app
sudo docker logs --tail 100 seefun-mail-server           # mail server
sudo journalctl -u seefun-mail-cert-sync -n 20 --no-pager
sudo journalctl -u caddy -n 50 --no-pager | grep -i acme # certificate problems
```

### Upgrading Stalwart

Read the release notes, back up `/opt/seefun-mail-server/data`, change the image digest in
`deploy/mail-server/docker-compose.yml`, copy it to the host, then
`sudo docker compose up -d` in `/opt/seefun-mail-server`.

## Backups

A systemd timer (`seefun-mail-backup.timer`) runs `/opt/seefun-mail-backup/backup.sh` every night
at about 03:30 UTC. It stops the mail server for the few seconds the copy takes, so the snapshot
is consistent; servers sending to you retry, so nothing is lost.

Each snapshot holds everything needed to rebuild on a new server:

- all mail and the mail server's settings (`/opt/seefun-mail-server/data` and `etc`)
- the app database (`/var/lib/seefun-mail/mail.db`)
- the settings files (`shared/.env`, `admin.env`, `docker-compose.yml`, the Caddyfile)

Snapshots go to an encrypted [restic](https://restic.net) repository at
`/var/backups/seefun-mail` on the server: 7 daily, 4 weekly and 6 monthly are kept, and a sample
of the data is read back every Sunday to catch corruption.

**The repository password is in `.backup.env`** in the repository root (not committed) and in
`/opt/seefun-mail-backup/restic.env` on the server. Without it the backups cannot be read. Keep a
copy somewhere that is neither this laptop nor the server, such as a password manager.

**A backup on the same server does not survive losing the server.** Copy it off regularly:

```bash
bun run backup:pull        # copies the repository to ~/Backups/seefun-mail
```

### Restore

On the server, as root:

```bash
set -a; . /opt/seefun-mail-backup/restic.env; set +a
restic snapshots                                   # choose a snapshot
docker stop seefun-mail-server; systemctl stop seefun-mail
restic restore latest --target /tmp/restore
# then copy back from /tmp/restore:
#   opt/seefun-mail-server/{data,etc}             -> /opt/seefun-mail-server/   (owner 2000:2000)
#   var/lib/seefun-mail-backup/stage/mail.db      -> /var/lib/seefun-mail/mail.db (owner seefun-mail)
#   var/lib/seefun-mail-backup/stage/app.env      -> /opt/seefun-mail/shared/.env
docker start seefun-mail-server; systemctl start seefun-mail
```

Tested on 2026-11-16: a snapshot was restored to a scratch directory and compared byte for byte
with the live mail data and settings, and the restored app database passed an integrity check. A
full restore onto a fresh server has not been rehearsed.

## Outgoing mail relay

Outbound port 25 is open on this server as of 2026-11-17 (Hetzner blocks it by default and
lifted the block on request), so mail to other providers is delivered directly and the relay
should be off: check with `bun run mail:relay status`.

The relay stays available as a fallback, for example if the IP lands on a blocklist. It sends
external mail through SMTP2GO on port 587. Mail between local addresses never uses it.

1. In the relay provider's dashboard, add `seefun.dev` as a verified sender domain and publish
   the DNS records it gives you (in Cloudflare, DNS only).
2. Create an SMTP user there and put its login in `.relay.env` in the repository root:

   ```
   SMTP_RELAY_HOST=mail.smtp2go.com
   SMTP_RELAY_PORT=587
   SMTP_RELAY_USER=...
   SMTP_RELAY_PASSWORD=...
   ```

3. Switch:

   ```bash
   bun run mail:relay on        # external mail goes through the relay
   bun run mail:relay status
   bun run mail:relay off       # back to direct delivery (the normal state)
   ```

The switch was tested against the development mail server with placeholder credentials. Actual
delivery through SMTP2GO has not been tested.

## Open items

- **Mail to Gmail lands in spam.** A test on 2026-11-17 to a Google Workspace address was
  delivered directly with SPF, DKIM and DMARC all passing, but was filed as spam: the IP and
  domain have no sending history yet. The IP was also listed on Barracuda's blocklist
  (`b.barracudacentral.org`) that day. Outlook has not been tested.
- **Backups only leave the server when you run `bun run backup:pull`.** An automatic off-site
  copy (for example to Cloudflare R2 or a Hetzner Storage Box, both of which restic supports)
  is not set up.
- **Owner account.** The first person to open `https://mail.seefun.dev` creates the owner
  account. Do that as soon as the DNS records are live.
- **`postmaster@seefun.dev`** receives DMARC reports. Create it as an address or alias, or turn on
  a catch-all.
- Docker publishes the mail ports itself, so they stay open even if the matching `ufw` rules are
  removed. To close a port, remove it from `docker-compose.yml`.
