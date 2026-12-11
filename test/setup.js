// jsdom polyfills for APIs touched by @getflywheel/local-components and xterm,
// plus a lightweight React 16 DOM render helper built on react-dom/test-utils.
const { TextDecoder, TextEncoder } = require('util');
const ReactDOM = require('react-dom');
const { act, Simulate } = require('react-dom/test-utils');

if (typeof global.TextEncoder === 'undefined') {
	global.TextEncoder = TextEncoder;
}

if (typeof global.TextDecoder === 'undefined') {
	global.TextDecoder = TextDecoder;
}

if (typeof window !== 'undefined') {
	if (!window.matchMedia) {
		window.matchMedia = () => ({
			matches: false,
			media: '',
			onchange: null,
			addListener() {},
			removeListener() {},
			addEventListener() {},
			removeEventListener() {},
			dispatchEvent() {
				return false;
			},
		});
	}

	if (!window.ResizeObserver) {
		window.ResizeObserver = class ResizeObserver {
			observe() {}

			unobserve() {}

			disconnect() {}
		};
	}

	if (typeof HTMLCanvasElement !== 'undefined') {
		HTMLCanvasElement.prototype.getContext = function getContext() {
			return {
				canvas: this,
				fillStyle: '',
				strokeStyle: '',
				font: '',
				textBaseline: '',
				imageSmoothingEnabled: true,
				fillRect() {},
				clearRect() {},
				strokeRect() {},
				fillText() {},
				measureText(text) {
					return { width: (text || '').length * 8 };
				},
				save() {},
				restore() {},
				scale() {},
				translate() {},
				beginPath() {},
				closePath() {},
				moveTo() {},
				lineTo() {},
				stroke() {},
				fill() {},
				drawImage() {},
				createImageData(w, h) {
					return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
				},
				getImageData(x, y, w, h) {
					return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
				},
				putImageData() {},
				createLinearGradient() {
					return { addColorStop() {} };
				},
			};
		};
	}
}

/**
 * Mounts a React 16 element into a fresh detached-then-attached DOM container
 * inside `act()` and returns helpers for querying, rerendering, and cleanup.
 */
function renderIntoDom(element) {
	const container = document.createElement('div');
	document.body.appendChild(container);

	act(() => {
		ReactDOM.render(element, container);
	});

	return {
		container,
		rerender(nextElement) {
			act(() => {
				ReactDOM.render(nextElement, container);
			});
		},
		unmount() {
			act(() => {
				ReactDOM.unmountComponentAtNode(container);
			});
			container.remove();
		},
	};
}

module.exports = {
	renderIntoDom,
	act,
	Simulate,
};
