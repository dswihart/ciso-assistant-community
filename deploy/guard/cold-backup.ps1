<#
.SYNOPSIS
  Copies the whole data folder of the local CISO Assistant while the app is off.
.DESCRIPTION
  1. Checks everything while the app still runs.
  2. Stops the named containers.
  3. Copies the data folder to a new folder named after date and time.
  4. Checks the copy: names, sizes, hashes and the databases.
  5. Starts the same containers again, also when a step before failed.

  Each line starts with OK, INFO or FAIL. The last line is the result.
  A folder that ends in .unfinished is not a good backup.
  The backup holds secret keys: only the current Windows user can open it.
  Needs Docker and Python.
.EXAMPLE
  .\cold-backup.ps1 -WhatIf
  Checks everything, says what it would do, changes nothing.
.EXAMPLE
  .\cold-backup.ps1
  Makes the backup. The data folder is DATA_DIR in the file .env next to this script.
#>
[CmdletBinding(SupportsShouldProcess)]
param(
  [string] $DataDir,
  [string] $BackupRoot = "$HOME\ciso-backups",
  # Every container that uses the data folder, in the order in which they stop.
  [string[]] $Containers = @('ciso-guard-worker', 'ciso-guard-backend', 'ciso-guard-proxy'),
  # How long to wait until the app is healthy again.
  [int] $WaitSeconds = 300
)
$ErrorActionPreference = 'Stop'
$database = 'ciso-assistant.sqlite3'

function Say([string] $state, [string] $text) { Write-Host ('{0,-6}{1}' -f $state, $text) }

function Invoke-Docker {
  $ErrorActionPreference = 'Continue'
  $answer = & docker @args 2>&1
  if ($LASTEXITCODE -ne 0) { throw "docker $($args[0]) $($args[-1]): $answer" }
  $answer | Where-Object { $_ -isnot [Management.Automation.ErrorRecord] }
}

# Docker may write C:\data as /run/desktop/mnt/host/c/data or /host_mnt/c/data.
function Get-PlainPath([string] $path) {
  ($path -replace '/', '\' -replace '^\\(run\\desktop\\mnt\\host|host_mnt)\\([a-zA-Z])\\', '$2:\').TrimEnd('\')
}
function Test-Inside([string] $path, [string] $folder) { "$path\".StartsWith("$folder\", 'OrdinalIgnoreCase') }

function Get-Container([string] $name) {
  $format = '{{.Name}}|{{.State.Running}}|{{.Config.Image}} {{.Image}}|{{json .Mounts}}'
  $found, $running, $image, $mounts = "$(Invoke-Docker inspect --type container --format $format $name)" -split '\|', 4
  $folders = @((ConvertFrom-Json $mounts) | Where-Object { $_.Type -eq 'bind' } | ForEach-Object { Get-PlainPath $_.Source })
  [pscustomobject]@{
    Name = $found.TrimStart('/'); Running = $running -eq 'true'; Image = $image
    UsesData = @($folders | Where-Object { (Test-Inside $_ $DataDir) -or (Test-Inside $DataDir $_) }).Count -gt 0
  }
}

# One line per file, in the format of sha256sum.
function Get-Hashes([string] $folder) {
  @(Get-ChildItem -LiteralPath $folder -Recurse -Force -File | Sort-Object FullName | ForEach-Object {
      '{0} *db/{1}' -f (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.FullName.Substring($folder.Length + 1).Replace('\', '/') })
}

$checkDatabases = @'
import pathlib, sqlite3, sys
counted = {'iam_user': 'people', 'iam_folder': 'domains', 'core_complianceassessment': 'audits', 'core_requirementassessment': 'requirements in audits'}
for path in map(pathlib.Path, sys.argv[1:]):
    try:
        con = sqlite3.connect(path.as_uri() + '?mode=rw', uri=True)
        found = con.execute('PRAGMA integrity_check').fetchone()[0]
        if found != 'ok':
            sys.exit(f'{path.name} is damaged: {found}')
        text = 'no damage'
        if path.name == 'ciso-assistant.sqlite3':
            text += ', ' + ', '.join(f"{label} {con.execute('select count(*) from ' + table).fetchone()[0]}" for table, label in counted.items())
        con.close()
    except sqlite3.Error as error:
        sys.exit(f'{path.name} is damaged: {error}')
    print(f'{path.name}: {text}')
'@

$problem = $null
try {
  # 1. Check everything first, while the app still runs.
  if (-not $DataDir) {
    $line = Get-Content -LiteralPath "$PSScriptRoot\.env" | Where-Object { $_ -match '^\s*DATA_DIR\s*=' } | Select-Object -Last 1
    $DataDir = ($line -replace '^[^=]*=', '').Trim().Trim('"', "'")
    if (-not $DataDir) { throw "DATA_DIR is not set in $PSScriptRoot\.env" }
    if (-not [IO.Path]::IsPathRooted($DataDir)) { $DataDir = "$PSScriptRoot\$DataDir" }
  }
  $DataDir = (Resolve-Path -LiteralPath $DataDir).ProviderPath.TrimEnd('\')
  $BackupRoot = $PSCmdlet.GetUnresolvedProviderPathFromPSPath($BackupRoot).TrimEnd('\')
  if (-not (Test-Path -LiteralPath "$DataDir\$database")) { throw "There is no $database in $DataDir. Is this the right folder?" }
  if (Test-Inside $BackupRoot $DataDir) { throw "The target $BackupRoot is inside the data folder." }
  for ($folder = $BackupRoot; $folder; $folder = Split-Path $folder) {
    if (Test-Path -LiteralPath "$folder\.git") { throw "The target is inside the git repository $folder. The backup holds secret keys, so it must stay outside." }
  }
  & python -c 'import sqlite3'
  if ($LASTEXITCODE -ne 0) { throw 'Python does not run. It is needed to check the databases.' }
  $files = @(Get-ChildItem -LiteralPath $DataDir -Recurse -Force -File)
  $size = ($files | Measure-Object Length -Sum).Sum
  $free = (New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($BackupRoot))).AvailableFreeSpace
  if ($free -lt 2 * $size + 100MB) { throw "Not enough room for the backup: $([int]($free / 1MB)) MB free, $([int](2 * $size / 1MB + 100)) MB needed." }

  $named = @($Containers -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ } | ForEach-Object { Get-Container $_ })
  foreach ($container in $named) {
    if (-not $container.UsesData) { throw "$($container.Name) does not use $DataDir. Check the names of the containers." }
  }
  foreach ($id in Invoke-Docker ps --quiet --no-trunc) {
    $other = Get-Container $id
    if ($other.UsesData -and $named.Name -notcontains $other.Name) { throw "$($other.Name) is running and uses the same folder. Add it to -Containers, or stop it first." }
  }
  $running = @($named | Where-Object { $_.Running })
  $set = "$BackupRoot\$(Get-Date -Format 'yyyy-MM-dd_HHmmss')"; $work = "$set.unfinished"
  Say OK "Checked. The data folder holds $($files.Count) files, $([int]($size / 1MB)) MB. Running now: $($running.Name -join ', ')"

  if (-not $PSCmdlet.ShouldProcess("Stop $($running.Name -join ', '). Copy $DataDir to $set. Check the copy. Start the same containers again.", 'Go on?', 'Cold backup')) {
    Say OK 'Nothing was changed.'
    exit 0
  }

  try {
    # 2. Stop
    foreach ($container in $running) {
      Invoke-Docker stop -t 60 $container.Name | Out-Null
      Say OK "Stopped $($container.Name)"
    }

    # 3. Copy
    New-Item -ItemType Directory $work | Out-Null
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls $work /inheritance:r /grant:r "*${me}:(OI)(CI)F" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not close $work to other Windows users." }
    Copy-Item -LiteralPath $DataDir -Destination "$work\db" -Recurse -Force
    Say OK 'Copied'

    # 4. Check the copy
    $hashes = Get-Hashes "$work\db"
    $different = @(Compare-Object (Get-Hashes $DataDir) $hashes)
    if (-not $hashes -or $different) { throw "The copy differs from the data folder: $($different | Select-Object -First 1 -ExpandProperty InputObject)" }
    # When the app stops, SQLite moves the -wal file into the database and deletes it. No other file may go.
    $gone = @($files | Where-Object { $_.Name -notmatch '-(wal|shm)$' -and -not (Test-Path -LiteralPath ("$work\db" + $_.FullName.Substring($DataDir.Length))) })
    if ($gone) { throw "A file went away while the app stopped: $($gone[0].FullName)" }
    [IO.File]::WriteAllLines("$work\SHA256SUMS.txt", [string[]] $hashes)
    Say OK "All $($hashes.Count) files are equal: names and hashes"

    # Opening a database changes its files, so the check uses a second copy.
    New-Item -ItemType Directory "$work\check" | Out-Null
    Get-ChildItem -LiteralPath "$work\db" -File | Where-Object { $_.Name -match '\.(sqlite3|db)(-wal)?$' } | Copy-Item -Destination "$work\check"
    $databases = @(Get-ChildItem -LiteralPath "$work\check" -File | Where-Object { $_.Name -notmatch '-wal$' } | ForEach-Object { $_.FullName })
    $ErrorActionPreference = 'Continue'
    $answer = @($checkDatabases | & python - @databases 2>&1 | ForEach-Object { "$_" })
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { throw ($answer -join ' ') }
    $answer | ForEach-Object { Say OK $_ }
    Remove-Item -LiteralPath "$work\check" -Recurse -Force

    [IO.File]::WriteAllLines("$work\about.txt", [string[]] (@("Made: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')", "From: $DataDir") + $answer + ($named | ForEach-Object { "Container $($_.Name): $($_.Image)" })))
    Rename-Item -LiteralPath $work -NewName (Split-Path $set -Leaf)
  }
  catch { $problem = "$_"; Say FAIL $problem }
  finally {
    # 5. Start the same containers again, whatever happened above.
    [array]::Reverse($running)
    foreach ($container in $running) {
      try { Invoke-Docker start $container.Name | Out-Null; Say OK "Started $($container.Name)" }
      catch { $problem = "$_"; Say FAIL "$($container.Name) did not start. Start it by hand: docker start $($container.Name)" }
    }
  }

  $end = (Get-Date).AddSeconds($WaitSeconds)
  foreach ($container in $running) {
    do {
      $health = Invoke-Docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $container.Name
      $back = $health -in 'healthy', 'running'
      if (-not $back) { Start-Sleep -Seconds 1 }
    } until ($back -or (Get-Date) -gt $end)
    if (-not $back) { $problem = "$($container.Name) is not healthy after $WaitSeconds seconds, but: $health"; Say FAIL $problem }
  }
}
catch { $problem = "$_"; Say FAIL $problem }

if ($problem) { Say FAIL 'The backup did not end well. Read the FAIL lines above.'; exit 1 }
Say OK "The backup is good: $set"
exit 0
