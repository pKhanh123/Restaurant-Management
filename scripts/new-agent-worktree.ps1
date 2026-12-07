param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-z0-9]+(?:-[a-z0-9]+)*$')]
  [string]$Name
)

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repoRootOutput = & git -c "safe.directory=$repoRoot" -C $repoRoot rev-parse --show-toplevel 2>$null
if ($LASTEXITCODE -ne 0 -or -not $repoRootOutput) {
  throw 'Run this script inside the Git repository.'
}
if (-not [IO.Path]::GetFullPath($repoRootOutput.Trim()).Equals($repoRoot, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'The script must live in the repository scripts directory.'
}

$branch = "codex/$Name"
$worktreeRoot = Join-Path $repoRoot '.worktrees'
$target = [IO.Path]::GetFullPath((Join-Path $worktreeRoot $Name))
$safeRoot = [IO.Path]::GetFullPath($worktreeRoot) + [IO.Path]::DirectorySeparatorChar
if (-not $target.StartsWith($safeRoot, [StringComparison]::OrdinalIgnoreCase)) {
  throw "Worktree target is outside the allowed directory: $target"
}
if (Test-Path -LiteralPath $target) {
  throw "Worktree path already exists: $target"
}

# Scope the ownership exception to this repository and these Git calls.
& git -c "safe.directory=$repoRoot" show-ref --verify --quiet "refs/heads/$branch"
if ($LASTEXITCODE -eq 0) {
  throw "Branch already exists: $branch"
}

New-Item -ItemType Directory -Path $worktreeRoot -Force | Out-Null
& git -c "safe.directory=$repoRoot" worktree add -b $branch -- $target HEAD
if ($LASTEXITCODE -ne 0) {
  throw "Could not create worktree for $branch"
}

Write-Output "Created $branch at $target"
Write-Output 'The new worktree starts from HEAD; uncommitted changes in the original worktree are not copied.'
