# luci-mod-status-kea

LuCI Status Overview & Network DHCP (`/admin/network/dhcp`) module for ISC Kea DHCPv4/DHCPv6 on OpenWrt 25.12 (`apk`).

Replaces:
- `/www/luci-static/resources/view/status/include/40_dhcp.js` (`luci-mod-status`)
- `/www/luci-static/resources/view/network/dhcp.js` (`luci-mod-network`)

Declares `replaces: luci-mod-status luci-mod-network` and conflicts with `dnsmasq` (`!dnsmasq`).

## Features

- Live DHCPv4 leases via Kea control socket (`lease4-get-all`) with automatic memfile CSV fallback.
- Kea DHCPv6 leases from memfile CSV in the same Status Overview table (with odhcpd DHCPv6 fallback); lease rows include interface, hostname, address, MAC/DUID and remaining time.
- Kea configuration files may contain `#`, `//` and `/* ... */` comments: the ucode backend strips them before strict JSON parsing. Note that applying changes through the UI still writes normalized strict JSON and does not preserve comments.
- Static reservations management (`/admin/network/dhcp`): list/filter/search/add/edit/delete reservations in `/etc/kea/kea-dhcp4.conf`, preserving extra fields (`option-data`, etc.).
- Safe apply: validates with `kea-dhcp4 -t` before replacing config, keeps `/etc/kea/kea-dhcp4.conf.luci.bak`, applies via live `config-reload` over control socket.
- Global lease lifetime settings (`valid-lifetime`, optional `min-valid-lifetime`/`max-valid-lifetime`) on the Network DHCP page.
- Working **Reserve IP** button on both Status Overview and Network DHCP pages.

## Build

```sh
./build-apk.sh
```

Output: `dist/luci-mod-status-kea-1.4.0-r1.apk`

## CI

GitHub Actions (`.github/workflows/build-apk.yml`) builds the APK on every
push to `main` (uploaded as a workflow artifact) and on `v*` tags — the tag
build additionally generates an apk repository index (`packages.adb`) and
publishes both files in a GitHub Release, so each release doubles as an
installable apk repository.

## Install / update via apk repository (GitHub Releases)

Each `v*` release contains `packages.adb` next to the `.apk`, so the release
page works as an apk repository. Register it once on the router:

```sh
echo 'https://github.com/Spider84/luci-app-dhcp-kea/releases/latest/download/packages.adb' \
    >> /etc/apk/repositories.d/customfeeds.list
apk --allow-untrusted update
apk add --allow-untrusted luci-mod-status-kea
```

Notes:

- The repository name (`luci-app-dhcp-kea`) differs from the package name
  (`luci-mod-status-kea`) — install by package name.
- Packages and the index are unsigned: `--allow-untrusted` is required for
  `apk update`, `apk add` and `apk upgrade`, otherwise the index is skipped
  as UNTRUSTED.
- `releases/latest/download/` always resolves to the newest release, so new
  `v*` tags are picked up by a plain `apk update`.
- Requires apk-tools 3.x with v3 indexes (`packages.adb`) — OpenWrt 25.12.
  Not compatible with opkg-based releases (<= 24.10).

## Build as an OpenWrt feed

The Makefile lives at the repository root; `scripts/feeds` scans feeds
recursively for `Makefile` + `BuildPackage`, so the repo can be used
directly as a custom feed:

```sh
cd <openwrt-buildroot>
echo 'src-git luci-app-dhcp-kea https://github.com/Spider84/luci-app-dhcp-kea.git;main' \
    >> feeds.conf.default
./scripts/feeds update -a
./scripts/feeds install -p luci-app-dhcp-kea luci-mod-status-kea
```

Then enable `luci-app-dhcp-kea / luci-mod-status-kea` in `make menuconfig`
(LuCI → Modules) and run `make`.

Caveats vs `build-apk.sh`:

- `package-pack.mk` does not propagate apk-specific metadata
  (`replaces:`, `!dnsmasq`) into the built package — verify with
  `apk info -a luci-mod-status-kea` on the target. When needed, remove the
  stock modules manually: `apk del luci-mod-status luci-mod-network`.
- The feed build produces the same file set; runtime behaviour is identical.
