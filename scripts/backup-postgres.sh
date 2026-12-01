#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${DATABASE_URL:?Configure database URL outside the repository}"
: "${BACKUP_AGE_RECIPIENT:?Configure age public recipient}"
: "${BACKUP_DIR:?Configure a durable private backup directory}"
command -v pg_dump >/dev/null
command -v age >/dev/null
mkdir -p -- "$BACKUP_DIR"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp "$BACKUP_DIR/.partial.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
PGDATABASE="$DATABASE_URL" pg_dump --format=custom --no-owner --no-privileges | age -r "$BACKUP_AGE_RECIPIENT" -o "$tmp"
test -s "$tmp"
mv -- "$tmp" "$BACKUP_DIR/ulukent-$stamp.dump.age"
printf 'Encrypted backup created: %s\n' "$stamp"
