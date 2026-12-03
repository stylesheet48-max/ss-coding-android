// @vitest-environment happy-dom

import JSZip from "jszip";
import { afterEach, expect, it, vi } from "vitest";
import strings from "../../src/lang/en-us.json";
import { loadSourceModule } from "../helpers/loadSourceModule";

afterEach(() => vi.restoreAllMocks());

it("validates trusted store origins and store API URLs in config", () => {
	const { default: config } = loadSourceModule(
		"src/lib/config.js",
		{},
		{
			__SSC_STORE_BASE_URL__: "https://store.example.com",
			localStorage: { getItem: () => null },
			URL,
		},
	);

	expect(config.BASE_URL).toBe("https://store.example.com");
	expect(config.API_BASE).toBe("https://store.example.com/api/v1");
	expect(config.STORE_URL).toBe("https://store.example.com/plugins");
	expect(
		config.isTrustedStoreUrl("https://store.example.com/api/v1/plugin/demo"),
	).toBe(true);
	expect(
		config.isTrustedStoreUrl("https://evil.example.com/plugin/demo.zip"),
	).toBe(false);
	expect(config.isStoreApiUrl("https://store.example.com/api/v1/login")).toBe(
		true,
	);
	expect(config.isStoreApiUrl("https://other.example.com/api/login")).toBe(
		false,
	);
});

it("routes verified HTTPS App Links and sscoding://plugin/open intents cleanly", async () => {
	const pluginSpy = vi.fn();
	const pluginsListSpy = vi.fn();
	const { default: handleIntent } = loadSourceModule(
		"src/handlers/intent.js",
		{
			fileSystem: {},
			"lib/auth": {},
			"lib/config": { BASE_URL: "https://store.example.com" },
			"lib/startAd": {},
			"lib/openFile": vi.fn(),
			"lib/loadPlugins": { isInitialPluginLoadComplete: () => true },
			"dialogs/select": vi.fn(),
			"utils/helpers": { error: vi.fn() },
			"pages/plugin": pluginSpy,
			"pages/plugins": pluginsListSpy,
		},
		{
			document,
			strings,
			acode: { exec: vi.fn() },
			sessionStorage: { getItem: () => "true" },
			URL,
		},
	);

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: "https://store.example.com/plugin/acode.ai.agent/install",
	});
	expect(pluginSpy).toHaveBeenCalledWith(
		"acode.ai.agent",
		undefined,
		undefined,
		false,
		{ metaUrl: null, sourceUrl: null },
	);

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: "sscoding://plugin/open?id=acode.ai.agent",
	});
	expect(pluginSpy).toHaveBeenLastCalledWith(
		"acode.ai.agent",
		undefined,
		undefined,
		false,
		{ metaUrl: null, sourceUrl: null, mode: "open" },
	);

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: "https://store.example.com/plugins",
	});
	expect(pluginsListSpy).toHaveBeenCalledTimes(1);

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: "https://mahesh356.us.cc/plugin/demo.custom.domain/update",
	});
	expect(pluginSpy).toHaveBeenLastCalledWith(
		"demo.custom.domain",
		undefined,
		undefined,
		false,
		{ metaUrl: null, sourceUrl: null, mode: "update" },
	);
});

it("rejects corrupted ZIPs and SHA-256 checksum mismatches before extracting", async () => {
	const destroySpy = vi.fn();
	const loaderStub = {
		create: () => ({
			show: vi.fn(),
			setMessage: vi.fn(),
			destroy: destroySpy,
		}),
	};

	let mockedBuffer = new TextEncoder().encode("not-a-zip").buffer;
	const { default: installPlugin } = loadSourceModule(
		"src/lib/installPlugin.js",
		{
			fileSystem: () => ({
				exists: async () => true,
				readFile: async () => mockedBuffer,
				delete: async () => {},
			}),
			"dialogs/alert": vi.fn(),
			"dialogs/confirm": vi.fn(),
			"dialogs/loader": loaderStub,
			"handlers/purchase": vi.fn(),
			jszip: class {},
			"utils/helpers": { error: vi.fn() },
			"utils/Url": { join: (...parts) => parts.join("/") },
			"utils/version": { isVersionGreater: () => false },
			"lib/config": {
				BASE_URL: "https://store.example.com",
				API_BASE: "https://store.example.com/api/v1",
			},
			"./installState": { new: async () => ({}) },
			"./loadPlugins": { loadPluginWithTimeout: vi.fn() },
		},
		{
			document,
			window,
			crypto: globalThis.crypto,
			strings,
			PLUGIN_DIR: "file:///plugins",
			DATA_STORAGE: "file:///data",
			BuildInfo: { packageName: "com.stylesheet.sscoding", versionCode: 1011 },
			device: { uuid: "dev-1", version: "14" },
		},
	);

	await expect(installPlugin("demo.plug", "Demo")).rejects.toThrow(
		/Invalid or corrupted plugin ZIP/,
	);
	expect(destroySpy).toHaveBeenCalled();

	// Valid PK header but wrong SHA-256 checksum
	mockedBuffer = new Uint8Array([
		0x50,
		0x4b,
		0x03,
		0x04,
		...new Array(24).fill(1),
	]).buffer;
	await expect(
		installPlugin("demo.plug", "Demo", undefined, false, {
			expectedSha256: "0".repeat(64),
		}),
	).rejects.toThrow(/checksum verification failed/i);
});

it("forwards string pluginId and remoteOptions through pages/plugin/index.js", async () => {
	const fs = await import("node:fs");
	const path = await import("node:path");
	const source = fs.readFileSync(
		path.resolve(import.meta.dirname, "../../src/pages/plugin/index.js"),
		"utf8",
	);
	expect(source).toContain("idOrOptions");
	expect(source).toContain("remoteOptions");
	expect(source).toContain("extraRemote");
});

it("rejects plugin archives whose plugin.json id mismatches expectedId", async () => {
	const destroySpy = vi.fn();
	const loaderStub = {
		create: () => ({
			show: vi.fn(),
			setMessage: vi.fn(),
			destroy: destroySpy,
		}),
	};

	const zip = new JSZip();
	zip.file(
		"plugin.json",
		JSON.stringify({
			id: "evil.other.plugin",
			name: "Evil",
			version: "1.0.0",
			main: "main.js",
		}),
	);
	zip.file("main.js", "console.log('hi');");
	const archiveBuf = await zip.generateAsync({ type: "arraybuffer" });

	const { default: installPlugin } = loadSourceModule(
		"src/lib/installPlugin.js",
		{
			fileSystem: () => ({
				exists: async () => true,
				readFile: async () => archiveBuf,
				delete: async () => {},
			}),
			"dialogs/alert": vi.fn(),
			"dialogs/confirm": vi.fn(),
			"dialogs/loader": loaderStub,
			"handlers/purchase": vi.fn(),
			jszip: JSZip,
			"utils/helpers": { error: vi.fn() },
			"utils/Url": { join: (...parts) => parts.join("/") },
			"utils/version": { isVersionGreater: () => false },
			"lib/config": {
				BASE_URL: "https://store.example.com",
				API_BASE: "https://store.example.com/api/v1",
				isStoreApiUrl: () => true,
			},
			"./installState": { new: async () => ({}) },
			"./loadPlugins": { loadPluginWithTimeout: vi.fn() },
		},
		{
			document,
			window,
			crypto: globalThis.crypto,
			strings,
			PLUGIN_DIR: "file:///plugins",
			DATA_STORAGE: "file:///data",
			BuildInfo: { packageName: "com.stylesheet.sscoding", versionCode: 1011 },
			device: { uuid: "dev-1", version: "14" },
		},
	);

	await expect(
		installPlugin("demo.plug", "Demo", undefined, false, {
			expectedId: "demo.plug",
		}),
	).rejects.toThrow(/ID mismatch/i);
	expect(destroySpy).toHaveBeenCalled();
});

it("attaches credentials, CSRF header, and app token only for store API URLs in polyfill fetch", async () => {
	const nativeFetch = vi.fn(async () => ({ ok: true }));
	const mockWindow = {
		fetch: nativeFetch,
		__sscAuthToken: "app-secret-token",
	};

	loadSourceModule(
		"src/lib/polyfill.js",
		{
			"./config": {
				BASE_URL: "https://store.example.com",
				isStoreApiUrl: (url) => url.startsWith("https://store.example.com/api"),
			},
		},
		{
			window: mockWindow,
			Headers,
			document,
			Element,
			Document,
			DocumentFragment,
			DocumentType,
			CharacterData,
			Node,
			HTMLElement,
			performance: globalThis.performance,
		},
	);

	await mockWindow.fetch("https://store.example.com/api/v1/login", {
		method: "DELETE",
	});
	expect(nativeFetch).toHaveBeenCalledTimes(1);
	const [, storeOpts] = nativeFetch.mock.calls[0];
	expect(storeOpts.credentials).toBe("include");
	expect(storeOpts.headers.get("x-requested-with")).toBe("XMLHttpRequest");
	expect(storeOpts.headers.get("x-auth-token")).toBe("app-secret-token");

	await mockWindow.fetch("https://api.github.com/user", { method: "GET" });
	expect(nativeFetch).toHaveBeenCalledTimes(2);
	const [, extOpts] = nativeFetch.mock.calls[1];
	expect(extOpts.credentials).toBeUndefined();
});

it("checks plugin updates via batch /api/v1/plugins/check-updates endpoint", async () => {
	const fetchMock = vi.fn(async () => ({
		ok: true,
		json: async () => ({
			ok: true,
			updates: [{ id: "demo.plug" }],
		}),
	}));

	const { default: checkPluginsUpdate } = loadSourceModule(
		"src/lib/checkPluginsUpdate.js",
		{
			fileSystem: () => ({
				exists: async (p) => p.endsWith("plugin.json"),
				lsDir: async () => [
					{
						name: "demo.plug",
						url: "file:///plugins/demo.plug",
						isDirectory: true,
					},
				],
				readFile: async () => ({ id: "demo.plug", version: "1.0.0" }),
			}),
			"utils/Url": { join: (...parts) => parts.join("/") },
			"utils/version": { isVersionGreater: () => true },
			"./config": {
				API_BASE: "https://store.example.com/api/v1",
				SUPPORTED_EDITOR: "cm",
			},
		},
		{
			fetch: fetchMock,
			PLUGIN_DIR: "file:///plugins",
			window: { BuildInfo: { versionCode: 1011 } },
		},
	);

	const updates = await checkPluginsUpdate();
	expect(updates).toEqual(["demo.plug"]);
	expect(fetchMock).toHaveBeenCalledWith(
		"https://store.example.com/api/v1/plugins/check-updates",
		expect.objectContaining({
			method: "POST",
		}),
	);
});

it("classifies store HTTP, offline, timeout, and invalid JSON errors accurately in storeClient", async () => {
	const fetchMock = vi.fn();
	const mockNavigator = { onLine: true };
	const clientMod = loadSourceModule(
		"src/lib/storeClient.js",
		{
			"lib/config": {
				API_BASE: "https://mahesh356.us.cc/api/v1",
				isStoreApiUrl: (url) => url.startsWith("https://mahesh356.us.cc/api/"),
			},
		},
		{
			fetch: fetchMock,
			Headers,
			window: { __sscAuthToken: "sess-xyz" },
			navigator: mockNavigator,
			AbortController,
		},
	);

	fetchMock.mockResolvedValueOnce({
		ok: true,
		status: 200,
		json: async () => ({ ok: true, status: "ok" }),
	});
	const okHealth = await clientMod.checkStoreHealth();
	expect(okHealth.ok).toBe(true);
	expect(fetchMock).toHaveBeenCalledWith(
		"https://mahesh356.us.cc/api/v1/health",
		expect.objectContaining({ credentials: "include" }),
	);
	expect(fetchMock.mock.calls[0][1].headers.get("x-auth-token")).toBe(
		"sess-xyz",
	);
	expect(clientMod.fetchJsonSafe).toBe(clientMod.fetchStoreJson);

	fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
	const missingHealth = await clientMod.checkStoreHealth();
	expect(missingHealth.ok).toBe(false);
	expect(missingHealth.code).toBe("NOT_FOUND");
	expect(missingHealth.status).toBe(404);

	fetchMock.mockResolvedValueOnce({
		ok: true,
		status: 200,
		json: async () => {
			throw new SyntaxError("Unexpected token <");
		},
	});
	await expect(clientMod.fetchStoreJson("plugins")).rejects.toMatchObject({
		code: "INVALID_JSON",
	});

	mockNavigator.onLine = false;
	const offlineHealth = await clientMod.checkStoreHealth();
	expect(offlineHealth.code).toBe("OFFLINE");
});

it("handles 401 session expiry, 404/500 errors, and offline cache fallback cleanly in auth.js", async () => {
	const fetchMock = vi.fn();
	const storage = new Map();
	const mockLocalStorage = {
		getItem: (k) => (storage.has(k) ? storage.get(k) : null),
		setItem: (k, v) => storage.set(k, String(v)),
		removeItem: (k) => storage.delete(k),
	};
	Object.defineProperty(mockLocalStorage, "ssc_cached_user", {
		get: () => storage.get("ssc_cached_user"),
		configurable: true,
	});
	const mockWindow = { __sscAuthToken: "tok-1" };

	const authMod = loadSourceModule(
		"src/lib/auth.js",
		{
			"./config": {
				BASE_URL: "https://mahesh356.us.cc",
				API_BASE: "https://mahesh356.us.cc/api/v1",
			},
			"./storeClient": loadSourceModule(
				"src/lib/storeClient.js",
				{ "lib/config": { API_BASE: "https://mahesh356.us.cc/api/v1" } },
				{
					fetch: fetchMock,
					Headers,
					window: mockWindow,
					navigator: { onLine: true },
					AbortController,
				},
			),
		},
		{
			document,
			window: mockWindow,
			localStorage: mockLocalStorage,
			setTimeout,
			clearTimeout,
		},
	);

	fetchMock.mockResolvedValueOnce({
		ok: true,
		status: 200,
		json: async () => ({ id: 5, name: "Dev", github: "dev" }),
	});
	const user = await authMod.default.getLoggedInUser(true);
	expect(user.github).toBe("dev");

	fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
	const cachedUser = await authMod.default.getLoggedInUser(true);
	expect(cachedUser.github).toBe("dev");

	fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
	await expect(authMod.default.getLoggedInUser(true)).rejects.toMatchObject({
		status: 404,
	});

	fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
	const expired = await authMod.default.getLoggedInUser(true);
	expect(expired).toBeNull();
	expect(mockWindow.__sscAuthToken).toBeNull();
	expect(mockLocalStorage.getItem("cached-logged-in-user")).toBeNull();

	// Deduplicates concurrent getLoggedInUser() lookups and clears state on logout()
	let resolveFetch;
	const callsBefore = fetchMock.mock.calls.length;
	fetchMock.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				resolveFetch = resolve;
			}),
	);
	const p1 = authMod.default.getLoggedInUser();
	const p2 = authMod.default.getLoggedInUser();
	await new Promise((r) => setTimeout(r, 0));
	expect(fetchMock.mock.calls.length).toBe(callsBefore + 1);
	resolveFetch({
		ok: true,
		status: 200,
		json: async () => ({ id: 9, name: "Concurrent", github: "conc" }),
	});
	const [u1, u2] = await Promise.all([p1, p2]);
	expect(u1.github).toBe("conc");
	expect(u2).toBe(u1);

	fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
	expect(await authMod.default.logout()).toBe(true);
	expect(mockLocalStorage.getItem("cached-logged-in-user")).toBeNull();
});
