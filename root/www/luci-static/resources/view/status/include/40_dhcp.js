'use strict';
'require baseclass';
'require rpc';
'require network';

const callKeaDHCPLeases = rpc.declare({
	object: 'luci.kea',
	method: 'getDHCPLeases',
	expect: { '': {} }
});

const callLuciDHCPLeases = rpc.declare({
	object: 'luci-rpc',
	method: 'getDHCPLeases',
	expect: { '': {} }
});

const callUfpList = rpc.declare({
	object: 'fingerprint',
	method: 'fingerprint'
});

return baseclass.extend({
	title: _('DHCP Leases'),

	load() {
		return Promise.all([
			L.resolveDefault(callKeaDHCPLeases(), {}),
			L.hasSystemFeature('odhcpd') ? L.resolveDefault(callLuciDHCPLeases(), {}) : {},
			network.getHostHints(),
			L.hasSystemFeature('ufpd') ? L.resolveDefault(callUfpList(), null) : null
		]);
	},

	render([kea_leases, luci_leases, host_hints, ufp_list]) {
		const leases = Array.isArray(kea_leases?.dhcp_leases) ? kea_leases.dhcp_leases : [];
		const leases6 = Array.isArray(luci_leases?.dhcp6_leases) ? luci_leases.dhcp6_leases : [];

		if (leases.length === 0 && leases6.length === 0)
			return E('em', _('No active leases found'));

		const machints = host_hints.getMACHints(false);

		const table = E('table', { 'id': 'status_leases', 'class': 'table leases' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Interface')),
				E('th', { 'class': 'th' }, _('Hostname')),
				E('th', { 'class': 'th' }, _('IPv4 address')),
				E('th', { 'class': 'th' }, _('MAC address')),
				E('th', { 'class': 'th' }, _('Type')),
				E('th', { 'class': 'th' }, _('Remaining time'))
			])
		]);

		cbi_update_table(table, leases.map(function(lease) {
			let exp;
			if (lease.expires === false)
				exp = E('em', _('unlimited'));
			else if (lease.expires <= 0)
				exp = E('em', _('expired'));
			else
				exp = '%t'.format(lease.expires);

			const mac = lease.macaddr ? lease.macaddr.toLowerCase() : '';
			const hint = mac ? machints.filter(function(h) { return h[0].toLowerCase() === mac; })[0] : null;
			let host = null;
			if (hint && lease.hostname && lease.hostname !== hint[1])
				host = '%s (%s)'.format(lease.hostname, hint[1]);
			else if (lease.hostname)
				host = lease.hostname;
			else if (hint)
				host = hint[1];

			const vendor = (ufp_list && mac) ? (ufp_list[mac]?.vendor ?? null) : null;
			const iface = lease.interface || (lease.subnet ? lease.subnet : '-');

			return [
				'%h'.format(iface),
				'%h'.format(host || '-'),
				lease.ipaddr || '-',
				'%h'.format(vendor ? '%s (%s)'.format(mac, vendor) : (mac || '-')),
				lease.static ? _('Static') : _('Dynamic'),
				exp
			];
		}), E('em', _('No active leases found')));

		const nodes = [
			E('h3', _('Active DHCPv4 Leases (Kea)')),
			table
		];

		if (leases6.length > 0) {
			const table6 = E('table', { 'id': 'status_leases6', 'class': 'table leases6' }, [
				E('tr', { 'class': 'tr table-titles' }, [
					L.hasSystemFeature('odhcpd', 'dhcpv6') ? E('th', { 'class': 'th' }, _('Interface')) : E([]),
					E('th', { 'class': 'th' }, _('Hostname')),
					E('th', { 'class': 'th' }, _('IPv6 addresses')),
					E('th', { 'class': 'th' }, _('DUID')),
					E('th', { 'class': 'th' }, _('IAID')),
					E('th', { 'class': 'th' }, _('Remaining time'))
				])
			]);

			cbi_update_table(table6, leases6.map(function(lease) {
				let exp;
				if (lease.expires === false)
					exp = E('em', _('unlimited'));
				else if (lease.expires <= 0)
					exp = E('em', _('expired'));
				else
					exp = '%t'.format(lease.expires);

				const mac = lease.macaddr ? lease.macaddr.toLowerCase() : '';
				const hint = mac ? machints.filter(function(h) { return h[0].toLowerCase() === mac; })[0] : null;
				let host = null;
				if (hint && lease.hostname && lease.hostname !== hint[1] && lease.ip6addr !== hint[1])
					host = '%s (%s)'.format(lease.hostname, hint[1]);
				else if (lease.hostname)
					host = lease.hostname;
				else if (hint)
					host = hint[1];

				const columns = [
					'%h'.format(host || '-'),
					lease.ip6addrs ? lease.ip6addrs.join('<br />') : lease.ip6addr,
					(lease.duid || '-').toLowerCase(),
					(lease.iaid || '-').toLowerCase(),
					exp
				];
				if (L.hasSystemFeature('odhcpd', 'dhcpv6'))
					columns.unshift(lease.interface || '-');
				return columns;
			}), E('em', _('No active leases found')));

			nodes.push(E('h3', _('Active DHCPv6 Leases')), table6);
		}

		return E(nodes);
	}
});
