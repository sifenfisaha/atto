# Atto

A private, self-hosted mailbox for your own domain. [Stalwart](https://stalw.art) does the mail
(SMTP, IMAP, JMAP, spam filtering, DKIM); this app is the interface on top of it: a keyboard-first
inbox, plus pages to create addresses and set up a domain's DNS.

## How it fits together

```
Browser ── Next.js app (apps/web) ── oRPC API (packages/api) ── JMAP ── Stalwart ── Amazon SES
                     │                    │
                     │                    └─ SES API: one identity per domain
                     └─ SQLite (packages/db): owner login, list of addresses
```

- **Stalwart** stores all mail. Each address (`info@example.com`) is an account on it.
- **The app** signs in to those accounts on your behalf. It generates each account's password and
  keeps it encrypted in SQLite, so you only ever sign in to the app.
- **Workspaces.** Every account has its own workspace holding its domains and addresses, and
  every query is scoped to it, so one customer can never reach another's data.
- **Open sign-up.** Anyone can create an account. A 6-digit code emailed to the address
  confirms it, and the account works once the code is entered. The first account sets the
  service up and becomes its operator. The operator can still send invite links; they only
  fill in the email. A new sign-up replaces an unconfirmed account with the same email, and a
  code only confirms an account together with its password, so whoever signed up last can't
  take over an account through a code the real owner types in.
- **Guided setup.** A new workspace goes through setup once: domain, ownership record,
  addresses, DNS records (with help for the customer's DNS host, which the app detects from
  the domain's nameservers), and a test email both ways.
- **Sending limits.** Each address and workspace can write to a limited number of people per
  day, lower for a workspace's first week. The operator can suspend a workspace, which stops it
  sending or adding anything while leaving its mail readable.
- **Sending.** Stalwart delivers mail between domains on the service itself and passes mail for
  other providers to Amazon SES. SES only accepts mail from a domain it has verified, so the app
  registers each domain with SES, shows SES's DKIM records on the Domains page, and refuses mail
  to other providers from a domain until SES has verified it.
- **Service email.** Sign-up codes, invites and password resets are sent from
  `no-reply@<operator's domain>` through the service's own mail server, and from there through
  Amazon SES. The account is created on first use.
- **Profile pictures.** The account and each address can have a picture. It is cropped and
  resized in the browser, checked on the server, and stored in a Cloudflare R2 bucket.
- **Domain ownership.** A domain only becomes active on the mail server after its owner
  publishes a verification record in DNS. Any number of workspaces may claim a name, each with
  its own record; the first to publish it gets the domain, so a stranger's claim blocks no one.

| Path                  | What it is                                                              |
| --------------------- | ----------------------------------------------------------------------- |
| `apps/web`            | Next.js app: inbox, reader, composer, Addresses, Domains                |
| `apps/site`           | The marketing site: a static Next.js app on its own domain              |
| `packages/jmap`       | JMAP client: reading, sending and filing mail, plus Stalwart management |
| `packages/api`        | oRPC routers, workspace scoping, plan limits and the DNS checker        |
| `packages/auth`       | Better Auth configuration (single owner)                                |
| `packages/db`         | Drizzle schema and SQLite client                                        |
| `packages/ui`         | shadcn/ui primitives from the scaffold                                  |
| `scripts/mail-dev.ts` | Starts and sets up the local mail server                                |

## Development

Requires [Bun](https://bun.sh) and Docker.

```bash
bun install
bun run mail:dev     # start a local Stalwart and set it up for the domain seefun.test
bun run db:push      # create the SQLite tables
bun run dev          # mail app on http://localhost:3010, site on http://localhost:3011
```

`mail:dev` writes the mail server's admin credentials into `apps/web/.env`. The other values are
described in `apps/web/.env.example`.

Development uses a `.test` domain on purpose: it does not exist on the internet, so nothing sent
from your machine can reach a real mailbox. Mail between your own addresses is delivered locally.
To inject a message from "outside", send it to the local SMTP port:

```bash
curl --url smtp://127.0.0.1:2525 --mail-from someone@example.com \
  --mail-rcpt you@seefun.test --upload-file message.eml
```

Sign-up codes are also printed in the dev server's console, so any email address works for a
test account. A `.test` domain has no DNS, so its ownership record can never be found; to try
guided setup past that step, mark the claim as proven:

```bash
bun run dev:verify-domain you@example.com acme.test
```

Other commands:

| Command                      | Does                                                        |
| ---------------------------- | ----------------------------------------------------------- |
| `bun run check`              | Format and lint with Biome                                  |
| `bun run check-types`        | Type-check every package                                    |
| `bun run build`              | Production build                                            |
| `bun test` in `packages/api` | Unit tests (zone files, provider detection)                 |
| `bun run mail:down`          | Stop the local mail server (data stays in `.data/stalwart`) |
| `bun run db:studio`          | Browse the SQLite database                                  |

## Keyboard shortcuts

| Key                                   | Action                                                |
| ------------------------------------- | ----------------------------------------------------- |
| `Ctrl/⌘ K`                            | Command menu and mail search                          |
| `C`                                   | Compose                                               |
| `J` / `K`                             | Next / previous conversation                          |
| `E`                                   | Archive                                               |
| `#`                                   | Move to trash                                         |
| `!`                                   | Mark as spam                                          |
| `U`                                   | Mark as unread                                        |
| `S`                                   | Star                                                  |
| `X`                                   | Select                                                |
| `R` / `A` / `F`                       | Reply / reply all / forward                           |
| `/`                                   | Search the current folder                             |
| `G` then `I`, `S`, `D`, `T`, `E`, `A` | Go to Inbox, Starred, Drafts, Sent, Archive, All mail |
| `Ctrl/⌘ Enter`                        | Send                                                  |

## Production

See [DEPLOYMENT.md](DEPLOYMENT.md) for the server layout, DNS records, deploy and rollback
commands, and what is still open.

## Not built yet

- Team members: a workspace has one login today; separate logins per person are not built.
- Billing and paid plans. Limits per plan live in `packages/api/src/plans.ts`.
- Server-side sending limits. Limits are enforced by the app, which is the only way to send
  today; they must move to the mail server before mail apps can connect directly.
- Rich-text composing (messages are sent as plain text), signatures, contact autocomplete.
- Filters and rules, snooze, scheduled send, vacation replies.
- Connection details and app passwords for phone and desktop mail apps.
- Calendar and contacts (Stalwart supports both).
- Live push of new mail; the inbox currently refreshes every 30 seconds.
