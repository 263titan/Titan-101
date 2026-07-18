<#
.SYNOPSIS
    Titan Production Suite - Developer Environment Setup

.DESCRIPTION
    Validates prerequisites, installs dependencies, builds shared libraries,
    checks port availability, builds Rust engines, and runs lint.

    Safe to run multiple times (idempotent).

.EXAMPLE
    .\scripts\setup-dev.ps1
    .\scripts\setup-dev.ps1 -SkipBuild -SkipLint
#>
[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [switch]$SkipLint,
    [switch]$SkipEngineBuild,
    [switch]$SkipPortCheck
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path $PSScriptRoot -Parent

# -- Helpers -------------------------------------------------------------------

function Write-Header {
    param([string]$Text)
    Write-Host ""
    Write-Host ("=" * 70) -ForegroundColor DarkGray
    Write-Host "  $Text" -ForegroundColor Cyan
    Write-Host ("=" * 70) -ForegroundColor DarkGray
}

function Write-Pass {
    param([string]$Text)
    Write-Host "  [PASS] " -ForegroundColor Green -NoNewline
    Write-Host $Text
}

function Write-Fail {
    param([string]$Text)
    Write-Host "  [FAIL] " -ForegroundColor Red -NoNewline
    Write-Host $Text
}

function Write-Warn {
    param([string]$Text)
    Write-Host "  [WARN] " -ForegroundColor Yellow -NoNewline
    Write-Host $Text
}

function Write-Info {
    param([string]$Text)
    Write-Host "  [INFO] " -ForegroundColor Cyan -NoNewline
    Write-Host $Text
}

function Write-Skip {
    param([string]$Text)
    Write-Host "  [SKIP] " -ForegroundColor DarkYellow -NoNewline
    Write-Host $Text
}

function Test-CommandExists {
    param([string]$Command)
    $null -ne (Get-Command $Command -ErrorAction SilentlyContinue)
}

function Get-MajorMinor {
    param([string]$Text)
    if ($Text -match '(\d+)\.(\d+)') {
        return @{ Major = [int]$Matches[1]; Minor = [int]$Matches[2] }
    }
    return @{ Major = 0; Minor = 0 }
}

# -- State tracking ------------------------------------------------------------

$script:ExitCode   = 0
$script:PassCount  = 0
$script:FailCount  = 0
$script:WarnCount  = 0

# -- Port table (SERVICE_PORTS from libs/common + extras) ----------------------

$ServicePortMap = [ordered]@{
    "TitanFlow"          = 50051
    "DeviceSync"         = 50052
    "TruePath"           = 50053
    "PlotVision"         = 50054
    "ColorVision"        = 50055
    "FontSrv"            = 50056
    "ProductionIntel"    = 50057
    "ImportAuthority"    = 50060
    "CertAuthority"      = 50061
    "AppearanceAuth"     = 50063
    "SyncTrace"          = 50070
    "SyncTraceWS"        = 50071
    "UpdateServer"       = 50080
    "CloudSync"          = 8080
    "WebPortal"          = 3000
}

# ==============================================================================
#  1. PREREQUISITES
# ==============================================================================

Write-Header "Step 1/7 - Validating Prerequisites"

# --- Node.js (>=20) ---
if (Test-CommandExists "node") {
    $nodeVer = (node --version 2>$null) -replace '^v', ''
    $nv = Get-MajorMinor $nodeVer
    if ($nv.Major -ge 20) {
        Write-Pass "Node.js v$nodeVer (>=20)"
    } else {
        Write-Fail "Node.js v$nodeVer found but >=20 required"
        $script:FailCount++
    }
} else {
    Write-Fail "Node.js not found - install from https://nodejs.org"
    $script:FailCount++
}

# --- Yarn (>=4) ---
if (Test-CommandExists "yarn") {
    $yarnVer = (yarn --version 2>$null) -replace '^v', ''
    $yv = Get-MajorMinor $yarnVer
    if ($yv.Major -ge 4) {
        Write-Pass "Yarn v$yarnVer (>=4)"
    } else {
        Write-Fail "Yarn v$yarnVer found but >=4 required (this repo uses Yarn 4.1.1)"
        $script:FailCount++
    }
} else {
    Write-Fail "Yarn not found - install via: npm install -g yarn"
    $script:FailCount++
}

# --- Git ---
if (Test-CommandExists "git") {
    $gitVer = (git --version 2>$null) -replace '^git version ', ''
    Write-Pass "Git v$gitVer"
} else {
    Write-Fail "Git not found - install from https://git-scm.com"
    $script:FailCount++
}

# --- Rust toolchain (cargo / rustc) ---
$HasRust = $false
if (Test-CommandExists "cargo") {
    $cargoVer = (cargo --version 2>$null) -replace '^cargo ', ''
    Write-Pass "Cargo $cargoVer"
    $HasRust = $true
} else {
    Write-Warn "Cargo not found - Rust engine builds will be skipped"
    $script:WarnCount++
}

if (Test-CommandExists "rustc") {
    $rustcVer = (rustc --version 2>$null) -replace '^rustc ', ''
    Write-Pass "Rustc $rustcVer"
    $HasRust = $true
} else {
    if (-not $HasRust) {
        Write-Warn "Rustc not found - install via: https://rustup.rs"
    }
}

# --- .env file ---
$envFile = Join-Path $RepoRoot ".env"
$envExample = Join-Path $RepoRoot ".env.example"
if (Test-Path $envFile) {
    Write-Pass ".env file exists"
} elseif (Test-Path $envExample) {
    Write-Warn ".env not found - copying from .env.example"
    Copy-Item $envExample $envFile
    $script:WarnCount++
} else {
    Write-Warn "No .env or .env.example found"
    $script:WarnCount++
}

if ($script:FailCount -gt 0) {
    Write-Host ""
    Write-Host "  Fix the prerequisite failures above before continuing." -ForegroundColor Red
    exit 1
}

# ==============================================================================
#  2. YARN INSTALL
# ==============================================================================

Write-Header "Step 2/7 - Installing Dependencies (yarn install)"

Push-Location $RepoRoot
try {
    $installStart = Get-Date
    $output = yarn install 2>&1
    $exitCode = $LASTEXITCODE
    $installElapsed = ((Get-Date) - $installStart).TotalSeconds

    if ($exitCode -eq 0) {
        Write-Pass "yarn install completed in $([math]::Round($installElapsed, 1))s"
    } else {
        Write-Fail "yarn install failed (exit code $exitCode)"
        $script:FailCount++
        $script:ExitCode = 1
    }
} finally {
    Pop-Location
}

# ==============================================================================
#  3. BUILD SHARED LIBRARIES
# ==============================================================================

if (-not $SkipBuild) {
    Write-Header "Step 3/7 - Building Shared Libraries"

    $LibOrder = @(
        "libs/common",
        "libs/database",
        "libs/networking",
        "libs/certification",
        "libs/ui",
        "libs/framework"
    )

    Push-Location $RepoRoot
    try {
        foreach ($lib in $LibOrder) {
            $libDir = Join-Path $RepoRoot $lib
            $pkgJson = Join-Path $libDir "package.json"
            if (-not (Test-Path $pkgJson)) {
                Write-Skip "$lib - no package.json"
                continue
            }

            $libStart = Get-Date
            $output = yarn workspace ("@titan/" + (Split-Path $lib -Leaf)) build 2>&1
            $exitCode = $LASTEXITCODE
            $libElapsed = ((Get-Date) - $libStart).TotalSeconds

            if ($exitCode -eq 0) {
                Write-Pass "$lib built in $([math]::Round($libElapsed, 1))s"
            } else {
                Write-Fail "$lib build failed (exit code $exitCode)"
                $script:FailCount++
                $script:ExitCode = 1
            }
        }
    } finally {
        Pop-Location
    }
} else {
    Write-Header "Step 3/7 - Building Shared Libraries"
    Write-Skip "Skipped (-SkipBuild)"
}

# ==============================================================================
#  4. PORT AVAILABILITY CHECK
# ==============================================================================

if (-not $SkipPortCheck) {
    Write-Header "Step 4/7 - Checking Port Availability"

    $portIssues = 0
    foreach ($entry in $ServicePortMap.GetEnumerator()) {
        $svcName = $entry.Key
        $port    = $entry.Value

        $listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
                     Select-Object -First 1

        if ($listening) {
            $proc = Get-Process -Id $listening.OwningProcess -ErrorAction SilentlyContinue
            $procName = if ($proc) { $proc.ProcessName } else { "PID $($listening.OwningProcess)" }
            Write-Warn "$svcName (port $port) - IN USE by $procName"
            $portIssues++
        } else {
            Write-Pass "$svcName (port $port) - available"
        }
    }

    if ($portIssues -gt 0) {
        Write-Host ""
        Write-Warn "$portIssues port(s) already in use. Services may fail to start."
        Write-Info "This is expected if other services are already running."
        $script:WarnCount += $portIssues
    }
} else {
    Write-Header "Step 4/7 - Checking Port Availability"
    Write-Skip "Skipped (-SkipPortCheck)"
}

# ==============================================================================
#  5. BUILD RUST ENGINES (titankernel)
# ==============================================================================

Write-Header "Step 5/7 - Building Rust Engines"

$enginesDir = Join-Path $RepoRoot "engines"
$kernelDir  = Join-Path $enginesDir "titankernel"

if ($HasRust -and -not $SkipEngineBuild) {
    if (Test-Path $kernelDir) {
        $cargoToml = Join-Path $kernelDir "Cargo.toml"
        if (Test-Path $cargoToml) {
            $engineStart = Get-Date
            Push-Location $kernelDir
            try {
                $output = cargo build --release 2>&1
                $exitCode = $LASTEXITCODE
                $engineElapsed = ((Get-Date) - $engineStart).TotalSeconds

                if ($exitCode -eq 0) {
                    Write-Pass "titankernel built in $([math]::Round($engineElapsed, 1))s"
                } else {
                    Write-Fail "titankernel build failed (exit code $exitCode)"
                    $script:FailCount++
                    $script:ExitCode = 1
                }
            } finally {
                Pop-Location
            }
        } else {
            Write-Warn "engines/titankernel/Cargo.toml not found"
        }
    } else {
        Write-Warn "engines/titankernel directory not found"
    }

    # Build workspace (all engines)
    $workspaceCargo = Join-Path $RepoRoot "Cargo.toml"
    if (Test-Path $workspaceCargo) {
        $wsStart = Get-Date
        Push-Location $RepoRoot
        try {
            $output = cargo build --workspace --release 2>&1
            $exitCode = $LASTEXITCODE
            $wsElapsed = ((Get-Date) - $wsStart).TotalSeconds

            if ($exitCode -eq 0) {
                Write-Pass "Full engine workspace built in $([math]::Round($wsElapsed, 1))s"
            } else {
                Write-Fail "Engine workspace build failed (exit code $exitCode)"
                $script:FailCount++
                $script:ExitCode = 1
            }
        } finally {
            Pop-Location
        }
    }
} elseif ($SkipEngineBuild) {
    Write-Skip "Skipped (-SkipEngineBuild)"
} else {
    Write-Warn "Rust toolchain not available - skipping engine builds"
    Write-Info "Install Rust: https://rustup.rs"
}

# ==============================================================================
#  6. SERVICE SUMMARY
# ==============================================================================

Write-Header "Step 6/7 - Service Summary"

Write-Host ""
Write-Host "  Titan Production Suite Services" -ForegroundColor White
Write-Host "  $('-' * 60)" -ForegroundColor DarkGray
Write-Host ""

$services = @(
    @{ Name = "TitanFlow";        Port = 50051;  Type = "gRPC" },
    @{ Name = "DeviceSync";       Port = 50052;  Type = "gRPC" },
    @{ Name = "TruePath";         Port = 50053;  Type = "gRPC" },
    @{ Name = "PlotVision";       Port = 50054;  Type = "gRPC" },
    @{ Name = "ColorVision";      Port = 50055;  Type = "gRPC" },
    @{ Name = "FontSrv";          Port = 50056;  Type = "gRPC" },
    @{ Name = "ProductionIntel";  Port = 50057;  Type = "gRPC" },
    @{ Name = "ImportAuthority";  Port = 50060;  Type = "gRPC" },
    @{ Name = "CertAuthority";    Port = 50061;  Type = "gRPC" },
    @{ Name = "AppearanceAuth";   Port = 50063;  Type = "gRPC" },
    @{ Name = "SyncTrace";        Port = 50070;  Type = "gRPC" },
    @{ Name = "SyncTrace WS";     Port = 50071;  Type = "WS  " },
    @{ Name = "UpdateServer";     Port = 50080;  Type = "REST" },
    @{ Name = "CloudSync";        Port = 8080;   Type = "REST" },
    @{ Name = "WebPortal";        Port = 3000;   Type = "HTTP" }
)

foreach ($svc in $services) {
    $portStr = "$($svc.Port)".PadRight(5)
    $typeStr = "$($svc.Type)".PadRight(5)
    Write-Host "  " -NoNewline
    Write-Host "$portStr " -ForegroundColor Yellow -NoNewline
    Write-Host "$typeStr " -ForegroundColor DarkGray -NoNewline
    Write-Host "$($svc.Name)" -ForegroundColor White
}

Write-Host ""
Write-Host "  Start all services: " -NoNewline
Write-Host "yarn start:all" -ForegroundColor Cyan
Write-Host ""

# ==============================================================================
#  7. LINT CHECK
# ==============================================================================

if (-not $SkipLint) {
    Write-Header "Step 7/7 - Running Lint Check"

    Push-Location $RepoRoot
    try {
        $lintStart = Get-Date
        $output = yarn lint 2>&1
        $exitCode = $LASTEXITCODE
        $lintElapsed = ((Get-Date) - $lintStart).TotalSeconds

        if ($exitCode -eq 0) {
            Write-Pass "Lint passed in $([math]::Round($lintElapsed, 1))s"
        } else {
            Write-Fail "Lint found issues (exit code $exitCode)"
            Write-Info "Review the output above and fix errors before committing."
            $script:FailCount++
            $script:ExitCode = 1
        }
    } finally {
        Pop-Location
    }
} else {
    Write-Header "Step 7/7 - Running Lint Check"
    Write-Skip "Skipped (-SkipLint)"
}

# ==============================================================================
#  SUMMARY
# ==============================================================================

Write-Host ""
Write-Host ("=" * 70) -ForegroundColor DarkGray
Write-Host "  Setup Complete" -ForegroundColor Cyan
Write-Host ("=" * 70) -ForegroundColor DarkGray
Write-Host ""
Write-Host "  Passed:   $script:PassCount" -ForegroundColor Green
if ($script:FailCount -gt 0) {
    Write-Host "  Failed:   $script:FailCount" -ForegroundColor Red
} else {
    Write-Host "  Failed:   $script:FailCount" -ForegroundColor Green
}
if ($script:WarnCount -gt 0) {
    Write-Host "  Warnings: $script:WarnCount" -ForegroundColor Yellow
} else {
    Write-Host "  Warnings: $script:WarnCount" -ForegroundColor Green
}
Write-Host ""

if ($script:ExitCode -eq 0) {
    Write-Host "  Ready to develop! Try:" -ForegroundColor Green
    Write-Host "    yarn start:all          Start background services" -ForegroundColor White
    Write-Host "    yarn dev                Start the launcher in dev mode" -ForegroundColor White
    Write-Host "    yarn test               Run all tests" -ForegroundColor White
    Write-Host ""
} else {
    Write-Host "  Setup completed with errors. Fix the failures above and re-run:" -ForegroundColor Yellow
    Write-Host "    .\scripts\setup-dev.ps1" -ForegroundColor White
    Write-Host ""
}

exit $script:ExitCode
