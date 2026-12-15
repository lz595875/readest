# Personal Readest update channel

The control branch builds official stable tags with the existing cloud-sync patch.
The build-time updater script changes only the update endpoints/public key and
adds signature verification before Android installation. The original main
branch is untouched. Both stable and nightly choices in this build resolve to
the personal stable release; no official update artifact is used.

## One-time signing setup (Windows PowerShell)

Install Node.js, JDK (keytool), and GitHub CLI (gh). Run gh auth login if needed.
Create and back up both keys locally, outside the repository. Do not send them
in chat or commit them to GitHub.

```powershell
$repo = "lz595875/readest"
$dir = Join-Path $HOME ".readest-personal-keys"
New-Item -ItemType Directory -Force $dir | Out-Null
npx --yes @tauri-apps/cli@2.10.1 signer generate -w "$dir/updater.key"
keytool -genkeypair -keystore "$dir/android.jks" -alias personal-readest -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Readest Personal"
Get-Content -Raw "$dir/updater.key" | gh secret set TAURI_SIGNING_PRIVATE_KEY --repo $repo
gh variable set PERSONAL_UPDATER_PUBLIC_KEY --repo $repo --body ((Get-Content -Raw "$dir/updater.key.pub").Trim())
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo $repo
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$dir/android.jks")) | gh secret set ANDROID_KEY_BASE64 --repo $repo
gh secret set ANDROID_KEY_ALIAS --repo $repo --body personal-readest
gh secret set ANDROID_KEY_PASSWORD --repo $repo
```

Use the actual updater key password when prompted for
TAURI_SIGNING_PRIVATE_KEY_PASSWORD, and the Android keystore password for
ANDROID_KEY_PASSWORD (use the same Android store and key password). Keep a
secure offline backup. Never regenerate keys for routine updates.

Enable Actions in the fork and set the default branch to personal-cloud-sync
for scheduled runs. Then run the Personal cloud sync builds workflow manually
on that branch. The first successfully built version must be installed
manually. Existing official Android installations use a different certificate:
back up data before uninstalling them. Subsequent personal versions must use
the same Android application signing key and same Tauri update key.

The workflow refuses to build unsigned temporary Android releases, checks
both artifact signatures against the configured public key before publication,
and publishes the release only after both platforms build successfully. A
published release is never overwritten automatically. A failed draft may need
manual cleanup before retrying. Windows installers have Tauri updater
signatures, not commercial Authenticode certificates.

See [Tauri updater documentation](https://v2.tauri.app/plugin/updater/).
