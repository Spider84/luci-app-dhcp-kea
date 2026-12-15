#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_DIR="${OPENWRT_SDK:-$HOME/src/OpenWRT/openwrt-sdk-25.12.6-x86-64_gcc-14.3.0_musl.Linux-x86_64}"
APK_BIN="${APK_BIN:-$SDK_DIR/staging_dir/host/bin/apk}"
FAKEROOT_BIN="$SDK_DIR/staging_dir/host/bin/fakeroot"
FAKED_BIN="$SDK_DIR/staging_dir/host/bin/faked"
FAKEROOT_LIB="$SDK_DIR/staging_dir/host/lib/libfakeroot.so"

PKG_NAME="luci-mod-status-kea"
PKG_VERSION="${PKG_VERSION:-1.2.3-r1}"
OUT_DIR="$SCRIPT_DIR/dist"
STAGE_DIR="$SCRIPT_DIR/build/stage"
ID_ROOT="$SCRIPT_DIR/build/idroot"

if [ ! -x "$APK_BIN" ]; then
	echo "ERROR: apk binary not found at $APK_BIN" >&2
	exit 1
fi

rm -rf "$STAGE_DIR" "$ID_ROOT"
mkdir -p "$STAGE_DIR" "$OUT_DIR" "$ID_ROOT/etc"
printf 'root:x:0:0:root:/root:/bin/sh\n' > "$ID_ROOT/etc/passwd"
printf 'root:x:0:\n' > "$ID_ROOT/etc/group"

cp -a "$SCRIPT_DIR/root/." "$STAGE_DIR/"
find "$STAGE_DIR" -type d -exec chmod 755 {} +
find "$STAGE_DIR" -type f -exec chmod 644 {} +

OUT_APK="$OUT_DIR/${PKG_NAME}-${PKG_VERSION}.apk"

MKPKG_ARGS=(
	--root "$ID_ROOT"
	--info "name:${PKG_NAME}"
	--info "version:${PKG_VERSION}"
	--info "description:LuCI Status & Network DHCP module for ISC Kea (replaces dnsmasq views)"
	--info "arch:noarch"
	--info "license:Apache-2.0"
	--info "origin:${PKG_NAME}"
	--info "url:https://github.com/openwrt/luci"
	--info "maintainer:Spider <spider@spider.vc>"
	--info "depends:luci-mod-status luci-mod-network kea-dhcp4 !dnsmasq"
	--info "replaces:luci-mod-status luci-mod-network"
	--script "post-install:$SCRIPT_DIR/scripts/post-install"
	--script "post-upgrade:$SCRIPT_DIR/scripts/post-install"
	--script "post-deinstall:$SCRIPT_DIR/scripts/post-deinstall"
	--files "$STAGE_DIR"
	--output "$OUT_APK"
)

if [ -n "${SIGN_KEY:-}" ]; then
	MKPKG_ARGS=(--sign-key "$SIGN_KEY" "${MKPKG_ARGS[@]}")
fi

if [ -x "$FAKEROOT_BIN" ] && [ -f "$FAKEROOT_LIB" ]; then
	"$FAKEROOT_BIN" -f "$FAKED_BIN" -l "$FAKEROOT_LIB" -- sh -c '
		set -e
		chown -R 0:0 "$1"
		shift
		exec "$@"
	' _ "$STAGE_DIR" "$APK_BIN" mkpkg "${MKPKG_ARGS[@]}"
else
	"$APK_BIN" mkpkg "${MKPKG_ARGS[@]}"
fi

echo "Built: $OUT_APK"
ls -lh "$OUT_APK"
