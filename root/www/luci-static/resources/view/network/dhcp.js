'use strict';
'require view';
'require dom';
'require poll';
'require rpc';
'require ui';
'require network';

const callKeaDHCPLeases = rpc.declare({
	object: 'luci.kea',
	method: 'getDHCPLeases',
	expect: { '': {} }
});

const callKeaReservations = rpc.declare({
	object: 'luci.kea',
	method: 'getReservations',
	expect: { '': {} }
});

const callKeaAddReservation = rpc.declare({
	object: 'luci.kea',
	method: 'addReservation',
	params: [ 'subnet_id', 'hw_address', 'ip_address', 'hostname', 'next_server', 'boot_file_name' ],
	expect: { '': {} }
});

const callKeaUpdateReservation = rpc.declare({
	object: 'luci.kea',
	method: 'updateReservation',
	params: [
		'orig_subnet_id', 'orig_hw_address', 'orig_ip_address',
		'subnet_id', 'hw_address', 'ip_address', 'hostname', 'next_server', 'boot_file_name'
	],
	expect: { '': {} }
});

const callKeaDeleteReservation = rpc.declare({
	object: 'luci.kea',
	method: 'deleteReservation',
	params: [ 'subnet_id', 'hw_address', 'ip_address' ],
	expect: { '': {} }
});

const callLuciDHCPLeases = rpc.declare({
	object: 'luci-rpc',
	method: 'getDHCPLeases',
	expect: { '': {} }
});

return view.extend({
	subnets: [],
	reservations: [],
	activeLeases: [],
	activeLeases6: [],
	hostHints: null,
	filterSubnet: 'all',
	filterQuery: '',
	activeTab: 'static',
	isReadonly: false,

	load() {
		return Promise.all([
			L.resolveDefault(callKeaReservations(), { subnets: [], reservations: [] }),
			L.resolveDefault(callKeaDHCPLeases(), { dhcp_leases: [] }),
			L.hasSystemFeature('odhcpd') ? L.resolveDefault(callLuciDHCPLeases(), { dhcp6_leases: [] }) : { dhcp6_leases: [] },
			network.getHostHints()
		]);
	},

	refreshAll() {
		return Promise.all([
			L.resolveDefault(callKeaReservations(), { subnets: [], reservations: [] }),
			L.resolveDefault(callKeaDHCPLeases(), { dhcp_leases: [] }),
			L.hasSystemFeature('odhcpd') ? L.resolveDefault(callLuciDHCPLeases(), { dhcp6_leases: [] }) : { dhcp6_leases: [] }
		]).then(L.bind(function([resData, leaseData, lease6Data]) {
			this.subnets = Array.isArray(resData?.subnets) ? resData.subnets : [];
			this.reservations = Array.isArray(resData?.reservations) ? resData.reservations : [];
			this.activeLeases = Array.isArray(leaseData?.dhcp_leases) ? leaseData.dhcp_leases : [];
			this.activeLeases6 = Array.isArray(lease6Data?.dhcp6_leases) ? lease6Data.dhcp6_leases : [];
			this.updateCounts();
			this.renderStaticTable();
			this.renderActiveTable();
		}, this));
	},

	updateCounts() {
		const staticBadge = document.getElementById('kea-count-static');
		const activeBadge = document.getElementById('kea-count-active');
		if (staticBadge)
			staticBadge.textContent = String(this.reservations.length);
		if (activeBadge)
			activeBadge.textContent = String(this.activeLeases.length);
	},

	switchTab(tabName) {
		this.activeTab = tabName;
		const staticPane = document.getElementById('kea-pane-static');
		const activePane = document.getElementById('kea-pane-active');
		const staticTab = document.getElementById('kea-tab-static');
		const activeTab = document.getElementById('kea-tab-active');

		if (staticPane && activePane) {
			staticPane.style.display = (tabName === 'static') ? '' : 'none';
			activePane.style.display = (tabName === 'active') ? '' : 'none';
		}
		if (staticTab && activeTab) {
			staticTab.className = (tabName === 'static') ? 'cbi-tab' : 'cbi-tab-disabled';
			activeTab.className = (tabName === 'active') ? 'cbi-tab' : 'cbi-tab-disabled';
		}
	},

	openReservationModal(existing) {
		const isEdit = !!existing;
		const subnetSelect = E('select', { 'class': 'cbi-input-select', 'style': 'width: 100%' },
			this.subnets.map(function(s) {
				const label = s.interface ? '%s (%s)'.format(s.interface, s.subnet) : s.subnet;
				const opt = E('option', { 'value': String(s.id) }, label);
				if (isEdit && s.id === existing.subnet_id)
					opt.selected = true;
				else if (!isEdit && this.filterSubnet !== 'all' && String(s.id) === this.filterSubnet)
					opt.selected = true;
				return opt;
			}, this)
		);

		const hostnameInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'style': 'width: 100%',
			'placeholder': 'host-name',
			'value': existing?.hostname || ''
		});
		const ipInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'style': 'width: 100%',
			'placeholder': '192.168.10.50',
			'value': existing?.ip_address || ''
		});
		const macInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'style': 'width: 100%',
			'placeholder': 'aa:bb:cc:dd:ee:ff',
			'value': existing?.hw_address || ''
		});
		const nextServerInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'style': 'width: 100%',
			'placeholder': _('Optional (PXE next-server)'),
			'value': existing?.next_server || ''
		});
		const bootFileInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'style': 'width: 100%',
			'placeholder': _('Optional (e.g. ipxe.pxe)'),
			'value': existing?.boot_file_name || ''
		});

		const errBox = E('div', { 'class': 'alert-message error', 'style': 'display: none; margin-top: 8px; white-space: pre-wrap' });

		const fieldRow = function(label, input) {
			return E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, label),
				E('div', { 'class': 'cbi-value-field' }, input)
			]);
		};

		const body = [
			fieldRow(_('Subnet / Interface'), subnetSelect),
			fieldRow(_('Hostname'), hostnameInput),
			fieldRow(_('IPv4 address'), ipInput),
			fieldRow(_('MAC address'), macInput),
			fieldRow(_('Next server'), nextServerInput),
			fieldRow(_('Boot file'), bootFileInput)
		];

		if (isEdit && existing.option_count > 0) {
			body.push(E('p', { 'class': 'cbi-value-description', 'style': 'margin-top: 6px' },
				_('Note: %d custom DHCP option(s) (option-data) on this reservation will be preserved.').format(existing.option_count)
			));
		}

		body.push(errBox);

		const saveBtn = E('button', {
			'class': 'btn cbi-button-save',
			'click': L.bind(function() {
				errBox.style.display = 'none';
				saveBtn.disabled = true;
				saveBtn.classList.add('spinning');

				const sid = parseInt(subnetSelect.value, 10) || 0;
				const mac = macInput.value.trim().toLowerCase();
				const ip = ipInput.value.trim();
				const host = hostnameInput.value.trim();
				const nextSrv = nextServerInput.value.trim();
				const bootFile = bootFileInput.value.trim();

				const rpcCall = isEdit
					? callKeaUpdateReservation(
						existing.subnet_id, existing.hw_address, existing.ip_address,
						sid, mac, ip, host, nextSrv, bootFile
					)
					: callKeaAddReservation(sid, mac, ip, host, nextSrv, bootFile);

				rpcCall.then(L.bind(function(res) {
					saveBtn.disabled = false;
					saveBtn.classList.remove('spinning');
					if (res && res.ok) {
						ui.hideModal();
						ui.addNotification(null, E('p', isEdit
							? _('Static lease updated (%s) and Kea reloaded.').format(ip)
							: _('Static lease added (%s) and Kea reloaded.').format(ip)
						), 'info');
						return this.refreshAll();
					} else {
						errBox.textContent = res?.error || _('Validation failed');
						errBox.style.display = '';
					}
				}, this)).catch(function(err) {
					saveBtn.disabled = false;
					saveBtn.classList.remove('spinning');
					errBox.textContent = err.message || String(err);
					errBox.style.display = '';
				});
			}, this)
		}, [ _('Save & Reload Kea') ]);

		body.push(E('div', { 'class': 'right', 'style': 'margin-top: 12px' }, [
			E('button', { 'class': 'btn', 'click': ui.hideModal }, [ _('Cancel') ]),
			' ',
			saveBtn
		]));

		ui.showModal(isEdit ? _('Edit Static Lease') : _('Add Static Lease'), body);
	},

	confirmDeleteReservation(r) {
		const delBtn = E('button', {
			'class': 'btn cbi-button-remove',
			'click': L.bind(function() {
				delBtn.disabled = true;
				delBtn.classList.add('spinning');
				callKeaDeleteReservation(r.subnet_id, r.hw_address, r.ip_address).then(L.bind(function(res) {
					delBtn.disabled = false;
					delBtn.classList.remove('spinning');
					ui.hideModal();
					if (res && res.ok) {
						ui.addNotification(null, E('p', _('Static lease deleted (%s) and Kea reloaded.').format(r.ip_address)), 'info');
						return this.refreshAll();
					} else {
						ui.addNotification(null, E('p', _('Failed to delete reservation: %s').format(res?.error || _('Unknown error'))), 'error');
					}
				}, this)).catch(function(err) {
					delBtn.disabled = false;
					delBtn.classList.remove('spinning');
					ui.hideModal();
					ui.addNotification(null, E('p', _('RPC error: %s').format(err.message || err)), 'error');
				});
			}, this)
		}, [ _('Delete') ]);

		ui.showModal(_('Delete Static Lease'), [
			E('p', _('Delete reservation for %s (%s / %s)?').format(r.hostname || '-', r.ip_address, r.hw_address)),
			E('div', { 'class': 'right', 'style': 'margin-top: 12px' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, [ _('Cancel') ]),
				' ',
				delBtn
			])
		]);
	},

	handleQuickReserve(lease, ev) {
		const btn = ev.currentTarget;
		btn.disabled = true;
		btn.classList.add('spinning');
		const hostname = (lease.hostname || '').split('.')[0];

		callKeaAddReservation(
			lease.subnet_id || 0,
			lease.macaddr || '',
			lease.ipaddr || '',
			hostname,
			'',
			''
		).then(L.bind(function(res) {
			btn.classList.remove('spinning');
			if (res && res.ok) {
				ui.addNotification(null, E('p', _('Static lease added for %s (%s) and Kea reloaded.').format(lease.ipaddr, lease.macaddr)), 'info');
				return this.refreshAll();
			} else {
				btn.disabled = false;
				ui.addNotification(null, E('p', _('Failed to reserve IP: %s').format(res?.error || _('Unknown error'))), 'error');
			}
		}, this)).catch(function(err) {
			btn.disabled = false;
			btn.classList.remove('spinning');
			ui.addNotification(null, E('p', _('RPC error: %s').format(err.message || err)), 'error');
		});
	},

	renderStaticTable() {
		const table = document.getElementById('kea_static_table');
		if (!table)
			return;

		const q = this.filterQuery.trim().toLowerCase();
		const filtered = this.reservations.filter(L.bind(function(r) {
			if (this.filterSubnet !== 'all' && String(r.subnet_id) !== this.filterSubnet)
				return false;
			if (q) {
				const hay = [ r.hostname, r.ip_address, r.hw_address, r.interface, r.subnet, r.boot_file_name ].join(' ').toLowerCase();
				if (hay.indexOf(q) === -1)
					return false;
			}
			return true;
		}, this));

		cbi_update_table(table, filtered.map(L.bind(function(r) {
			const extras = [];
			if (r.boot_file_name)
				extras.push('boot: ' + r.boot_file_name);
			if (r.next_server)
				extras.push('next: ' + r.next_server);
			if (r.option_count > 0)
				extras.push('+%d opt'.format(r.option_count));

			const cols = [
				'%h'.format(r.interface || r.subnet || '-'),
				'%h'.format(r.hostname || '-'),
				r.ip_address || '-',
				r.hw_address || '-',
				extras.length ? '%h'.format(extras.join(', ')) : '-'
			];

			if (!this.isReadonly) {
				cols.push(E('div', { 'style': 'white-space: nowrap' }, [
					E('button', {
						'class': 'cbi-button cbi-button-edit',
						'click': L.bind(this.openReservationModal, this, r)
					}, [ _('Edit') ]),
					' ',
					E('button', {
						'class': 'cbi-button cbi-button-remove',
						'click': L.bind(this.confirmDeleteReservation, this, r)
					}, [ _('Delete') ])
				]));
			}

			return cols;
		}, this)), E('em', _('No static reservations matching filter')));
	},

	renderActiveTable() {
		const table = document.getElementById('kea_active_table');
		if (!table)
			return;

		const machints = this.hostHints ? this.hostHints.getMACHints(false) : [];

		cbi_update_table(table, this.activeLeases.map(L.bind(function(lease) {
			let exp;
			if (lease.expires === false)
				exp = E('em', _('unlimited'));
			else if (lease.expires <= 0)
				exp = E('em', _('expired'));
			else
				exp = '%t'.format(lease.expires);

			const mac = lease.macaddr ? lease.macaddr.toLowerCase() : '';
			const hint = mac ? machints.filter(function(h) { return h[0].toLowerCase() === mac; })[0] : null;
			let host = lease.hostname || (hint ? hint[1] : '-');

			const cols = [
				'%h'.format(lease.interface || lease.subnet || '-'),
				'%h'.format(host),
				lease.ipaddr || '-',
				mac || '-',
				lease.static ? _('Static') : _('Dynamic'),
				exp
			];

			if (!this.isReadonly) {
				cols.push(E('button', {
					'class': 'cbi-button cbi-button-apply',
					'click': L.bind(this.handleQuickReserve, this, lease),
					'disabled': lease.static || !mac || !lease.ipaddr
				}, [ lease.static ? _('Static') : _('Reserve IP') ]));
			}

			return cols;
		}, this)), E('em', _('No active leases found')));
	},

	render([resData, leaseData, lease6Data, hostHints]) {
		this.subnets = Array.isArray(resData?.subnets) ? resData.subnets : [];
		this.reservations = Array.isArray(resData?.reservations) ? resData.reservations : [];
		this.activeLeases = Array.isArray(leaseData?.dhcp_leases) ? leaseData.dhcp_leases : [];
		this.activeLeases6 = Array.isArray(lease6Data?.dhcp6_leases) ? lease6Data.dhcp6_leases : [];
		this.hostHints = hostHints;
		this.isReadonly = !L.hasViewPermission();

		const subnetFilter = E('select', {
			'class': 'cbi-input-select',
			'change': L.bind(function(ev) {
				this.filterSubnet = ev.currentTarget.value;
				this.renderStaticTable();
			}, this)
		}, [
			E('option', { 'value': 'all' }, _('All subnets (%d)').format(this.reservations.length))
		].concat(this.subnets.map(L.bind(function(s) {
			const cnt = this.reservations.filter(function(r) { return r.subnet_id === s.id; }).length;
			const label = s.interface ? '%s — %s (%d)'.format(s.interface, s.subnet, cnt) : '%s (%d)'.format(s.subnet, cnt);
			return E('option', { 'value': String(s.id) }, label);
		}, this))));

		const searchInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'placeholder': _('Filter by hostname, IP, MAC...'),
			'input': L.bind(function(ev) {
				this.filterQuery = ev.currentTarget.value;
				this.renderStaticTable();
			}, this)
		});

		const staticTable = E('table', { 'id': 'kea_static_table', 'class': 'table' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Interface')),
				E('th', { 'class': 'th' }, _('Hostname')),
				E('th', { 'class': 'th' }, _('IPv4 address')),
				E('th', { 'class': 'th' }, _('MAC address')),
				E('th', { 'class': 'th' }, _('Options')),
				this.isReadonly ? E([]) : E('th', { 'class': 'th cbi-section-actions' }, _('Actions'))
			])
		]);

		const activeTable = E('table', { 'id': 'kea_active_table', 'class': 'table leases' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Interface')),
				E('th', { 'class': 'th' }, _('Hostname')),
				E('th', { 'class': 'th' }, _('IPv4 address')),
				E('th', { 'class': 'th' }, _('MAC address')),
				E('th', { 'class': 'th' }, _('Type')),
				E('th', { 'class': 'th' }, _('Remaining time')),
				this.isReadonly ? E([]) : E('th', { 'class': 'th cbi-section-actions' }, _('Static Lease'))
			])
		]);

		const viewEl = E('div', { 'class': 'cbi-map' }, [
			E('h2', _('Kea DHCPv4')),
			E('div', { 'class': 'cbi-map-descr' },
				_('Manage static DHCPv4 reservations in /etc/kea/kea-dhcp4.conf (validated with kea-dhcp4 -t and applied via live config-reload) and inspect active leases.')
			),
			E('ul', { 'class': 'cbi-tabmenu' }, [
				E('li', { 'id': 'kea-tab-static', 'class': 'cbi-tab' }, [
					E('a', { 'href': '#', 'click': L.bind(function(ev) { ev.preventDefault(); this.switchTab('static'); }, this) }, [
						_('Static Leases'), ' (', E('span', { 'id': 'kea-count-static' }, String(this.reservations.length)), ')'
					])
				]),
				E('li', { 'id': 'kea-tab-active', 'class': 'cbi-tab-disabled' }, [
					E('a', { 'href': '#', 'click': L.bind(function(ev) { ev.preventDefault(); this.switchTab('active'); }, this) }, [
						_('Active Leases'), ' (', E('span', { 'id': 'kea-count-active' }, String(this.activeLeases.length)), ')'
					])
				])
			]),
			E('div', { 'id': 'kea-pane-static', 'class': 'cbi-section' }, [
				E('div', { 'style': 'display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px' }, [
					subnetFilter,
					searchInput,
					this.isReadonly ? E([]) : E('button', {
						'class': 'cbi-button cbi-button-add',
						'style': 'margin-left: auto',
						'click': L.bind(this.openReservationModal, this, null)
					}, [ _('Add Static Lease') ])
				]),
				staticTable
			]),
			E('div', { 'id': 'kea-pane-active', 'class': 'cbi-section', 'style': 'display: none' }, [
				activeTable
			])
		]);

		requestAnimationFrame(L.bind(function() {
			this.renderStaticTable();
			this.renderActiveTable();
		}, this));

		poll.add(L.bind(function() {
			if (this.activeTab !== 'active')
				return;
			return L.resolveDefault(callKeaDHCPLeases(), { dhcp_leases: [] }).then(L.bind(function(leaseData) {
				this.activeLeases = Array.isArray(leaseData?.dhcp_leases) ? leaseData.dhcp_leases : [];
				this.updateCounts();
				this.renderActiveTable();
			}, this));
		}, this), 10);

		return viewEl;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
