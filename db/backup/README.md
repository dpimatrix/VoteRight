# Local backups (VoteRight + Safariis)

Built 2026-09-19 in response to a real gap: this project had **no backup
strategy at all** since the 2026-07-29 move off Neon — the VPS's Postgres DB
and the local-disk debate-media files were a single point of failure with
zero recovery path. This closes that gap in two layers.

## What this actually protects against, and what it doesn't

| Layer | Protects against | Does NOT protect against |
|---|---|---|
| VPS-local backups (`backup-db.sh`, `backup-media.sh`) | Accidental `DELETE`, a bad migration, an app bug that corrupts data, human error | The VPS itself being lost/destroyed (same disk) |
| Windows-side pull (`windows-pull-backups.ps1`) | The above, **plus** VPS/disk loss, since a copy now lives on a different machine entirely | This Windows machine being off/unreachable when a pull is scheduled (a missed pull just means yesterday's copy is what's local — not silent data loss, just a stale window) |
| Neither layer | True point-in-time recovery (restoring to "3:47pm yesterday" between daily dumps) — see the honesty note in `backup-db.sh`. Would need WAL archiving (Postgres) / binlog (MySQL), which needs root-level DB config changes. Ask if this is ever actually wanted — it's a real, separate, more involved project. | |

**A backup that's never been restored is a hypothesis, not a backup.** See
"Testing a restore" below — do this at least once now, not only when there's
a real emergency.

## VoteRight side (this repo)

- `backup-db.sh` — nightly full `pg_dump` (custom format) of VoteRight's own
  Postgres DB, GFS retention (14 daily / 90-day Sundays / 365-day
  1st-of-month).
- `backup-media.sh` — every-6-hours **true incremental** snapshot of
  `app/debate-media/` via `rsync --link-dest` (unchanged files cost zero
  extra disk; each snapshot is still a complete, directly restorable copy).
  Keeps the last 60 snapshots.
- `backup-db.service`/`.timer` and `backup-media.service`/`.timer` — systemd
  `--user` units matching this project's existing pattern
  (`close-and-notify-threads.*`, `roster-refresh.*`). Plain crontab lines
  work just as well if you'd rather not use systemd — see each script's own
  header comment for the crontab form.

### One-time VPS setup (as the `voteright` user)

```bash
chmod +x db/backup/backup-db.sh db/backup/backup-media.sh
mkdir -p ~/backups/db ~/backups/files
which rsync   # confirm it's installed; if not, ask the owner (needs root: dnf install rsync)
which pg_dump # confirm it resolves for this user

# Either systemd --user timers:
mkdir -p ~/.config/systemd/user
cp db/backup/backup-db.service db/backup/backup-db.timer \
   db/backup/backup-media.service db/backup/backup-media.timer \
   ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now backup-db.timer backup-media.timer

# ...or plain cron (see each script's header for the exact line):
crontab -e
```

## Safariis side (separate app/cPanel account — NOT deployed from here)

`safariis-backup-db.sh.template` and `safariis-backup-files.sh.template`
mirror the VoteRight scripts' shape and conventions, but are templates only
— I don't have Safariis' actual database name, credentials, or file layout,
and the `voteright` OS user almost certainly can't reach Safariis' files or
DB anyway (cPanel accounts are isolated from each other by default). To
actually use them:

1. Copy both `.template` files into wherever Safariis' own code/deploy
   lives, drop the `.template` suffix.
2. Fill in the two blanks each one flags (`SAFARIIS_DB_NAME` and `SRC`).
3. Create `~/.my.cnf` under Safariis' own account with the DB credentials
   (MySQL's own standard mechanism — keeps the password out of the script,
   crontab, and git, same discipline as everything else in this project).
4. Set up cron under Safariis' own account, same shape as VoteRight's:
   nightly DB dump, daily-or-so file snapshot (less need for VoteRight's
   6-hour cadence unless Safariis' user-generated content changes that
   often).

Both scripts write into `~/backups/db` and `~/backups/files` under
whichever account runs them — same relative layout as VoteRight's, so
`windows-pull-backups.ps1` (below) can pull both the same way.

## Windows side — getting a copy off the VPS entirely

`windows-pull-backups.ps1` — copies VoteRight's database dumps and newest media
snapshot, and Safariis' backup folder, down to this Windows machine. Its
settings (host, account names, local folder, optional mail password) live in
`%USERPROFILE%\.voteright-backup.psd1`, **not** in the script: this repository
is public. Set up key-based SSH auth so it can run unattended, then register
it in Windows Task Scheduler on a daily trigger a few hours after the VPS-side
jobs run (the exact `schtasks` line is in the script's header). The script
fails loudly if the newest dump it pulled is stale or too small, and removes
local dumps older than `LocalKeepDays`.

No `rsync` is installed on this machine (`scp -r` re-copies everything each
run rather than only what changed) — fine at current data volumes, worth
revisiting if pulls start taking a long time or the backup volume grows a
lot (installing `rsync` for Windows, e.g. via WSL, would make this a real
delta-sync).

## Encryption and permissions (audit 2026-11-28)

A dump contains everything in the database, including voter contact emails and
the link between a voter and their referendum ballot token. Both backup scripts
now run with `umask 077` and keep their folders owner-only (this VPS is shared
with another site). `backup-db.sh` encrypts each dump with
[age](https://github.com/FiloSottile/age) once `BACKUP_AGE_RECIPIENT` is set in
`app/.env.production` -- see that script's header for the three setup steps.
The private key must live somewhere that is **not** the VPS; without it an
encrypted backup cannot be restored, so keep two copies.

Every `backup-db.sh` run writes a `backup-db` row to `ingestion_runs`. A failed
or missing nightly backup shows in /admin's Data-freshness panel.

## Testing a restore

Don't skip this. **No restore has been recorded yet** -- until one has, the
backups are a hope, not a control. A concrete first test, doable without
touching production. It does not need `createdb` rights on the VPS: do it on
any machine with Docker.

```bash
# 1. Copy one dump to your own machine (the Windows pull already does this).
# 2. If it is encrypted (.dump.age), decrypt it with the private key:
age -d -i voteright-backup.key -o voteright.dump voteright-<date>.dump.age
# 3. Restore into a throwaway PostgreSQL and count:
docker run -d --name vr-restore -e POSTGRES_PASSWORD=x postgres:17-alpine
docker exec vr-restore psql -U postgres -c "CREATE DATABASE restore_test"
docker exec -i vr-restore pg_restore -U postgres -d restore_test --no-owner < voteright.dump
docker exec vr-restore psql -U postgres -d restore_test -c \
  "SELECT (SELECT count(*) FROM politicians) AS politicians, (SELECT count(*) FROM users) AS users, (SELECT max(applied_at) FROM schema_migrations) AS last_migration;"
# 4. Compare with production's own counts, then remove the container and the
#    decrypted file:
docker rm -f vr-restore && rm voteright.dump
```

Record the date and the counts in `docs/OPERATIONS-CALENDAR.md` and repeat every
quarter (there is a row for it there).

The older VPS-side variant, if the `voteright` role may create databases:

```bash
createdb voteright_restore_test
pg_restore -d voteright_restore_test ~/backups/db/voteright-<date>.dump
psql voteright_restore_test -c "SELECT count(*) FROM politicians;"
dropdb voteright_restore_test
```

For media: pick a random file from a recent snapshot in
`~/backups/files/voteright-media/latest/`, confirm it actually plays/opens
correctly (not just that the file exists at the right size).

Worth doing this once now, and then periodically (e.g. whenever the backup
scripts themselves change) — not just trusting that "it ran without an
error" means a restore would actually work.
