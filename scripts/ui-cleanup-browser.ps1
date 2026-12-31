param(
  [string]$Label = "after",
  [string]$Evidence = "",
  [switch]$Strict,
  [string]$BrowserPath = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$candidates = @(
  $BrowserPath,
  $env:BROWSER_PATH,
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) }
$browser = $candidates | Select-Object -First 1
if (-not $browser) { throw "No local Edge/Chrome executable found for headless QA." }

if (-not $Evidence) { $Evidence = "evidence/ui-cleanup/$Label" }
$evidenceDir = Join-Path $root "evidence\ui-cleanup"
New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null
$profileDir = Join-Path $evidenceDir ("browser-profile-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $profileDir -Force | Out-Null

$stderrLog = Join-Path $evidenceDir "browser-stderr-$Label.log"
$browserArgs = @(
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-crash-reporter",
  "--disable-breakpad",
  "--no-first-run",
  "--disable-extensions",
  "--remote-debugging-port=0",
  "--user-data-dir=$profileDir",
  "--remote-allow-origins=*",
  "--window-size=1280,900",
  "about:blank"
)
$process = $null
$exitCode = 1
try {
  $process = Start-Process -FilePath $browser -ArgumentList $browserArgs -PassThru -RedirectStandardError $stderrLog
  $deadline = (Get-Date).AddSeconds(20)
  $ready = $false
  $portFile = Join-Path $profileDir "DevToolsActivePort"
  while ((Get-Date) -lt $deadline) {
    if ($process.HasExited) { break }
    if (Test-Path $portFile) {
      $ready = $true
      break
    }
    Start-Sleep -Milliseconds 150
  }
  if (-not $ready) {
    $detail = if (Test-Path $stderrLog) { Get-Content $stderrLog -Tail 20 | Out-String } else { "" }
    throw "Headless browser did not expose a page target (exited=$($process.HasExited)). $detail"
  }
  $port = [int](Get-Content $portFile -TotalCount 1)

  $qaArgs = @("scripts/ui-cleanup-qa.ts", "--label", $Label, "--evidence", $Evidence, "--cdp-url", "http://127.0.0.1:$port")
  if ($Strict) { $qaArgs += "--strict" }
  & node @qaArgs
  $exitCode = $LASTEXITCODE
} finally {
  if ($process -and -not $process.HasExited) {
    & taskkill.exe /PID $process.Id /T /F *> $null
  }
  Start-Sleep -Milliseconds 300
  try {
    Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction Stop
  } catch {
    Write-Warning "Could not remove temporary headless browser profile: $profileDir"
  }
}
exit $exitCode
