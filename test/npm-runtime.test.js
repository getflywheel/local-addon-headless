/**
 * Smoke tests for the bundled `npm` runtime (`node_modules/npm`), exercising
 * CLI resolution, version alignment with `package.json`, and offline `tar` +
 * `cross-spawn` plumbing in an isolated temp directory.
 */
const { spawnSync } = require('child_process');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const packageJson = require('../package.json');
const npmCliPath = path.join(repoRoot, 'node_modules', 'npm', 'bin', 'npm-cli.js');
const npxCliPath = path.join(repoRoot, 'node_modules', 'npm', 'bin', 'npx-cli.js');

describe('bundled npm runtime smoke', () => {
	let tempDir;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-headless-npm-smoke-'));
	});

	afterEach(async () => {
		if (tempDir) {
			await fs.remove(tempDir);
		}
	});

	function createOfflineNpmEnv() {
		const cacheDir = path.join(tempDir, '.npm-cache');
		const emptyConfig = path.join(tempDir, '.npmrc');
		fs.ensureDirSync(cacheDir);
		fs.writeFileSync(emptyConfig, '');

		return {
			...process.env,
			ELECTRON_RUN_AS_NODE: '1',
			NPM_CONFIG_CACHE: cacheDir,
			NPM_CONFIG_USERCONFIG: emptyConfig,
			NPM_CONFIG_OFFLINE: 'true',
			NPM_CONFIG_AUDIT: 'false',
			NPM_CONFIG_FUND: 'false',
			NPM_CONFIG_UPDATE_NOTIFIER: 'false',
		};
	}

	it('resolves bundled npm-cli.js and npx-cli.js and matches package.json dependencies.npm version', () => {
		expect(fs.existsSync(npmCliPath)).toBe(true);
		expect(fs.existsSync(npxCliPath)).toBe(true);

		const result = spawnSync(process.execPath, [npmCliPath, '--version'], {
			cwd: tempDir,
			env: createOfflineNpmEnv(),
			encoding: 'utf8',
		});

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe(packageJson.dependencies.npm);
	});

	it('completes an offline local pack (tar) and script execution (cross-spawn) plumbing check without network access', () => {
		const pkgDir = path.join(tempDir, 'fixture-pkg');
		fs.ensureDirSync(pkgDir);
		fs.writeJsonSync(path.join(pkgDir, 'package.json'), {
			name: 'headless-npm-smoke-fixture',
			version: '1.0.0',
			main: 'index.js',
			scripts: {
				'smoke-spawn': 'node -e "process.stdout.write(\'cross-spawn-ok\')"',
			},
		});
		fs.writeFileSync(path.join(pkgDir, 'index.js'), 'module.exports = "ok";\n');

		const env = createOfflineNpmEnv();

		// Exercises bundled npm's tarball packing (`tar` / `pacote` / `npm-packlist`).
		const packResult = spawnSync(process.execPath, [npmCliPath, 'pack', '--json'], {
			cwd: pkgDir,
			env,
			encoding: 'utf8',
		});

		expect(packResult.status).toBe(0);
		const packInfo = JSON.parse(packResult.stdout);
		expect(packInfo).toHaveLength(1);
		expect(packInfo[0].filename).toBe('headless-npm-smoke-fixture-1.0.0.tgz');
		expect(packInfo[0].files.map((f) => f.path)).toEqual(
			expect.arrayContaining(['index.js', 'package.json']),
		);
		expect(fs.existsSync(path.join(pkgDir, packInfo[0].filename))).toBe(true);

		// Exercises bundled npm's script spawning (`@npmcli/run-script` / `cross-spawn`).
		const runResult = spawnSync(process.execPath, [npmCliPath, 'run', '--silent', 'smoke-spawn'], {
			cwd: pkgDir,
			env,
			encoding: 'utf8',
		});

		expect(runResult.status).toBe(0);
		expect(runResult.stdout.trim()).toBe('cross-spawn-ok');
	});
});
