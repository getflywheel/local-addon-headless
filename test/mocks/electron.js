const { EventEmitter } = require('events');

class MockWebContents extends EventEmitter {
	constructor() {
		super();
		this.send = jest.fn();
		this.setWindowOpenHandler = jest.fn();
	}
}

class MockBrowserWindow extends EventEmitter {
	constructor(options) {
		super();
		this.options = options;
		this.webContents = new MockWebContents();
		this.show = jest.fn();
		this.focus = jest.fn();
		this.loadFile = jest.fn();
		this.close = jest.fn(() => {
			this.emit('close');
		});
		MockBrowserWindow.__instances.push(this);
	}
}

MockBrowserWindow.__instances = [];
MockBrowserWindow.__reset = () => {
	MockBrowserWindow.__instances.length = 0;
};

const ipcRendererEmitter = new EventEmitter();

const ipcRenderer = {
	send: jest.fn(),
	on: jest.fn((channel, listener) => {
		ipcRendererEmitter.on(channel, listener);
		return ipcRenderer;
	}),
	once: jest.fn((channel, listener) => {
		ipcRendererEmitter.once(channel, listener);
		return ipcRenderer;
	}),
	removeListener: jest.fn((channel, listener) => {
		ipcRendererEmitter.removeListener(channel, listener);
		return ipcRenderer;
	}),
	removeAllListeners: jest.fn((channel) => {
		ipcRendererEmitter.removeAllListeners(channel);
		return ipcRenderer;
	}),
	listenerCount: jest.fn((channel) => ipcRendererEmitter.listenerCount(channel)),
	__emit(channel, ...args) {
		ipcRendererEmitter.emit(channel, ...args);
	},
	__reset() {
		ipcRendererEmitter.removeAllListeners();
	},
};

const ipcMainEmitter = new EventEmitter();

const ipcMain = {
	on: jest.fn((channel, listener) => {
		ipcMainEmitter.on(channel, listener);
		return ipcMain;
	}),
	removeListener: jest.fn((channel, listener) => {
		ipcMainEmitter.removeListener(channel, listener);
		return ipcMain;
	}),
	__emit(channel, ...args) {
		ipcMainEmitter.emit(channel, ...args);
	},
	__reset() {
		ipcMainEmitter.removeAllListeners();
	},
};

const shell = {
	openExternal: jest.fn(),
};

module.exports = {
	BrowserWindow: MockBrowserWindow,
	ipcRenderer,
	ipcMain,
	shell,
};
