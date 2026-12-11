const { observable } = require('mobx');

const sendIPCEvent = jest.fn();
const ipcAsync = jest.fn(() => Promise.resolve());
const $offline = observable({ offline: false });

function __reset() {
	sendIPCEvent.mockReset();
	ipcAsync.mockReset().mockResolvedValue(undefined);
	$offline.offline = false;
}

module.exports = {
	sendIPCEvent,
	ipcAsync,
	$offline,
	__reset,
};
