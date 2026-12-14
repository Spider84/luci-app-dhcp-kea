# luci-mod-status-kea

LuCI Status Overview DHCP Leases module for ISC Kea DHCPv4 on OpenWrt 25.12 (`apk`).

Replaces `/www/luci-static/resources/view/status/include/40_dhcp.js` from `luci-mod-status` via `apk` `replaces` metadata and conflicts with `dnsmasq` (`!dnsmasq`, which also blocks `dnsmasq-dhcpv6` and `dnsmasq-full`).

## Build

```sh
./build-apk.sh
```

Output: `dist/luci-mod-status-kea-1.0.0-r1.apk`

Optional signing key:

```sh
SIGN_KEY=/path/to/private.pem ./build-apk.sh
```

## Install on OpenWrt 25.12

Because the package declares `!dnsmasq`, remove `dnsmasq` first if installed:

```sh
apk del dnsmasq
apk add --allow-untrusted ./luci-mod-status-kea-1.0.0-r1.apk
```

## Data sources

1. Kea control socket (`/var/run/kea/kea4-ctrl-socket`, `lease4-get-all`) if `libdhcp_lease_cmds.so` is loaded in `hooks-libraries`.
2. Automatic fallback to Kea memfile CSV (`/var/lib/kea/kea-leases4.csv.2`, `.1`, `.csv`) with append-only deduplication and active lease filtering.
