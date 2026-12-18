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

const callKeaDHCP6Leases = rpc.declare({
	object: 'luci.kea',
	method: 'getDHCP6Leases',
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
			L.resolveDefault(callKeaDHCP6Leases(), {}),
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

	render([kea_leases, kea6_leases, luci_leases, host_hints, ufp_list]) {
		const leases = Array.isArray(kea_leases?.dhcp_leases) ? kea_leases.dhcp_leases : [];
		let leases6 = Array.isArray(kea6_leases?.dhcp6_leases) ? kea6_leases.dhcp6_leases : [];

		if (leases6.length === 0 && Array.isArray(luci_leases?.dhcp6_leases)) {
			leases6 = [];
			luci_leases.dhcp6_leases.forEach(function(lease) {
				const addrs = Array.isArray(lease.ip6addrs) ? lease.ip6addrs : [ lease.ip6addr ];
				addrs.filter(Boolean).forEach(function(addr) {
					leases6.push(Object.assign({}, lease, { family: 6, ipaddr: addr }));
				});
			});
		}

		leases6 = leases6.map(function(lease) {
			lease.family = 6;
			lease.ipaddr = lease.ipaddr || lease.ip6addr || '';
			return lease;
		});

		if (leases.length === 0 && leases6.length === 0)
			return E('em', _('No active leases found'));

		const all_leases = leases.concat(leases6);
		const machints = host_hints.getMACHints(false);
		const isReadonlyView = !L.hasViewPermission();

		const table = E('table', { 'id': 'status_leases', 'class': 'table leases' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Interface')),
				E('th', { 'class': 'th' }, _('Hostname')),
				E('th', { 'class': 'th' }, _('IP address')),
				E('th', { 'class': 'th' }, _('MAC address / DUID')),
				E('th', { 'class': 'th' }, _('Type')),
				E('th', { 'class': 'th' }, _('Remaining time')),
				isReadonlyView ? E([]) : E('th', { 'class': 'th cbi-section-actions' }, _('Static Lease'))
			])
		]);

		cbi_update_table(table, all_leases.map(L.bind(function(lease) {
			let exp;
			if (lease.expires === false)
				exp = E('em', _('unlimited'));
			else if (lease.expires <= 0)
				exp = E('em', _('expired'));
			else
				exp = '%t'.format(lease.expires);

			const isV6 = lease.family === 6;
			const mac = lease.macaddr ? lease.macaddr.toLowerCase() : '';
			const hint = mac ? machints.filter(function(h) { return h[0].toLowerCase() === mac; })[0] : null;
			const host = lease.hostname || (hint ? hint[1] : null);

			const vendor = (ufp_list && mac) ? (ufp_list[mac]?.vendor ?? null) : null;
			const iface = lease.interface || (lease.subnet ? lease.subnet : '-');
			const addr_suffix = (isV6 && +lease.prefix_len > 0 && +lease.prefix_len !== 128) ? '/' + lease.prefix_len : '';
			const type_text = isV6
				? (+lease.lease_type === 2 ? _('DHCPv6 PD') : _('DHCPv6'))
				: (lease.static_type === 'port' ? _('Static (Port)') : (lease.static ? _('Static') : _('Dynamic')));

			let identity = '%h'.format(vendor ? '%s (%s)'.format(mac, vendor) : (mac || '-'));
			if (isV6) {
				const identity_children = [ vendor ? '%s (%s)'.format(mac, vendor) : (mac || '-') ];
				if (lease.duid) {
					identity_children.push(E('br'));
					identity_children.push(E('small', {}, 'DUID ' + String(lease.duid).toLowerCase() + (lease.iaid ? ' / IAID ' + String(lease.iaid).toLowerCase() : '')));
				}
				identity = E('span', {}, identity_children);
			}

			const columns = [
				'%h'.format(iface),
				'%h'.format(host || '-'),
				(lease.ipaddr || '-') + addr_suffix,
				identity,
				type_text,
				exp
			];

			if (!isReadonlyView) {
				columns.push(E('button', {
					'class': 'cbi-button cbi-button-apply',
					'click': L.bind(this.handleReserveIP, this, lease),
					'data-tooltip': isV6 ? _('DHCPv6 leases cannot be reserved as IPv4 static leases') : _('Reserve this IP address in Kea'),
					'disabled': isV6 || lease.static || !mac || !lease.ipaddr
				}, [ isV6 ? _('DHCPv6') : (lease.static ? _('Static') : _('Reserve IP')) ]));
			}

			return columns;
		}, this)), E('em', _('No active leases found')));

		const nodes = [
			E('h3', leases6.length
				? _('Active DHCP Leases (Kea) (IPv4: %d, IPv6: %d)').format(leases.length, leases6.length)
				: _('Active DHCPv4 Leases (Kea) (%d)').format(leases.length)),
			table
		];

		return E(nodes);
	}
});
