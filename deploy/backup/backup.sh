#!/usr/bin/env bash
# Nightly backup of everything needed to rebuild seefun.dev mail on a new server:
#   - all mail and mail server settings   (/opt/seefun-mail-server/data, etc)
#   - the web app's database              (/var/lib/seefun-mail/mail.db)
#   - the settings files, including the key that decrypts mailbox passwords
#
# Snapshots go to an encrypted, deduplicated restic repository. The mail server
# is stopped for the few seconds the copy takes so its database is consistent;
# servers sending to you retry, so no mail is lost.
set -euo pipefail

DIR=/opt/seefun-mail-backup
STAGE=/var/lib/seefun-mail-backup/stage
CONTAINER=seefun-mail-server

set -a
. "$DIR/restic.env" # RESTIC_REPOSITORY, RESTIC_PASSWORD
set +a

rm -rf "$STAGE"
install -d -m 700 "$STAGE"

# A consistent copy of the app database, taken through SQLite's own backup API
# so it is safe while the app is running.
python3 - "$STAGE/mail.db" <<'PY'
import sqlite3, sys
source = sqlite3.connect("file:/var/lib/seefun-mail/mail.db?mode=ro", uri=True)
target = sqlite3.connect(sys.argv[1])
with target:
    source.backup(target)
target.close(); source.close()
PY

cp -a /opt/seefun-mail/shared/.env "$STAGE/app.env"
cp -a /opt/seefun-mail-server/admin.env "$STAGE/mail-server-admin.env"
cp -a /opt/seefun-mail-server/docker-compose.yml "$STAGE/docker-compose.yml"
cp -a /etc/caddy/Caddyfile "$STAGE/Caddyfile"

# Whatever happens below, the mail server must come back up.
trap 'docker start "$CONTAINER" >/dev/null' EXIT
docker stop -t 30 "$CONTAINER" >/dev/null

restic backup --quiet --tag nightly \
	"$STAGE" /opt/seefun-mail-server/etc /opt/seefun-mail-server/data

docker start "$CONTAINER" >/dev/null
trap - EXIT
rm -rf "$STAGE"

restic forget --quiet --prune --keep-daily 7 --keep-weekly 4 --keep-monthly 6

# Once a week, read back a sample of the stored data to catch silent corruption.
if [ "$(date +%u)" = 7 ]; then
	restic check --quiet --read-data-subset=10%
fi

echo "backup complete: $(restic snapshots --latest 1 --compact | sed -n 3p)"
