/**
 * Contract tests for the compiled main-process entry point (`lib/main.js`).
 */
const { EventEmitter } = require('events');
const path = require('path');

describe('built lib/main.js contract', () => {
	let electron;
	let Local;
	let LocalMain;
	let registerMain;

	beforeEach(() => {
		jest.resetModules();
		electron = require('electron');
		Local = require('@getflywheel/local');
		LocalMain = require('@getflywheel/local/main');
		electron.BrowserWindow.__reset();
		LocalMain.__reset();
		registerMain = require('../lib/main.js').default;
		registerMain();
	});

	describe('main: lightning service and xterm IPC', () => {
		it('registers NodeJSService as lightning service nodejs v1.0.0', () => {
			expect(LocalMain.registerLightningService).toHaveBeenCalledTimes(1);
			const [ServiceClass, serviceName, version] = LocalMain.registerLightningService.mock.calls[0];
			expect(serviceName).toBe('nodejs');
			expect(version).toBe('1.0.0');
			expect(ServiceClass.prototype).toBeInstanceOf(LocalMain.LightningService);
		});

		it('wires localHeadless:openXterm IPC listener and tracks analytics', () => {
			expect(LocalMain.addIpcAsyncListener).toHaveBeenCalledWith(
				'localHeadless:openXterm',
				expect.any(Function),
			);

			const openXtermHandler = LocalMain.__ipcAsyncListeners.get('localHeadless:openXterm');
			openXtermHandler({ id: 'site-no-proc', name: 'Inactive Site' });

			expect(electron.BrowserWindow.__instances).toHaveLength(0);
			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_atlas_console_open',
			);
		});
	});

	describe('main: site creation filters', () => {
		it('defaultSiteServices attaches nodejs lightning frontend service only when useHeadlessFramework is on', () => {
			const enabled = LocalMain.HooksMain.applyFilters(
				'defaultSiteServices',
				{ php: { version: '8.1.9' } },
				{ customOptions: { useHeadlessFramework: 'on' } },
			);

			expect(enabled).toEqual({
				php: { version: '8.1.9' },
				nodejs: {
					version: '1.0.0',
					type: Local.SiteServiceType.LIGHTNING,
					role: Local.SiteServiceRole.FRONTEND,
				},
			});

			const disabled = LocalMain.HooksMain.applyFilters(
				'defaultSiteServices',
				{ php: { version: '8.1.9' } },
				{ customOptions: { useHeadlessFramework: 'off' } },
			);
			expect(disabled).toEqual({ php: { version: '8.1.9' } });

			const missing = LocalMain.HooksMain.applyFilters(
				'defaultSiteServices',
				{ php: { version: '8.1.9' } },
				{},
			);
			expect(missing).toEqual({ php: { version: '8.1.9' } });
		});

		it('modifyAddSiteObjectBeforeCreation copies customOptions and emits analytics only for headless sites', () => {
			const headlessSite = {
				environment: 'preferred',
				multiSite: '',
				services: { nodejs: { version: '1.0.0' } },
			};
			const newSiteInfo = {
				customOptions: {
					useHeadlessFramework: 'on',
					bpId: 'faust-blueprint-atlas-1',
					headlessUrl: 'https://github.com/wpengine/faust-scaffold',
				},
			};

			const updated = LocalMain.HooksMain.applyFilters(
				'modifyAddSiteObjectBeforeCreation',
				headlessSite,
				newSiteInfo,
			);

			expect(updated.customOptions).toEqual(newSiteInfo.customOptions);
			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_site_new_added_atlas',
				{
					environment: 'preferred',
					multiSite: '',
					siteServices: headlessSite.services,
					blueprint: 'faust-blueprint-atlas-1',
				},
			);

			// Blueprint defaults to false when not provided.
			LocalMain.sendIPCEvent.mockClear();
			const plainHeadlessSite = {
				environment: 'custom',
				multiSite: 'ms-subdir',
				services: {},
			};
			LocalMain.HooksMain.applyFilters(
				'modifyAddSiteObjectBeforeCreation',
				plainHeadlessSite,
				{ customOptions: { useHeadlessFramework: 'on' } },
			);
			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_site_new_added_atlas',
				expect.objectContaining({ blueprint: false }),
			);

			// Non-headless site is untouched and does not emit analytics.
			LocalMain.sendIPCEvent.mockClear();
			const regularSite = { environment: 'preferred', multiSite: '', services: {} };
			const untouched = LocalMain.HooksMain.applyFilters(
				'modifyAddSiteObjectBeforeCreation',
				regularSite,
				{ customOptions: { useHeadlessFramework: 'off' } },
			);
			expect(untouched.customOptions).toBeUndefined();
			expect(LocalMain.sendIPCEvent).not.toHaveBeenCalled();
		});
	});

	describe('main: import and export hooks', () => {
		it('importSiteManifest sets useHeadlessFramework on when site has a frontend service', () => {
			const headlessSite = {
				getSiteServiceByRole: jest.fn((role) => (role === Local.SiteServiceRole.FRONTEND ? { name: 'nodejs' } : null)),
			};
			const regularSite = {
				getSiteServiceByRole: jest.fn(() => null),
			};

			const headlessManifest = LocalMain.HooksMain.applyFilters(
				'importSiteManifest',
				{ customOptions: {} },
				headlessSite,
			);
			expect(headlessManifest.customOptions.useHeadlessFramework).toBe('on');

			const regularManifest = LocalMain.HooksMain.applyFilters(
				'importSiteManifest',
				{ customOptions: {} },
				regularSite,
			);
			expect(regularManifest.customOptions.useHeadlessFramework).toBeUndefined();
		});

		it('exportSiteFileFilter excludes /app-node/node_modules and retains other paths', () => {
			expect(
				LocalMain.HooksMain.applyFilters(
					'exportSiteFileFilter',
					true,
					'/tmp/site/app-node/node_modules/next/index.js',
					'/app-node/node_modules/next/index.js',
				),
			).toBe(false);

			expect(
				LocalMain.HooksMain.applyFilters(
					'exportSiteFileFilter',
					true,
					'/tmp/site/app-node/pages/index.js',
					'/app-node/pages/index.js',
				),
			).toBe(true);

			expect(
				LocalMain.HooksMain.applyFilters(
					'exportSiteFileFilter',
					true,
					'/tmp/site/app/public/wp-config.php',
					'/app/public/wp-config.php',
				),
			).toBe(true);
		});

		it('importSiteChangeDomain updates faustwp_settings.frontend_uri when changed', async () => {
			const site = {
				frontendUrl: 'http://localhost:10010',
				getSiteServiceByRole: jest.fn((role) => (role === Local.SiteServiceRole.FRONTEND ? { name: 'nodejs' } : null)),
			};

			LocalMain.cradle.wpCli.run
				.mockResolvedValueOnce(JSON.stringify({ secret_key: 'abc-123', frontend_uri: 'http://localhost:10005' }))
				.mockResolvedValueOnce('');

			await LocalMain.HooksMain.doAction('importSiteChangeDomain', site);

			expect(LocalMain.cradle.wpCli.run).toHaveBeenNthCalledWith(1, site, [
				'option',
				'get',
				'faustwp_settings',
				'--format=json',
			]);
			expect(LocalMain.cradle.wpCli.run).toHaveBeenNthCalledWith(2, site, [
				'option',
				'update',
				'faustwp_settings',
				JSON.stringify({ secret_key: 'abc-123', frontend_uri: 'http://localhost:10010' }),
				'--format=json',
			]);
		});

		it('importSiteChangeDomain skips update when frontend_uri already matches or site is non-headless', async () => {
			const matchingSite = {
				frontendUrl: 'http://localhost:10010',
				getSiteServiceByRole: jest.fn(() => ({ name: 'nodejs' })),
			};
			LocalMain.cradle.wpCli.run.mockResolvedValueOnce(
				JSON.stringify({ secret_key: 'abc-123', frontend_uri: 'http://localhost:10010' }),
			);

			await LocalMain.HooksMain.doAction('importSiteChangeDomain', matchingSite);
			expect(LocalMain.cradle.wpCli.run).toHaveBeenCalledTimes(1);

			LocalMain.cradle.wpCli.run.mockClear();
			const regularSite = {
				frontendUrl: 'http://localhost:10010',
				getSiteServiceByRole: jest.fn(() => null),
			};
			await LocalMain.HooksMain.doAction('importSiteChangeDomain', regularSite);
			expect(LocalMain.cradle.wpCli.run).not.toHaveBeenCalled();
		});

		it('importSiteChangeDomain catches errors and logs without throwing', async () => {
			const site = {
				frontendUrl: 'http://localhost:10010',
				getSiteServiceByRole: jest.fn(() => ({ name: 'nodejs' })),
			};
			LocalMain.cradle.wpCli.run.mockRejectedValueOnce(new Error('WP-CLI unavailable'));

			await expect(
				LocalMain.HooksMain.doAction('importSiteChangeDomain', site),
			).resolves.toEqual([null]);

			expect(LocalMain.cradle.localLogger.error).toHaveBeenCalledWith(
				expect.stringContaining('WP-CLI unavailable'),
			);
		});
	});

	describe('main: terminal lifecycle hooks', () => {
		function createMockProcess(name) {
			return {
				name,
				childProcess: {
					stdout: new EventEmitter(),
					stderr: new EventEmitter(),
				},
			};
		}

		it('pipes nodejs stdout/stderr, replays on BrowserWindow show, focuses existing window, and cleans up on stop', async () => {
			const site = { id: 'site-term-1', name: 'My Headless Site' };
			const phpProc = createMockProcess('php');
			const nodeProc = createMockProcess('nodejs');

			await LocalMain.HooksMain.doAction('siteStarted', site, [phpProc, nodeProc]);

			// Emit output before the terminal window is opened; php output must be ignored.
			phpProc.childProcess.stdout.emit('data', Buffer.from('php noise\n'));
			nodeProc.childProcess.stdout.emit('data', Buffer.from('ready - started server\n'));
			nodeProc.childProcess.stderr.emit('data', Buffer.from('warn - dev mode\n'));

			const openXtermHandler = LocalMain.__ipcAsyncListeners.get('localHeadless:openXterm');
			openXtermHandler(site);

			expect(electron.BrowserWindow.__instances).toHaveLength(1);
			const win = electron.BrowserWindow.__instances[0];
			expect(win.options.title).toContain('My Headless Site');
			expect(win.loadFile).toHaveBeenCalledWith(
				path.resolve(__dirname, '../src/renderer/_browserWindows/xterm.html'),
			);

			// Navigation and window open handlers are locked down.
			const navEvent = { preventDefault: jest.fn() };
			win.webContents.emit('will-navigate', navEvent);
			expect(navEvent.preventDefault).toHaveBeenCalledTimes(1);
			const openHandler = win.webContents.setWindowOpenHandler.mock.calls[0][0];
			expect(openHandler({ url: 'https://example.com' })).toEqual({ action: 'deny' });

			// Showing the window reveals it and replays buffered stdout/stderr.
			win.emit('ready-to-show');
			expect(win.show).toHaveBeenCalledTimes(1);

			win.emit('show');
			expect(win.webContents.send).toHaveBeenCalledWith(
				'localHeadless:writeDataToXterm',
				'ready - started server\n',
			);
			expect(win.webContents.send).toHaveBeenCalledWith(
				'localHeadless:writeDataToXterm',
				'warn - dev mode\n',
			);
			expect(win.webContents.send).not.toHaveBeenCalledWith(
				'localHeadless:writeDataToXterm',
				'php noise\n',
			);

			// Live output streams directly to open window.
			nodeProc.childProcess.stdout.emit('data', Buffer.from('compiled successfully\n'));
			expect(win.webContents.send).toHaveBeenCalledWith(
				'localHeadless:writeDataToXterm',
				'compiled successfully\n',
			);

			// Resize events forward RESIZE_XTERM.
			win.webContents.send.mockClear();
			win.emit('will-resize');
			win.emit('maximize');
			win.emit('unmaximize');
			expect(win.webContents.send).toHaveBeenCalledTimes(3);
			expect(win.webContents.send).toHaveBeenNthCalledWith(1, 'localHeadless:resizeXterm');
			expect(win.webContents.send).toHaveBeenNthCalledWith(2, 'localHeadless:resizeXterm');
			expect(win.webContents.send).toHaveBeenNthCalledWith(3, 'localHeadless:resizeXterm');

			// Re-opening focuses existing window rather than creating a duplicate.
			openXtermHandler(site);
			expect(electron.BrowserWindow.__instances).toHaveLength(1);
			expect(win.focus).toHaveBeenCalledTimes(1);

			// Stopping the site clears xterm and deregisters the node process.
			await LocalMain.HooksMain.doAction('siteStopped', site);
			expect(win.webContents.send).toHaveBeenCalledWith('localHeadless:clearXterm');

			// Closing deregisters window; opening after stop does not spawn a new window.
			win.emit('close');
			openXtermHandler(site);
			expect(electron.BrowserWindow.__instances).toHaveLength(1);
		});
	});
});
