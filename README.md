# luci-mod-status-kea

LuCI Status Overview & Network DHCP (`/admin/network/dhcp`) module for ISC Kea DHCPv4 on OpenWrt 25.12 (`apk`).

Replaces:
- `/www/luci-static/resources/view/status/include/40_dhcp.js` (`luci-mod-status`)
- `/www/luci-static/resources/view/network/dhcp.js` (`luci-mod-network`)

Declares `replaces: luci-mod-status luci-mod-network` and conflicts with `dnsmasq` (`!dnsmasq`).

## Features

- Live DHCPv4 leases via Kea control socket (`lease4-get-all`) with automatic memfile CSV fallback.
- Static reservations management (`/admin/network/dhcp`): list/filter/search/add/edit/delete reservations in `/etc/kea/kea-dhcp4.conf`, preserving extra fields (`option-data`, etc.).
- Safe apply: validates with `kea-dhcp4 -t` before replacing config, keeps `/etc/kea/kea-dhcp4.conf.luci.bak`, applies via live `config-reload` over control socket.
- Global lease lifetime settings (`valid-lifetime`, optional `min-valid-lifetime`/`max-valid-lifetime`) on the Network DHCP page.
- Working **Reserve IP** button on both Status Overview and Network DHCP pages.

## Build

```sh
./build-apk.sh
```

Output: `dist/luci-mod-status-kea-1.3.1-r1.apk`
