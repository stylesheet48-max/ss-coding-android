function plugin(
	idOrOptions,
	onInstall,
	onUninstall,
	installOnRender,
	remoteOptions,
) {
	const isObj = idOrOptions && typeof idOrOptions === "object";
	const id = isObj ? idOrOptions.id : idOrOptions;
	const shouldInstall = isObj ? idOrOptions.install : installOnRender;
	const extraRemote = isObj ? idOrOptions.remoteOptions : remoteOptions;
	return import(/* webpackChunkName: "plugins" */ "./plugin").then((res) => {
		const Plugin = res.default;
		return Plugin(id, onInstall, onUninstall, shouldInstall, extraRemote);
	});
}

export default plugin;
