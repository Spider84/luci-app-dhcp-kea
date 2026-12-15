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

const callKeaPortBindings = rpc.declare({
	object: 'luci.kea',
	method: 'getPortBindings',
	expect: { '': {} }
});

const callKeaAddPortBinding = rpc.declare({
	object: 'luci.kea',
	method: 'addPortBinding',
	params: [
		'subnet_id', 'ip_address', 'switch_mac', 'port', 'class_name',
		'cid_offset', 'cid_len', 'rid_offset', 'rid_len'
	],
	expect: { '': {} }
});

const callKeaUpdatePortBinding = rpc.declare({
	object: 'luci.kea',
	method: 'updatePortBinding',
	params: [
		'orig_class_name', 'orig_subnet_id', 'orig_ip_address',
		'subnet_id', 'ip_address', 'switch_mac', 'port', 'class_name',
		'cid_offset', 'cid_len', 'rid_offset', 'rid_len'
	],
	expect: { '': {} }
});

const callKeaDeletePortBinding = rpc.declare({
	object: 'luci.kea',
	method: 'deletePortBinding',
	params: [ 'class_name', 'subnet_id', 'ip_address' ],
	expect: { '': {} }
});

const callKeaLeaseSettings = rpc.declare({
	object: 'luci.kea',
	method: 'getLeaseSettings',
	expect: { '': {} }
});

const callKeaUpdateLeaseSettings = rpc.declare({
	object: 'luci.kea',
	method: 'updateLeaseSettings',
	params: [ 'valid_lifetime', 'min_valid_lifetime', 'max_valid_lifetime' ],
	expect: { '': {} }
});

const callLuciDHCPLeases = rpc.declare({
	object: 'luci-rpc',
	method: 'getDHCPLeases',
	expect: { '': {} }
});

const OPT82_PROFILES = {
	dlink: { label: 'D-Link (Circuit ID 5:1, Remote ID 2:6)', cid_offset: 5, cid_len: 1, rid_offset: 2, rid_len: 6 },
	topaz: { label: 'Topaz/Angtel (Circuit ID suffix -1:1, Remote ID 0:6)', cid_offset: -1, cid_len: 1, rid_offset: 0, rid_len: 6 },
	custom: { label: 'Custom Option 82 offsets', cid_offset: 5, cid_len: 1, rid_offset: 2, rid_len: 6 }
};

function formatClientId(cid) {
	const bytes = String(cid || '').split(':').map(function(h) { return parseInt(h, 16); });
	if (!bytes.length || bytes.some(function(b) { return isNaN(b); }))
		return String(cid || '');
	const text = String.fromCharCode.apply(null, bytes);
	return /^[ -~]+$/.test(text) ? text : String(cid || '');
}

function detectProfile(b) {
	if (!b)
		return 'dlink';
	if (b.cid_offset === 5 && b.cid_len === 1 && b.rid_offset === 2 && b.rid_len === 6)
		return 'dlink';
	if (b.cid_offset === -1 && b.cid_len === 1 && b.rid_offset === 0 && b.rid_len === 6)
		return 'topaz';
	return 'custom';
}

return view.extend({
	subnets: [],
	reservations: [],
	portBindings: [],
	knownSwitches: [],
	activeLeases: [],
	activeLeases6: [],
	hostHints: null,
	filterSubnet: 'all',
	filterQuery: '',
	activeTab: 'static',
	isReadonly: false,
	leaseSettings: {},
	leaseInputs: null,

	load() {
		return Promise.all([
			L.resolveDefault(callKeaReservations(), { subnets: [], reservations: [] }),
			L.resolveDefault(callKeaPortBindings(), { subnets: [], switches: [], bindings: [] }),
			L.resolveDefault(callKeaDHCPLeases(), { dhcp_leases: [] }),
			L.hasSystemFeature('odhcpd') ? L.resolveDefault(callLuciDHCPLeases(), { dhcp6_leases: [] }) : { dhcp6_leases: [] },
			network.getHostHints(),
			L.resolveDefault(callKeaLeaseSettings(), { lease_settings: {} })
		]);
	},

	refreshAll() {
		return Promise.all([
			L.resolveDefault(callKeaReservations(), { subnets: [], reservations: [] }),
			L.resolveDefault(callKeaPortBindings(), { subnets: [], switches: [], bindings: [] }),
			L.resolveDefault(callKeaDHCPLeases(), { dhcp_leases: [] }),
			L.hasSystemFeature('odhcpd') ? L.resolveDefault(callLuciDHCPLeases(), { dhcp6_leases: [] }) : { dhcp6_leases: [] },
			L.resolveDefault(callKeaLeaseSettings(), { lease_settings: {} })
		]).then(L.bind(function([resData, portData, leaseData, lease6Data, settingsData]) {
			this.subnets = Array.isArray(resData?.subnets) ? resData.subnets : [];
			this.reservations = Array.isArray(resData?.reservations) ? resData.reservations : [];
			this.portBindings = Array.isArray(portData?.bindings) ? portData.bindings : [];
			this.knownSwitches = Array.isArray(portData?.switches) ? portData.switches : [];
			this.activeLeases = Array.isArray(leaseData?.dhcp_leases) ? leaseData.dhcp_leases : [];
			this.activeLeases6 = Array.isArray(lease6Data?.dhcp6_leases) ? lease6Data.dhcp6_leases : [];
			this.leaseSettings = settingsData?.lease_settings || {};
			this.updateLeaseSettingsInputs();
			this.updateCounts();
			this.renderStaticTable();
			this.renderPortsTable();
			this.renderActiveTable();
		}, this));
	},

	updateCounts() {
		const staticBadge = document.getElementById('kea-count-static');
		const portsBadge = document.getElementById('kea-count-ports');
		const activeBadge = document.getElementById('kea-count-active');
		if (staticBadge)
			staticBadge.textContent = String(this.reservations.length);
		if (portsBadge)
			portsBadge.textContent = String(this.portBindings.length);
		if (activeBadge)
			activeBadge.textContent = String(this.activeLeases.length);
	},

	updateLeaseSettingsInputs() {
		if (!this.leaseInputs)
			return;
		const ls = this.leaseSettings || {};
		this.leaseInputs.valid_lifetime.value = (ls.valid_lifetime != null) ? String(ls.valid_lifetime) : '';
		this.leaseInputs.min_valid_lifetime.value = (ls.min_valid_lifetime != null) ? String(ls.min_valid_lifetime) : '';
		this.leaseInputs.max_valid_lifetime.value = (ls.max_valid_lifetime != null) ? String(ls.max_valid_lifetime) : '';
	},

	saveLeaseSettings() {
		if (!this.leaseInputs)
			return;

		const saveBtn = document.getElementById('kea-settings-save');
		const errBox = document.getElementById('kea-settings-error');
		if (errBox)
			errBox.style.display = 'none';
		if (saveBtn) {
			saveBtn.disabled = true;
			saveBtn.classList.add('spinning');
		}

		const valid = this.leaseInputs.valid_lifetime.value.trim();
		const min = this.leaseInputs.min_valid_lifetime.value.trim();
		const max = this.leaseInputs.max_valid_lifetime.value.trim();

		callKeaUpdateLeaseSettings(valid, min, max).then(L.bind(function(res) {
			if (saveBtn) {
				saveBtn.disabled = false;
				saveBtn.classList.remove('spinning');
			}
			if (res && res.ok) {
				this.leaseSettings = res.lease_settings || this.leaseSettings;
				this.updateLeaseSettingsInputs();
				ui.addNotification(null, E('p', _('Lease settings updated and Kea reloaded.')), 'info');
			} else if (errBox) {
				errBox.textContent = res?.error || _('Validation failed');
				errBox.style.display = '';
			} else {
				ui.addNotification(null, E('p', _('Failed to update lease settings: %s').format(res?.error || _('Unknown error'))), 'error');
			}
		}, this)).catch(function(err) {
			if (saveBtn) {
				saveBtn.disabled = false;
				saveBtn.classList.remove('spinning');
			}
			const msg = err.message || String(err);
			if (errBox) {
				errBox.textContent = msg;
				errBox.style.display = '';
			} else {
				ui.addNotification(null, E('p', _('RPC error: %s').format(msg)), 'error');
			}
		});
	},

	switchTab(tabName) {
		this.activeTab = tabName;
		const tabs = [ 'static', 'ports', 'active', 'settings' ];
		for (const t of tabs) {
			const pane = document.getElementById('kea-pane-' + t);
			const tab = document.getElementById('kea-tab-' + t);
			if (pane)
				pane.style.display = (t === tabName) ? '' : 'none';
			if (tab)
				tab.className = (t === tabName) ? 'cbi-tab' : 'cbi-tab-disabled';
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
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': 'host-name', 'value': existing?.hostname || ''
		});
		const ipInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': '192.168.10.50', 'value': existing?.ip_address || ''
		});
		const macInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': 'aa:bb:cc:dd:ee:ff', 'value': existing?.hw_address || ''
		});
		const nextServerInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': _('Optional (PXE next-server)'), 'value': existing?.next_server || ''
		});
		const bootFileInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': _('Optional (e.g. ipxe.pxe)'), 'value': existing?.boot_file_name || ''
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

	openPortBindingModal(existing) {
		const isEdit = !!existing;
		const initProfile = detectProfile(existing);
		const defaultMac = existing?.switch_mac || (this.knownSwitches[0]?.mac || '');

		const subnetSelect = E('select', { 'class': 'cbi-input-select', 'style': 'width: 100%' },
			this.subnets.map(function(s) {
				const label = s.interface ? '%s (%s)'.format(s.interface, s.subnet) : s.subnet;
				const opt = E('option', { 'value': String(s.id) }, label);
				if (isEdit && s.id === existing.subnet_id)
					opt.selected = true;
				return opt;
			})
		);

		const swListId = 'kea-known-switches-list';
		const swDatalist = E('datalist', { 'id': swListId },
			this.knownSwitches.map(function(sw) {
				return E('option', { 'value': sw.mac });
			})
		);

		const switchMacInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'list': swListId, 'placeholder': 'a0:a3:f0:29:35:30', 'value': defaultMac
		});
		const portInput = E('input', {
			'type': 'number', 'min': '1', 'max': '65535', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': '2', 'value': existing ? String(existing.port) : ''
		});
		const ipInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': '192.168.10.104', 'value': existing?.ip_address || ''
		});
		const classNameInput = E('input', {
			'type': 'text', 'class': 'cbi-input-text', 'style': 'width: 100%',
			'placeholder': _('Optional (auto-generated if empty)'), 'value': existing?.class_name || ''
		});

		const cidOffInput = E('input', {
			'type': 'number', 'min': '-16', 'class': 'cbi-input-text', 'style': 'width: 6em',
			'value': String(existing?.cid_offset ?? OPT82_PROFILES[initProfile].cid_offset)
		});
		const cidLenInput = E('input', {
			'type': 'number', 'min': '1', 'max': '4', 'class': 'cbi-input-text', 'style': 'width: 5em',
			'value': String(existing?.cid_len ?? OPT82_PROFILES[initProfile].cid_len)
		});
		const ridOffInput = E('input', {
			'type': 'number', 'min': '0', 'class': 'cbi-input-text', 'style': 'width: 6em',
			'value': String(existing?.rid_offset ?? OPT82_PROFILES[initProfile].rid_offset)
		});
		const ridLenInput = E('input', {
			'type': 'number', 'min': '1', 'max': '16', 'class': 'cbi-input-text', 'style': 'width: 5em',
			'value': String(existing?.rid_len ?? OPT82_PROFILES[initProfile].rid_len)
		});

		const advBox = E('div', { 'style': initProfile === 'custom' ? '' : 'display: none' });

		const profileSelect = E('select', {
			'class': 'cbi-input-select', 'style': 'width: 100%',
			'change': function(ev) {
				const p = OPT82_PROFILES[ev.currentTarget.value];
				if (p && ev.currentTarget.value !== 'custom') {
					cidOffInput.value = String(p.cid_offset);
					cidLenInput.value = String(p.cid_len);
					ridOffInput.value = String(p.rid_offset);
					ridLenInput.value = String(p.rid_len);
					advBox.style.display = 'none';
				} else {
					advBox.style.display = '';
				}
			}
		}, Object.keys(OPT82_PROFILES).map(function(k) {
			const opt = E('option', { 'value': k }, OPT82_PROFILES[k].label);
			if (k === initProfile)
				opt.selected = true;
			return opt;
		}));

		const fieldRow = function(label, input) {
			return E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, label),
				E('div', { 'class': 'cbi-value-field' }, input)
			]);
		};

		advBox.appendChild(fieldRow(_('Circuit ID (offset / len)'), E('span', {}, [ cidOffInput, ' / ', cidLenInput ])));
		advBox.appendChild(fieldRow(_('Remote ID (offset / len)'), E('span', {}, [ ridOffInput, ' / ', ridLenInput ])));

		const errBox = E('div', { 'class': 'alert-message error', 'style': 'display: none; margin-top: 8px; white-space: pre-wrap' });

		const saveBtn = E('button', {
			'class': 'btn cbi-button-save',
			'click': L.bind(function() {
				errBox.style.display = 'none';
				saveBtn.disabled = true;
				saveBtn.classList.add('spinning');

				const sid = parseInt(subnetSelect.value, 10) || 0;
				const ip = ipInput.value.trim();
				const swMac = switchMacInput.value.trim().toLowerCase();
				const port = parseInt(portInput.value, 10) || 0;
				const cname = classNameInput.value.trim();
				const cidOff = parseInt(cidOffInput.value, 10) || 0;
				const cidLen = parseInt(cidLenInput.value, 10) || 1;
				const ridOff = parseInt(ridOffInput.value, 10) || 0;
				const ridLen = parseInt(ridLenInput.value, 10) || 6;

				const rpcCall = isEdit
					? callKeaUpdatePortBinding(
						existing.class_name, existing.subnet_id, existing.ip_address,
						sid, ip, swMac, port, cname, cidOff, cidLen, ridOff, ridLen
					)
					: callKeaAddPortBinding(sid, ip, swMac, port, cname, cidOff, cidLen, ridOff, ridLen);

				rpcCall.then(L.bind(function(res) {
					saveBtn.disabled = false;
					saveBtn.classList.remove('spinning');
					if (res && res.ok) {
						ui.hideModal();
						ui.addNotification(null, E('p', isEdit
							? _('Port binding updated (%s → port %d) and Kea reloaded.').format(ip, port)
							: _('Port binding added (%s → port %d) and Kea reloaded.').format(ip, port)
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

		ui.showModal(isEdit ? _('Edit Port Binding (Option 82)') : _('Add Port Binding (Option 82)'), [
			swDatalist,
			fieldRow(_('Subnet / Interface'), subnetSelect),
			fieldRow(_('Switch profile'), profileSelect),
			fieldRow(_('Switch MAC'), switchMacInput),
			fieldRow(_('Port number'), portInput),
			fieldRow(_('IPv4 address'), ipInput),
			fieldRow(_('Class name'), classNameInput),
			advBox,
			E('p', { 'class': 'cbi-value-description', 'style': 'margin-top: 6px' },
				_('If the chosen IP falls inside an UNKNOWN dynamic pool, it will be automatically split around the /32 port pool.')
			),
			errBox,
			E('div', { 'class': 'right', 'style': 'margin-top: 12px' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, [ _('Cancel') ]),
				' ',
				saveBtn
			])
		]);
	},

	confirmDeletePortBinding(b) {
		const delBtn = E('button', {
			'class': 'btn cbi-button-remove',
			'click': L.bind(function() {
				delBtn.disabled = true;
				delBtn.classList.add('spinning');
				callKeaDeletePortBinding(b.class_name, b.subnet_id, b.ip_address).then(L.bind(function(res) {
					delBtn.disabled = false;
					delBtn.classList.remove('spinning');
					ui.hideModal();
					if (res && res.ok) {
						ui.addNotification(null, E('p', _('Port binding deleted (%s / %s) and Kea reloaded.').format(b.ip_address, b.class_name)), 'info');
						return this.refreshAll();
					} else {
						ui.addNotification(null, E('p', _('Failed to delete port binding: %s').format(res?.error || _('Unknown error'))), 'error');
					}
				}, this)).catch(function(err) {
					delBtn.disabled = false;
					delBtn.classList.remove('spinning');
					ui.hideModal();
					ui.addNotification(null, E('p', _('RPC error: %s').format(err.message || err)), 'error');
				});
			}, this)
		}, [ _('Delete') ]);

		ui.showModal(_('Delete Port Binding'), [
			E('p', _('Delete Option 82 binding "%s" (switch %s, port %d → %s)?').format(b.class_name, b.switch_mac, b.port, b.ip_address)),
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
				const hay = [ r.hostname, r.ip_address, r.hw_address, r.client_id, r.interface, r.subnet, r.boot_file_name ].join(' ').toLowerCase();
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
				r.hw_address || (r.client_id ? 'cid:' + formatClientId(r.client_id) : '-'),
				extras.length ? '%h'.format(extras.join(', ')) : '-'
			];

			if (!this.isReadonly) {
				if (r.hw_address) {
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
				} else {
					cols.push(E('em', { 'title': _('Client-ID reservations are shown read-only') }, _('read-only')));
				}
			}

			return cols;
		}, this)), E('em', _('No static reservations matching filter')));
	},

	renderPortsTable() {
		const table = document.getElementById('kea_ports_table');
		if (!table)
			return;

		cbi_update_table(table, this.portBindings.map(L.bind(function(b) {
			const cols = [
				'%h'.format(b.interface || b.subnet || '-'),
				b.switch_mac || '-',
				String(b.port),
				b.ip_address || '-',
				'%h'.format(b.class_name || '-')
			];

			if (!this.isReadonly) {
				if (!b.read_only) {
					cols.push(E('div', { 'style': 'white-space: nowrap' }, [
						E('button', {
							'class': 'cbi-button cbi-button-edit',
							'click': L.bind(this.openPortBindingModal, this, b)
						}, [ _('Edit') ]),
						' ',
						E('button', {
							'class': 'cbi-button cbi-button-remove',
							'click': L.bind(this.confirmDeletePortBinding, this, b)
						}, [ _('Delete') ])
					]));
				} else {
					cols.push(E('em', { 'title': _('This pool has additional Kea classes or options and is shown read-only') }, _('read-only')));
				}
			}

			return cols;
		}, this)), E('em', _('No Option 82 port bindings configured')));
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
			const typeLabel = lease.static_type === 'port'
				? _('Static (Port)')
				: (lease.static ? _('Static') : _('Dynamic'));

			const cols = [
				'%h'.format(lease.interface || lease.subnet || '-'),
				'%h'.format(host),
				lease.ipaddr || '-',
				mac || '-',
				typeLabel,
				exp
			];

			if (!this.isReadonly) {
				cols.push(E('button', {
					'class': 'cbi-button cbi-button-apply',
					'click': L.bind(this.handleQuickReserve, this, lease),
					'disabled': lease.static || !mac || !lease.ipaddr
				}, [ lease.static ? typeLabel : _('Reserve IP') ]));
			}

			return cols;
		}, this)), E('em', _('No active leases found')));
	},

	render([resData, portData, leaseData, lease6Data, hostHints, settingsData]) {
		this.subnets = Array.isArray(resData?.subnets) ? resData.subnets : [];
		this.reservations = Array.isArray(resData?.reservations) ? resData.reservations : [];
		this.portBindings = Array.isArray(portData?.bindings) ? portData.bindings : [];
		this.knownSwitches = Array.isArray(portData?.switches) ? portData.switches : [];
		this.activeLeases = Array.isArray(leaseData?.dhcp_leases) ? leaseData.dhcp_leases : [];
		this.activeLeases6 = Array.isArray(lease6Data?.dhcp6_leases) ? lease6Data.dhcp6_leases : [];
		this.hostHints = hostHints;
		this.leaseSettings = settingsData?.lease_settings || {};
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

		const portsTable = E('table', { 'id': 'kea_ports_table', 'class': 'table' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Interface')),
				E('th', { 'class': 'th' }, _('Switch MAC')),
				E('th', { 'class': 'th' }, _('Port')),
				E('th', { 'class': 'th' }, _('IPv4 address')),
				E('th', { 'class': 'th' }, _('Class')),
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

		const ls = this.leaseSettings || {};
		const leaseValidInput = E('input', {
			'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '4294967295',
			'value': (ls.valid_lifetime != null) ? String(ls.valid_lifetime) : ''
		});
		const leaseMinInput = E('input', {
			'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '4294967295',
			'placeholder': _('default'), 'value': (ls.min_valid_lifetime != null) ? String(ls.min_valid_lifetime) : ''
		});
		const leaseMaxInput = E('input', {
			'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '4294967295',
			'placeholder': _('default'), 'value': (ls.max_valid_lifetime != null) ? String(ls.max_valid_lifetime) : ''
		});
		this.leaseInputs = {
			valid_lifetime: leaseValidInput,
			min_valid_lifetime: leaseMinInput,
			max_valid_lifetime: leaseMaxInput
		};
		if (this.isReadonly) {
			leaseValidInput.disabled = true;
			leaseMinInput.disabled = true;
			leaseMaxInput.disabled = true;
		}

		const settingsErrBox = E('div', { 'id': 'kea-settings-error', 'class': 'alert-message error', 'style': 'display: none; margin-top: 8px; white-space: pre-wrap' });
		const settingsFieldRow = function(label, input, hint) {
			return E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, label),
				E('div', { 'class': 'cbi-value-field' }, input),
				E('div', { 'class': 'cbi-value-description' }, hint)
			]);
		};

		const settingsPane = E('div', { 'id': 'kea-pane-settings', 'class': 'cbi-section', 'style': 'display: none' }, [
			E('div', { 'class': 'cbi-map-descr' },
				_('Global DHCPv4 lease lifetime settings in /etc/kea/kea-dhcp4.conf.')
			),
			settingsFieldRow(_('Default lease time (seconds)'), leaseValidInput,
				_('Used for clients that do not request a lease time via DHCP option 51.')),
			settingsFieldRow(_('Minimum lease time (seconds, optional)'), leaseMinInput,
				_('Leave empty to use the default value as the lower bound.')),
			settingsFieldRow(_('Maximum lease time (seconds, optional)'), leaseMaxInput,
				_('Leave empty to use the default value as the upper bound.')),
			E('p', { 'class': 'cbi-value-description' },
				_('Kea bounds client-requested lease times (option 51) by the min/default/max triplet.')
			),
			settingsErrBox,
			this.isReadonly ? E([]) : E('div', { 'class': 'right', 'style': 'margin-top: 12px' }, [
				E('button', {
					'id': 'kea-settings-save',
					'class': 'btn cbi-button-save',
					'click': L.bind(this.saveLeaseSettings, this)
				}, [ _('Save & Reload Kea') ])
			])
		]);

		const viewEl = E('div', { 'class': 'cbi-map' }, [
			E('h2', _('Kea DHCPv4')),
			E('div', { 'class': 'cbi-map-descr' },
				_('Manage Kea DHCPv4 reservations, Option 82 port bindings and global lease lifetime settings in /etc/kea/kea-dhcp4.conf (validated with kea-dhcp4 -t and applied via live config-reload).')
			),
			E('ul', { 'class': 'cbi-tabmenu' }, [
				E('li', { 'id': 'kea-tab-static', 'class': 'cbi-tab' }, [
					E('a', { 'href': '#', 'click': L.bind(function(ev) { ev.preventDefault(); this.switchTab('static'); }, this) }, [
						_('Static Leases'), ' (', E('span', { 'id': 'kea-count-static' }, String(this.reservations.length)), ')'
					])
				]),
				E('li', { 'id': 'kea-tab-ports', 'class': 'cbi-tab-disabled' }, [
					E('a', { 'href': '#', 'click': L.bind(function(ev) { ev.preventDefault(); this.switchTab('ports'); }, this) }, [
						_('Port Bindings (Option 82)'), ' (', E('span', { 'id': 'kea-count-ports' }, String(this.portBindings.length)), ')'
					])
				]),
				E('li', { 'id': 'kea-tab-active', 'class': 'cbi-tab-disabled' }, [
					E('a', { 'href': '#', 'click': L.bind(function(ev) { ev.preventDefault(); this.switchTab('active'); }, this) }, [
						_('Active Leases'), ' (', E('span', { 'id': 'kea-count-active' }, String(this.activeLeases.length)), ')'
					])
				]),
				E('li', { 'id': 'kea-tab-settings', 'class': 'cbi-tab-disabled' }, [
					E('a', { 'href': '#', 'click': L.bind(function(ev) { ev.preventDefault(); this.switchTab('settings'); }, this) }, [
						_('Settings')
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
			E('div', { 'id': 'kea-pane-ports', 'class': 'cbi-section', 'style': 'display: none' }, [
				E('div', { 'style': 'display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px' }, [
					E('span', { 'class': 'cbi-value-description' },
						_('Bind a fixed IPv4 (/32 pool) to a switch port via DHCP Option 82 (Circuit ID + Remote ID).')
					),
					this.isReadonly ? E([]) : E('button', {
						'class': 'cbi-button cbi-button-add',
						'style': 'margin-left: auto',
						'click': L.bind(this.openPortBindingModal, this, null)
					}, [ _('Add Port Binding') ])
				]),
				portsTable
			]),
			E('div', { 'id': 'kea-pane-active', 'class': 'cbi-section', 'style': 'display: none' }, [
				activeTable
			]),
			settingsPane
		]);

		requestAnimationFrame(L.bind(function() {
			this.renderStaticTable();
			this.renderPortsTable();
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
