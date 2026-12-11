const { LightningServicePlatform } = require('./local');

class LightningService {
	constructor(site, lightningServices) {
		this._site = site;
		this._lightningServices = lightningServices;
	}

	get bin() {
		const bins = this.bins || {};
		return bins[process.platform] || bins[LightningServicePlatform.Darwin];
	}

	get port() {
		return this._site?.services?.[this.serviceName]?.ports?.HTTP?.[0];
	}
}

const localLogger = {
	info: jest.fn(),
	warn: jest.fn(),
	error: jest.fn(),
	debug: jest.fn(),
	child: jest.fn(),
};
localLogger.child.mockImplementation(() => localLogger);

const wpCli = {
	run: jest.fn(),
};

const siteDatabase = {
	waitForDB: jest.fn(() => Promise.resolve()),
};

const siteProcessManager = {
	restart: jest.fn(() => Promise.resolve()),
};

const errorHandler = {
	handleError: jest.fn(),
};

const cradle = {
	localLogger,
	wpCli,
	siteDatabase,
	siteProcessManager,
	errorHandler,
};

const getServiceContainer = jest.fn(() => ({ cradle }));

const execFilePromise = jest.fn(() => Promise.resolve());
const sendIPCEvent = jest.fn();
const registerLightningService = jest.fn();

const ipcAsyncListeners = new Map();
const addIpcAsyncListener = jest.fn((channel, handler) => {
	ipcAsyncListeners.set(channel, handler);
});

const filters = new Map();
const actions = new Map();

const HooksMain = {
	addFilter: jest.fn((hook, callback) => {
		const list = filters.get(hook) || [];
		list.push(callback);
		filters.set(hook, list);
	}),
	addAction: jest.fn((hook, callback) => {
		const list = actions.get(hook) || [];
		list.push(callback);
		actions.set(hook, list);
	}),
	applyFilters(hook, initialValue, ...args) {
		const list = filters.get(hook) || [];
		return list.reduce((val, fn) => fn(val, ...args), initialValue);
	},
	async doAction(hook, ...args) {
		const list = actions.get(hook) || [];
		const results = [];
		for (const fn of list) {
			results.push(await fn(...args));
		}
		return results;
	},
	__filters: filters,
	__actions: actions,
};

function __reset() {
	filters.clear();
	actions.clear();
	ipcAsyncListeners.clear();
	localLogger.child.mockImplementation(() => localLogger);
	wpCli.run.mockReset();
	siteDatabase.waitForDB.mockReset().mockResolvedValue(undefined);
	siteProcessManager.restart.mockReset().mockResolvedValue(undefined);
	errorHandler.handleError.mockReset();
	execFilePromise.mockReset().mockResolvedValue(undefined);
	sendIPCEvent.mockReset();
	registerLightningService.mockReset();
	getServiceContainer.mockImplementation(() => ({ cradle }));
}

module.exports = {
	LightningService,
	LightningServicePlatform,
	getServiceContainer,
	execFilePromise,
	sendIPCEvent,
	registerLightningService,
	addIpcAsyncListener,
	HooksMain,
	cradle,
	__ipcAsyncListeners: ipcAsyncListeners,
	__reset,
};
