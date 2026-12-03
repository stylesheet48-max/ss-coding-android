import "./plugin.scss";
import fsOperation from "fileSystem";
import Page from "components/page";
import Sidebar from "components/sidebar";
import toast from "components/toast";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import { addIntentHandler, removeIntentHandler } from "handlers/intent";
import purchaseListener from "handlers/purchase";
import acode from "lib/acode";
import actionStack from "lib/actionStack";
import auth, { loginEvents } from "lib/auth";
import config from "lib/config";
import customTab from "lib/customTab";
import installPlugin from "lib/installPlugin";
import InstallState from "lib/installState";
import loadPlugin from "lib/loadPlugin";
import settings from "lib/settings";
import { interstitialAd } from "lib/startAd";
import { classifyStoreError, fetchWithTimeout } from "lib/storeClient";
import markdownIt from "markdown-it";
import anchor from "markdown-it-anchor";
import markdownItFootnote from "markdown-it-footnote";
import MarkdownItGitHubAlerts from "markdown-it-github-alerts";
import markdownItTaskLists from "markdown-it-task-lists";
import mimeTypes from "mime-types";
import { highlightCodeBlock, initHighlighting } from "utils/codeHighlight";
import helpers from "utils/helpers";
import Url from "utils/Url";
import { isVersionGreater } from "utils/version";
import view, { cleanups } from "./plugin.view.js";

let $lastPluginPage;

/**
 * Plugin page
 * @param {string} id
 * @param {() => void} [onInstall]
 * @param {() => void} [onUninstall]
 * @param {boolean} [installOnRender]
 * @param {{ metaUrl?: string|null, sourceUrl?: string|null }} [remoteOptions]
 */
export default async function PluginInclude(
	id,
	onInstall,
	onUninstall,
	installOnRender,
	remoteOptions = {},
) {
	if ($lastPluginPage) {
		$lastPluginPage.hide();
	}

	const $page = Page(strings["plugin"]);
	let installed = await fsOperation(PLUGIN_DIR, id).exists();
	let plugin = {};
	let currentVersion = "";
	let purchased = false;
	let cancelled = false;
	let update = false;
	let isPaid = false;
	let price;
	let product;
	let purchaseToken;
	let $settingsIcon;
	let $storeIcon;
	let minVersionCode = -1;
	let isSupported = true;
	let unsupportedEditor;
	let refundHandlerSet = false;
	let purchaseHandlerSet = false;
	let remoteError = null;
	const isDeepLinked = Boolean(
		remoteOptions?.metaUrl || remoteOptions?.sourceUrl || remoteOptions?.mode,
	);

	actionStack.push({
		id: "plugin",
		action: $page.hide,
	});

	$page.onhide = function () {
		actionStack.remove("plugin");
		loader.removeTitleLoader();
		cancelled = true;
		$lastPluginPage = null;
		cleanups.forEach((cleanup) => {
			try {
				cleanup();
			} catch {}
		});
	};

	$lastPluginPage = $page;
	app.append($page);
	helpers.showAd();

	try {
		if (installed) {
			const manifest = Url.join(PLUGIN_DIR, id, "plugin.json");
			const installedPlugin = await fsOperation(manifest)
				.readFile("json")
				.catch((err) => {
					alert(`Failed to load plugin metadata: ${manifest}`);
					console.error(err);
				});
			const { author } = installedPlugin;
			const readme = Url.join(
				PLUGIN_DIR,
				id,
				installedPlugin.readme || "readme.md",
			);
			const description = await fsOperation(readme)
				.readFile("utf8")
				.catch((err) => {
					alert(`Failed to load plugin readme: ${readme}`);
					console.error(err);
				});
			let changelogs = "";
			if (installedPlugin.changelogs) {
				const changelogPath = Url.join(
					PLUGIN_DIR,
					id,
					installedPlugin.changelogs,
				);
				const changelogExists = await fsOperation(changelogPath).exists();
				if (changelogExists) {
					changelogs = await fsOperation(changelogPath).readFile("utf8");
				}
			}

			const iconUrl = await helpers.toInternalUri(
				Url.join(PLUGIN_DIR, id, installedPlugin.icon),
			);
			const iconData = await fsOperation(iconUrl).readFile();
			const iconMimeType =
				mimeTypes.lookup(installedPlugin.icon) || "image/png";
			const icon = URL.createObjectURL(
				new Blob([iconData], { type: iconMimeType }),
			);
			plugin = {
				id,
				icon,
				name: installedPlugin.name,
				version: installedPlugin.version,
				author: author.name,
				author_github: author.github,
				source: installedPlugin.source,
				license: installedPlugin.license,
				keywords: installedPlugin.keywords,
				contributors: installedPlugin.contributors,
				repository: installedPlugin.repository,
				supported_editor: installedPlugin.supported_editor,
				description,
				changelogs,
			};

			unsupportedEditor = installedPlugin.supported_editor;
			isSupported = isPluginEditorSupported(unsupportedEditor);
			isPaid = installedPlugin.price > 0;
			$page.settitle(plugin.name);
			render();
		}

		await (async () => {
			try {
				loader.showTitleLoader();
				const deepLinkMetaUrl = config.isTrustedStoreUrl(remoteOptions?.metaUrl)
					? remoteOptions.metaUrl
					: null;
				const deepLinkSourceUrl = config.isTrustedStoreUrl(
					remoteOptions?.sourceUrl,
				)
					? remoteOptions.sourceUrl
					: null;

				if (deepLinkMetaUrl || isDeepLinked || isValidSource(plugin.source)) {
					let remotePlugin = null;
					const trustedInfoUrl = `${config.API_BASE}/app/install-info/${encodeURIComponent(id)}`;
					try {
						const infoRes = await fetchWithTimeout(trustedInfoUrl, {
							timeoutMs: 12_000,
						});
						if (infoRes.ok) {
							const payload = await infoRes.json().catch(() => null);
							remotePlugin = payload?.plugin || payload;
						} else if (infoRes.status === 404) {
							remoteError =
								"Plugin not found or not published in SS Coding Store.";
						} else {
							remoteError = classifyStoreError(infoRes.status).message;
						}
					} catch (err) {
						remoteError = classifyStoreError(err).message;
					}

					if (!remotePlugin && !remoteError) {
						const fallbackUrl =
							deepLinkMetaUrl ||
							`${config.API_BASE}/plugin/${encodeURIComponent(id)}`;
						try {
							const res = await fetchWithTimeout(fallbackUrl, {
								timeoutMs: 12_000,
							});
							if (res.ok) {
								remotePlugin = await res.json().catch(() => null);
							} else {
								remoteError = classifyStoreError(res.status).message;
							}
						} catch (err) {
							remoteError = classifyStoreError(err).message;
						}
					}

					if (cancelled || !remotePlugin) return;
					remoteError = null;

					if (
						deepLinkSourceUrl &&
						!remotePlugin.download_url &&
						!remotePlugin.source
					) {
						remotePlugin.source = deepLinkSourceUrl;
					}

					if (
						installed &&
						isVersionGreater(remotePlugin?.version, plugin.version)
					) {
						currentVersion = plugin.version;
						update = true;
					}

					if (remotePlugin.min_version_code) {
						minVersionCode = remotePlugin.min_version_code;
					}

					plugin = Object.assign({}, remotePlugin);
					unsupportedEditor = remotePlugin.supported_editor;
					isSupported = isPluginEditorSupported(unsupportedEditor);

					if (!Number.parseFloat(remotePlugin.price)) return;

					isPaid = remotePlugin.price > 0;
					purchased = remotePlugin.owned;
					price = `${remotePlugin.currencySymbol ?? ""}${remotePlugin.price}`;

					if (
						helpers.isIapAvailable() &&
						!purchased &&
						(await helpers.checkAPIStatus())
					) {
						try {
							[product] = await helpers.promisify(iap.getProducts, [
								remotePlugin.sku,
							]);
							if (product) {
								const purchase = await getPurchase(product.productId);
								purchased = !!purchase;
								price = product.price;
								purchaseToken = purchase?.purchaseToken;
							}
						} catch (error) {
							helpers.error(error);
						}
					}
				}
			} catch (error) {
				console.error(error);
			} finally {
				loader.removeTitleLoader();
			}
		})();

		$page.settitle(plugin.name || id);
		render();

		if (remoteOptions?.mode === "open" && installed && !update) {
			await openInstalledPlugin();
			return;
		}
		if (remoteOptions?.mode === "open" && !installed) {
			toast(`${plugin.name || id} is not installed yet.`);
		}

		if (remoteOptions?.mode === "update") {
			if (installed && update) {
				$page.get('[data-type="update"]')?.click();
			} else if (installed) {
				toast(`${plugin.name || id} is already up to date.`);
			} else {
				$page.get('[data-type="install"], [data-type="buy"]')?.click();
			}
			return;
		}

		if (installOnRender && !installed) {
			const $button = $page.get('[data-type="install"], [data-type="buy"]');
			$button?.click();
		}
	} catch (err) {
		console.error(err);
		helpers.error(err);
	} finally {
		loader.removeTitleLoader();
	}

	async function openInstalledPlugin() {
		const disabledMap = settings.value.pluginsDisabled || {};
		if (disabledMap[id]) {
			delete disabledMap[id];
			await settings.update({ pluginsDisabled: disabledMap }, false);
			await loadPlugin(id);
		}

		const pluginSettings = settings.uiSettings[`plugin-${id}`];
		if (pluginSettings) {
			pluginSettings.show();
			return;
		}

		const sidebarIcon = Sidebar.el?.querySelector(
			`.app-icons-container [data-id="${id}"]`,
		);
		if (sidebarIcon) {
			Sidebar.show();
			sidebarIcon.click();
			return;
		}

		toast(`${plugin.name || id} is active in SS Coding`);
	}

	async function install() {
		try {
			const trustedDownload =
				plugin.download_url && config.isTrustedStoreUrl(plugin.download_url)
					? plugin.download_url
					: remoteOptions?.sourceUrl &&
							config.isTrustedStoreUrl(remoteOptions.sourceUrl)
						? remoteOptions.sourceUrl
						: null;
			const packageSource = trustedDownload || plugin.source || id;
			const sourceHost = (() => {
				try {
					return new URL(packageSource, config.BASE_URL).host;
				} catch {
					return new URL(config.BASE_URL).host;
				}
			})();
			const permText =
				plugin.permissions_summary ||
				"Executes JavaScript inside SS Coding with access to editor, commands, and workspace APIs.";
			const shaHint = plugin.sha256
				? `\nSHA-256: ${plugin.sha256.slice(0, 16)}…`
				: "";
			const compatWarning = !isSupported
				? `\nCompatibility Warning: Built for ${unsupportedEditor || "legacy"} editor; some features may not work in SS Coding (CodeMirror 6).`
				: "";
			const versionLine =
				installed && update
					? `v${currentVersion || "?"} → v${plugin.version || "?"}`
					: `v${plugin.version || "?"}`;
			const confirmed = await confirm(
				update
					? strings.update || "Update Plugin"
					: strings.installer || "Install Plugin",
				`${update ? "Update" : "Install"} "${plugin.name || id}" (${versionLine}) by ${plugin.author || "Unknown"}?\n\nSource: ${sourceHost}${shaHint}\nPermissions: ${permText}${compatWarning}`,
				true,
			);
			if (!confirmed) return;

			await Promise.all([
				loadAd(this),
				installPlugin(packageSource, plugin.name, purchaseToken, false, {
					expectedId: id,
					expectedSha256: plugin.sha256 || null,
					expectedVersion: plugin.version || null,
				}),
			]);
			if (onInstall) onInstall(plugin);
			installed = true;
			update = false;
			currentVersion = "";
			if (!plugin.price) {
				await helpers.showInterstitialIfReady();
			}
			render();

			const openNow = await confirm(
				plugin.name || id,
				`${plugin.name || id} is ready. Open ${plugin.name || id} now?`,
				true,
			);
			if (openNow) {
				await openInstalledPlugin();
			}
		} catch (err) {
			window.log("error", err);
			helpers.error(err);
		}
	}

	function openInStore() {
		customTab(`${config.BASE_URL}/plugin/${encodeURIComponent(id)}`);
	}

	async function uninstall() {
		try {
			const pluginDir = Url.join(PLUGIN_DIR, plugin.id);
			const state = await InstallState.new(plugin.id);
			await Promise.all([
				loadAd(this),
				fsOperation(pluginDir).delete(),
				state.delete(state.storeUrl),
			]);
			acode.unmountPlugin(plugin.id);
			if (onUninstall) onUninstall(plugin.id);
			installed = false;
			update = false;
			if (!plugin.price) {
				await helpers.showInterstitialIfReady();
			}
			render();
		} catch (err) {
			window.log("error", err);
			helpers.error(err);
		}
	}

	async function buy(e) {
		const $button = e.target;
		const oldText = $button.textContent;

		try {
			if (helpers.shouldAllowExternalPurchase()) {
				await customTab(`${config.BASE_URL}/plugin/${id}?callback=app`);
				if (!purchaseHandlerSet) {
					purchaseHandlerSet = true;
					const handler = async ({ module, action, value }) => {
						if (module === "plugin" && action === "purchased" && value === id) {
							loader.show();

							try {
								const pluginData = await fsOperation(
									config.API_BASE,
									`plugin/${id}`,
								).readFile("json");

								purchased = pluginData.owned;
								render();
							} catch (error) {
								window.log(error);
								helpers.error(error);
							}

							loader.hide();
							purchaseHandlerSet = false;
							removeIntentHandler(handler);
						}
					};
					addIntentHandler(handler);
					cleanups.push(() => removeIntentHandler(handler));
				}
				return;
			}
		} catch (error) {}

		try {
			if (!product) throw new Error("Product not found");
			const apiStatus = await helpers.checkAPIStatus();

			if (!apiStatus) {
				alert(strings.error, strings.api_error);
				return;
			}

			iap.setPurchaseUpdatedListener(...purchaseListener(onpurchase, onerror));
			$button.textContent = strings["loading..."];
			await helpers.promisify(iap.purchase, product.productId);

			async function onpurchase(e) {
				const purchase = await getPurchase(product.productId);
				await fetch(Url.join(config.API_BASE, "plugin/order"), {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						id: plugin.id,
						token: purchase?.purchaseToken,
						package: BuildInfo.packageName,
					}),
				});
				purchaseToken = purchase?.purchaseToken;
				purchased = !!purchase;
				$button.textContent = oldText;
				install();
			}

			async function onerror(error) {
				helpers.error(error);
				$button.textContent = oldText;
			}
		} catch (error) {
			window.log("error", "Failed to buy:");
			window.log("error", error);
			helpers.error(error);
			$button.textContent = oldText;
		}
	}

	async function refund(e) {
		const $button = e.target;
		const oldText = $button.textContent;

		if (helpers.shouldAllowExternalPurchase()) {
			await customTab(`${config.BASE_URL}/plugin/${id}?callback=app`);

			if (!refundHandlerSet) {
				refundHandlerSet = true;
				const handler = ({ module, action, value }) => {
					if (module === "plugin" && action === "uninstall" && value === id) {
						purchased = false;

						if (installed) {
							uninstall();
						} else {
							render();
						}

						refundHandlerSet = false;
						removeIntentHandler(handler);
					}
				};

				addIntentHandler(handler);
				cleanups.push(() => removeIntentHandler(handler));
			}
			return;
		}

		try {
			if (!product) throw new Error("Product not found");
			$button.textContent = strings["loading..."];
			const res = await fetch(Url.join(config.API_BASE, "plugin/refund"), {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					id: plugin.id,
					package: BuildInfo.packageName,
					token: purchaseToken,
				}),
			});

			if (!res.ok) {
				throw new Error("Failed to fetch refund");
			}

			const { refer, refunded, error } = await res.json();
			if (refer) {
				system.openInBrowser(refer);
				return;
			}

			if (refunded) {
				toast(strings.success);
				if (installed) uninstall();
				else render();
				return;
			}

			toast(error || strings.error);
		} catch (error) {
			window.log("error", error);
			helpers.error(error);
		} finally {
			$button.textContent = oldText;
		}
	}

	async function render() {
		if (!plugin?.name && remoteError && !installed) {
			$page.settitle(id);
			$page.body = (
				<div className="main" id="plugin" style={{ padding: "24px" }}>
					<div
						className="ss-glass-card"
						style={{
							padding: "20px",
							borderRadius: "16px",
							textAlign: "center",
						}}
					>
						<span
							className="icon warning"
							style={{ fontSize: "2rem", color: "var(--error-text-color)" }}
						/>
						<h2 style={{ margin: "10px 0 6px" }}>{id}</h2>
						<p style={{ opacity: 0.8, marginBottom: "16px" }}>{remoteError}</p>
						<button
							type="button"
							className="btn btn-install"
							onclick={() => {
								$page.hide();
								PluginInclude(
									id,
									onInstall,
									onUninstall,
									installOnRender,
									remoteOptions,
								);
							}}
						>
							Retry
						</button>
					</div>
				</div>
			);
			return;
		}
		const pluginSettings = settings.uiSettings[`plugin-${plugin.id}`];
		$page.body = view({
			...plugin,
			body: markdownIt({
				html: true,
				xhtmlOut: true,
			})
				.use(MarkdownItGitHubAlerts)
				.use(anchor, {
					slugify: (s) =>
						s
							.trim()
							.toLowerCase()
							.replace(/[^a-z0-9]+/g, "-"),
				})
				.use(markdownItTaskLists)
				.use(markdownItFootnote)
				.render(plugin.description || ""),
			changelogs: plugin.changelogs
				? markdownIt({ html: true, xhtmlOut: true })
						.use(MarkdownItGitHubAlerts)
						.use(anchor, {
							slugify: (s) =>
								s
									.trim()
									.toLowerCase()
									.replace(/[^a-z0-9]+/g, "-"),
						})
						.use(markdownItTaskLists)
						.use(markdownItFootnote)
						.render(plugin.changelogs)
				: null,
			purchased,
			installed,
			update,
			isPaid,
			price,
			buy,
			refund,
			install,
			uninstall,
			openPlugin: openInstalledPlugin,
			currentVersion,
			minVersionCode,
			isSupported,
			unsupportedEditor,
			showEditorSupportWarning: !isSupported,
		});

		// Handle anchor links
		$page.body.querySelectorAll("a[href^='#']").forEach((link) => {
			const originalHref = link.getAttribute("href");
			link.setAttribute("data-href", originalHref);
			link.style.cursor = "pointer";
			// Remove default click behavior
			link.removeAttribute("href");

			// Add custom click handler
			link.addEventListener(
				"click",
				(e) => {
					e.preventDefault();
					e.stopPropagation();

					const hash = link.getAttribute("data-href") || link.textContent;
					const targetId = hash.startsWith("#") ? hash.slice(1) : hash;

					// Look for either the anchor link or a heading with matching id
					const targetElement =
						$page.body.querySelector(`[name="${targetId}"]`) ||
						$page.body.querySelector(`#${targetId}`);

					if (targetElement) {
						const headerOffset =
							document.querySelector("header")?.offsetHeight || 0;
						const elementPosition = targetElement.getBoundingClientRect().top;
						const offsetPosition = elementPosition - headerOffset;

						$page.body.scrollBy({
							top: offsetPosition,
							behavior: "smooth",
						});
					}

					return false;
				},
				{ capture: true },
			);
		});

		// Initialize theme-aware highlight styles
		initHighlighting();

		// Add copy button and syntax highlighting to code blocks
		const codeBlocks = $page.body.querySelectorAll("pre");
		codeBlocks.forEach((pre) => {
			pre.style.position = "relative";
			const copyButton = document.createElement("button");
			copyButton.className = "copy-button";
			copyButton.textContent = "Copy";

			const codeElement = pre.querySelector("code");
			if (codeElement) {
				const langMatch = codeElement.className.match(/language-(\w+)/);
				if (langMatch) {
					const lang = langMatch[1];
					const originalCode = codeElement.textContent || "";
					codeElement.classList.add("cm-highlighted");

					highlightCodeBlock(originalCode, lang).then((highlighted) => {
						if (highlighted && highlighted !== originalCode) {
							codeElement.innerHTML = highlighted;
						}
					});
				}
			}

			copyButton.addEventListener("click", async () => {
				const code = pre.querySelector("code")?.textContent || pre.textContent;
				try {
					cordova.plugins.clipboard.copy(code);
					copyButton.textContent = "Copied!";
					setTimeout(() => {
						copyButton.textContent = "Copy";
					}, 2000);
				} catch (err) {
					copyButton.textContent = "Failed to copy";
					setTimeout(() => {
						copyButton.textContent = "Copy";
					}, 2000);
				}
			});

			pre.appendChild(copyButton);
		});

		if ($storeIcon) {
			$storeIcon.remove();
			$storeIcon = null;
		}
		if (plugin?.id && isValidSource(plugin.source)) {
			$storeIcon = (
				<span
					attr-action="open-in-store"
					title="Open in SS Coding Plugin Store"
					className="icon open_in_new"
					onclick={openInStore}
				></span>
			);
			$page.header.append($storeIcon);
		}

		if ($settingsIcon) {
			$settingsIcon.remove();
			$settingsIcon = null;
		}

		if (pluginSettings) {
			pluginSettings.setTitle(plugin.name);
			$settingsIcon = (
				<span
					attr-action="settings"
					className="icon settings"
					onclick={() => pluginSettings.show()}
				></span>
			);
			if (!$page.header.contains($settingsIcon)) {
				$page.header.append($settingsIcon);
			}
		}
	}

	async function loadAd(el) {
		if (!helpers.canShowAds()) return;
		try {
			if (!(await interstitialAd?.isLoaded())) {
				const oldText = el.textContent;
				el.textContent = strings["loading..."];
				await interstitialAd?.load();
				el.textContent = oldText;
			}
		} catch (error) {
			console.warn("Failed to load plugin page ad.", error);
		}
	}

	async function getPurchase(sku) {
		const purchases = await helpers.promisify(iap.getPurchases);
		const purchase = purchases.find((p) => p.productIds.includes(sku));
		return purchase;
	}
}

function isValidSource(source) {
	return source
		? source.startsWith(Url.join(config.API_BASE, "plugin")) ||
				isSafeRemoteUrl(source)
		: true;
}

function isSafeRemoteUrl(url) {
	if (!url || typeof url !== "string") return false;
	try {
		const parsed = new URL(url.trim());
		return parsed.protocol === "https:" || parsed.protocol === "http:";
	} catch {
		return false;
	}
}

function isPluginEditorSupported(supportedEditor) {
	return (
		!supportedEditor ||
		["all", config.SUPPORTED_EDITOR].includes(supportedEditor)
	);
}
