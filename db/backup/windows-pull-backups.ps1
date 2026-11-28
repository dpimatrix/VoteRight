# Pulls both VoteRight's and Safariis' VPS-local backups down to this
# Windows machine, so a copy exists off the VPS entirely (protects against
# VPS/disk loss, not just app-level mistakes - see db/backup/README.md for
# the full picture of what each layer protects against).
#
# SETTINGS DO NOT LIVE IN THIS FILE (audit 2026-11-28, db M6).
# This script is tracked in a PUBLIC repository. An earlier draft asked you to
# type the real mailbox password "directly here"; one routine `git add -A`
# would then have published it, together with the server alias and account
# names. Everything specific to your setup now lives in a private file in
# your Windows profile, outside the repo:
#
#     %USERPROFILE%\.voteright-backup.psd1
#
# Create it once (PowerShell data file -- plain text, your account only):
#
#     @{
#       VpsHost       = "voteright-vps"        # SSH host or ~/.ssh/config alias
#       VoterightUser = "voteright"
#       SafariisUser  = "your-cpanel-user"
#       LocalRoot     = "D:\Server-Backup"
#       # Optional failure email. Leave NotifyEmailTo empty to skip email.
#       NotifyEmailTo   = ""
#       NotifyEmailFrom = "infrastructure@example.com"
#       SmtpServer      = "mail.example.com"
#       SmtpPort        = 587                 # STARTTLS. NOT 465: Send-MailMessage cannot do implicit TLS
#       SmtpUser        = "infrastructure@example.com"
#       SmtpPassword    = ""                  # stays in this private file, never in the repo
#       # Delete local copies of VoteRight database dumps older than this many
#       # days (0 = never delete). The VPS keeps its oldest dump 365 days; a
#       # local copy kept forever would outlive every retention promise.
#       LocalKeepDays = 400
#     }
#
# Then restrict it to your own account:
#     icacls "$env:USERPROFILE\.voteright-backup.psd1" /inheritance:r /grant:r "$($env:USERNAME):(R,W)"
#
# Uses plain `scp -r` (no rsync on this machine). To keep that affordable it
# pulls only what is needed from the VoteRight account: the database dumps and
# the single "latest" media snapshot. (The VPS keeps 60 hard-linked media
# snapshots; `scp -r backups/*` expanded every one of them into a full copy
# on every run.)
#
# One-time setup:
#   1. Create the private settings file above.
#   2. Generate (or reuse) an SSH key pair on this machine and add the
#      public key to BOTH accounts' ~/.ssh/authorized_keys on the VPS, so
#      this can run unattended (no password prompt) via Task Scheduler.
#   3. Test manually first: `powershell -File windows-pull-backups.ps1`
#   4. Register it in Task Scheduler -- a backup that only runs when someone
#      remembers is the weak link (audit db H2). Daily, a few hours after the
#      VPS side's own schedule (backup-db.sh runs 03:00 ET), e.g. 07:00 ET:
#        schtasks /Create /TN "VoteRight backup pull" /SC DAILY /ST 07:00 /F /TR ^
#          "powershell.exe -ExecutionPolicy Bypass -File \"C:\Users\pks\Documents\Voteright\db\backup\windows-pull-backups.ps1\""
#   5. (Optional) Toast on failure: Install-Module -Name BurntToast -Scope CurrentUser -Force
#      If the module isn't installed the script logs a note and skips the toast.
#
# Usage: powershell -File windows-pull-backups.ps1

$ErrorActionPreference = "Stop"

$SettingsFile = Join-Path $env:USERPROFILE ".voteright-backup.psd1"
if (-not (Test-Path $SettingsFile)) {
    Write-Error "Settings file not found: $SettingsFile -- create it first (see the header of this script). Nothing was pulled."
    exit 1
}
$cfg = Import-PowerShellDataFile -Path $SettingsFile

function Get-Setting($name, $default = $null) {
    $v = $cfg[$name]
    # A leftover "CHANGE_ME" placeholder counts as not set.
    if ($null -eq $v -or "$v".Trim() -eq "" -or "$v" -eq "CHANGE_ME") { return $default }
    return $v
}

$VpsHost       = Get-Setting "VpsHost"
$VoterightUser = Get-Setting "VoterightUser" "voteright"
$SafariisUser  = Get-Setting "SafariisUser"
$LocalRoot     = Get-Setting "LocalRoot" "C:\Backups\VPS"
$LocalKeepDays = [int](Get-Setting "LocalKeepDays" 400)

$NotifyEmailTo   = Get-Setting "NotifyEmailTo"
$NotifyEmailFrom = Get-Setting "NotifyEmailFrom"
$SmtpServer      = Get-Setting "SmtpServer"
$SmtpPort        = [int](Get-Setting "SmtpPort" 587)
$SmtpUser        = Get-Setting "SmtpUser"
$SmtpPassword    = Get-Setting "SmtpPassword"

if (-not $VpsHost -or -not $SafariisUser) {
    Write-Error "VpsHost and SafariisUser must be set in $SettingsFile."
    exit 1
}

New-Item -ItemType Directory -Force -Path $LocalRoot | Out-Null
$LogFile = Join-Path $LocalRoot "pull-log.txt"

function Write-Log($msg) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line
}

function Show-FailureToast($message) {
    try {
        if (-not (Get-Module -ListAvailable -Name BurntToast)) {
            Write-Log "Toast skipped: BurntToast module not installed (one-time setup: Install-Module -Name BurntToast -Scope CurrentUser -Force)"
            return
        }
        Import-Module BurntToast -ErrorAction Stop
        New-BurntToastNotification -Text "VoteRight VPS Backup Pull", $message
    } catch {
        Write-Log "Toast notification failed to display: $_"
    }
}

function Send-FailureEmail($message) {
    # Not configured (empty, or still a placeholder) = skip quietly; that is
    # the expected state until the private settings file fills it in.
    if (-not $NotifyEmailTo -or -not $SmtpServer -or -not $SmtpUser -or -not $SmtpPassword) { return }
    if ($SmtpPort -eq 465) {
        Write-Log "Failure email skipped: port 465 (implicit TLS) is not supported by Send-MailMessage. Use 587 (STARTTLS) in $SettingsFile."
        return
    }
    try {
        $securePassword = ConvertTo-SecureString $SmtpPassword -AsPlainText -Force
        $cred = New-Object System.Management.Automation.PSCredential($SmtpUser, $securePassword)
        Send-MailMessage -To $NotifyEmailTo -From $NotifyEmailFrom -Subject "VoteRight VPS Backup Pull FAILED" `
            -Body $message -SmtpServer $SmtpServer -Port $SmtpPort -UseSsl -Credential $cred
    } catch {
        Write-Log "Failure email could not be sent: $_"
    }
}

function Pull-Paths($sshUser, $localSubdir, [string[]]$remotePaths) {
    $dest = Join-Path $LocalRoot $localSubdir
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    $allOk = $true
    foreach ($remote in $remotePaths) {
        Write-Log "Pulling ${sshUser}@${VpsHost}:${remote} -> $dest"
        # -r recursive; source path is relative to the SSH user's home dir.
        # Deliberately NOT piping scp's output through Write-Log: scp's own
        # percent/ETA meter updates in place using carriage returns, and the
        # pipeline buffers that instead of rendering it live.
        & scp -r "${sshUser}@${VpsHost}:${remote}" $dest
        if ($LASTEXITCODE -ne 0) {
            Write-Host "FAILED: scp exited $LASTEXITCODE for ${sshUser}:${remote}" -ForegroundColor Red
            Write-Log "FAILED: scp exited $LASTEXITCODE for ${sshUser}:${remote}"
            $allOk = $false
        }
    }
    if ($allOk) {
        Write-Host "OK: $sshUser pull complete" -ForegroundColor Green
        Write-Log "OK: $sshUser pull complete"
    }
    return $allOk
}

# VoteRight: the database dumps, and only the newest media snapshot.
$ok1 = Pull-Paths $VoterightUser "voteright" @("backups/db", "backups/files/voteright-media/latest")
# Safariis: its backup layout is its own; pull the folder as before.
$ok2 = Pull-Paths $SafariisUser $SafariisUser @("backups/*")

# The newest VoteRight dump must be recent and non-trivial, or this was not a
# real backup pull no matter what scp's exit code said.
$dbDir = Join-Path (Join-Path $LocalRoot "voteright") "db"
$newest = Get-ChildItem -Path $dbDir -Filter "voteright-*.dump*" -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
if (-not $newest) {
    Write-Log "FAILED: no VoteRight database dump found in $dbDir after the pull."
    $ok1 = $false
} elseif ($newest.Length -lt 20000 -or $newest.LastWriteTime -lt (Get-Date).AddHours(-30)) {
    Write-Log "FAILED: newest dump $($newest.Name) is $($newest.Length) bytes, written $($newest.LastWriteTime) -- stale or too small."
    $ok1 = $false
} else {
    Write-Log "Newest dump: $($newest.Name) ($([math]::Round($newest.Length / 1MB, 1)) MB)"
}

# Local retention for VoteRight database dumps (the file name carries the date).
if ($LocalKeepDays -gt 0 -and (Test-Path $dbDir)) {
    $cutoff = (Get-Date).AddDays(-$LocalKeepDays)
    Get-ChildItem -Path $dbDir -Filter "voteright-*.dump*" | ForEach-Object {
        if ($_.Name -match '^voteright-(\d{4}-\d{2}-\d{2})') {
            $d = [datetime]::ParseExact($Matches[1], "yyyy-MM-dd", $null)
            if ($d -lt $cutoff) {
                Write-Log "Pruning local dump older than $LocalKeepDays days: $($_.Name)"
                Remove-Item -LiteralPath $_.FullName -Force
            }
        }
    }
}

if (-not ($ok1 -and $ok2)) {
    $failureMsg = "One or more pulls failed - see $LogFile for details."
    Write-Host $failureMsg -ForegroundColor Red
    Write-Log $failureMsg
    Show-FailureToast $failureMsg
    Send-FailureEmail $failureMsg
    exit 1
}

Write-Host "Both pulls completed successfully." -ForegroundColor Green
Write-Log "Both pulls completed successfully."
