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
| Outgoing mail  | Amazon SES in `eu-north-1`, for mail to other providers                            |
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
- **"Start free"** links to the mail app's `/signup`. The site sends nothing to the mail app
  itself, and the mail app accepts no requests from other sites.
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

Amazon SES needs more records for `seefun.dev`. They are listed under
[Outgoing mail (Amazon SES)](#outgoing-mail-amazon-ses).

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

Optional, for Amazon SES (the keys of the IAM user `atto-app`): `AWS_SES_REGION`,
`AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`. Without them the app does not register
domains with SES and does not check senders. See
[Outgoing mail (Amazon SES)](#outgoing-mail-amazon-ses).

Optional, for one-click DNS setup: `DOMAIN_CONNECT_PRIVATE_KEY` and `DOMAIN_CONNECT_KEY_ID`. See
[One-click DNS setup (Domain Connect)](#one-click-dns-setup-domain-connect).

Wrap a value that contains a backslash in single quotes. systemd reads this file through
`EnvironmentFile=`, and it drops the backslash from an unquoted `\n`.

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

## Outgoing mail (Amazon SES)

Mail to other providers goes through Amazon SES in `eu-north-1`. The mail server still receives
all mail and delivers mail between domains on the service itself. It passes everything else to
SES over SMTP: `email-smtp.eu-north-1.amazonaws.com`, port 587, STARTTLS. To see the current
routing and whether SES accepts each domain, run `bun run mail:relay status`.

SES refuses a message (`554 Email address is not verified`) unless the sender's domain is a
verified SES identity. The app keeps every domain registered:

- When a domain becomes active, and each time the Domains page lists it, the app creates the
  domain's SES identity if it is missing (Easy DKIM, 2048-bit keys). It also sets the identity's
  MAIL FROM domain to `bounce.<domain>`.
- The Domains page lists SES's records after the mail server's: three DKIM `CNAME` records
  (required), and an `MX` and a `TXT` record on `bounce` (optional). The page shows
  **Sending: ready** once SES has verified the domain.
- The app refuses to send mail to other providers from a domain that SES has not verified, and
  tells the sender why. Mail between domains on the service is never refused.

The app registers domains and refuses unverified senders as soon as `AWS_SES_*` is set, whether
or not the relay is on.

Two IAM users in the AWS account are involved:

| User        | Can do                                                                                      | Credentials                      |
| ----------- | ------------------------------------------------------------------------------------------- | -------------------------------- |
| `atto-smtp` | Send mail                                                                                   | `.relay.env`                     |
| `atto-app`  | Create, read and delete identities, and set their MAIL FROM domain                          | `AWS_SES_*` in `.env.production` |

The SMTP password of `atto-smtp` is not its secret access key. It is derived from the secret key
with the conversion that AWS documents for SMTP credentials. Another project uses the same AWS
account: the policy of `atto-app` explicitly denies changes to its identities (`rom-app.com` and
`info@clientreach.ai`). Add any identity that project creates later to that deny list.

### Records for seefun.dev

Add these in Cloudflare, as DNS only. The three DKIM records belong to the domain's SES identity,
so their names and values are not repeated here. Copy them from the Domains page or from
`bun run mail:relay status`.

| Type  | Name                                | Value                                    | Notes          |
| ----- | ----------------------------------- | ---------------------------------------- | -------------- |
| CNAME | `<token>._domainkey`, three of them | `<token>.dkim.amazonses.com`             | DKIM, required |
| MX    | `bounce`                            | `feedback-smtp.eu-north-1.amazonses.com` | priority 10    |
| TXT   | `bounce`                            | `v=spf1 include:amazonses.com -all`      |                |

SES looks for the records for 72 hours. Once they are published it usually finds them within
minutes. After 72 hours without them it marks the identity `FAILED` and stops looking for good;
the app then deletes and recreates the identity the next time it looks at the domain (the Domains
page, a send, or `mail:relay status`), which restarts the check. The DKIM tokens stay the same, so
records already published stay valid. A `FAILED` bounce domain is set again the same way. Until the
`bounce` records exist, SES uses its own MAIL FROM domain, and mail still passes DMARC through the
DKIM records.

In Cloudflare, add the DKIM records as `CNAME` with the proxy **off** (DNS only). `seefun.dev` has a
proxied wildcard record, `*.seefun.dev`, so a missing or proxied DKIM record answers with Cloudflare's
proxy addresses instead of failing, which looks like a record but is not one.

### Switch on

1. Put the SMTP login of `atto-smtp` in `.relay.env` in the repository root (not committed):

   ```
   SMTP_RELAY_HOST=email-smtp.eu-north-1.amazonaws.com
   SMTP_RELAY_PORT=587
   SMTP_RELAY_USER=...
   SMTP_RELAY_PASSWORD=...
   ```

2. Put the keys of `atto-app` in `.env.production` and run `bun run deploy:env`:

   ```
   AWS_SES_REGION=eu-north-1
   AWS_SES_ACCESS_KEY_ID=...
   AWS_SES_SECRET_ACCESS_KEY=...
   ```

3. Publish the records above. Wait until `bun run mail:relay status` shows every domain as ready.
4. Switch:

   ```bash
   bun run mail:relay on        # mail to other providers goes through SES
   bun run mail:relay status
   ```

`mail:relay on` checks every domain on the mail server with SES first. If any domain is not
ready, it lists the records that domain is missing and does not switch. `--force` switches
anyway. The app still refuses mail to other providers from a domain that is not ready, but it
does not check sign-up codes, invites and password resets: if `seefun.dev` is not ready, those
bounce, and nobody new can sign up.

The switch also changes DKIM signing. Stalwart signs each message twice (Ed25519 and RSA) when it
is submitted, and SES refuses a message with more than one `DKIM-Signature` header
(`554 Duplicate header 'DKIM-Signature'`). While the relay is on, Stalwart does not sign and SES
signs with the sender's domain through the DKIM records above. Stalwart reads both changes only
after a settings reload, which the switch triggers. `mail:relay status` shows which one signs.

Because Stalwart does not sign while SES relays, the app leaves the mail server's own DKIM `TXT`
records out of the Domains page, guided setup and the downloadable zone file whenever `AWS_SES_*`
is set. Customers publish only SES's DKIM records.

`bun run mail:relay off` goes back to delivering directly on port 25, which Hetzner unblocked for
this server on 2026-11-17, and turns Stalwart's own signing back on. Use it only as a fallback: the
server's IP has no sending history. Turning the relay off makes the mail server's DKIM `TXT` records
necessary again, for every domain. Remove `AWS_SES_*` from `.env.production` and run
`bun run deploy:env` so the Domains page lists them again, and have each domain publish them;
until it does, its mail fails DKIM.

Tested on 2026-12-14 against the development mail server with the real `atto-smtp` login: mail
relayed to SES's mailbox simulator was accepted, after the double DKIM signature had first been
rejected as above. Production's settings were read before switching and match the defaults that
`off` restores.

**Production has sent through SES since 2026-12-19 10:07 UTC.** Checked that day on production:
`no-reply@seefun.dev` sent to SES's success simulator through the relay and the queue emptied with
no failure notice, and a message sent through SES back to `no-reply@seefun.dev` arrived with
`dkim=pass` for both `seefun.dev` and `amazonses.com`, `spf=pass` for `bounce.seefun.dev`, and
`dmarc=pass`.

Recreating an identity gives it the same DKIM tokens but a new signing key, and SES published the
matching public key only about 25 minutes later: a message sent 25 minutes after the identity was
recreated (and 4 minutes after SES reported it verified) failed DKIM, one sent 2 minutes later
passed. In that window DMARC still passes for a domain whose `bounce` records are published,
through aligned SPF.

### SES settings and limits

- The account-level suppression list is on for bounces and complaints. SES does not deliver to
  an address that bounced or complained before, and reports the message as bounced.
- The account can send to 50,000 recipients per 24 hours, at 14 per second. Another project in
  the account shares both limits.
- A message can be at most 40 MB after base64 encoding, which makes attachments about a third
  larger.
- SES refuses messages with some attachment types, for example `.exe`, `.bat`, `.js` and `.vbs`.
  The full list is under "SES unsupported attachment types" in the
  [SES developer guide](https://docs.aws.amazon.com/ses/latest/dg/attachments.html).
- SES replaces the `Message-ID` header with its own value, so a reply from outside points at an
  id the mail server never stored. To keep such replies in their thread, the app also puts each
  message's own id in its `References` header, which replies copy.

## One-click DNS setup (Domain Connect)

When a customer's DNS host has onboarded Atto's template, onboarding links to that host's own
page. The page lists the records, the customer approves, and the host sends them back. The app
signs each link, and the host checks the signature against a public key in DNS.

- **Signing key:** `DOMAIN_CONNECT_PRIVATE_KEY` in `.env.production`, an RSA PKCS#8 PEM on one line
  with `\n` for line breaks, in single quotes. `DOMAIN_CONNECT_KEY_ID=_dcpubkeyv1`. The app will
  not start with a value it cannot read.
- **Public key:** two TXT records at `_dcpubkeyv1.atto.seefun.dev`, `p=1,a=RS256,d=…` and
  `p=2,a=RS256,d=…`. `publicKeyRecords` in `packages/api/src/domain-connect.ts` prints them from
  the private key. A new key needs new records here before the app uses it.
- **Template:** `domain-connect/atto.seefun.dev.mail.json`, published in
  [Domain-Connect/Templates](https://github.com/Domain-Connect/Templates). A change needs a
  higher `version`, a pull request there, and the same change in `TEMPLATE` (a test keeps the
  two equal).
- **Cloudflare** applies a template only after onboarding it. Email
  `domain-connect@cloudflare.com` with the template's link, the public key's name, an SVG logo
  and the default proxy status: DNS only, because the DKIM records are CNAMEs. Until then, and
  for a zone with an older DMARC record or with Email Routing, Cloudflare customers get the
  pasted API token flow.

## Open items

- **Mail to Gmail landed in spam.** A test on 2026-11-17 to a Google Workspace address was
  delivered directly with SPF, DKIM and DMARC all passing, but was filed as spam: the IP and
  domain had no sending history. The IP was also listed on Barracuda's blocklist
  (`b.barracudacentral.org`) that day. Sending through Amazon SES takes mail off this IP.
  Whether Gmail and Outlook put mail sent through SES in the inbox has not been tested yet.
- **Backups only leave the server when you run `bun run backup:pull`.** An automatic off-site
  copy (for example to Cloudflare R2 or a Hetzner Storage Box, both of which restic supports)
  is not set up.
- **Owner account.** The first person to open `https://mail.seefun.dev` creates the owner
  account. Do that as soon as the DNS records are live.
- **`postmaster@seefun.dev`** receives DMARC reports. Create it as an address or alias, or turn on
  a catch-all.
- Docker publishes the mail ports itself, so they stay open even if the matching `ufw` rules are
  removed. To close a port, remove it from `docker-compose.yml`.
