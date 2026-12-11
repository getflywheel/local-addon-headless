// Built-artifact contract test harness.
//
// The `@getflywheel/local` runtime and `electron` only exist inside the Local
// desktop app, so we map them to lightweight mocks and load the compiled
// CommonJS bundles from `lib/`. Real `@getflywheel/local-components`, `react`,
// `react-dom`, `mobx`, `mobx-react`, `fs-extra`, `xterm`, `xterm-addon-fit`,
// and bundled `npm` are exercised directly.
module.exports = {
	testEnvironment: 'jsdom',
	testMatch: ['<rootDir>/test/**/*.test.js'],
	// The compiled output is plain CommonJS; no transforms are needed.
	transform: {},
	clearMocks: true,
	setupFiles: ['<rootDir>/test/setup.js'],
	moduleNameMapper: {
		'^electron$': '<rootDir>/test/mocks/electron.js',
		'^@getflywheel/local$': '<rootDir>/test/mocks/local.js',
		'^@getflywheel/local/main$': '<rootDir>/test/mocks/local-main.js',
		'^@getflywheel/local/renderer$': '<rootDir>/test/mocks/local-renderer.js',
	},
};
