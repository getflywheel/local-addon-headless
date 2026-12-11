/**
 * Contract tests for `NodeJSService` (captured via compiled `lib/main.js`).
 */
const fs = require('fs-extra');
const os = require('os');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');

describe('NodeJSService contract (captured from built lib/main.js)', () => {
	let LocalMain;
	let NodeJSService;
	let tempDirs;

	beforeEach(() => {
		jest.resetModules();
		LocalMain = require('@getflywheel/local/main');
		LocalMain.__reset();
		const registerMain = require('../lib/main.js').default;
		registerMain();
		NodeJSService = LocalMain.registerLightningService.mock.calls[0][0];
		tempDirs = [];
	});

	afterEach(async () => {
		await Promise.all(tempDirs.map((dir) => fs.remove(dir)));
	});

	function createTempSiteDir() {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-headless-site-'));
		tempDirs.push(dir);
		return dir;
	}

	function createSite(longPath, overrides = {}) {
		return {
			id: 'site-node-1',
			name: 'Atlas Site',
			longPath,
			backendUrl: 'http://atlas-site.local',
			frontendUrl: 'http://localhost:10020',
			services: {
				nodejs: {
					ports: { HTTP: [10020] },
				},
			},
			customOptions: {},
			...overrides,
		};
	}

	describe('NodeJSService: config and start', () => {
		it('exposes requiredPorts, bins, electronifiedPATH, defaultEnv, and start() descriptor', () => {
			const siteDir = createTempSiteDir();
			const site = createSite(siteDir);
			const service = new NodeJSService(site, {});

			expect(service.serviceName).toBe('nodejs');
			expect(service.binVersion).toBe('1.0.0');
			expect(service.requiredPorts).toEqual({ HTTP: 1 });

			expect(service.bins).toEqual({
				[LocalMain.LightningServicePlatform.Darwin]: { electron: process.execPath },
				[LocalMain.LightningServicePlatform.Win32]: { electron: process.execPath },
				[LocalMain.LightningServicePlatform.Linux]: { electron: process.execPath },
			});

			const expectedElectronNodeDir = path.join(repoRoot, 'electron-node');
			expect(service.electronifiedPATH.split(path.delimiter)[0]).toBe(expectedElectronNodeDir);

			const expectedNpmCli = path.join(repoRoot, 'node_modules', 'npm', 'bin', 'npm-cli.js');
			expect(service.defaultEnv).toEqual({
				LOCAL_ELECTRON_PATH: process.execPath,
				ELECTRON_RUN_AS_NODE: '1',
				PATH: service.electronifiedPATH,
				NPM_PATH: expectedNpmCli,
				NPM_CONFIG_PREFIX: repoRoot,
			});

			expect(service.start()).toEqual([
				{
					name: 'nodejs',
					binPath: expectedNpmCli,
					args: ['run', 'dev'],
					cwd: path.join(siteDir, 'app-node'),
					env: {
						...service.defaultEnv,
						PORT: '10020',
						WORDPRESS_URL: 'http://atlas-site.local',
						WORDPRESS_API_URL: 'http://atlas-site.local/graphql',
						FAUST_NO_INTERACTION: 'true',
					},
				},
			]);
		});
	});

	describe('NodeJSService: provisioning lifecycle', () => {
		it('preprovision() runs npm install and rewrites .env.local when app-node already exists (import)', async () => {
			const siteDir = createTempSiteDir();
			const appNodeDir = path.join(siteDir, 'app-node');
			await fs.ensureDir(appNodeDir);

			const envPath = path.join(appNodeDir, '.env.local');
			await fs.writeFile(
				envPath,
				'NEXT_PUBLIC_WORDPRESS_URL=http://old-site.local\nFAUST_SECRET_KEY=keep-me\n',
			);

			const site = createSite(siteDir, { backendUrl: 'http://imported-site.local' });
			const service = new NodeJSService(site, {});

			await service.preprovision();

			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'updateSiteMessage',
				site.id,
				'Installing Faust.js',
			);
			expect(LocalMain.execFilePromise).toHaveBeenCalledWith(
				process.execPath,
				[path.resolve(repoRoot, 'node_modules', 'npm', 'bin', 'npm-cli.js'), 'install'],
				{
					cwd: appNodeDir,
					env: service.defaultEnv,
				},
			);

			const updatedEnv = await fs.readFile(envPath, 'utf8');
			expect(updatedEnv).toBe(
				'NEXT_PUBLIC_WORDPRESS_URL=http://imported-site.local\nFAUST_SECRET_KEY=keep-me\n',
			);
		});

		it('preprovision() runs npx create-next-app with default or custom blueprint headlessUrl on fresh sites', async () => {
			const defaultSiteDir = createTempSiteDir();
			const defaultSite = createSite(defaultSiteDir);
			const defaultService = new NodeJSService(defaultSite, {});

			await defaultService.preprovision();

			const expectedNpxCli = path.resolve(repoRoot, 'node_modules', 'npm', 'bin', 'npx-cli.js');
			expect(LocalMain.execFilePromise).toHaveBeenCalledWith(
				process.execPath,
				[
					expectedNpxCli,
					'create-next-app',
					'--example',
					'https://github.com/wpengine/faustjs/tree/main/examples/next/faustwp-getting-started',
					'--use-npm',
					'app-node',
				],
				{
					cwd: defaultSiteDir,
					env: defaultService.defaultEnv,
				},
			);

			LocalMain.execFilePromise.mockClear();
			const customSiteDir = createTempSiteDir();
			const customSite = createSite(customSiteDir, {
				customOptions: {
					headlessUrl: 'https://github.com/wpengine/faust-scaffold',
				},
			});
			const customService = new NodeJSService(customSite, {});

			await customService.preprovision();

			expect(LocalMain.execFilePromise).toHaveBeenCalledWith(
				process.execPath,
				[
					expectedNpxCli,
					'create-next-app',
					'--example',
					'https://github.com/wpengine/faust-scaffold',
					'--use-npm',
					'app-node',
				],
				{
					cwd: customSiteDir,
					env: customService.defaultEnv,
				},
			);
		});

		it('preprovision() delegates failures to errorHandler and throws', async () => {
			const siteDir = createTempSiteDir();
			const site = createSite(siteDir);
			const service = new NodeJSService(site, {});
			const boom = new Error('npx failed');
			LocalMain.execFilePromise.mockRejectedValueOnce(boom);

			await expect(service.preprovision()).rejects.toThrow(
				'error encountered during preprovision step',
			);

			expect(LocalMain.cradle.errorHandler.handleError).toHaveBeenCalledWith(
				expect.objectContaining({
					error: boom,
					message: 'error encountered during preprovision step',
				}),
			);
		});

		it('finalizeNewSite() and configureFaust() install plugins, update faustwp_settings, write .env.local, restart, launch installCommand, and track analytics', async () => {
			const siteDir = createTempSiteDir();
			const appNodeDir = path.join(siteDir, 'app-node');
			await fs.ensureDir(appNodeDir);

			const site = createSite(siteDir, {
				customOptions: {
					additionalPlugins: ['atlas-search'],
					installCommand: 'wp atlas blueprint import example.zip',
				},
			});
			const service = new NodeJSService(site, {});

			LocalMain.cradle.wpCli.run.mockImplementation(async (_site, args) => {
				if (args[0] === 'option' && args[1] === 'get') {
					return JSON.stringify({ secret_key: 'faust-secret-xyz', existing_flag: true });
				}
				return '';
			});

			await service.finalizeNewSite();

			expect(LocalMain.cradle.siteDatabase.waitForDB).toHaveBeenCalledWith(site);
			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'updateSiteMessage',
				site.id,
				'Installing WordPress plugins',
			);
			expect(LocalMain.cradle.wpCli.run).toHaveBeenCalledWith(site, ['plugin', 'install', '--activate', 'faustwp']);
			expect(LocalMain.cradle.wpCli.run).toHaveBeenCalledWith(site, ['plugin', 'install', '--activate', 'wp-graphql']);
			expect(LocalMain.cradle.wpCli.run).toHaveBeenCalledWith(site, ['plugin', 'install', '--activate', 'atlas-search']);

			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'updateSiteMessage',
				site.id,
				'Configuring WordPress for Faust.js',
			);
			expect(LocalMain.cradle.wpCli.run).toHaveBeenCalledWith(site, [
				'option',
				'update',
				'faustwp_settings',
				JSON.stringify({
					secret_key: 'faust-secret-xyz',
					existing_flag: true,
					frontend_uri: site.frontendUrl,
				}),
				'--format=json',
			]);

			const writtenEnv = await fs.readFile(path.join(appNodeDir, '.env.local'), 'utf8');
			expect(writtenEnv).toContain(`NEXT_PUBLIC_WORDPRESS_URL=${site.backendUrl}`);
			expect(writtenEnv).toContain('FAUST_SECRET_KEY=faust-secret-xyz');

			expect(LocalMain.cradle.siteProcessManager.restart).toHaveBeenCalledWith(site);

			const expectedExitSuffix = os.platform() === 'win32' ? ' & exit' : '; exit';
			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'siteShellEntry:launch',
				site,
				`wp atlas blueprint import example.zip${expectedExitSuffix}`,
			);
			expect(LocalMain.sendIPCEvent).toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_atlas_site_provisioned',
			);
		});

		it('finalizeNewSite() delegates errors to errorHandler and halts without tracking SITE_PROVISIONED', async () => {
			const siteDir = createTempSiteDir();
			const site = createSite(siteDir);
			const service = new NodeJSService(site, {});
			const dbErr = new Error('DB timeout');
			LocalMain.cradle.siteDatabase.waitForDB.mockRejectedValueOnce(dbErr);

			await expect(service.finalizeNewSite()).rejects.toThrow(
				'error encountered during finalizeNewSite step',
			);

			expect(LocalMain.cradle.errorHandler.handleError).toHaveBeenCalledWith(
				expect.objectContaining({
					error: dbErr,
					message: 'error encountered during finalizeNewSite step',
				}),
			);
			expect(LocalMain.sendIPCEvent).not.toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_atlas_site_provisioned',
			);
		});
	});
});
