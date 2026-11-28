#!/usr/bin/env bash
# Local full database backup for VoteRight's own PostgreSQL DB, with
# grandfather-father-son retention. Runs on the VPS itself, same posture as
# checkpoint-and-publish.sh/ingest-and-log.sh — nothing pushed anywhere;
# this is step 1 of "local backup", the Windows-side pull script
# (windows-pull-backups.ps1) is step 2, which gets a copy off this box.
#
# Honesty note: pg_dump is a FULL logical dump every time — Postgres has no
# built-in incremental-dump mode the way some databases do. Real incremental/
# point-in-time recovery needs WAL archiving (archive_mode + archive_command
# in postgresql.conf), which needs root-level Postgres config access the
# `voteright` OS user doesn't have. This script's "incremental" is therefore
# a retention *schedule* (frequent dailies, sparser long-term tiers), not a
# true block/WAL-level incremental — genuinely useful (protects against
# accidental deletes, bad migrations, app bugs) but NOT continuous
# point-in-time recovery. If that's ever wanted, it's a separate,
# root-level project — ask and this can be scoped out.
#
# Retention (GFS-style, evaluated on every run so no separate cron entry is
# needed per tier):
#   - every dump: kept 14 days
#   - Sunday's dump: kept 90 days
#   - 1st-of-month's dump: kept 365 days
#
# One-time setup on the VPS, as the voteright user:
#   1. chmod +x db/backup/backup-db.sh (git doesn't reliably preserve the
#      executable bit through a Windows-authored commit)
#   2. mkdir -p ~/backups/db
#   3. Add to crontab (03:00 ET, ahead of the 06:00 checkpoint cron and clear
#      of the 15-min thread-sweep timer):
#        0 3 * * * /home/voteright/repo/db/backup/backup-db.sh >> ~/backups/backup-db.log 2>&1
#   (a systemd --user unit pair, backup-db.service/.timer, is also provided
#   if you'd rather use that instead of plain cron — see README.md)
#
# Security (audit 2026-11-28, db H1 / H2):
#   - A dump contains everything in the database: voter contact emails, the
#     link between a voter and their referendum ballot token, and any secret
#     still stored unencrypted. This script therefore (a) runs with umask 077
#     and keeps the backup folder owner-only -- the VPS is shared with another
#     site -- and (b) encrypts each dump when BACKUP_AGE_RECIPIENT is set.
#   - To turn encryption on (strongly recommended):
#       1. On a machine that is NOT this VPS:  age-keygen -o voteright-backup.key
#          Keep that file safe and OFF the server; it is the only way to
#          read a backup. Losing it means the backups cannot be restored.
#       2. Put the public key it prints ("age1...") into app/.env.production:
#            BACKUP_AGE_RECIPIENT=age1...
#       3. Install age on the VPS (single static binary, no root needed:
#          https://github.com/FiloSottile/age/releases -> ~/bin/age).
#     Without it every run prints a warning and writes a plain dump.
#   - Every run is recorded in ingestion_runs as 'backup-db', so a backup that
#     stops working shows up in /admin's Data-freshness panel instead of
#     failing silently for weeks.
#   - Retention days can be overridden: BACKUP_KEEP_DAILY_DAYS (14),
#     BACKUP_KEEP_WEEKLY_DAYS (90), BACKUP_KEEP_MONTHLY_DAYS (365). A deleted
#     user's data and a referendum's voter-to-token link survive in these
#     files for that long; the privacy notice says so. Shorten them if that
#     is longer than you want to promise.
#
# Usage: ./backup-db.sh
set -uo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# cPanel's Node first (for the URL parser below), then a per-user bin for age.
export PATH="/opt/cpanel/ea-nodejs22/bin:$HOME/bin:$PATH"

BACKUP_DIR="${VOTERIGHT_BACKUP_DIR:-$HOME/backups/db}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" "$(dirname "$BACKUP_DIR")" 2>/dev/null || true
# Files written before umask 077 was added here may be world-readable.
chmod 600 "$BACKUP_DIR"/voteright-*.dump* 2>/dev/null || true

# Same fragile-.env lesson already learned by checkpoint-and-publish.sh and
# ingest-and-log.sh (duplicate keys, quote-wrapped values) — reusing the
# exact same extraction helper rather than the plain grep -m1 | cut this
# whole project moved off of.
read_env_var() {
  local var_name="$1" file="$2" raw
  raw="$(grep "^${var_name}=" "$file" 2>/dev/null | tail -1 | cut -d= -f2-)"
  if [[ "$raw" == \"*\" && "$raw" == *\" ]]; then
    raw="${raw:1:-1}"
  elif [[ "$raw" == \'*\' && "$raw" == *\' ]]; then
    raw="${raw:1:-1}"
  fi
  echo "$raw"
}
if [ -f app/.env.production ]; then
  export DATABASE_URL="$(read_env_var DATABASE_URL app/.env.production)"
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "FAILED: DATABASE_URL not found in app/.env.production" >&2
  exit 1
fi

# pg_dump/psql use libpq's URI parser, which is stricter than Node's `pg`
# driver (the one the running app actually uses) about literal `%` in the
# password — confirmed live 2026-09-19: production's real DATABASE_URL
# makes pg_dump fail with "invalid percent-encoded token" even though the
# app itself connects fine, same root cause already hit once before with
# plain `psql` (2026-08-19, payment-verification setup). Sidestep it
# entirely by decomposing the URL into discrete PG* env vars instead of
# handing pg_dump a URI at all — env vars are never percent-decoded, so the
# raw password survives intact regardless of what characters it contains.
# Reuses `pg-connection-string` (a dependency of `pg`, already installed
# under app/node_modules) rather than hand-rolling URI parsing in bash —
# it's the exact same parser the app's own `pg` client uses, so it's
# guaranteed to read this URL the same way the running app already does.
eval "$(cd app && node -e '
  const { parse } = require("pg-connection-string");
  const c = parse(process.env.DATABASE_URL);
  const esc = (s) => "\x27" + String(s ?? "").replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
  console.log("export PGHOST=" + esc(c.host));
  console.log("export PGPORT=" + esc(c.port || 5432));
  console.log("export PGUSER=" + esc(c.user));
  console.log("export PGPASSWORD=" + esc(c.password));
  console.log("export PGDATABASE=" + esc(c.database));
')"
if [ -z "${PGDATABASE:-}" ]; then
  echo "FAILED: could not parse DATABASE_URL via pg-connection-string" >&2
  exit 1
fi

# Record the outcome where an admin will see it (Data-freshness panel).
log_run() {
  local run_status="$1" note="$2"
  psql -q -v ON_ERROR_STOP=1 -v st="$run_status" -v note="$note" >/dev/null 2>&1 <<'SQL' || echo "WARNING: could not record this backup run in ingestion_runs" >&2
INSERT INTO ingestion_runs (source, finished_at, status, rows_upserted, data_through, note)
VALUES ('backup-db', now(), :'st', 0, (now() AT TIME ZONE 'utc')::date, :'note');
SQL
}
fail() {
  echo "FAILED: $1" >&2
  log_run failed "$1"
  exit 1
}

TODAY="$(date -u +%F)"
AGE_RECIPIENT="${BACKUP_AGE_RECIPIENT:-$(read_env_var BACKUP_AGE_RECIPIENT app/.env.production)}"

# Custom format (-Fc): compressed, and unlike a plain .sql dump it supports
# pg_restore's selective/parallel restore (restore one table, or use -j for
# a faster full restore) instead of forcing a single sequential psql replay.
# No connection string argument — PG* env vars set above drive the connection.
if [ -n "$AGE_RECIPIENT" ]; then
  command -v age >/dev/null 2>&1 || fail "BACKUP_AGE_RECIPIENT is set but the 'age' binary is not on PATH"
  DUMP_FILE="$BACKUP_DIR/voteright-${TODAY}.dump.age"
  # pipefail (set above) makes a pg_dump failure fail the whole pipeline.
  if ! pg_dump -Fc | age -r "$AGE_RECIPIENT" -o "$DUMP_FILE.tmp"; then
    rm -f "$DUMP_FILE.tmp"
    fail "pg_dump | age exited non-zero"
  fi
  ENCRYPTED="encrypted"
else
  echo "WARNING: BACKUP_AGE_RECIPIENT is not set -- this dump is NOT encrypted. See this script's header." >&2
  DUMP_FILE="$BACKUP_DIR/voteright-${TODAY}.dump"
  if ! pg_dump -Fc -f "$DUMP_FILE.tmp"; then
    rm -f "$DUMP_FILE.tmp"
    fail "pg_dump exited non-zero"
  fi
  ENCRYPTED="NOT ENCRYPTED"
fi
# A dump of a real database is never tiny; a near-empty file means pg_dump
# connected to the wrong thing or was cut short.
SIZE_BYTES="$(stat -c %s "$DUMP_FILE.tmp" 2>/dev/null || echo 0)"
if [ "$SIZE_BYTES" -lt 20000 ]; then
  rm -f "$DUMP_FILE.tmp"
  fail "dump is only ${SIZE_BYTES} bytes -- refusing to keep it"
fi
mv "$DUMP_FILE.tmp" "$DUMP_FILE"
echo "OK: $DUMP_FILE ($(du -h "$DUMP_FILE" | cut -f1), $ENCRYPTED)"
log_run succeeded "$(basename "$DUMP_FILE"), ${SIZE_BYTES} bytes, ${ENCRYPTED}"

# --- Retention ---
# Delete dumps older than 14 days, EXCEPT: a Sunday dump (kept 90 days) or a
# 1st-of-month dump (kept 365 days). Evaluated from each file's own embedded
# date, not mtime, so this stays correct even if a run is late/retried.
DAY_MS=86400
NOW_EPOCH="$(date -u +%s)"
KEEP_DAILY="${BACKUP_KEEP_DAILY_DAYS:-14}"
KEEP_WEEKLY="${BACKUP_KEEP_WEEKLY_DAYS:-90}"
KEEP_MONTHLY="${BACKUP_KEEP_MONTHLY_DAYS:-365}"
for f in "$BACKUP_DIR"/voteright-*.dump "$BACKUP_DIR"/voteright-*.dump.age; do
  [ -e "$f" ] || continue
  fdate="$(basename "$f" | sed -E 's/^voteright-([0-9]{4}-[0-9]{2}-[0-9]{2}).*/\1/')"
  fepoch="$(date -u -d "$fdate" +%s 2>/dev/null)" || continue
  age_days=$(( (NOW_EPOCH - fepoch) / DAY_MS ))
  dow="$(date -u -d "$fdate" +%u)"   # 7 = Sunday
  dom="$(date -u -d "$fdate" +%d)"   # 01 = first of month
  if [ "$age_days" -le "$KEEP_DAILY" ]; then
    continue
  elif [ "$dom" = "01" ] && [ "$age_days" -le "$KEEP_MONTHLY" ]; then
    continue
  elif [ "$dow" = "7" ] && [ "$age_days" -le "$KEEP_WEEKLY" ]; then
    continue
  else
    echo "Pruning old dump: $f (age ${age_days}d)"
    rm -f "$f"
  fi
done
