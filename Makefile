include $(TOPDIR)/rules.mk

PKG_NAME:=luci-mod-status-kea
PKG_VERSION:=1.4.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
PKG_MAINTAINER:=Spider <spider@spider.vc>

LUCI_TITLE:=LuCI Status DHCP Leases block for ISC Kea
LUCI_DEPENDS:=+luci-mod-status +luci-mod-network +kea-dhcp4
LUCI_PKGARCH:=all

# Note: OpenWrt's package-pack.mk does not yet expose apk's `replaces` field
# or `!dnsmasq` negative depends directly; use ./build-apk.sh to build the
# .apk with replaces:luci-mod-status and depends:!dnsmasq.

define Package/luci-mod-status-kea
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=2. Modules
  TITLE:=$(LUCI_TITLE)
  DEPENDS:=$(LUCI_DEPENDS)
  PKGARCH:=all
endef

define Package/luci-mod-status-kea/description
  Replaces the standard LuCI Status DHCP Leases widget (40_dhcp.js) with
  an ISC Kea DHCPv4/DHCPv6 backend (control socket lease4-get-all with
  automatic memfile CSV fallback) while preserving odhcpd DHCPv6 fallback.
endef

define Build/Compile
endef

define Package/luci-mod-status-kea/install
	$(CP) ./root/* $(1)/
endef

$(eval $(call BuildPackage,luci-mod-status-kea))
