/**
 * Contract tests for the compiled renderer entry point (`lib/renderer.js`).
 *
 * Exercises the real `@getflywheel/local-components`, `react`, `react-dom`,
 * `mobx`, and `mobx-react` packages in jsdom while mocking only Local's
 * renderer runtime and Electron.
 */
const React = require('react');
const { runInAction } = require('mobx');
const { renderIntoDom, act, Simulate } = require('./setup');
const LocalRenderer = require('@getflywheel/local/renderer');
const registerRenderer = require('../lib/renderer.js').default;

// Local's renderer host exposes React globally for JSX helpers defined outside
// the addon's default export.
global.React = React;

function createHooksRegistry() {
	const actions = {};
	const filters = {};
	const content = {};

	return {
		actions,
		filters,
		content,
		addAction(hook, callback) {
			(actions[hook] = actions[hook] || []).push(callback);
		},
		addFilter(hook, callback) {
			(filters[hook] = filters[hook] || []).push(callback);
		},
		addContent(hook, callback) {
			(content[hook] = content[hook] || []).push(callback);
		},
		doAction(hook, ...args) {
			return (actions[hook] || []).map((fn) => fn(...args));
		},
		applyFilters(hook, value, ...args) {
			return (filters[hook] || []).reduce((acc, fn) => fn(acc, ...args), value);
		},
		getContent(hook, ...args) {
			return (content[hook] || []).map((fn) => fn(...args));
		},
	};
}

function findButtonByText(container, text) {
	return Array.from(container.querySelectorAll('button, a')).find((el) =>
		el.textContent.includes(text),
	);
}

function findInputByLabel(container, labelText) {
	const label = Array.from(container.querySelectorAll('label')).find((el) =>
		el.textContent.includes(labelText),
	);
	if (!label) {
		return null;
	}
	const forId = label.getAttribute('for');
	if (forId) {
		const target = container.querySelector(`[id="${forId}"]`);
		if (target) {
			return target.tagName === 'INPUT' ? target : target.querySelector('input');
		}
	}
	return label.parentElement ? label.parentElement.querySelector('input') : null;
}

describe('built lib/renderer.js contract', () => {
	let hooks;
	let mounted;

	beforeEach(() => {
		LocalRenderer.__reset();
		hooks = createHooksRegistry();
		registerRenderer({ React, hooks });
		mounted = null;
	});

	afterEach(() => {
		if (mounted) {
			mounted.unmount();
			mounted = null;
		}
	});

	describe('renderer: hook registration', () => {
		it('registers all 8 Local renderer hooks', () => {
			expect(hooks.actions['FromBlueprintSiteDetails:OnContinue']).toHaveLength(1);
			expect(hooks.filters['CreateSite:Steps']).toHaveLength(1);
			expect(hooks.filters['Blueprints_FromBlueprintsContinue']).toHaveLength(1);
			expect(hooks.content['stylesheets']).toHaveLength(1);
			expect(hooks.content['NewSiteEnvironment_EnvironmentDetails']).toHaveLength(1);
			expect(hooks.content['Blueprints_BlueprintsList:after']).toHaveLength(1);
			expect(hooks.content['Blueprints_FromBlueprints:after']).toHaveLength(1);
			expect(hooks.filters['SiteInfoOverview_Addon_Section']).toHaveLength(1);
		});

		it('emits stylesheet link and routes to headless add-wordpress step only for headless blueprints', () => {
			const [linkEl] = hooks.getContent('stylesheets');
			expect(linkEl.type).toBe('link');
			expect(linkEl.props.rel).toBe('stylesheet');
			expect(linkEl.props.href).toMatch(/style\.css$/);

			hooks.doAction('FromBlueprintSiteDetails:OnContinue', {
				customOptions: { useHeadlessFramework: 'off' },
			});
			expect(LocalRenderer.sendIPCEvent).not.toHaveBeenCalled();

			hooks.doAction('FromBlueprintSiteDetails:OnContinue', {
				customOptions: { useHeadlessFramework: 'on' },
			});
			expect(LocalRenderer.sendIPCEvent).toHaveBeenCalledWith(
				'goToRoute',
				'/main/create-site/from-blueprint/add-wordpress',
			);
		});
	});

	describe('renderer: blueprints', () => {
		it('renders all 3 headless blueprints in HeadlessBlueprints and tracks preview/repo analytics clicks', () => {
			const [element] = hooks.getContent('Blueprints_BlueprintsList:after');
			mounted = renderIntoDom(element);

			const text = mounted.container.textContent;
			expect(text).toContain('WP Engine Headless Platform Blueprints');
			expect(text).toContain('Faust.js Scaffolding');
			expect(text).toContain('Faust.js Portfolio Blueprint');
			expect(text).toContain('Shopify Blueprint');

			const previewBtn = findButtonByText(mounted.container, 'Preview site');
			const codeBtn = findButtonByText(mounted.container, 'Open the code on GitHub');
			expect(previewBtn).toBeTruthy();
			expect(codeBtn).toBeTruthy();

			act(() => {
				Simulate.click(previewBtn);
				Simulate.click(codeBtn);
			});

			expect(LocalRenderer.sendIPCEvent).toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_blueprint_headless_preview',
				{ title: 'Faust.js Scaffolding' },
			);
			expect(LocalRenderer.sendIPCEvent).toHaveBeenCalledWith(
				'analyticsV2:trackEvent',
				'v2_blueprint_headless_code',
				{ title: 'Faust.js Scaffolding' },
			);
		});

		it('renders HeadlessFromBlueprints radio choices and updates selected blueprint id', () => {
			const setBpId = jest.fn();
			const setDisabled = jest.fn();

			const [element] = hooks.getContent(
				'Blueprints_FromBlueprints:after',
				'',
				setBpId,
				setDisabled,
			);
			mounted = renderIntoDom(element);

			const text = mounted.container.textContent;
			expect(text).toContain('Faust.js Scaffolding');
			expect(text).toContain('Faust.js Portfolio Blueprint');
			expect(text).toContain('Shopify Blueprint');

			// Click the blueprint choice identified by its visible title rather than ARIA role markup.
			const faustTitleEl = Array.from(mounted.container.querySelectorAll('*')).find(
				(el) => el.children.length === 0 && el.textContent.trim() === 'Faust.js Scaffolding',
			);
			expect(faustTitleEl).toBeTruthy();

			act(() => {
				Simulate.click(faustTitleEl);
			});

			expect(setBpId).toHaveBeenCalledWith('faust-blueprint-atlas-1');
			expect(setDisabled).toHaveBeenCalledWith(false);
		});

		it('Blueprints_FromBlueprintsContinue enriches customOptions for headless blueprints and preserves non-headless ones', () => {
			const enriched = hooks.applyFilters('Blueprints_FromBlueprintsContinue', {
				siteName: 'My Faust Site',
				blueprint: 'shopify-blueprint-atlas-1',
			});

			expect(enriched.customOptions).toEqual({
				bpId: 'shopify-blueprint-atlas-1',
				headlessUrl: 'https://github.com/wpengine/atlas-shopify-blueprint',
				additionalPlugins: ['atlas-content-modeler', 'atlas-search'],
				installCommand:
					'wp acm blueprint import https://github.com/wpengine/atlas-shopify-blueprint/raw/main/acm-blueprint.zip',
				useHeadlessFramework: 'on',
			});

			const nonHeadless = hooks.applyFilters('Blueprints_FromBlueprintsContinue', {
				siteName: 'Standard Site',
				blueprint: 'custom-wp-blueprint',
			});
			expect(nonHeadless.customOptions).toBeUndefined();
			expect(nonHeadless.siteName).toBe('Standard Site');
		});
	});

	describe('renderer: add wordpress', () => {
		function getAddWordPressComponent() {
			const steps = hooks.applyFilters('CreateSite:Steps', [{ key: 'site-details' }]);
			const step = steps.find((s) => s.key === 'add-headless-blueprint-add-wordpress');
			expect(step).toBeTruthy();
			expect(step.path).toBe('/main/create-site/from-blueprint/add-wordpress');
			return step.component;
		}

		it('validates username, password, and email, gates submit button, and dispatches addSite IPC', () => {
			const HeadlessAddWordPress = getAddWordPressComponent();
			const goBack = jest.fn();
			const siteSettings = {
				siteName: 'Atlas Blog',
				customOptions: { useHeadlessFramework: 'on' },
			};

			mounted = renderIntoDom(
				React.createElement(HeadlessAddWordPress, {
					siteSettings,
					defaults: { adminEmail: 'dev@example.com' },
					history: { goBack },
				}),
			);

			const usernameInput = findInputByLabel(mounted.container, 'WordPress username');
			const passwordInput = findInputByLabel(mounted.container, 'WordPress password');
			const emailInput = findInputByLabel(mounted.container, 'WordPress email');
			const submitBtn = findButtonByText(mounted.container, 'Create site from Blueprint');
			const goBackBtn = findButtonByText(mounted.container, 'Go back');

			expect(usernameInput).toBeTruthy();
			expect(passwordInput).toBeTruthy();
			expect(emailInput).toBeTruthy();
			expect(submitBtn).toBeTruthy();
			expect(goBackBtn).toBeTruthy();

			// Clicking submit while required fields are empty does not emit addSite IPC.
			act(() => {
				Simulate.click(submitBtn);
			});
			expect(LocalRenderer.sendIPCEvent).not.toHaveBeenCalled();

			// Fill username and password, then invalidate email -> validation message shows and submit stays gated.
			act(() => {
				Simulate.change(usernameInput, { target: { value: 'admin' } });
				Simulate.change(passwordInput, { target: { value: 's3cret-pass' } });
				Simulate.change(emailInput, { target: { value: 'not-an-email' } });
			});
			expect(mounted.container.textContent).toContain('WordPress admin email is invalid.');
			act(() => {
				Simulate.click(submitBtn);
			});
			expect(LocalRenderer.sendIPCEvent).not.toHaveBeenCalled();

			// Provide a valid email -> submit dispatches addSite IPC.
			act(() => {
				Simulate.change(emailInput, { target: { value: 'admin@headless.test' } });
			});

			act(() => {
				Simulate.click(submitBtn);
			});

			expect(LocalRenderer.sendIPCEvent).toHaveBeenCalledWith('addSite', {
				newSiteInfo: siteSettings,
				wpCredentials: {
					adminUsername: 'admin',
					adminPassword: 's3cret-pass',
					adminEmail: 'admin@headless.test',
				},
				goToSite: true,
			});

			// Go back triggers router history.goBack.
			act(() => {
				Simulate.click(goBackBtn);
			});
			expect(goBack).toHaveBeenCalledTimes(1);
		});
	});

	describe('renderer: environment select', () => {
		it('observes MobX $offline, disables continue only when checked and offline, and hides on create-from-backup', () => {
			// Standard flow shows HeadlessEnvironmentSelect.
			hooks.applyFilters('CreateSite:Steps', [{ key: 'site-details' }]);
			const disableButton = jest.fn();
			const [element] = hooks.getContent('NewSiteEnvironment_EnvironmentDetails', { disableButton });
			expect(element).toBeTruthy();

			mounted = renderIntoDom(element);
			const checkbox = mounted.container.querySelector('input[type="checkbox"]');
			expect(checkbox).toBeTruthy();
			expect(mounted.container.textContent).toContain('Enable Headless Add-on on this site.');

			// Online: checking enables continue (disableButton(false)).
			act(() => {
				Simulate.change(checkbox, { target: { checked: true } });
			});
			expect(disableButton).toHaveBeenLastCalledWith(false);

			// Uncheck, go offline via real MobX observable, then check again -> disableButton(true).
			act(() => {
				Simulate.change(checkbox, { target: { checked: false } });
			});
			act(() => {
				runInAction(() => {
					LocalRenderer.$offline.offline = true;
				});
			});
			act(() => {
				Simulate.change(checkbox, { target: { checked: true } });
			});
			expect(disableButton).toHaveBeenLastCalledWith(true);

			// Unchecking while offline re-enables continue.
			act(() => {
				Simulate.change(checkbox, { target: { checked: false } });
			});
			expect(disableButton).toHaveBeenLastCalledWith(false);

			// Creating from backup suppresses the headless environment select UI.
			hooks.applyFilters('CreateSite:Steps', [{ key: 'create-from-backup' }]);
			const [hidden] = hooks.getContent('NewSiteEnvironment_EnvironmentDetails', { disableButton });
			expect(hidden).toBeNull();
		});
	});

	describe('renderer: site overview', () => {
		const headlessSite = {
			id: 'site-42',
			name: 'Atlas Store',
			services: {
				nodejs: {
					role: 'frontend',
					ports: { HTTP: [10025] },
				},
			},
		};

		it('renders Front-end Node.js status and URL, enables Show Output IPC only when running, and omits non-headless sites', () => {
			// Running headless site: external URL + enabled Show Output button.
			const [runningSection] = hooks.applyFilters(
				'SiteInfoOverview_Addon_Section',
				[],
				headlessSite,
				'running',
			);
			expect(runningSection.title).toBe('Front-end Node.js');
			expect(runningSection.tooltip).toBeTruthy();
			expect(runningSection.component).toBeTruthy();

			mounted = renderIntoDom(runningSection.component);
			expect(mounted.container.textContent).toContain('npm run dev');
			expect(mounted.container.textContent).toContain('running');
			expect(mounted.container.textContent).toContain('localhost:10025');

			const showOutputBtn = findButtonByText(mounted.container, 'Show Output');
			expect(showOutputBtn).toBeTruthy();

			act(() => {
				Simulate.click(showOutputBtn);
			});
			expect(LocalRenderer.ipcAsync).toHaveBeenCalledWith('localHeadless:openXterm', headlessSite);

			// Stopped headless site: Show Output click does not trigger IPC, plain text host.
			LocalRenderer.ipcAsync.mockClear();
			const [stoppedSection] = hooks.applyFilters(
				'SiteInfoOverview_Addon_Section',
				[],
				headlessSite,
				'stopped',
			);
			mounted.rerender(stoppedSection.component);
			expect(mounted.container.textContent).toContain('stopped');
			expect(mounted.container.textContent).toContain('localhost:10025');

			const stoppedShowBtn = findButtonByText(mounted.container, 'Show Output');
			expect(stoppedShowBtn).toBeTruthy();
			act(() => {
				Simulate.click(stoppedShowBtn);
			});
			expect(LocalRenderer.ipcAsync).not.toHaveBeenCalled();
			expect(mounted.container.querySelector('a[href="http://localhost:10025"]')).toBeNull();

			// Non-headless site: section component is falsy.
			const [nonHeadlessSection] = hooks.applyFilters(
				'SiteInfoOverview_Addon_Section',
				[],
				{ id: 'site-plain', services: { php: { role: 'php' } } },
				'running',
			);
			expect(nonHeadlessSection.component).toBeFalsy();
		});
	});
});
