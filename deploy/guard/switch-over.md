# Move the local app to guard

The app on this PC gets safe settings and guard, our own layer of rules. The version stays 4.5.0.
Your records stay as they are.

## What will be different

- The address stays <https://localhost:8443>, with the same certificate as before.
- Everybody needs a second factor, administrators too.
- The pages are built from this fork: the set-up page for the second factor, and the phone layout.
- Only the modules in `guard/profile.py` are on. The page "Experimental" still shows a link to the
  Questionnaire Autopilot. That one is shut and shows an error page.
- The app refuses a library update or an edit of a framework that would take away work in an audit.
  A domain cannot be deleted while other domains use its frameworks or controls for their work.
  A reference control cannot be deleted while applied controls are made from it.
- Backup and restore inside the app are shut. The script `cold-backup.ps1` takes their place.
- Nothing listens on port 8000 any more. The work on the phone app uses that port. If it still
  needs it, do parts 1 to 3 now and part 4 later.

You need Docker Desktop, Python, 3 GB of free memory and about 45 minutes. The old app is off for
about two minutes in part 2, and for good from part 4 on.

These steps were tried on a Linux machine with demo data, not on Windows. So part 3 is a rehearsal
with a copy.

Every script here writes one result per line. Each line starts with OK, INFO or FAIL, and the last
line is the result. **When a line starts with FAIL, stop and read it before you go on.**

## Before you start: build the pages

The pages come from `frontend/` in this fork. The build needs a Linux machine with Docker and 16 GB
of memory. It used 9 GB and took three minutes on a machine with 16 processors. With 4 GB it stops.
Never build on this PC.

1. Copy the folder there. Put your own machine in place of `name@linux`.

   ```bash
   cd ~/personal/ciso-guard
   tar -czf frontend.tar.gz --exclude=node_modules --exclude=frontend/.svelte-kit --exclude=frontend/build frontend
   scp frontend.tar.gz name@linux:
   ```

2. Build it there. The last line is the checksum of the result.

   ```bash
   ssh name@linux
   tar -xzf frontend.tar.gz
   docker build -t ciso-guard-frontend:4.5.0-1 frontend
   docker save ciso-guard-frontend:4.5.0-1 | gzip > frontend-image.tar.gz
   sha256sum frontend-image.tar.gz
   ```

3. Fetch the result into your home folder, and delete `frontend.tar.gz`. The second command must
   show the same checksum.

   ```bash
   scp name@linux:frontend-image.tar.gz ~/
   sha256sum ~/frontend-image.tar.gz
   ```

These are commands for Git Bash. All others in this guide are for PowerShell.

## Part 1: Put the files in place

Open PowerShell. Use this window for parts 1 to 3.

```powershell
$old = "$HOME\personal\ciso-assistant-community"
$new = "$HOME\personal\ciso-guard"
$live = "$HOME\ciso-guard-live"
Test-Path $live
```

The answer must be `False`. If it is `True`, this part was done before: go to "A newer guard" below.

```powershell
New-Item -ItemType Directory $live | Out-Null
Copy-Item "$new\deploy\guard\*" $live -Recurse
Copy-Item "$new\backend\guard" $live -Recurse
Copy-Item "$live\.env.example" "$live\.env"
cd $live
```

Load the pages, and write into `.env` which ones to use:

```powershell
docker load -i "$HOME\frontend-image.tar.gz"
Add-Content .env "FRONTEND_IMAGE=$(docker image inspect -f '{{.Id}}' ciso-guard-frontend:4.5.0-1)"
```

## Part 2: Back up the old app

First a look only. It checks everything and changes nothing.

```powershell
.\cold-backup.ps1 -DataDir "$old\db" -Containers huey,backend -WhatIf
```

Then the backup. It stops the old app, copies the data, checks the copy and starts the app again.

```powershell
.\cold-backup.ps1 -DataDir "$old\db" -Containers huey,backend
```

The last line must say "The backup is good". The next command finds its folder again:

```powershell
$backup = Split-Path (Get-ChildItem "$HOME\ciso-backups\*\about.txt" | Select-String "^From: .*ciso-assistant-community" | Select-Object -Last 1).Path
$backup
```

## Part 3: Rehearse with a copy

The new app starts beside the old one, on port 9443 and with a copy of the data. The two settings
count only in this window.

1. Make the copy. If it says that a rehearsal is already there, do step 8 first and then this step
   again.

   ```powershell
   $env:DATA_DIR = "./rehearsal"
   $env:PORT = "9443"
   & {
     if (Test-Path rehearsal) { throw "FAIL  A rehearsal is already there. Nothing was copied." }
     Copy-Item "$backup\db" rehearsal -Recurse -ErrorAction Stop
   }
   ```

2. Make the key that locks the second factors in the database. It becomes a file in the data
   folder. The command never replaces a key that is there.

   ```powershell
   docker compose run --rm --no-deps --entrypoint bash backend -c "set -C; umask 077; head -c 32 /dev/urandom | base64 > db/guard_mfa_key"
   ```

3. Start. This takes two to five minutes.

   ```powershell
   docker compose up -d --wait
   ```

4. Set the modules, and lock the second factors that are there already. Both commands end with a
   line that starts with OK. Other lines before it are normal.

   ```powershell
   docker exec ciso-guard-backend python manage.py apply_profile
   docker exec ciso-guard-backend python manage.py encrypt_mfa_secrets
   ```

5. Check. The last line must say that all checks passed.

   ```powershell
   python check_stack.py
   ```

   The INFO line counts people, domains, audits and requirements. The backup has the same numbers:

   ```powershell
   Get-Content "$backup\about.txt"
   ```

6. Sign in at <https://localhost:9443>. If your account has a second factor, the app asks for the
   code as before. If not, it leads you to the set-up page. Type your password again, choose the
   authenticator app, type its code and save the recovery codes. Do not take a security key: it
   works only with a certificate that the browser trusts, and only at one address.

   If the set-up page comes although you have a second factor, your browser was still signed in from
   before. Choose "Log out" there, and sign in again with the code.

7. Look at one audit, one risk and one file of evidence.

8. End the rehearsal. Remove its entry from your authenticator app as well.

   ```powershell
   docker compose down
   Remove-Item rehearsal -Recurse -Force
   ```

9. Close this window.

If something was wrong, nothing is lost. The old app still runs with its own data.

## Part 4: Switch over

Close the phone work first. Its proxy uses the same address, and its backend goes away.

1. Open a new PowerShell window.

   ```powershell
   $old = "$HOME\personal\ciso-assistant-community"
   $live = "$HOME\ciso-guard-live"
   cd $live
   ```

2. Make a fresh backup. The second line finds its folder.

   ```powershell
   .\cold-backup.ps1 -DataDir "$old\db" -Containers huey,backend
   $backup = Split-Path (Get-ChildItem "$HOME\ciso-backups\*\about.txt" | Select-String "^From: .*ciso-assistant-community" | Select-Object -Last 1).Path
   ```

3. Stop the old app. The first line keeps it from coming back when the PC restarts.

   ```powershell
   docker update --restart=no backend huey frontend caddy qdrant
   docker stop huey backend frontend caddy qdrant mobile-https-proxy
   ```

4. Move the data. No answer means that it worked. From now on the old app cannot open it by
   mistake. If Windows says that the folder is in use, quit Docker Desktop, run the command again
   and start Docker Desktop.

   ```powershell
   [IO.Directory]::Move("$old\db", "$live\db")
   ```

5. The same five commands as in the rehearsal: make the key, start, set the modules, lock the second
   factors, check.

   ```powershell
   docker compose run --rm --no-deps --entrypoint bash backend -c "set -C; umask 077; head -c 32 /dev/urandom | base64 > db/guard_mfa_key"
   docker compose up -d --wait
   docker exec ciso-guard-backend python manage.py apply_profile
   docker exec ciso-guard-backend python manage.py encrypt_mfa_secrets
   python check_stack.py
   ```

6. Sign in at <https://localhost:8443>. If you have no second factor yet, the app leads you to the
   set-up page, as in the rehearsal.

7. Keep your recovery codes away from this PC. The set-up page shows them once. If you had a second
   factor before, you find them in your profile, under Settings.

8. Make a first backup of the new app. It holds the new key too.

   ```powershell
   .\cold-backup.ps1
   ```

## The way back

Never run `docker compose up` in the old folder. It fetches the newest version, and that changes the
database for good. The commands below start the old containers as they were.

Open a new PowerShell window. The last line shows the last backup of the old app.

```powershell
$old = "$HOME\personal\ciso-assistant-community"
$live = "$HOME\ciso-guard-live"
$backup = Split-Path (Get-ChildItem "$HOME\ciso-backups\*\about.txt" | Select-String "^From: .*ciso-assistant-community" | Select-Object -Last 1).Path
cd $live
$backup
```

**Way 1: back to the backup.** For the first hour, when nothing new was typed. The data of the new
app stays in `$live\db`.

```powershell
docker compose down
& {
  $ErrorActionPreference = "Stop"
  if (Test-Path "$old\db") { throw "FAIL  The old folder has data already. Nothing was changed." }
  Copy-Item "$backup\db" "$old\db" -Recurse
  docker update --restart=always backend huey frontend
  docker update --restart=unless-stopped caddy qdrant
  docker start backend huey frontend caddy
}
```

**Way 2: keep what was typed since.** The old app cannot read the locked second factors. So remove
them first, once for each person who has one. This works also when the new app does not start, and
without the key file.

```powershell
docker compose down
docker compose run --rm --no-deps --entrypoint python backend manage.py reset_mfa name@example.org
```

Go on only when a line starts with OK. If not, use way 1. Then move the data and start the old app:

```powershell
& {
  $ErrorActionPreference = "Stop"
  [IO.Directory]::Move("$live\db", "$old\db")
  docker update --restart=always backend huey frontend
  docker update --restart=unless-stopped caddy qdrant
  docker start backend huey frontend caddy
}
```

If Windows says that the folder is in use, nothing was moved or started. Quit Docker Desktop, start it
again and repeat the second block.

If you moved the data too early, the old app shows an error after the code. Then stop it, move the
data back, and begin way 2 again:

```text
docker update --restart=no backend huey frontend caddy qdrant
docker stop huey backend frontend caddy
[IO.Directory]::Move("$old\db", "$live\db")
```

Then sign in with the password, set up a second factor again, and switch the modules you need on
under Settings.

In both ways `caddy` answers at <https://localhost:8443>. If the phone work uses that address, start
`mobile-https-proxy` in its place.

## Later

Open a PowerShell window for any of these.

```powershell
$new = "$HOME\personal\ciso-guard"
$live = "$HOME\ciso-guard-live"
cd $live
```

**Backup.** The app is off for about two minutes. The backup holds secret keys. It stays on this PC,
so copy it to an encrypted disk as well.

```powershell
.\cold-backup.ps1
```

**Put a backup back.** This takes the newest one. For another one, set `$backup` to its folder. A
backup from before the switch-over has no key for the second factors. In that case run the five
commands of part 4, step 5, in place of the third block.

```powershell
$backup = (Get-ChildItem "$HOME\ciso-backups" -Directory | Where-Object Name -NotLike *.unfinished | Sort-Object Name | Select-Object -Last 1).FullName
docker compose down
```

The data of now moves aside, and the backup takes its place:

```powershell
& {
  $ErrorActionPreference = "Stop"
  [IO.Directory]::Move("$live\db", "$live\db-until-$(Get-Date -Format yyyy-MM-dd_HHmmss)")
  Copy-Item "$backup\db" "$live\db" -Recurse
  "OK    The backup is in place"
}
```

Go on **only when it says OK**. If Windows says that the folder is in use, nothing was put back. Quit
Docker Desktop, start it again and repeat this block.

```powershell
docker compose up -d --wait
python check_stack.py
Get-Content "$backup\about.txt"
```

The INFO line and the last command must show the same numbers.

**A newer guard.** Make a backup, then look at what is new. The first command shows it. If Windows
says that the folder is in use, nothing was changed: quit Docker Desktop, start it again and repeat
the block.

```powershell
git -c core.autocrlf=false diff --no-index --stat "$live\guard" "$new\backend\guard"
docker compose down
& {
  $ErrorActionPreference = "Stop"
  [IO.Directory]::Move("$live\guard", "$live\guard-until-$(Get-Date -Format yyyy-MM-dd_HHmmss)")
  Copy-Item "$new\backend\guard" $live -Recurse
}
docker compose up -d --wait
docker exec ciso-guard-backend python manage.py apply_profile
python check_stack.py
```

To go back, run `docker compose down`, rename the folders the other way round and repeat the last
three lines.

**Newer pages.** Build them as in "Before you start", with a new number such as `4.5.0-2`, and load
the file. Then change the line `FRONTEND_IMAGE=` in `.env` to the answer of the second command:

```text
docker load -i "$HOME\frontend-image.tar.gz"
docker image inspect -f "{{.Id}}" ciso-guard-frontend:4.5.0-2
docker compose up -d --wait
```

**Lost phone.** Use a recovery code. If there is none, `reset_mfa` removes the second factor and
ends all sessions of that person. The next sign-in needs the password only, and then a new set-up.

```powershell
docker exec ciso-guard-backend python manage.py reset_mfa name@example.org
```

**The key file is lost.** The app does not start, and its log says `guard.E006`. Take the file from the
newest backup that has it:

```powershell
$keys = Get-ChildItem "$HOME\ciso-backups\*\db\guard_mfa_key" | Where-Object FullName -NotLike *.unfinished* | Sort-Object FullName
if (-not (Test-Path db\guard_mfa_key)) { Copy-Item ($keys | Select-Object -Last 1).FullName db }
docker compose up -d --wait
docker exec ciso-guard-backend python manage.py encrypt_mfa_secrets
```

If no backup has it, nobody can use the old second factors any more. Make a new key with the first
command of part 4, step 5, and run the last two lines above. The last one names the people whose second
factor used the old key. Run `reset_mfa` from "Lost phone" for each of them. They sign in with the
password and set up a second factor again. Then make a backup.

**The app does not start.** Guard checks itself first and says in one line what is wrong:

```powershell
docker logs ciso-guard-backend 2>&1 | Select-String "guard:"
```

**The PC is short of memory.** The three web processes need most of it. Set `GUNICORN_WORKERS=2` in
`.env`, then run `docker compose up -d --wait`.
