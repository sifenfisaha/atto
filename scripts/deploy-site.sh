#!/usr/bin/env bash
#
# Builds the marketing site (apps/site) to static files and publishes it.
#
#   ./scripts/deploy-site.sh
#
# The site has no server process: Caddy serves the files straight from
# /var/www/<APP>/current, a symlink to the release being shown. Publishing is
# an upload plus a symlink swap, and rolling back is the same swap backwards.
# The first run also adds the site to Caddy.
#
# ---------------------------------------------------------------------------
# CONFIG. Every value can be overridden from the environment.
# ---------------------------------------------------------------------------

# Short name. Becomes /var/www/<APP>.
APP="${SITE_APP:-atto-site}"

# ssh target. The account needs sudo.
HOST="${VPS_HOST:-deploy@91.98.173.178}"

# Public hostname of the site.
DOMAIN="${SITE_DOMAIN:-atto.seefun.dev}"

# Releases kept on disk for rollback.
KEEP="${SITE_KEEP:-5}"

# ---------------------------------------------------------------------------

set -euo pipefail

# Reuse one SSH connection for the whole run, and retry a dropped attempt.
SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=$HOME/.ssh/cm-%r@%h-%p" -o ControlPersist=10m -o ConnectTimeout=20 -o ConnectionAttempts=5)
ssh() { command ssh "${SSH_OPTS[@]}" "$@"; }
export RSYNC_RSH="ssh ${SSH_OPTS[*]}"

ROOT="/var/www/$APP"
cd "$(dirname "$0")/.."

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\n\033[33m!! %s\033[0m\n' "$*" >&2; }
die()  { printf '\n\033[31m!! %s\033[0m\n' "$*" >&2; exit 1; }

REV="$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d-%H%M%S)"
if git rev-parse --git-dir >/dev/null 2>&1 && ! git diff --quiet HEAD 2>/dev/null; then
	REV="${REV}-dirty-$(date +%H%M%S)"
fi

say "building $REV"
(cd apps/site && NODE_ENV=production bun run build >/dev/null)
OUT=apps/site/out
[ -f "$OUT/index.html" ] || die "the build did not produce $OUT/index.html"

# The site's addresses are fixed at build time. A development address in the
# output means the build picked up local settings and would ship broken links.
if grep -rqE "https?://(localhost|127\.0\.0\.1)" --include='*.html' --include='*.js' --include='*.txt' "$OUT"; then
	die "the build links to a local address; it must be built for production"
fi
grep -q "https://$DOMAIN" "$OUT/index.html" || warn "the build does not mention https://$DOMAIN; check SITE_URL in apps/site/src/config.ts"

say "uploading to $HOST"
rsync -az --delete "$OUT/" "$HOST:/tmp/$APP-$REV/"

say "publishing $REV"
ssh "$HOST" "
set -euo pipefail
sudo mkdir -p $ROOT/releases
sudo rm -rf $ROOT/releases/$REV
sudo mv /tmp/$APP-$REV $ROOT/releases/$REV
# Owned by root and readable by everyone: Caddy only needs to read it.
sudo chown -R root:root $ROOT/releases/$REV
sudo chmod -R a+rX $ROOT/releases/$REV
sudo ln -sfn $ROOT/releases/$REV $ROOT/current.tmp
sudo mv -Tf $ROOT/current.tmp $ROOT/current
ls -1dt $ROOT/releases/*/ 2>/dev/null | tail -n +$((KEEP + 1)) | sudo xargs -r rm -rf
echo \"==> \$(readlink -f $ROOT/current) is published\"
"

if ! ssh "$HOST" "sudo grep -qs '^$DOMAIN' /etc/caddy/Caddyfile"; then
	say "adding $DOMAIN to Caddy"
	BLOCK="$(mktemp)"
	cat > "$BLOCK" <<-CADDY

		# Marketing site: static files published by scripts/deploy-site.sh.
		$DOMAIN {
		    encode gzip zstd
		    root * $ROOT/current
		    # Hashed build files never change, so browsers may keep them.
		    header /_next/static/* Cache-Control "public, max-age=31536000, immutable"
		    try_files {path} {path}.html {path}/index.html
		    file_server
		    handle_errors {
		        rewrite * /404.html
		        file_server
		    }
		}
	CADDY
	rsync -a "$BLOCK" "$HOST:/tmp/$APP-caddy-block"
	rm -f "$BLOCK"
	ssh "$HOST" "
		set -e
		sudo cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-\$(date +%Y%m%d%H%M%S)
		sudo sh -c 'cat /tmp/$APP-caddy-block >> /etc/caddy/Caddyfile'
		rm -f /tmp/$APP-caddy-block
		if sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
			sudo systemctl reload caddy && echo 'caddy reloaded'
		else
			echo '!! Caddyfile invalid, restoring backup' >&2
			sudo cp -a \"\$(ls -1t /etc/caddy/Caddyfile.bak-* | head -1)\" /etc/caddy/Caddyfile
			exit 1
		fi
	"
fi

say "verifying https://$DOMAIN/"
if curl -fsS -m 20 "https://$DOMAIN/" | grep -q "<title>"; then
	say "published $REV to $DOMAIN"
else
	warn "$DOMAIN did not answer over HTTPS."
	printf '   The files are published on the host, so this is DNS or TLS.\n'
	printf '   Check first:  dig +short %s A     -> must be this host\n' "$DOMAIN"
	printf '   If that shows Cloudflare addresses, the record is proxied (orange\n'
	printf '   cloud) or missing. Add an A record for it, set to DNS only.\n'
	exit 1
fi
