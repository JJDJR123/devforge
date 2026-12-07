param(
  [string]$Server = $env:DEVFORGE_DEPLOY_SERVER,
  [string]$Key = $env:DEVFORGE_DEPLOY_KEY,
  [switch]$BuildOnly
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root "dist"
$activationScript = Join-Path $root "deploy/activate-local-release.sh"

if (-not $BuildOnly) {
  if ($Server -notmatch '^(?:[A-Za-z0-9_][A-Za-z0-9_-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*$') {
    throw "Specify -Server user@hostname (or set DEVFORGE_DEPLOY_SERVER)."
  }
  if (-not $Key -or -not (Test-Path -LiteralPath $Key -PathType Leaf)) {
    throw "Specify a valid -Key path (or set DEVFORGE_DEPLOY_KEY)."
  }
  $Key = (Resolve-Path -LiteralPath $Key).Path
}

function Invoke-DeployCommand {
  param([string]$Command, [string[]]$CommandArgs, [string]$Failure)
  # Native tools such as pnpm print normal status lines to stderr. Merge it so
  # ErrorActionPreference=Stop does not turn a successful build into a deploy error.
  & $Command @CommandArgs 2>&1
  if ($LASTEXITCODE -ne 0) { throw $Failure }
}

function Assert-ReleaseSource {
  param([string]$Commit)
  $head = git rev-parse HEAD
  if ($LASTEXITCODE -ne 0 -or $head -ne $Commit) { throw "Git HEAD changed during deployment." }
  $dirty = @(git status --porcelain --untracked-files=all -- server src public package.json pnpm-lock.yaml index.html vite.config.ts tsconfig.json)
  if ($LASTEXITCODE -ne 0 -or $dirty.Count) { throw "Commit application changes before building a deployment." }
}

$archive = $null
Push-Location $root
try {
  $commit = git rev-parse HEAD
  if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[0-9a-f]{40}$') { throw "Could not resolve Git HEAD." }
  Assert-ReleaseSource -Commit $commit
  $stamp = (Get-Date -Format "yyyyMMdd-HHmmss") + "-" + $commit.Substring(0, 8) + "-" + [Guid]::NewGuid().ToString("N").Substring(0, 8)

  Write-Host "[deploy] Building frontend for $commit..."
  Invoke-DeployCommand -Command pnpm -CommandArgs @("build") -Failure "Frontend build failed."
  Assert-ReleaseSource -Commit $commit

  $artifactDir = Join-Path "A:\Codex_GPT" "devforge-deploy"
  $null = New-Item -ItemType Directory -Path $artifactDir -Force
  $archive = Join-Path $artifactDir "server-$stamp.tar"
  Invoke-DeployCommand -Command git -CommandArgs @("archive", "--format=tar", "--output=$archive", $commit, "server") -Failure "Backend archive failed."

  if ($BuildOnly) {
    $contents = @(tar -tf $archive)
    if ($LASTEXITCODE -ne 0 -or "server/index.js" -notin $contents -or "server/resume.js" -notin $contents) {
      throw "Backend archive is missing required files."
    }
    Write-Host "[deploy] Local bundle verified. No remote connection was made."
    return
  }

  $sshArgs = @("-i", $Key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15")
  $remoteStage = "/opt/devforge/.deploy-$stamp"
  Write-Host "[deploy] Uploading staged frontend and backend..."
  Invoke-DeployCommand -Command ssh -CommandArgs ($sshArgs + @($Server, "mkdir -- '$remoteStage'")) -Failure "Could not create remote staging directory."
  Invoke-DeployCommand -Command scp -CommandArgs ($sshArgs + @($archive, "${Server}:${remoteStage}/server.tar")) -Failure "Backend upload failed."
  Invoke-DeployCommand -Command scp -CommandArgs ($sshArgs + @("-r", $dist, "${Server}:${remoteStage}/")) -Failure "Frontend upload failed."

  Write-Host "[deploy] Activating $stamp..."
  $remote = [IO.File]::ReadAllText($activationScript) -replace "`r", ""
  # PowerShell may still re-add CR when piping stdin on Windows. Strip it on
  # the remote side so bash does not receive CRLF line endings.
  $remote | & ssh @sshArgs $Server "tr -d '\r' | bash -s -- '$stamp'"
  if ($LASTEXITCODE -ne 0) { throw "Release activation failed. Check the remote output for rollback status." }
  Write-Host "[deploy] Deployed $commit."
} finally {
  Pop-Location
  if ($archive -and (Test-Path -LiteralPath $archive -PathType Leaf)) {
    Remove-Item -LiteralPath $archive
  }
}
