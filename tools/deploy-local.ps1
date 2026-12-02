param(
  [string]$Server = "root@8.166.135.9",
  [string]$Key = "A:\dsh-deploy-key"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root "dist"
$node = "C:\Users\50180\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

Write-Host "[deploy] building frontend locally..."
Push-Location $root
try {
  & $node "$root\node_modules\typescript\bin\tsc" --noEmit
  if ($LASTEXITCODE -ne 0) { throw "typescript check failed" }
  & $node "$root\node_modules\vite\bin\vite.js" build
  if ($LASTEXITCODE -ne 0) { throw "vite build failed" }
} finally {
  Pop-Location
}

Write-Host "[deploy] uploading server..."
& scp -i $Key -o BatchMode=yes -o ConnectTimeout=15 "$root\server\index.js" "$root\server\db.js" "${Server}:/opt/devforge/server/"
if ($LASTEXITCODE -ne 0) { throw "server upload failed" }

Write-Host "[deploy] uploading dist..."
& ssh -i $Key -o BatchMode=yes -o ConnectTimeout=15 $Server "rm -rf /opt/devforge/dist-next && mkdir -p /opt/devforge/dist-next"
if ($LASTEXITCODE -ne 0) { throw "remote prepare failed" }
& scp -i $Key -o BatchMode=yes -o ConnectTimeout=15 -r "$dist\." "${Server}:/opt/devforge/dist-next/"
if ($LASTEXITCODE -ne 0) { throw "upload failed" }

Write-Host "[deploy] switching release..."
$remote = @"
set -e
cd /opt/devforge
if [ -d dist ]; then mv dist dist-old-$stamp; fi
mv dist-next dist
systemctl restart devforge
ok=0
for i in `$(seq 1 30); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ "`$ok" != "1" ]; then
  echo "health check failed; rolling back"
  rm -rf dist
  if [ -d dist-old-$stamp ]; then mv dist-old-$stamp dist; fi
  systemctl restart devforge
  exit 1
fi
rm -rf dist-old-$stamp
echo "deployed $stamp"
"@
$remote = $remote -replace "`r", ""
$remote | & ssh -i $Key -o BatchMode=yes -o ConnectTimeout=20 $Server "bash -s"
if ($LASTEXITCODE -ne 0) { throw "remote deploy failed" }

Write-Host "[deploy] done"
