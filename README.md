# Mail

A private, self-hosted mailbox for your own domain. [Stalwart](https://stalw.art) does the mail
(SMTP, IMAP, JMAP, spam filtering, DKIM); this app is the interface on top of it: a keyboard-first
inbox, plus pages to create addresses and set up a domain's DNS.

## How it fits together

```
Browser ── Next.js app (apps/web) ── oRPC API (packages/api) ── JMAP ── Stalwart
                     │
                     └─ SQLite (packages/db): owner login, list of addresses
```

- **Stalwart** stores all mail. Each address (`info@example.com`) is an account on it.
- **The app** signs in to those accounts on your behalf. It generates each account's password and
  keeps it encrypted in SQLite, so you only ever sign in to the app.
- **One owner.** The first person to open the app creates the owner account; sign-up is closed
  after that.

| Path                  | What it is                                                              |
| --------------------- | ----------------------------------------------------------------------- |
| `apps/web`            | Next.js app: inbox, reader, composer, Addresses, Domains                |
| `packages/jmap`       | JMAP client: reading, sending and filing mail, plus Stalwart management |
| `packages/api`        | oRPC routers (`mail`, `addresses`, `domains`) and the DNS checker       |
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
bun run dev          # http://localhost:3010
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

Other commands:

| Command               | Does                                                        |
| --------------------- | ----------------------------------------------------------- |
| `bun run check`       | Format and lint with Biome                                  |
| `bun run check-types` | Type-check every package                                    |
| `bun run build`       | Production build                                            |
| `bun run mail:down`   | Stop the local mail server (data stays in `.data/stalwart`) |
| `bun run db:studio`   | Browse the SQLite database                                  |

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

- Rich-text composing (messages are sent as plain text), signatures, contact autocomplete.
- Filters and rules, snooze, scheduled send, vacation replies.
- Connection details and app passwords for phone and desktop mail apps.
- Calendar and contacts (Stalwart supports both).
- Live push of new mail; the inbox currently refreshes every 30 seconds.
