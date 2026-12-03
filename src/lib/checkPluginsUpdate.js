import fsOperation from "fileSystem";
import Url from "utils/Url";
import { isVersionGreater } from "utils/version";
import config from "./config";

export default async function checkPluginsUpdate() {
	const plugins = await fsOperation(PLUGIN_DIR).lsDir();
	const installed = [];

	await Promise.allSettled(
		plugins.map(async (pluginDir) => {
			try {
				const plugin = await fsOperation(
					Url.join(pluginDir.url, "plugin.json"),
				).readFile("json");
				if (plugin?.id && plugin?.version) {
					installed.push({ id: plugin.id, version: plugin.version });
				}
			} catch {}
		}),
	);

	if (!installed.length) return [];

	// Prefer batch v1 endpoint when available
	try {
		const batchRes = await fetch(`${config.API_BASE}/plugins/check-updates`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				plugins: installed,
				appVersionCode: window.BuildInfo?.versionCode,
				editor: config.SUPPORTED_EDITOR,
			}),
		});
		if (batchRes.ok) {
			const data = await batchRes.json();
			if (Array.isArray(data?.updates)) {
				return data.updates
					.filter((u) => u.compatible !== false)
					.map((u) => u.id);
			}
		}
	} catch {}

	const updates = [];
	await Promise.allSettled(
		installed.map(async (plugin) => {
			const res = await fetch(
				`${config.API_BASE}/plugin/check-update/${plugin.id}/${plugin.version}`,
			);

			if (res.ok) {
				const json = await res.json();
				if (!json.update) return;

				if (json.version) {
					if (isVersionGreater(json.version, plugin.version)) {
						updates.push(plugin.id);
					}
					return;
				}

				const remotePlugin = await fsOperation(
					config.API_BASE,
					`plugin/${plugin.id}`,
				)
					.readFile("json")
					.catch(() => null);

				if (
					!remotePlugin?.version ||
					isVersionGreater(remotePlugin.version, plugin.version)
				) {
					updates.push(plugin.id);
				}
			}
		}),
	);

	return updates;
}
