#!/usr/bin/env bash
# Builds the web app and assembles a self-contained bundle in .deploy/bundle.
# The bundle runs with only Node.js present: no install step on the server.
#
#   cd .deploy/bundle/apps/web && node --import varlock/auto-load server.js
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=.deploy/bundle
bun run build

rm -rf "$OUT"
mkdir -p "$OUT"
cp -a apps/web/.next/standalone/. "$OUT/"
cp -a apps/web/.next/static "$OUT/apps/web/.next/static"
cp -a apps/web/public "$OUT/apps/web/public"

# Local env files must never ship; the server has its own.
find "$OUT" -name ".env*" -not -path "*/node_modules/*" -delete
cp apps/web/.env.schema "$OUT/apps/web/.env.schema"

# The env is resolved at boot by varlock, which the standalone output leaves out.
mkdir -p "$OUT/apps/web/node_modules/.bin"
cp -aL "$(readlink -f apps/web/node_modules/varlock)" "$OUT/apps/web/node_modules/varlock"
chmod +x "$OUT/apps/web/node_modules/varlock/bin/cli.js"
ln -sf ../varlock/bin/cli.js "$OUT/apps/web/node_modules/.bin/varlock"

# Guard: nothing from the local env files may be baked into the build. The env
# loader inlines some values at build time, and a workstation's settings in a
# production bundle fail in ways that are hard to trace. Values are never printed.
for file in apps/web/.env .env.production; do
	[ -f "$file" ] || continue
	while IFS='=' read -r key value; do
		case "$key" in ''|\#*|NODE_ENV|PORT|HOSTNAME) continue ;; esac
		[ "${#value}" -ge 8 ] || continue
		if grep -rqF --include='*.js' --include='*.json' --include='*.html' -- "$value" "$OUT/apps/web/.next" "$OUT/apps/web/server.js"; then
			echo "!! the value of $key from $file is baked into the bundle; it must be read at runtime" >&2
			exit 1
		fi
	done < "$file"
done

test -d "$OUT/packages/db/src/migrations" || { echo "migrations missing from bundle" >&2; exit 1; }
echo "Bundle ready: $OUT ($(du -sh "$OUT" | cut -f1))"
