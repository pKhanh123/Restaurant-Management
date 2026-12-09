# Creates an isolated, synthetic MySQL 8.4 database for forecast development.
# It never reads or modifies the project's normal DATABASE_URL.
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$localRoot = Join-Path $projectRoot '.local-tools'
$zip = Join-Path $localRoot 'mysql-8.4.13-winx64.zip'
$mysqlRoot = Join-Path $localRoot 'mysql'
$base = Join-Path $mysqlRoot 'mysql-8.4.13-winx64'
$server = Join-Path $base 'bin\mysqld.exe'
$client = Join-Path $base 'bin\mysql.exe'
$data = Join-Path $localRoot 'mysql-data'
$ini = Join-Path $localRoot 'mysql-demo.ini'
$demoEnv = Join-Path $localRoot 'forecast-demo.env'
$expectedMd5 = '7b94489d5524dea9b27097068bea25a8'
New-Item -ItemType Directory -Path $localRoot -Force | Out-Null

if (-not (Test-Path -LiteralPath $server)) {
  $hash = if (Test-Path -LiteralPath $zip) { (Get-FileHash -LiteralPath $zip -Algorithm MD5).Hash.ToLowerInvariant() } else { '' }
  if ($hash -ne $expectedMd5) {
    & curl.exe --location --fail --show-error --continue-at - --output $zip 'https://cdn.mysql.com/Downloads/MySQL-8.4/mysql-8.4.13-winx64.zip'
    if ($LASTEXITCODE -ne 0) { throw 'Download MySQL failed; rerun this script to resume.' }
  }
  $hash = (Get-FileHash -LiteralPath $zip -Algorithm MD5).Hash.ToLowerInvariant()
  if ($hash -ne $expectedMd5) { throw 'MySQL ZIP checksum mismatch; refusing to extract.' }
  Expand-Archive -LiteralPath $zip -DestinationPath $mysqlRoot -Force
  if (-not (Test-Path -LiteralPath $server)) { throw 'MySQL server executable missing after extraction.' }
}

if (-not (Test-Path -LiteralPath (Join-Path $data 'auto.cnf'))) {
  if ((Test-Path -LiteralPath $data) -and (Get-ChildItem -LiteralPath $data -Force | Select-Object -First 1)) {
    throw 'MySQL data directory exists but is not initialized; inspect it before retrying.'
  }
  & $server "--basedir=$base" "--datadir=$data" --initialize-insecure --console
  if ($LASTEXITCODE -ne 0) { throw 'MySQL initialization failed.' }
}

@"
[mysqld]
basedir=$($base.Replace('\','/'))
datadir=$($data.Replace('\','/'))
port=3307
bind-address=127.0.0.1
mysqlx=0
"@ | Set-Content -LiteralPath $ini -Encoding ascii

function Test-DemoPort {
  $socket = [Net.Sockets.TcpClient]::new()
  try { $socket.Connect('127.0.0.1', 3307); return $true }
  catch { return $false }
  finally { $socket.Dispose() }
}
if ((Test-DemoPort) -and -not (Test-Path -LiteralPath $demoEnv)) {
  throw 'Port 3307 is already occupied; refusing to provision an unknown MySQL server.'
}
if (-not (Test-DemoPort)) {
  Start-Process -FilePath $server -ArgumentList "--defaults-file=`"$ini`"" -WorkingDirectory $base -WindowStyle Hidden | Out-Null
  $ready = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Seconds 1
    if (Test-DemoPort) { $ready = $true; break }
  }
  if (-not $ready) { throw 'MySQL did not open 127.0.0.1:3307.' }
}

if (-not (Test-Path -LiteralPath $demoEnv)) {
  $rootPassword = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
  $demoPassword = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
  $sql = @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPassword';
CREATE DATABASE crispy_bite_forecast_demo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'forecast_demo'@'127.0.0.1' IDENTIFIED BY '$demoPassword';
GRANT ALL PRIVILEGES ON crispy_bite_forecast_demo.* TO 'forecast_demo'@'127.0.0.1';
"@
  $sql | & $client --protocol=tcp -h 127.0.0.1 -P 3307 -u root
  if ($LASTEXITCODE -ne 0) { throw 'MySQL demo database provisioning failed.' }
  Set-Content -LiteralPath (Join-Path $localRoot 'mysql-root-password.txt') -Value $rootPassword -Encoding ascii
  Set-Content -LiteralPath $demoEnv -Value "DATABASE_URL=mysql://forecast_demo:$demoPassword@127.0.0.1:3307/crispy_bite_forecast_demo" -Encoding ascii
}

$line = Get-Content -LiteralPath $demoEnv | Where-Object { $_ -like 'DATABASE_URL=*' } | Select-Object -First 1
if (-not $line) { throw 'Demo connection file is missing DATABASE_URL.' }
$env:DATABASE_URL = $line.Substring('DATABASE_URL='.Length)
if ([uri]$env:DATABASE_URL -and ([uri]$env:DATABASE_URL).AbsolutePath -ne '/crispy_bite_forecast_demo') { throw 'Unsafe demo DATABASE_URL.' }
Push-Location $projectRoot
try {
  & node node_modules\prisma\build\index.js migrate deploy --schema backend\prisma\schema.prisma
  if ($LASTEXITCODE -ne 0) { throw 'Prisma migration failed.' }
  & node node_modules\typescript\bin\tsc -p backend\tsconfig.json
  if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
  & node backend\dist\src\scripts\seed-forecast-demo.js
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic seed failed.' }
  & node backend\dist\src\scripts\forecast-data-audit.js
  if ($LASTEXITCODE -ne 0) { throw 'Forecast data audit failed.' }
  & node backend\dist\src\scripts\evaluate-forecast-demo.js
  if ($LASTEXITCODE -ne 0) { throw 'Forecast demo evaluation failed.' }
} finally { Pop-Location }
