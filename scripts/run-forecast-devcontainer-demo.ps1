# Replays the fixed 2026-12-01..07 SYN- scenario in a dedicated Docker MySQL database.
# Never resets or seeds crispy_bite_dev or crispy_bite_test.
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$localRoot = Join-Path $projectRoot '.local-tools'
$resultRoot = Join-Path $localRoot 'forecast-results'
$app = 'restaurant-management_devcontainer-app-1'
$mysql = 'restaurant-management_devcontainer-mysql-1'

function Assert-DockerSuccess([string]$step) {
  if ($LASTEXITCODE -ne 0) { throw "$step failed with exit code $LASTEXITCODE" }
}

Push-Location $projectRoot
try {
  New-Item -ItemType Directory -Path $resultRoot -Force | Out-Null
  $running = @(& docker ps --format '{{.Names}}')
  Assert-DockerSuccess 'Docker container lookup'
  if ($running -notcontains $app -or $running -notcontains $mysql) {
    throw 'Start the Restaurant-Management Dev Container and healthy MySQL service first.'
  }

  $sql = @'
CREATE DATABASE IF NOT EXISTS `crispy_bite_forecast_demo` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON `crispy_bite_forecast_demo`.* TO 'crispy_bite'@'%';
FLUSH PRIVILEGES;
'@
  $sql | & docker exec -i $mysql sh -lc 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'
  Assert-DockerSuccess 'Isolated demo database setup'

  $demoCommand = 'export DATABASE_URL="${DATABASE_URL%/*}/crispy_bite_forecast_demo"; '
  & docker exec -w /workspace $app sh -lc ($demoCommand + 'node node_modules/prisma/build/index.js migrate deploy --schema backend/prisma/schema.prisma')
  Assert-DockerSuccess 'Demo Prisma migration'
  & docker exec -w /workspace $app npm run build --workspace=backend
  Assert-DockerSuccess 'Backend build'
  & docker exec -w /workspace $app sh -lc ($demoCommand + 'node backend/dist/src/scripts/seed-forecast-demo.js')
  Assert-DockerSuccess 'SYN- sales seed'

  $auditText = & docker exec -w /workspace $app sh -lc ($demoCommand + 'node backend/dist/src/scripts/forecast-data-audit.js')
  Assert-DockerSuccess 'Synthetic data audit'
  $audit = ($auditText -join "`n") | ConvertFrom-Json
  if ($audit.source -ne 'synthetic_demo_database' -or $audit.orders -ne 3365 -or $audit.syntheticOrders -ne 3365 -or $audit.observedSalesDays -ne 224) {
    throw 'The demo data audit did not match the expected isolated SYN- fixture.'
  }

  $baselineText = & docker exec -w /workspace $app sh -lc ($demoCommand + 'node backend/dist/src/scripts/evaluate-forecast-demo.js')
  Assert-DockerSuccess 'Baseline and ingredient demo'
  ($baselineText -join "`n") | Set-Content -LiteralPath (Join-Path $resultRoot 'synthetic-docker-demo.json') -Encoding utf8

  $panelText = & docker exec -w /workspace $app sh -lc ($demoCommand + 'node backend/dist/src/scripts/export-forecast-demo-panel.js')
  Assert-DockerSuccess 'As-of fold export'
  ($panelText -join "`n") | Set-Content -LiteralPath (Join-Path $resultRoot 'synthetic-docker-panel.json') -Encoding utf8

  & docker build -t crispy-bite-forecast-ml:local -f backend/forecast-ml/Dockerfile backend/forecast-ml
  Assert-DockerSuccess 'Pinned ML image build and integrity tests'
  $mlText = & docker run --rm --mount "type=bind,source=$localRoot,target=/data" --entrypoint python crispy-bite-forecast-ml:local /opt/forecast/evaluate_synthetic.py /data/forecast-results/synthetic-docker-panel.json --predictions-out /data/forecast-results/synthetic-docker-ml-predictions.csv
  Assert-DockerSuccess 'Synthetic ML backtest'
  ($mlText -join "`n") | Set-Content -LiteralPath (Join-Path $resultRoot 'synthetic-docker-ml-summary.json') -Encoding utf8

  $suggestText = & docker exec -w /workspace $app sh -lc ($demoCommand + 'node backend/dist/src/scripts/suggest-forecast-demo-ml.js /workspace/.local-tools/forecast-results/synthetic-docker-ml-summary.json')
  Assert-DockerSuccess 'Read-only ML ingredient suggestions'
  ($suggestText -join "`n") | Set-Content -LiteralPath (Join-Path $resultRoot 'synthetic-docker-ml-procurement.json') -Encoding utf8
  $ml = ($mlText -join "`n") | ConvertFrom-Json
  $suggestions = ($suggestText -join "`n") | ConvertFrom-Json
  [pscustomobject]@{
    Source = $audit.source
    CompletedOrders = $audit.completedOrders
    CancelledOrders = $audit.cancelledOrders
    CompletedReturnLines = $audit.completedReturnLines
    SalesDays = $audit.observedSalesDays
    SelectedDemoModel = $ml.selectedForDemo
    MlTestWape = $ml.reports.random_forest_global_v1.test.wape
    BestBaselineTestWape = $ml.reports.($ml.bestBaselineOnTest).test.wape
    ForecastDates = $suggestions.forecastDays -join ', '
    IngredientSuggestions = $suggestions.procurement.suggestions.Count
    ArtifactDirectory = $resultRoot
  } | Format-List
} finally {
  Pop-Location
}
