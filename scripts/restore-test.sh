#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${RESTORE_TEST_URL:?Disposable local restore database URL required}"
: "${BACKUP_AGE_IDENTITY:?Path to private age identity required}"
: "${BACKUP_FILE:?Encrypted backup file required}"
[[ "${RESTORE_TEST_CONFIRM:-}" == "ISOLATED" ]] || { echo "Refusing non-confirmed restore" >&2; exit 1; }
# Strictly local test database, named ulukent_restore_*; never production.
[[ "$RESTORE_TEST_URL" =~ ^postgres(ql)?://([^/@]+@)?(localhost|127\.0\.0\.1)(:[0-9]+)?/ulukent_restore_[a-zA-Z0-9_]+$ ]] || { echo "Not a local disposable restore URL" >&2; exit 1; }
command -v age >/dev/null
command -v pg_restore >/dev/null
age -d -i "$BACKUP_AGE_IDENTITY" "$BACKUP_FILE" | PGDATABASE="$RESTORE_TEST_URL" pg_restore --exit-on-error --single-transaction --no-owner --no-privileges
echo "Restore into disposable database completed; validate data and counts before relying on this backup."
