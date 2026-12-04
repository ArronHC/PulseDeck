#!/usr/bin/env bash
set -euo pipefail

# Cross-compile PulseDeck standalone Windows desktop EXE (single binary with
# embedded React UI, SQLite, native WebView2 window, and Windows system tray)
# and optionally package a ready-to-use portable ZIP bundled with mihomo.exe.
#
# Environment variables:
#   ARCH=amd64|arm64|386         Target Windows architecture (default: amd64)
#   VERSION=local                Version string embedded in binary
#   VERSION_HASH=<git-sha>       Git hash embedded in binary
#   SKIP_FRONTEND=0|1            Skip rebuilding web-ui if dist.tar.zst is fresh
#   BUNDLE_MIHOMO=1|0            Also build portable ZIP containing bin/mihomo.exe (default: 1)
#   MIHOMO_VERSION=v1.19.12      Upstream MetaCubeX/mihomo version to bundle

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

ARCH="${ARCH:-amd64}"
VERSION="${VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo dev)}"
VERSION_HASH="${VERSION_HASH:-$(git rev-parse --short HEAD 2>/dev/null || echo local)}"
SKIP_FRONTEND="${SKIP_FRONTEND:-0}"
BUNDLE_MIHOMO="${BUNDLE_MIHOMO:-1}"
MIHOMO_VERSION="${MIHOMO_VERSION:-v1.19.12}"

case "${ARCH}" in
  amd64)
    ZIG_TARGET="x86_64-windows-gnu"
    MINGW_CC="x86_64-w64-mingw32-gcc"
    MIHOMO_ARCH="amd64-compatible"
    ;;
  arm64)
    ZIG_TARGET="aarch64-windows-gnu"
    MINGW_CC="aarch64-w64-mingw32-gcc"
    MIHOMO_ARCH="arm64"
    ;;
  386)
    ZIG_TARGET="x86-windows-gnu"
    MINGW_CC="i686-w64-mingw32-gcc"
    MIHOMO_ARCH="386"
    ;;
  *)
    echo "Unsupported ARCH=${ARCH} (expected amd64, arm64, or 386)" >&2
    exit 1
    ;;
esac

if [[ -z "${CC:-}" ]]; then
  if command -v zig >/dev/null 2>&1; then
    CC="zig cc -target ${ZIG_TARGET}"
  elif command -v "${MINGW_CC}" >/dev/null 2>&1; then
    CC="${MINGW_CC}"
  else
    echo "Error: CGO cross-compiler not found for windows/${ARCH}." >&2
    echo "Install Zig (recommended, https://ziglang.org/download/) or ${MINGW_CC}, or run scripts/build-windows.ps1 on Windows." >&2
    exit 1
  fi
fi

if [[ "${SKIP_FRONTEND}" != "1" ]]; then
  echo "[1/5] Building web-ui frontend..."
  (cd web-ui && npm install && npm run build)
  echo "[2/5] Packing embedded frontend archive..."
  mkdir -p web/public/defaultTheme
  cp web-ui/komari-theme.json web/public/defaultTheme/komari-theme.json
  go run ./scripts/packdist -src web-ui/dist -out web/public/defaultTheme/dist.tar.zst
else
  echo "[1/5] Skipping frontend build (SKIP_FRONTEND=1)"
  if [[ ! -f web/public/defaultTheme/dist.tar.zst ]]; then
    echo "Error: web/public/defaultTheme/dist.tar.zst not found; run without SKIP_FRONTEND=1 first." >&2
    exit 1
  fi
fi

SYSO_FILE="rsrc_windows_${ARCH}.syso"
cleanup() {
  rm -f "${SYSO_FILE}"
}
trap cleanup EXIT

echo "[3/5] Generating Windows icon & DPI manifest resource (${SYSO_FILE})..."
go run github.com/akavel/rsrc@v0.10.2 \
  -arch "${ARCH}" \
  -ico web-ui/public/favicon.ico \
  -manifest assets/windows/pulsedeck.manifest \
  -o "${SYSO_FILE}"

mkdir -p dist
EXE_OUT="dist/PulseDeck-windows-${ARCH}.exe"

echo "[4/5] Compiling standalone Windows GUI EXE (${EXE_OUT}) using CC='${CC}'..."
LDFLAGS="-H=windowsgui -s -w -buildid= -X github.com/komari-monitor/komari/utils.CurrentVersion=${VERSION} -X github.com/komari-monitor/komari/utils.VersionHash=${VERSION_HASH}"
if [[ "${CC}" == zig* ]]; then
  LDFLAGS="${LDFLAGS} -extldflags=-Wl,--subsystem,windows,--gc-sections,--strip-all"
else
  LDFLAGS="${LDFLAGS} -extldflags=-Wl,--subsystem,windows"
fi

CGO_ENABLED=1 \
GOOS=windows \
GOARCH="${ARCH}" \
CC="${CC}" \
CGO_CFLAGS="-Os -ffunction-sections -fdata-sections -fno-unwind-tables -fno-asynchronous-unwind-tables" \
GIN_MODE=release \
go build -trimpath -tags "nomsgpack sqlite_omit_load_extension" -ldflags="${LDFLAGS}" -o "${EXE_OUT}" .

ls -lh "${EXE_OUT}"

if [[ "${BUNDLE_MIHOMO}" == "1" ]]; then
  echo "[5/5] Packaging portable ZIP with mihomo ${MIHOMO_VERSION}..."
  STAGE_DIR="$(mktemp -d)"
  trap 'cleanup; rm -rf "${STAGE_DIR}"' EXIT
  PKG_DIR="${STAGE_DIR}/PulseDeck"
  mkdir -p "${PKG_DIR}/bin" "${PKG_DIR}/licenses/mihomo"
  cp "${EXE_OUT}" "${PKG_DIR}/PulseDeck.exe"
  cp LICENSE "${PKG_DIR}/LICENSE"
  cp NOTICE "${PKG_DIR}/NOTICE"

  MIHOMO_ZIP="${STAGE_DIR}/mihomo.zip"
  MIHOMO_URL="https://github.com/MetaCubeX/mihomo/releases/download/${MIHOMO_VERSION}/mihomo-windows-${MIHOMO_ARCH}-${MIHOMO_VERSION}.zip"
  curl -fsSL "${MIHOMO_URL}" -o "${MIHOMO_ZIP}"
  unzip -qo "${MIHOMO_ZIP}" -d "${STAGE_DIR}/mihomo_extract"
  MIHOMO_BIN="$(find "${STAGE_DIR}/mihomo_extract" -maxdepth 2 -type f -iname 'mihomo*.exe' | head -n 1)"
  if [[ -z "${MIHOMO_BIN}" ]]; then
    echo "Error: failed to locate mihomo*.exe inside ${MIHOMO_URL}" >&2
    exit 1
  fi
  cp "${MIHOMO_BIN}" "${PKG_DIR}/bin/mihomo.exe"

  curl -fsSL "https://raw.githubusercontent.com/MetaCubeX/mihomo/${MIHOMO_VERSION}/LICENSE" -o "${PKG_DIR}/licenses/mihomo/LICENSE"
  cat > "${PKG_DIR}/licenses/mihomo/SOURCE.txt" <<EOF
Component: MetaCubeX/mihomo (${MIHOMO_VERSION}, windows-${MIHOMO_ARCH})
Bundled Binary: bin/mihomo.exe (unmodified upstream release binary)
License: GNU General Public License v3.0 (GPL-3.0)
Full License Text: licenses/mihomo/LICENSE

Separation Notice:
  PulseDeck invokes mihomo solely as an optional standalone subprocess over local SOCKS5.
  PulseDeck itself remains licensed under the MIT License.

Corresponding Source Code (GPL-3.0 Section 6):
  Upstream Repository: https://github.com/MetaCubeX/mihomo
  Exact Tag Tree:      https://github.com/MetaCubeX/mihomo/tree/${MIHOMO_VERSION}
  Source Archive:      https://github.com/MetaCubeX/mihomo/archive/refs/tags/${MIHOMO_VERSION}.tar.gz
  Upstream Release:    https://github.com/MetaCubeX/mihomo/releases/tag/${MIHOMO_VERSION}
EOF

  cat > "${PKG_DIR}/README-Windows.txt" <<'EOF'
PulseDeck Windows Portable Edition
==================================

1. Quick Start
   Double-click PulseDeck.exe to launch:
   - Opens as a lightweight native desktop window (uses built-in Windows Edge WebView2)
   - Minimizes to the system tray on close so uptime & subscription monitoring keep running
   - Automatically initializes on first launch and enables loopback-only (127.0.0.1) auto sign-in
   - Stores all databases and cache portably inside ./data and ./cache next to PulseDeck.exe

2. Built-in Proxy Core (Real Speedtest & IPPure)
   - bin/mihomo.exe is bundled and auto-detected with hidden console windows.
   - You can also place sing-box.exe next to PulseDeck.exe or inside ./bin/.

3. Optional CLI / LAN Access
   - Headless HTTP mode:     PulseDeck.exe server --local
   - Allow LAN access:       PulseDeck.exe --listen 0.0.0.0:25774
     (Non-loopback clients always require password login; set a password under Admin -> Account.)
   - Disable tray minimize:  PulseDeck.exe --no-tray
EOF

  ZIP_OUT="${ROOT_DIR}/dist/PulseDeck-windows-${ARCH}-portable.zip"
  rm -f "${ZIP_OUT}"
  (cd "${STAGE_DIR}" && zip -qr "${ZIP_OUT}" PulseDeck)
  ls -lh "${ZIP_OUT}"

  MAKENSIS_BIN="${MAKENSIS:-}"
  if [[ -z "${MAKENSIS_BIN}" ]]; then
    if command -v makensis >/dev/null 2>&1; then
      MAKENSIS_BIN="$(command -v makensis)"
    elif [[ -x "${HOME}/.cache/nsis-deb/root/usr/bin/makensis" ]]; then
      MAKENSIS_BIN="${HOME}/.cache/nsis-deb/root/usr/bin/makensis"
      export NSISDIR="${HOME}/.cache/nsis-deb/root/usr/share/nsis"
    fi
  fi

  if [[ "${BUILD_INSTALLER:-1}" == "1" && -n "${MAKENSIS_BIN}" ]]; then
    SETUP_OUT="${ROOT_DIR}/dist/PulseDeck-Setup-${VERSION}-windows-${ARCH}.exe"
    echo "[6/6] Building Windows Setup Installer (${SETUP_OUT})..."
    "${MAKENSIS_BIN}" -V2 \
      "-DAPP_VERSION=${VERSION}" \
      "-DAPP_ARCH=${ARCH}" \
      "-DSTAGE_DIR=${PKG_DIR}" \
      "-DICON_FILE=${ROOT_DIR}/web-ui/public/favicon.ico" \
      "-DOUT_FILE=${SETUP_OUT}" \
      "${ROOT_DIR}/scripts/installer/pulsedeck.nsi"
    ls -lh "${SETUP_OUT}"
  else
    echo "[6/6] Skipping Windows Setup Installer (install nsis/makensis or set BUILD_INSTALLER=1)"
  fi
else
  echo "[5/5] Skipping portable mihomo bundle (BUNDLE_MIHOMO=0)"
fi

echo "Done!"
