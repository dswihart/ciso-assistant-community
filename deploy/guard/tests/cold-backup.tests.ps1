# Tests for cold-backup.ps1. They use a pretend "docker" and temporary folders:
# no container and no real data is touched.
#   pwsh -NoProfile -File deploy/guard/tests/cold-backup.tests.ps1
$ErrorActionPreference = 'Stop'
$script = Join-Path (Split-Path $PSScriptRoot) 'cold-backup.ps1'
$shell = (Get-Process -Id $PID).Path
$root = Join-Path ([IO.Path]::GetTempPath()) ("cold backup test " + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory "$root\bin" | Out-Null
$failed = 0; $passed = 0

# The pretend docker. Each container is a file "<name>.json" in the folder FAKE_DOCKER.
Set-Content "$root\bin\docker.ps1" -Encoding ascii -Value @'
$dir = $env:FAKE_DOCKER
Add-Content "$dir\log.txt" ($args -join ' ')
$verb = $args[0]; $name = $args[-1]; $file = "$dir\$name.json"
if ($env:FAKE_FAIL -and ("$verb $name" -like $env:FAKE_FAIL)) { [Console]::Error.WriteLine("pretend failure of $verb $name"); exit 1 }
switch ($verb) {
  'version' { '29.0.0'; exit 0 }
  'ps' { Get-ChildItem $dir -Filter *.json | Where-Object { (Get-Content $_.FullName -Raw | ConvertFrom-Json).Running } | ForEach-Object { $_.BaseName }; exit 0 }
  default {
    if (-not (Test-Path $file)) { [Console]::Error.WriteLine("Error: No such container: $name"); exit 1 }
    $c = Get-Content $file -Raw | ConvertFrom-Json
    if ($verb -eq 'inspect') {
      if ("$args" -match 'Health') { $c.Health; exit 0 }
      @($name, "$($c.Running)".ToLower(), 'sha256:pretend', (ConvertTo-Json @($c.Mounts) -Compress)) -join '|'; exit 0
    }
    if ($verb -eq 'stop' -and $name -eq 'app-web' -and $env:FAKE_STOP) { & python -c $env:FAKE_STOP $c.Mounts[0].Source }
    if ($verb -in 'stop', 'start') { $c.Running = ($verb -eq 'start'); $c | ConvertTo-Json -Depth 5 | Set-Content $file; $name; exit 0 }
    [Console]::Error.WriteLine("pretend docker does not know $verb"); exit 1
  }
}
'@
$env:PATH = "$root\bin;$env:PATH"
$env:DOCKER_HOST = 'tcp://127.0.0.1:1'   # the real docker could not reach anything, even by mistake
if ((Get-Command docker).Source -ne "$root\bin\docker.ps1") { throw 'the pretend docker is not first in PATH' }

function Add-Container([string] $name, [bool] $running, [string] $source = "$d\app data", [string] $health = 'healthy') {
  @{ Running = $running; Health = $health; Mounts = @(@{ Type = 'bind'; Source = $source; Destination = '/code/db' }) } |
    ConvertTo-Json -Depth 5 | Set-Content "$d\docker\$name.json"
}
function New-Case([string] $name) {
  $script:case = $name; $script:d = "$root\$name"; $env:FAKE_FAIL = $null; $env:FAKE_STOP = $null; $env:FAKE_DOCKER = "$d\docker"
  New-Item -ItemType Directory "$d\docker", "$d\app data\caddy\locks", "$d\app data\attachments" | Out-Null
  [IO.File]::WriteAllText("$d\app data\django_secret_key", 'pretend-key')
  [IO.File]::WriteAllText("$d\app data\attachments\report [1].txt", 'evidence')
  # two databases in WAL mode whose newest rows are only in the -wal file
  @'
import os, shutil, sqlite3, sys
d = sys.argv[1]
for name in ('ciso-assistant.sqlite3', 'huey.db'):
    live = os.path.join(d, 'live-' + name)
    con = sqlite3.connect(live, isolation_level=None)
    con.execute('PRAGMA journal_mode=WAL')
    con.execute('PRAGMA wal_autocheckpoint=0')
    for t in ('iam_user', 'iam_folder', 'core_complianceassessment', 'core_requirementassessment'):
        con.execute(f'create table {t} (id integer primary key, note text)')
    con.execute('PRAGMA wal_checkpoint(TRUNCATE)')
    con.executemany('insert into iam_user (note) values (?)', [('x' * 500,)] * 700)
    for end in ('', '-wal', '-shm'):
        shutil.copyfile(live + end, os.path.join(d, name + end))
    con.close()
    os.remove(live)
'@ | python - "$d\app data"
  if ($LASTEXITCODE) { throw 'could not make the test database' }
  Add-Container 'app-worker' $true; Add-Container 'app-web' $true
  Add-Container 'app-proxy' $false "$d\app data\caddy"; Add-Container 'other-db' $true 'C:\somewhere\else'
}
function Invoke-Script([string] $file, [string[]] $arguments) {
  $ErrorActionPreference = 'Continue'
  $script:out = (& $shell -NoProfile -ExecutionPolicy Bypass -File $file @arguments 2>&1 | Out-String); $script:code = $LASTEXITCODE
  $script:log = @(Get-Content "$d\docker\log.txt" -ErrorAction SilentlyContinue)
  $script:changes = @($log | Where-Object { $_ -match '^(stop|start)' })
  $script:sets = @(Get-ChildItem "$d\backups" -Directory -ErrorAction SilentlyContinue)
  $script:set = if ($sets) { $sets[0].FullName } else { "$d\none" }
}
function Invoke-Backup([string] $names = 'app-worker,app-web', [string[]] $more = @()) {
  Invoke-Script $script (@('-DataDir', "$d\app data", '-BackupRoot', "$d\backups", '-Containers', $names, '-WaitSeconds', '3') + $more)
}
function Test-Running([string] $name) { (Get-Content "$d\docker\$name.json" -Raw | ConvertFrom-Json).Running }
function Get-Tree([string] $folder) {
  @(Get-ChildItem -LiteralPath $folder -Recurse -Force -File -ErrorAction SilentlyContinue | ForEach-Object {
      $_.FullName.Substring($folder.Length) + ' ' + (Get-FileHash -LiteralPath $_.FullName).Hash } | Sort-Object)
}
function Check([string] $what, [bool] $good) {
  if ($good) { $script:passed++; Write-Host "OK    $case`: $what"; return }
  $script:failed++
  Write-Host "FAIL  $case`: $what`n--- exit code $code, output:`n$out--- docker calls:`n$($log -join "`n")`n---"
}

try {
  New-Case 'good'
  $before = Get-Tree "$d\app data"
  Invoke-Backup
  Check 'exit code 0, last line says OK' ($code -eq 0 -and ($out.Trim() -split "`n")[-1] -match '^OK')
  Check 'stops the named containers in this order, starts them in the other order' (($changes -join ';') -eq 'stop -t 60 app-worker;stop -t 60 app-web;start app-web;start app-worker')
  Check 'one finished set, named after date and time' ($sets.Count -eq 1 -and $sets[0].Name -match '^\d{4}-\d\d-\d\d_\d{6}$')
  Check 'every file is in the copy, unchanged, and nothing else' ($before.Count -eq 8 -and ($before -join ';') -eq ((Get-Tree "$set\db") -join ';'))
  Check 'the data folder itself is unchanged' (($before -join ';') -eq ((Get-Tree "$d\app data") -join ';'))
  Check 'empty folders are in the copy' (Test-Path "$set\db\caddy\locks")
  Check 'a list with one hash per file' (@(Get-Content "$set\SHA256SUMS.txt" -ErrorAction SilentlyContinue | Where-Object { $_ -cmatch '^[0-9a-f]{64} \*db/' }).Count -eq 8)
  Check 'rows that are only in the -wal file were read' ($out -match 'people 700')
  $acl = @((Get-Acl $set -ErrorAction SilentlyContinue).Access)
  Check 'only this Windows user can open the set' ($acl.Count -eq 1 -and $acl[0].IdentityReference.Value -eq [Security.Principal.WindowsIdentity]::GetCurrent().Name)
  Check 'the secret key is not in the output' ($out -notmatch 'pretend-key')
  Check 'other containers are left alone' (Test-Running 'other-db')

  # A real app closes its databases when it stops. Then SQLite moves the rows from the -wal file
  # into the database and deletes the -wal and -shm files.
  New-Case 'closes-its-databases'
  $env:FAKE_STOP = "import sqlite3, sys; [(c.execute('PRAGMA wal_checkpoint(TRUNCATE)').fetchall(), c.close()) for c in [sqlite3.connect(sys.argv[1] + '/' + n) for n in ('ciso-assistant.sqlite3', 'huey.db')]]"
  Invoke-Backup
  Check 'the -wal and -shm files are gone' (@(Get-ChildItem "$d\app data" -File | Where-Object { $_.Name -match '-(wal|shm)$' }).Count -eq 0)
  Check 'the backup is good and has the newest rows' ($code -eq 0 -and $out -match 'people 700' -and $sets.Count -eq 1 -and $sets[0].Name -notmatch 'unfinished')

  New-Case 'loses-a-file'
  $env:FAKE_STOP = "import os, sys; os.remove(sys.argv[1] + '/django_secret_key')"
  Invoke-Backup
  Check 'any other file that goes away is reported' ($code -ne 0 -and $out -match 'FAIL.*django_secret_key' -and $sets[0].Name -match '\.unfinished$')

  New-Case 'whatif'
  Invoke-Backup -more '-WhatIf'
  Check 'exit code 0' ($code -eq 0)
  Check 'nothing is stopped, nothing is written' ($changes.Count -eq 0 -and -not (Test-Path "$d\backups"))
  Check 'says what it would do' ($out -match 'app-worker' -and $out -match [regex]::Escape("$d\backups"))

  New-Case 'was-off'
  Invoke-Backup 'app-worker,app-web,app-proxy'
  Check 'a container that was off before stays off' ($code -eq 0 -and -not (Test-Running 'app-proxy') -and (Test-Running 'app-web') -and (Test-Running 'app-worker'))

  New-Case 'copy-fails'
  $lock = [IO.File]::Open("$d\app data\huey.db", 'Open', 'ReadWrite', 'None')
  try { Invoke-Backup } finally { $lock.Close() }
  Check 'exit code is not 0, last line says FAIL' ($code -ne 0 -and ($out.Trim() -split "`n")[-1] -match '^FAIL')
  Check 'the containers were stopped and run again' ($changes.Count -eq 4 -and (Test-Running 'app-web') -and (Test-Running 'app-worker'))
  Check 'the set is marked as unfinished' ($sets.Count -eq 1 -and $sets[0].Name -match '\.unfinished$')

  New-Case 'damaged'
  $f = [IO.File]::Open("$d\app data\ciso-assistant.sqlite3-wal", 'Open', 'ReadWrite'); $f.SetLength(0); $f.Close()
  $f = [IO.File]::Open("$d\app data\ciso-assistant.sqlite3", 'Open', 'ReadWrite'); $f.Position = 4096; $f.Write((New-Object byte[] 4096), 0, 4096); $f.Close()
  Invoke-Backup
  Check 'a damaged database is refused' ($code -ne 0 -and $out -match 'FAIL.*ciso-assistant.sqlite3' -and $sets[0].Name -match '\.unfinished$')
  Check 'the containers were stopped and run again' ($changes.Count -eq 4 -and (Test-Running 'app-web') -and (Test-Running 'app-worker'))

  New-Case 'stop-fails'
  $env:FAKE_FAIL = 'stop app-web'
  Invoke-Backup
  Check 'no copy is made' ($code -ne 0 -and $changes.Count -gt 0 -and @(Get-ChildItem "$d\backups" -Recurse -Filter '*.sqlite3' -ErrorAction SilentlyContinue).Count -eq 0)
  Check 'the containers run again' ((Test-Running 'app-web') -and (Test-Running 'app-worker'))

  New-Case 'start-fails'
  $env:FAKE_FAIL = 'start app-web'
  Invoke-Backup
  Check 'says which one, and still starts the other' ($code -ne 0 -and $out -match 'FAIL.*app-web' -and (Test-Running 'app-worker'))

  New-Case 'not-healthy'
  Add-Container 'app-web' $true "$d\app data" 'starting'
  Invoke-Backup
  Check 'says that the app did not come back' ($code -ne 0 -and $changes.Count -eq 4 -and $out -match 'FAIL.*app-web')

  # All of these must be refused before anything is stopped.
  New-Case 'other-user'
  Add-Container 'old-web' $true
  Invoke-Backup
  Check 'another running container uses the folder' ($code -ne 0 -and $out -match 'FAIL.*old-web' -and $changes.Count -eq 0)
  New-Case 'wrong-name'
  Invoke-Backup 'app-worker,app-wbe'
  Check 'a name that does not exist' ($code -ne 0 -and $out -match 'FAIL.*app-wbe' -and $changes.Count -eq 0)
  New-Case 'not-its-folder'
  Invoke-Backup 'app-web,other-db'
  Check 'a container that does not use the folder' ($code -ne 0 -and $out -match 'FAIL.*other-db' -and $changes.Count -eq 0)
  New-Case 'in-a-repository'
  New-Item -ItemType Directory "$d\.git" | Out-Null
  Invoke-Backup
  Check 'a target inside a git repository' ($code -ne 0 -and $out -match 'FAIL.*git' -and $changes.Count -eq 0)
  New-Case 'inside-itself'
  Invoke-Script $script '-DataDir', "$d\app data", '-BackupRoot', "$d\app data\backups", '-Containers', 'app-worker,app-web'
  Check 'a target inside the data folder' ($code -ne 0 -and $out -match 'FAIL.*inside' -and $changes.Count -eq 0 -and -not (Test-Path "$d\app data\backups"))
  New-Case 'no-database'
  Remove-Item "$d\app data\ciso-assistant.sqlite3*"
  Invoke-Backup
  Check 'a folder without the database' ($code -ne 0 -and $out -match 'FAIL.*ciso-assistant.sqlite3' -and $changes.Count -eq 0)

  New-Case 'from-env-file'
  Copy-Item $script "$d\cold-backup.ps1"
  Set-Content "$d\.env" "# DATA_DIR=C:/wrong`nDATA_DIR=$("$d\app data" -replace '\\', '/')`nPORT=8443"
  Invoke-Script "$d\cold-backup.ps1" '-BackupRoot', "$d\backups", '-Containers', 'app-worker,app-web'
  Check 'the folder is read from .env next to the script' ($code -eq 0 -and (Test-Path "$set\db\ciso-assistant.sqlite3"))
}
finally { Remove-Item -Recurse -Force $root }
Write-Host "$passed passed, $failed failed"
exit [int]($failed -gt 0)
