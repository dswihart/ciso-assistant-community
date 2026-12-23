# Runs every command of switch-over.md, in order, with a pretend "docker" and temporary folders.
# No container and no real data is touched.
#   pwsh -NoProfile -File deploy/guard/tests/switch-over.tests.ps1
# Also runs on Linux, as a user without special rights. There a small stand-in takes the place of
# cold-backup.ps1, which needs Windows, and "\" becomes "/".
$ErrorActionPreference = 'Stop'
$guard = Split-Path $PSScriptRoot
$repo = Split-Path (Split-Path $guard)
$shell = (Get-Process -Id $PID).Path
$root = Join-Path ([IO.Path]::GetTempPath()) ("switch over test " + [guid]::NewGuid().ToString('N').Substring(0, 8))
$linux = $IsLinux -eq $true
$old = "$root\personal\ciso-assistant-community"; $new = "$root\personal\ciso-guard"; $live = "$root\ciso-guard-live"
New-Item -ItemType Directory "$root\bin", "$root\docker" | Out-Null
$failed = 0; $passed = 0

# The pretend docker. Each container is a file "<name>.json" in the folder FAKE_DOCKER.
Set-Content "$root\bin\docker.ps1" -Encoding ascii -Value @'
$dir = $env:FAKE_DOCKER
Add-Content "$dir\log.txt" ($args -join ' ')
function Fail($text) { Add-Content "$dir\errors.txt" "docker $($args2 -join ' '): $text"; [Console]::Error.WriteLine($text); exit 1 }
function Load($name) { if (-not (Test-Path "$dir\$name.json")) { Fail "No such container: $name" }; Get-Content "$dir\$name.json" -Raw | ConvertFrom-Json }
function Save($name, $c) { ConvertTo-Json $c -Depth 5 | Set-Content "$dir\$name.json" }
$args2 = $args
if ($args[0] -eq 'compose') {
  if (-not (Test-Path docker-compose.guard.yml)) { Fail 'compose file not found' }
  $data = $env:DATA_DIR
  if (-not $data) { $data = (Get-Content .env | Where-Object { $_ -like 'DATA_DIR=*' }) -replace '^DATA_DIR=' }
  $data = [IO.Path]::GetFullPath((Join-Path (Get-Location).Path $data))
  if (-not (Select-String '^FRONTEND_IMAGE=sha256:0{64}$' .env)) { Fail 'FRONTEND_IMAGE is not set' }
  if ($args[1] -ne 'down' -and -not (Test-Path "$data\ciso-assistant.sqlite3")) { Fail "no data in $data" }
  switch ($args[1]) {
    'run' {
      if ("$($args[-3..-1])" -match 'manage.py reset_mfa \S+@') { "OK $($args[-1]): second factors removed"; exit 0 }
      if ("$args" -match 'manage.py end_sso( --remove-provider)?$') {
        if (-not (Test-Path guard/management/commands/end_sso.py)) { Fail 'this guard does not know end_sso' }
        if (Test-Path "$dir/ciso-guard-*.json") { Fail 'the app still runs' }
        'OK Nobody is signed in through the provider any more'; exit 0
      }
      if ($args[-1] -cne 'set -C; umask 077; head -c 32 /dev/urandom | base64 > db/guard_mfa_key') { Fail 'the shell command did not arrive in one piece' }
      if (Test-Path "$data\guard_mfa_key") { Fail 'cannot overwrite existing file' }
      Set-Content "$data\guard_mfa_key" 'pretend'
    }
    'up' {
      if (-not (Test-Path "$data\guard_mfa_key")) { Fail 'no key for second factors' }
      Start-Sleep -Seconds 1   # so that two backups never get the same name
      $uses = @{ backend = $data; worker = $data; proxy = "$data\caddy"; frontend = 'C:\none'; cache = 'C:\none' }
      foreach ($n in $uses.Keys) { Save "ciso-guard-$n" @{ Running = $true; Health = 'healthy'; Restart = 'unless-stopped'; Mounts = @(@{ Type = 'bind'; Source = $uses[$n] }) } }
    }
    'down' { Remove-Item "$dir\ciso-guard-*.json" }
    default { Fail 'unknown' }
  }
  exit 0
}
if ($args[0] -eq 'load') { if (-not (Test-Path $args[-1])) { Fail 'no such file' }; exit 0 }
if ($args[0] -eq 'image') { 'sha256:' + '0' * 64; exit 0 }
$names = @($args | Select-Object -Skip 1 | Where-Object { $_ -notmatch '^-|^\d+$|=' })
switch ($args[0]) {
  'ps' { Get-ChildItem $dir -Filter *.json | Where-Object { (Load $_.BaseName).Running } | ForEach-Object { $_.BaseName } }
  'inspect' {
    $c = Load $args[-1]
    if ("$args" -match 'Health') { $c.Health } else { @($args[-1], "$($c.Running)".ToLower(), 'pretend', (ConvertTo-Json @($c.Mounts) -Compress)) -join '|' }
  }
  'exec' { if (-not (Load $names[0]).Running) { Fail 'is not running' } }
  'logs' { Load $names[0] | Out-Null; 'guard: OK. The start check passed. Starting web.' }
  'update' { foreach ($n in $names) { $c = Load $n; $c.Restart = "$args" -replace '.*--restart=(\S+).*', '$1'; Save $n $c } }
  { $_ -in 'start', 'stop' } { foreach ($n in $names) { $c = Load $n; $c.Running = $args[0] -eq 'start'; Save $n $c; $n } }
  default { Fail 'unknown' }
}
exit 0
'@
$env:PATH = "$(Join-Path $root bin)$([IO.Path]::PathSeparator)$env:PATH"; $env:FAKE_DOCKER = "$root\docker"
$env:DOCKER_HOST = 'tcp://127.0.0.1:1'   # the real docker could not reach anything, even by mistake
$pretend = "$root\bin\docker.ps1"
if ($linux) { $pretend = "$root/bin/docker"; Set-Content $pretend "#!/bin/sh`nexec pwsh -NoProfile -File '$pretend.ps1' `"`$@`""; chmod +x $pretend }
if ((Get-Command docker).Source -ne $pretend) { throw 'the pretend docker is not first in PATH' }

# The commands of the guide by heading, for a home folder of our own.
$parts = @{}
foreach ($part in (Get-Content "$guard\switch-over.md" -Raw) -replace "`r" -split '(?m)^(?=## |\*\*)') {
  $code = [regex]::Matches($part, '(?ms)^( *)```powershell\n(.*?)^ *```') | ForEach-Object { $_.Groups[2].Value }
  if (-not $code) { continue }
  $code = ($code -join "`n# next block`n").Replace('$HOME', $root)
  # Linux hides files that start with a dot, and Copy-Item leaves out what is hidden.
  if ($linux) { $code = $code.Replace('\', '/').Replace('guard/*" $live -Recurse', 'guard/*" $live -Recurse -Force') }
  $parts[($part -split '\n|\.|:')[0].Trim('#', '*', ' ')] = $code
}
$standIn = @'
param([string] $DataDir = "$PSScriptRoot/db", [string[]] $Containers, [switch] $WhatIf)
if ($WhatIf) { exit 0 }
Start-Sleep -Seconds 1
$set = "$HOME/ciso-backups/$(Get-Date -Format 'yyyy-MM-dd_HHmmss')"
New-Item -ItemType Directory $set | Out-Null
Copy-Item $DataDir "$set/db" -Recurse
Set-Content "$set/about.txt" "From: $DataDir"
"OK    The backup is good: $set"
'@
function Invoke-Part([string[]] $names, [string] $breaks) {
  $text = (($names | ForEach-Object { if (-not $parts[$_]) { throw "The guide has no part $_" }; $parts[$_] }) -join "`n# next block`n")
  # A window goes on after most errors, up to the end of the block that was pasted. Then a person
  # sees the error and stops. The other runs stop at the first error, so that none is missed.
  if ($breaks) { $text = $text.Replace('# next block', 'if ($Error) { exit 1 }') + "`nif (`$Error) { exit 1 }" }
  else { $text = "`$ErrorActionPreference = 'Stop'`n$text" }
  [IO.File]::WriteAllText("$root/session.ps1", $text)
  Remove-Item "$root\docker\errors.txt", "$root\docker\log.txt" -ErrorAction SilentlyContinue
  $ErrorActionPreference = 'Continue'
  Push-Location $root; $script:out = & $shell -NoProfile -ExecutionPolicy Bypass -File "$root/session.ps1" 2>&1 | Out-String; $script:code = $LASTEXITCODE; Pop-Location
  $errors = "$(Get-Content "$root\docker\errors.txt" -Raw -ErrorAction SilentlyContinue)"
  if ($breaks) { Check "$($names -join ', '): stops and says why" ($code -ne 0 -and $out -match $breaks) "$errors$out"; return }
  Check "$($names -join ', '): every command works" ($code -eq 0 -and -not $errors -and $out -cnotmatch '(?m)^FAIL') "$errors$out"
}
# Nobody can move or rename a folder while a program holds it.
function Invoke-WithFolderInUse([string] $folder, [scriptblock] $run) {
  if ($linux) { $parent = Convert-Path (Split-Path $folder); chmod a-w $parent; try { & $run } finally { chmod u+w $parent } }
  else { $file = [IO.File]::Open((Get-ChildItem $folder -Recurse -File)[0].FullName, 'Open', 'Read', 'Read'); try { & $run } finally { $file.Close() } }
}
function Check([string] $what, [bool] $good, [string] $why) {
  if ($good) { $script:passed++; Write-Host "OK    $what" } else { $script:failed++; Write-Host "FAIL  $what`n$why" }
}
function Get-Tree([string] $folder) { (Get-ChildItem $folder -Recurse -Force -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName.Substring($folder.Length) + (Get-FileHash $_.FullName).Hash }) -join ';' }
function Get-State([string[]] $names) { ($names | ForEach-Object { $c = Get-Content "$root\docker\$_.json" -Raw | ConvertFrom-Json; "$_ $($c.Running) $($c.Restart)" }) -join ', ' }
function Reset-World {
  Get-ChildItem $root -Force | Where-Object { $_.Name -notin 'bin', 'docker' } | Remove-Item -Recurse -Force
  Get-ChildItem "$root\docker" | Remove-Item
  New-Item -ItemType Directory "$old\db\caddy\pki", "$new\deploy", "$new\backend" | Out-Null
  Copy-Item $guard "$new\deploy\guard" -Recurse; Copy-Item "$repo\backend\guard" "$new\backend\guard" -Recurse
  Set-Content "$root\frontend-image.tar.gz" 'pretend'
  $script = Convert-Path "$new\deploy\guard\cold-backup.ps1"
  $text = if ($linux) { $standIn } else { [IO.File]::ReadAllText($script) }
  Set-Content $script $text.Replace('$HOME', $root)
  Set-Content "$new\deploy\guard\check_stack.py" 'print("OK    pretend")'
  Set-Content "$old\db\django_secret_key" 'pretend-key'; Set-Content "$old\db\caddy\pki\root.crt" 'pretend'
  python -c "import sqlite3, sys; c = sqlite3.connect(sys.argv[1]); [c.execute(f'create table {t} (id integer)') for t in ('iam_user', 'iam_folder', 'core_complianceassessment', 'core_requirementassessment')]; c.commit()" "$(Convert-Path "$old\db")/ciso-assistant.sqlite3"
  foreach ($name in 'backend', 'huey', 'frontend', 'caddy', 'qdrant', 'mobile-https-proxy') {
    $mounts = @(if ($name -in 'backend', 'huey') { @{ Type = 'bind'; Source = "$old\db" } })
    @{ Running = $name -notin 'caddy', 'qdrant'; Restart = $(if ($name -in 'caddy', 'qdrant') { 'unless-stopped' } else { 'always' }); Health = 'healthy'; Mounts = $mounts } | ConvertTo-Json -Depth 5 | Set-Content "$root\docker\$name.json"
  }
  $script:data = Get-Tree "$old\db"
}

try {
  Reset-World
  Invoke-Part 'Part 1', 'Part 2', 'Part 3'
  Check 'the rehearsal leaves the old app and its data alone' ((Get-Tree "$old\db") -eq $data -and (Get-State backend, huey) -eq 'backend True always, huey True always') (Get-State backend, huey)
  Check 'the rehearsal cleans up' (-not (Test-Path "$live\rehearsal") -and -not (Test-Path "$live\db") -and -not (Test-Path "$root\docker\ciso-guard-*")) "$(Get-ChildItem $live)"

  Invoke-Part 'Part 4'
  Check 'the data has moved, and only the key is new' (-not (Test-Path "$old\db") -and ((Get-Tree "$live\db") -replace '[\\/]guard_mfa_key\w+;?') -eq $data) (Get-Tree "$live\db")
  Check 'the old app is off and stays off' ((Get-State backend, huey, frontend) -eq 'backend False no, huey False no, frontend False no') (Get-State backend, huey, frontend)
  $moved = Get-Tree "$live\db"

  Invoke-Part 'Later', 'Backup', 'Put a backup back', 'A newer guard', 'Lost phone', 'The app does not start'
  Check 'after all of these, the data is the same' ((Get-Tree "$live\db") -eq $moved) (Get-Tree "$live\db")

  $key = Get-Tree "$live\db"; Remove-Item "$live\db\guard_mfa_key"
  Invoke-Part 'Later', 'The key file is lost'
  Check 'a lost key file comes back from the backup' ((Get-Tree "$live\db") -eq $key) (Get-Tree "$live\db")
  Set-Content "$live\db\guard_mfa_key" 'another'; $other = Get-Tree "$live\db"
  Invoke-Part 'Later', 'The key file is lost'
  Check 'a key file that is there is never replaced' ((Get-Tree "$live\db") -eq $other) (Get-Tree "$live\db")
  Remove-Item "$live\db\guard_mfa_key"; Invoke-Part 'Later', 'The key file is lost'

  Set-Content "$live\db\new.txt" 'typed today'; $today = Get-Tree "$live\db"
  Invoke-WithFolderInUse "$live\db" { Invoke-Part 'Later', 'Put a backup back' -breaks 'denied|used by' }
  Check 'a folder in use: nothing is put back, nothing starts, the data stays' ((Get-Tree "$live\db") -eq $today -and -not (Test-Path "$live\db\db") -and -not (Test-Path "$root\docker\ciso-guard-*")) (Get-Tree "$live\db")
  Invoke-Part 'Later', 'Put a backup back'
  Check 'the second try puts it back' ((Get-Tree "$live\db") -eq $moved -and @(Get-ChildItem "$live\db-until-*" | Where-Object { (Get-Tree $_.FullName) -eq $today }).Count -eq 1) (Get-Tree "$live\db")
  Invoke-WithFolderInUse "$live\guard" { Invoke-Part 'Later', 'A newer guard' -breaks 'denied|used by' }
  Check 'a guard folder in use stays as it was' (-not (Test-Path "$live\guard\guard") -and (Test-Path "$live\guard\start.sh")) "$(Get-ChildItem "$live\guard")"
  $files = 'Caddyfile', 'check_stack.py', 'docker-compose.guard.yml'
  foreach ($file in $files) { Set-Content "$live\$file" 'older' }
  Add-Content "$live\.env" '# of before'; Set-Content "$live\guard\of-before.txt" 'older'
  $older = @(Get-Tree "$live\guard"; Get-Content "$live\.env" -Raw)
  Invoke-Part 'Later', 'A newer guard'
  $wrong = $files + 'sso.md', 'switch-over.md' | Where-Object { (Get-FileHash "$live\$_").Hash -ne (Get-FileHash "$new\deploy\guard\$_").Hash }
  Check 'a newer guard brings its Caddyfile, its check, its compose file and its guides' (-not $wrong) "$wrong"
  Check 'the newer guard brings its table, and nothing of the older one stays in its folder' ((Test-Path "$live\guard\migrations\0001_initial.py") -and -not (Test-Path "$live\guard\of-before.txt")) "$(Get-ChildItem "$live\guard")"
  Check 'the pages are named once in .env' (@(Get-Content "$live\.env" | Where-Object { $_ -match '^FRONTEND_IMAGE=sha256:0{64}$' }).Count -eq 1) "$(Get-Content "$live\.env" -Raw)"
  Check 'and keeps the older ones beside the older guard' (@(Get-ChildItem "$live\guard-until-*\Caddyfile" | Where-Object { (Get-Content $_.FullName) -eq 'older' }).Count -eq 1) "$(Get-ChildItem "$live\guard-until-*")"
  Add-Content "$live\.env" 'GUARD_SSO=on'; Set-Content "$live\db\new.txt" 'typed since'; $today = Get-Tree "$live\db"; $newer = Get-Tree "$live\guard"
  Invoke-WithFolderInUse "$live\guard" { Invoke-Part 'Later', 'Back to the older guard' -breaks 'denied|used by' }
  Check 'back with a folder in use: the newer guard stays whole' ((Get-Tree "$live\guard") -eq $newer -and -not (Test-Path "$live\guard\guard")) "$(Get-ChildItem "$live\guard")"
  Invoke-Part 'Later', 'Back to the older guard'
  Check 'sessions from the provider end before the older guard starts' ("$(Get-Content "$root\docker\log.txt")" -match 'compose down .*manage\.py end_sso .*compose up') "$(Get-Content "$root\docker\log.txt")"
  Check 'the older guard and its .env are back' ((Get-Tree "$live\guard") -eq $older[0] -and (Get-Content "$live\.env" -Raw) -eq $older[1]) "$(Get-Content "$live\.env" -Raw)"
  Check 'with its three files' (-not ($files | Where-Object { (Get-Content "$live\$_") -ne 'older' })) "$($files | ForEach-Object { Get-Content "$live\$_" -TotalCount 1 })"
  Check 'and what was typed since stays' ((Get-Tree "$live\db") -eq $today) (Get-Tree "$live\db")
  Remove-Item "$live\db\new.txt"; Get-ChildItem "$live\guard-until-*" | Remove-Item -Recurse -Force
  Invoke-Part 'Later', 'Back to the older guard' -breaks 'There is no older guard'
  Check 'without an older guard nothing moves' ((Get-Tree "$live\guard") -eq $older[0]) "$(Get-ChildItem $live)"

  Invoke-Part 'The way back', 'Way 1'
  Check 'way 1: the old app runs with the data of the backup, the new data stays' ((Get-Tree "$old\db") -eq $data -and (Get-Tree "$live\db") -eq $moved -and (Get-State backend, huey, frontend, caddy, qdrant) -eq 'backend True always, huey True always, frontend True always, caddy True unless-stopped, qdrant False unless-stopped') (Get-State backend, huey, frontend, caddy, qdrant)
  Invoke-Part 'The way back', 'Way 1' -breaks 'has data already'

  Reset-World
  $parts['an older rehearsal'] = 'New-Item -ItemType Directory rehearsal | Out-Null'
  Invoke-Part 'Part 1', 'Part 2', 'an older rehearsal', 'Part 3' -breaks 'already there'
  Check 'a rehearsal that is there is not mixed with a second one' (-not (Get-ChildItem "$live\rehearsal")) "$(Get-ChildItem "$live\rehearsal")"
  Invoke-Part 'Part 4'
  Invoke-WithFolderInUse "$live\db" { Invoke-Part 'The way back', 'Way 2' -breaks 'denied|used by' }
  Check 'way 2 with a folder in use: the old app does not start without its data' ((Get-State backend, huey) -eq 'backend False no, huey False no' -and -not (Test-Path "$old\db")) (Get-State backend, huey)
  Invoke-Part 'The way back', 'Way 2'
  Check 'way 2: the provider leaves the data before the old app gets it' ("$(Get-Content "$root\docker\log.txt")" -match 'compose down .*manage\.py end_sso --remove-provider .*manage\.py reset_mfa .*start backend') "$(Get-Content "$root\docker\log.txt")"
  Check 'way 2: the old app starts as before' ((Get-State backend, huey, frontend, caddy, qdrant) -eq 'backend True always, huey True always, frontend True always, caddy True unless-stopped, qdrant False unless-stopped') (Get-State backend, huey, frontend, caddy, qdrant)
  Check 'way 2: the old app runs with the data of the new one' (-not (Test-Path "$live\db") -and ((Get-Tree "$old\db") -replace '[\\/]guard_mfa_key\w+;?') -eq $data) (Get-Tree "$old\db")
}
finally { Set-Location $PSScriptRoot; Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue }
Write-Host "$passed passed, $failed failed"
exit [int]($failed -gt 0)
