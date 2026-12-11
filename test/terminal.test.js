/**
 * Contract test for the built terminal BrowserWindow bundle (`lib/terminal.js`).
 *
 * Exercises real `@xterm/xterm` and `@xterm/addon-fit` mounted into a jsdom
 * `#terminal` container while mocking only `electron`'s `ipcRenderer`.
 */
const fs = require('fs');
const path = require('path');

const IPC_EVENTS = {
	WRITE_XTERM: 'localHeadless:writeDataToXterm',
	CLEAR_XTERM: 'localHeadless:clearXterm',
	RESIZE_XTERM: 'localHeadless:resizeXterm',
};

const terminalBundlePath = require.resolve('../lib/terminal.js');

function loadTerminalBundle() {
	delete require.cache[terminalBundlePath];
	require(terminalBundlePath);
}

describe('terminal: xterm bridge', () => {
	const { ipcRenderer } = require('electron');
	let terminalRoot;

	beforeEach(() => {
		ipcRenderer.__reset();
		ipcRenderer.on.mockClear();
		ipcRenderer.listenerCount.mockClear();

		document.body.innerHTML = '<div id="terminal"></div>';
		terminalRoot = document.getElementById('terminal');
	});

	afterEach(() => {
		ipcRenderer.__reset();
		document.body.innerHTML = '';
	});

	it('mounts real @xterm/xterm + FitAddon into #terminal and binds IPC listeners once', () => {
		loadTerminalBundle();

		expect(terminalRoot.querySelector('.xterm')).not.toBeNull();
		expect(ipcRenderer.listenerCount(IPC_EVENTS.WRITE_XTERM)).toBe(1);
		expect(ipcRenderer.listenerCount(IPC_EVENTS.CLEAR_XTERM)).toBe(1);
		expect(ipcRenderer.listenerCount(IPC_EVENTS.RESIZE_XTERM)).toBe(1);

		// Re-evaluating the bundle must respect the listenerCount guard and avoid duplicates.
		loadTerminalBundle();

		expect(ipcRenderer.listenerCount(IPC_EVENTS.WRITE_XTERM)).toBe(1);
		expect(ipcRenderer.listenerCount(IPC_EVENTS.CLEAR_XTERM)).toBe(1);
		expect(ipcRenderer.listenerCount(IPC_EVENTS.RESIZE_XTERM)).toBe(1);
	});

	it('handles WRITE_XTERM, CLEAR_XTERM, and RESIZE_XTERM IPC events without throwing', () => {
		loadTerminalBundle();

		expect(() => {
			ipcRenderer.__emit(IPC_EVENTS.WRITE_XTERM, {}, 'ready - started server on http://localhost:3000\n');
			ipcRenderer.__emit(IPC_EVENTS.RESIZE_XTERM, {});
			ipcRenderer.__emit(IPC_EVENTS.CLEAR_XTERM, {});
		}).not.toThrow();
	});

	it('references an existing @xterm/xterm stylesheet from xterm.html', () => {
		const htmlPath = path.resolve(__dirname, '../src/renderer/_browserWindows/xterm.html');
		const html = fs.readFileSync(htmlPath, 'utf8');
		const match = html.match(/href="([^"]*xterm\.css)"/);

		expect(match).not.toBeNull();

		const resolvedCss = path.resolve(path.dirname(htmlPath), match[1]);
		expect(fs.existsSync(resolvedCss)).toBe(true);
	});
});
