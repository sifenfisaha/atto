#!/usr/bin/env bash
# Copies the server's backup repository to this machine, so a copy exists
# somewhere other than the server itself.
#
#   ./scripts/backup-pull.sh                 # into ~/Backups/seefun-mail
#   BACKUP_DIR=/mnt/usb/seefun-mail ./scripts/backup-pull.sh
#
# The repository is encrypted; the password is in .backup.env. Nothing is ever
# deleted from the local copy, so it also keeps snapshots the server has
# already expired.
#
# To restore from the local copy (needs restic installed here):
#   set -a; . ./.backup.env; set +a
#   restic -r ~/Backups/seefun-mail snapshots
#   restic -r ~/Backups/seefun-mail restore latest --target ./restored
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${VPS_HOST:-deploy@91.98.173.178}"
DEST="${BACKUP_DIR:-$HOME/Backups/seefun-mail}"

SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=$HOME/.ssh/cm-%r@%h-%p" -o ControlPersist=10m -o ConnectTimeout=20 -o ConnectionAttempts=5)
export RSYNC_RSH="ssh ${SSH_OPTS[*]}"

mkdir -p "$DEST"
chmod 700 "$DEST"
rsync -az --rsync-path="sudo rsync" "$HOST:/var/backups/seefun-mail/" "$DEST/"

echo "Local copy: $DEST ($(du -sh "$DEST" | cut -f1), $(find "$DEST/snapshots" -type f | wc -l) snapshots)"
if command -v restic >/dev/null 2>&1 && [ -f .backup.env ]; then
	RESTIC_PASSWORD="$(sed -n 's/^RESTIC_PASSWORD=//p' .backup.env)" restic -r "$DEST" check --quiet && echo "Verified: the local copy is readable."
fi
