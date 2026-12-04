param(
    [ValidateSet("amd64", "arm64", "386")]
    [string]$Arch = "amd64",
    [string]$Version = "",
    [switch]$SkipFrontend,
    [switch]$NoMihomoBundle,
    [string]$MihomoVersion = "v1.19.12"
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
Push-Location $RootDir

try {
    if (-not $Version) {
        $Version = (git describe --tags --always --dirty 2>$null)
        if (-not $Version) { $Version = "local" }
    }
    $VersionHash = (git rev-parse --short HEAD 2>$null)
    if (-not $VersionHash) { $VersionHash = "local" }

    if (-not $SkipFrontend) {
        Write-Host "[1/5] Building web-ui frontend..." -ForegroundColor Cyan
        Push-Location "web-ui"
        npm install
        npm run build
        Pop-Location

        Write-Host "[2/5] Packing embedded frontend archive..." -ForegroundColor Cyan
        New-Item -ItemType Directory -Force -Path "web/public/defaultTheme" | Out-Null
        Copy-Item "web-ui/komari-theme.json" "web/public/defaultTheme/komari-theme.json" -Force
        go run ./scripts/packdist -src web-ui/dist -out web/public/defaultTheme/dist.tar.zst
    } else {
        Write-Host "[1/5] Skipping frontend build (-SkipFrontend)" -ForegroundColor Yellow
    }

    $SysoFile = "rsrc_windows_$Arch.syso"
    Write-Host "[3/5] Generating Windows icon & DPI manifest resource ($SysoFile)..." -ForegroundColor Cyan
    go run github.com/akavel/rsrc@v0.10.2 `
        -arch $Arch `
        -ico web-ui/public/favicon.ico `
        -manifest assets/windows/pulsedeck.manifest `
        -o $SysoFile

    New-Item -ItemType Directory -Force -Path "dist" | Out-Null
    $ExeOut = "dist\PulseDeck-windows-$Arch.exe"

    Write-Host "[4/5] Compiling standalone Windows GUI EXE ($ExeOut)..." -ForegroundColor Cyan
    $env:CGO_ENABLED = "1"
    $env:GOOS = "windows"
    $env:GOARCH = $Arch
    $env:GIN_MODE = "release"
    $LdFlags = "-H=windowsgui -s -w -buildid= -extldflags=-Wl,--subsystem,windows -X github.com/komari-monitor/komari/utils.CurrentVersion=$Version -X github.com/komari-monitor/komari/utils.VersionHash=$VersionHash"

    go build -trimpath -tags "nomsgpack sqlite_omit_load_extension" -ldflags "$LdFlags" -o $ExeOut .
    Remove-Item -Force -ErrorAction SilentlyContinue $SysoFile

    $ExeItem = Get-Item $ExeOut
    Write-Host ("Built {0} ({1:N2} MB)" -f $ExeItem.FullName, ($ExeItem.Length / 1MB)) -ForegroundColor Green

    if (-not $NoMihomoBundle) {
        Write-Host "[5/5] Packaging portable ZIP with mihomo $MihomoVersion..." -ForegroundColor Cyan
        $MihomoArch = switch ($Arch) {
            "amd64" { "amd64-compatible" }
            "arm64" { "arm64" }
            "386"   { "386" }
        }
        $StageDir = Join-Path ([System.IO.Path]::GetTempPath()) ("pulsedeck-pkg-" + [guid]::NewGuid().ToString("N"))
        $PkgDir = Join-Path $StageDir "PulseDeck"
        New-Item -ItemType Directory -Force -Path (Join-Path $PkgDir "bin"), (Join-Path $PkgDir "licenses\mihomo") | Out-Null

        Copy-Item $ExeOut (Join-Path $PkgDir "PulseDeck.exe") -Force
        Copy-Item "LICENSE" (Join-Path $PkgDir "LICENSE") -Force
        Copy-Item "NOTICE" (Join-Path $PkgDir "NOTICE") -Force

        $MihomoZip = Join-Path $StageDir "mihomo.zip"
        $MihomoUrl = "https://github.com/MetaCubeX/mihomo/releases/download/$MihomoVersion/mihomo-windows-$MihomoArch-$MihomoVersion.zip"
        Invoke-WebRequest -Uri $MihomoUrl -OutFile $MihomoZip
        Expand-Archive -Path $MihomoZip -DestinationPath (Join-Path $StageDir "mihomo_extract") -Force
        $MihomoExe = Get-ChildItem -Path (Join-Path $StageDir "mihomo_extract") -Filter "mihomo*.exe" -Recurse | Select-Object -First 1
        if (-not $MihomoExe) {
            throw "Failed to locate mihomo*.exe in $MihomoUrl"
        }
        Copy-Item $MihomoExe.FullName (Join-Path $PkgDir "bin\mihomo.exe") -Force

        Invoke-WebRequest -Uri "https://raw.githubusercontent.com/MetaCubeX/mihomo/$MihomoVersion/LICENSE" -OutFile (Join-Path $PkgDir "licenses\mihomo\LICENSE")
        @"
Component: MetaCubeX/mihomo ($MihomoVersion, windows-$MihomoArch)
Bundled Binary: bin/mihomo.exe (unmodified upstream release binary)
License: GNU General Public License v3.0 (GPL-3.0)
Full License Text: licenses/mihomo/LICENSE

Separation Notice:
  PulseDeck invokes mihomo solely as an optional standalone subprocess over local SOCKS5.
  PulseDeck itself remains licensed under the MIT License.

Corresponding Source Code (GPL-3.0 Section 6):
  Upstream Repository: https://github.com/MetaCubeX/mihomo
  Exact Tag Tree:      https://github.com/MetaCubeX/mihomo/tree/$MihomoVersion
  Source Archive:      https://github.com/MetaCubeX/mihomo/archive/refs/tags/$MihomoVersion.tar.gz
  Upstream Release:    https://github.com/MetaCubeX/mihomo/releases/tag/$MihomoVersion
"@ | Set-Content -Path (Join-Path $PkgDir "licenses\mihomo\SOURCE.txt") -Encoding UTF8

        $ZipOut = Join-Path $RootDir "dist\PulseDeck-windows-$Arch-portable.zip"
        Remove-Item -Force -ErrorAction SilentlyContinue $ZipOut
        Compress-Archive -Path $PkgDir -DestinationPath $ZipOut

        $ZipItem = Get-Item $ZipOut
        Write-Host ("Packaged {0} ({1:N2} MB)" -f $ZipItem.FullName, ($ZipItem.Length / 1MB)) -ForegroundColor Green

        $Makensis = Get-Command makensis -ErrorAction SilentlyContinue
        if ($Makensis) {
            $SetupOut = Join-Path $RootDir "dist\PulseDeck-Setup-$Version-windows-$Arch.exe"
            Write-Host "[6/6] Building Windows Setup Installer ($SetupOut)..." -ForegroundColor Cyan
            & $Makensis.Source -V2 `
                "-DAPP_VERSION=$Version" `
                "-DAPP_ARCH=$Arch" `
                "-DSTAGE_DIR=$PkgDir" `
                "-DICON_FILE=$(Join-Path $RootDir 'web-ui\public\favicon.ico')" `
                "-DOUT_FILE=$SetupOut" `
                (Join-Path $RootDir "scripts\installer\pulsedeck.nsi")
            $SetupItem = Get-Item $SetupOut
            Write-Host ("Built Installer {0} ({1:N2} MB)" -f $SetupItem.FullName, ($SetupItem.Length / 1MB)) -ForegroundColor Green
        }
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $StageDir
    }
}
finally {
    Remove-Item -Force -ErrorAction SilentlyContinue "rsrc_windows_$Arch.syso"
    Pop-Location
}
