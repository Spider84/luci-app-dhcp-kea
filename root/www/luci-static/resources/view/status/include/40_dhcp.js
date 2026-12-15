'use strict';
'require baseclass';
'require rpc';
'require network';
'require ui';

const callKeaDHCPLeases = rpc.declare({
	object: 'luci.kea',
	method: 'getDHCPLeases',
	expect: { '': {} }
});

const callKeaAddReservation = rpc.declare({
	object: 'luci.kea',
	method: 'addReservation',
	params: [ 'subnet_id', 'hw_address', 'ip_address', 'hostname', 'next_server', 'boot_file_name' ],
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

	handleReserveIP(lease, ev) {
		const btn = ev.currentTarget;
		btn.classList.add('spinning');
		btn.disabled = true;
		btn.blur();

		const hostname = (lease.hostname || '').split('.')[0];

		return callKeaAddReservation(
			lease.subnet_id || 0,
			lease.macaddr || '',
			lease.ipaddr || '',
			hostname,
			'',
			''
		).then(function(res) {
			btn.classList.remove('spinning');
			if (res && res.ok) {
				btn.textContent = _('Reserved');
				ui.addNotification(null, E('p', _('Static lease added for %s (%s) and Kea reloaded.').format(lease.ipaddr, lease.macaddr)), 'info');
			} else {
				btn.disabled = false;
				ui.addNotification(null, E('p', _('Failed to reserve IP: %s').format(res?.error || _('Unknown error'))), 'error');
			}
		}).catch(function(err) {
			btn.classList.remove('spinning');
			btn.disabled = false;
			ui.addNotification(null, E('p', _('RPC error: %s').format(err.message || err)), 'error');
		});
	},

	render([kea_leases, luci_leases, host_hints, ufp_list]) {
		const leases = Array.isArray(kea_leases?.dhcp_leases) ? kea_leases.dhcp_leases : [];
		const leases6 = Array.isArray(luci_leases?.dhcp6_leases) ? luci_leases.dhcp6_leases : [];

		if (leases.length === 0 && leases6.length === 0)
			return E('em', _('No active leases found'));

		const machints = host_hints.getMACHints(false);
		const isReadonlyView = !L.hasViewPermission();

		const table = E('table', { 'id': 'status_leases', 'class': 'table leases' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Interface')),
				E('th', { 'class': 'th' }, _('Hostname')),
				E('th', { 'class': 'th' }, _('IPv4 address')),
				E('th', { 'class': 'th' }, _('MAC address')),
				E('th', { 'class': 'th' }, _('Type')),
				E('th', { 'class': 'th' }, _('Remaining time')),
				isReadonlyView ? E([]) : E('th', { 'class': 'th cbi-section-actions' }, _('Static Lease'))
			])
		]);

		cbi_update_table(table, leases.map(L.bind(function(lease) {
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

			const columns = [
				'%h'.format(iface),
				'%h'.format(host || '-'),
				lease.ipaddr || '-',
				'%h'.format(vendor ? '%s (%s)'.format(mac, vendor) : (mac || '-')),
				lease.static_type === 'port' ? _('Static (Port)') : (lease.static ? _('Static') : _('Dynamic')),
				exp
			];

			if (!isReadonlyView) {
				columns.push(E('button', {
					'class': 'cbi-button cbi-button-apply',
					'click': L.bind(this.handleReserveIP, this, lease),
					'data-tooltip': _('Reserve this IP address in Kea'),
					'disabled': lease.static || !mac || !lease.ipaddr
				}, [ lease.static ? _('Static') : _('Reserve IP') ]));
			}

			return columns;
		}, this)), E('em', _('No active leases found')));

		const nodes = [
			E('h3', _('Active DHCPv4 Leases (Kea) (%d)').format(leases.length)),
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
