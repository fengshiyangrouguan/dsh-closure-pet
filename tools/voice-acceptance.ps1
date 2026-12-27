# Windows PowerShell 5.1 / PowerShell 7. No profile writes in Check mode.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Check','Start','Rollback','RollbackBeforeVoice')] [string]$Action,
  [string]$DshExe = 'D:\software\deepseek harness\DeepSeek Harness.exe',
  [string]$DshHome = $(if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }),
  [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$homeDir = (Resolve-Path -LiteralPath $DshHome).Path
$desktop = Join-Path $homeDir 'profiles\desktop'
$active = Join-Path $homeDir 'closure-voice-backup'
$files = @('package.json','pnpm-lock.yaml')
$pnpm = (Get-Command pnpm.cmd,pnpm.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (!$pnpm) { throw 'pnpm.cmd or pnpm.exe not found. Open a terminal with pnpm on PATH.' }
function Invoke-PackageManager {
  & $pnpm @args
  if ($LASTEXITCODE -ne 0) { throw "pnpm failed: $LASTEXITCODE" }
}
function Hash($file) { (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash }
function Restore-Profile {
  foreach ($name in $files) {
    $backup = Join-Path $active $name
    if ((Hash $backup) -ne (Get-Content -LiteralPath "$backup.sha256" -Raw).Trim()) { throw "Invalid backup: $name" }
  }
  foreach ($name in $files) { Copy-Item -LiteralPath (Join-Path $active $name) -Destination (Join-Path $desktop $name) -Force }
  Invoke-PackageManager install --frozen-lockfile --ignore-scripts
  Rename-Item -LiteralPath $active -NewName ('closure-voice-restored-' + [guid]::NewGuid().ToString('N'))
  Write-Host 'Original profile restored. Start DSH normally.'
}
Push-Location -LiteralPath $desktop
try {
  Write-Host "Profile: $desktop | pnpm: $pnpm"
  Invoke-PackageManager --version
  $fixture = $NoLaunch -and $homeDir.StartsWith([IO.Path]::GetTempPath() + 'pet-profile-', [StringComparison]::OrdinalIgnoreCase)
  if (!$fixture -and $Action -ne 'Check' -and (Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)) {
    throw 'Exit DeepSeek Harness (including tray) before switching or restoring.'
  }
  if ($Action -eq 'RollbackBeforeVoice') {
    if (Test-Path -LiteralPath $active) { throw 'Use Rollback for an active script backup.' }
    $oldPkg = Get-Content package.before-voice.json -Raw -Encoding UTF8 | ConvertFrom-Json
    $current = Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($oldPkg.dependencies.'dsh-closure-pet' -notlike 'github:*' -or
        $current.dependencies.'dsh-closure-pet' -ne ('link:' + $repo.Replace('\','/'))) {
      throw 'Expected original GitHub dependency and current local checkout.'
    }
    Get-Item -LiteralPath 'pnpm-lock.before-voice.yaml' | Out-Null
    $snapshot = Join-Path $homeDir ('closure-voice-linked-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $snapshot | Out-Null
    foreach ($name in $files) { Copy-Item -LiteralPath $name -Destination $snapshot }
    Write-Host "Linked profile snapshot: $snapshot"
    Copy-Item -LiteralPath 'package.before-voice.json' -Destination 'package.json' -Force
    Copy-Item -LiteralPath 'pnpm-lock.before-voice.yaml' -Destination 'pnpm-lock.yaml' -Force
    Invoke-PackageManager install --frozen-lockfile --ignore-scripts
    return
  }
  if ($Action -eq 'Rollback') { Restore-Profile; return }
  if (Test-Path -LiteralPath $active) { throw "Backup exists. Roll back first: $active" }
  foreach ($name in $files) { Get-Item -LiteralPath $name | Out-Null }
  $pkg = Get-Content -LiteralPath 'package.json' -Encoding UTF8 -Raw | ConvertFrom-Json
  if (!$pkg.dependencies.'dsh-closure-pet' -or $pkg.dsh.profile.bundles -notcontains 'dsh-closure-pet') {
    throw 'This helper requires an existing dsh-closure-pet desktop profile.'
  }
  $link = 'link:' + $repo.Replace('\','/')
  if ($Action -eq 'Start' -and $pkg.dependencies.'dsh-closure-pet' -eq $link) { throw 'Profile already linked.' }
  foreach ($item in 'lib\client.js','lib\voice\real.js','runtime\cosyvoice\supervisor.ps1') {
    Get-Item -LiteralPath (Join-Path $repo $item) | Out-Null
  }
  if (!$NoLaunch) {
    Get-Command conda.exe | Out-Null
    foreach ($item in $DshExe,'D:\ClosureVoice\closure-voice-engine\env\python.exe','D:\ClosureVoice\closure-voice-engine\cache\verify.ok') {
      Get-Item -LiteralPath $item | Out-Null
    }
  }
  Write-Host "Current: $($pkg.dependencies.'dsh-closure-pet') | Target: $link"
  if ($Action -eq 'Check') { return }
  New-Item -ItemType Directory -Path $active | Out-Null
  foreach ($name in $files) {
    $backup = Join-Path $active $name
    Copy-Item -LiteralPath $name -Destination $backup
    $hash = Hash $name
    if ($hash -ne (Hash $backup)) { throw "Backup failed: $name" }
    Set-Content -LiteralPath "$backup.sha256" -Value $hash -Encoding ASCII
  }
  try {
    $pkg.dependencies.'dsh-closure-pet' = $link
    [IO.File]::WriteAllText((Join-Path $desktop 'package.json'), ($pkg | ConvertTo-Json -Depth 100), [Text.UTF8Encoding]::new($false))
    Invoke-PackageManager install --no-frozen-lockfile --ignore-scripts
    $dest = Join-Path $desktop 'node_modules\dsh-closure-pet'
    if ((Hash "$dest\lib\client.js") -ne (Hash "$repo\lib\client.js")) { throw 'Client mismatch' }
    if (!$NoLaunch) {
      $oldMode = $env:DSH_CLOSURE_VOICE_ENGINE
      $oldHome = $env:DSH_HOME
      try {
        $env:DSH_HOME = $homeDir
        $env:DSH_CLOSURE_VOICE_ENGINE = 'conda'
        Start-Process -FilePath $DshExe -WorkingDirectory (Split-Path $DshExe -Parent)
      } finally { $env:DSH_CLOSURE_VOICE_ENGINE = $oldMode; $env:DSH_HOME = $oldHome }
    }
  } catch {
    $failure = $_
    Write-Warning 'Switch failed. Restoring saved profile.'
    Restore-Profile
    throw $failure
  }
} finally { Pop-Location }
