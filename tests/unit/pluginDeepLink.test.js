// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import strings from "../../src/lang/en-us.json";
import { loadSourceModule } from "../helpers/loadSourceModule";

afterEach(() => vi.restoreAllMocks());

function setupIntent(pluginSpy) {
	const handler = loadSourceModule(
		"src/handlers/intent.js",
		{
			fileSystem: {},
			"lib/auth": {},
			"lib/config": {},
			"lib/startAd": {},
			"lib/openFile": vi.fn(),
			"lib/loadPlugins": { isInitialPluginLoadComplete: () => true },
			"dialogs/select": vi.fn(),
			"utils/helpers": { error: vi.fn() },
			"pages/plugin": pluginSpy,
		},
		{
			document,
			strings,
			acode: { exec: vi.fn() },
			sessionStorage: { getItem: () => "true" },
		},
	);
	return handler.default;
}

it("routes sscoding://plugin/install deep links directly to the plugin detail screen without silent install", async () => {
	const pluginSpy = vi.fn();
	const handleIntent = setupIntent(pluginSpy);

	const meta =
		"https://store.example.com/public/api.php?route=plugin/com.sscoding.prettier-lite";
	const source =
		"https://store.example.com/public/download.php?id=com.sscoding.prettier-lite";

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: `sscoding://plugin/install?id=com.sscoding.prettier-lite&meta=${encodeURIComponent(meta)}&source=${encodeURIComponent(source)}`,
	});

	expect(pluginSpy).toHaveBeenCalledTimes(1);
	expect(pluginSpy).toHaveBeenCalledWith(
		"com.sscoding.prettier-lite",
		undefined,
		undefined,
		false,
		{
			metaUrl: meta,
			sourceUrl: source,
		},
	);
});

it("keeps backward compatibility with acode://plugin/install/<id>", async () => {
	const pluginSpy = vi.fn();
	const handleIntent = setupIntent(pluginSpy);

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: "acode://plugin/install/acode.ai.agent",
	});

	expect(pluginSpy).toHaveBeenCalledWith(
		"acode.ai.agent",
		undefined,
		undefined,
		false,
		{
			metaUrl: null,
			sourceUrl: null,
		},
	);
});

it("rejects malformed plugin IDs and strips unsafe non-http deep-link URLs", async () => {
	const pluginSpy = vi.fn();
	const handleIntent = setupIntent(pluginSpy);

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: "sscoding://plugin/install?id=../evil/plugin&meta=https://example.com/p.json",
	});
	expect(pluginSpy).not.toHaveBeenCalled();

	await handleIntent({
		action: "android.intent.action.VIEW",
		data: `sscoding://plugin/install?id=com.valid.plug&meta=${encodeURIComponent("javascript:alert(1)")}&source=${encodeURIComponent("file:///etc/passwd")}`,
	});
	expect(pluginSpy).toHaveBeenCalledWith(
		"com.valid.plug",
		undefined,
		undefined,
		false,
		{
			metaUrl: null,
			sourceUrl: null,
		},
	);
});
