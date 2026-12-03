const DEFAULT_STORE_BASE_URL =
	typeof __SSC_STORE_BASE_URL__ !== "undefined" && __SSC_STORE_BASE_URL__
		? __SSC_STORE_BASE_URL__
		: "https://mahesh356.us.cc";

function resolveStoreBaseUrl() {
	let candidate = DEFAULT_STORE_BASE_URL;
	try {
		const override =
			typeof localStorage !== "undefined"
				? localStorage.getItem("ssc_store_base_url")
				: null;
		if (override) {
			const parsed = new URL(override.trim());
			const isLocal =
				parsed.hostname === "localhost" ||
				parsed.hostname === "127.0.0.1" ||
				/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(parsed.hostname);
			if (
				parsed.protocol === "https:" ||
				(parsed.protocol === "http:" && isLocal)
			) {
				candidate = parsed.origin;
			}
		}
	} catch {}
	return candidate.replace(/\/+$/, "");
}

const BASE_URL = resolveStoreBaseUrl();
let hasPro = false;

const config = {
	BASE_URL,
	STORE_BASE_URL: BASE_URL,
	SUPPORTED_EDITOR: "cm",
	FILE_NAME_REGEX: /^((?![:<>"\\\|\?\*]).)*$/,
	FONT_SIZE: /^[0-9\.]{1,3}(px|rem|em|pt|mm|pc|in)$/,
	DEFAULT_FILE_SESSION: "default-session",
	DEFAULT_FILE_NAME: "untitled.txt",
	CONSOLE_PORT: 8159,
	SERVER_PORT: 8158,
	PREVIEW_PORT: 8158,
	VIBRATION_TIME: 30,
	VIBRATION_TIME_LONG: 150,
	SCROLL_SPEED_FAST_X2: "FAST_X2",
	SCROLL_SPEED_NORMAL: "NORMAL",
	SCROLL_SPEED_FAST: "FAST",
	SCROLL_SPEED_SLOW: "SLOW",
	SIDEBAR_SLIDE_START_THRESHOLD_PX: 20,
	CUSTOM_THEME: 'body[theme="custom"]',
	FEEDBACK_EMAIL: "support@sscoding.app",
	ERUDA_CDN: "https://cdn.jsdelivr.net/npm/eruda",

	get PLAY_STORE_URL() {
		return `https://play.google.com/store/apps/details?id=${BuildInfo.packageName}`;
	},

	API_BASE: `${BASE_URL}/api/v1`,
	LEGACY_API_BASE: `${BASE_URL}/api`,
	STORE_URL: `${BASE_URL}/plugins`,
	SKU_LIST: Object.freeze([
		"crystal",
		"bronze",
		"silver",
		"gold",
		"platinum",
		"titanium",
	]),
	LOG_FILE_NAME: "SS_Coding.log",

	isTrustedStoreUrl(rawUrl) {
		if (!rawUrl || typeof rawUrl !== "string") return false;
		try {
			const parsed = new URL(rawUrl.trim());
			const storeOrigin = new URL(this.BASE_URL).origin;
			return parsed.origin === storeOrigin;
		} catch {
			return false;
		}
	},

	isStoreApiUrl(rawUrl) {
		if (!rawUrl || typeof rawUrl !== "string") return false;
		try {
			const parsed = new URL(rawUrl, this.BASE_URL);
			const storeOrigin = new URL(this.BASE_URL).origin;
			return (
				parsed.origin === storeOrigin &&
				(parsed.pathname.startsWith("/api/") || parsed.pathname === "/api")
			);
		} catch {
			return false;
		}
	},

	// Social & Project Links
	DOCS_URL: "https://github.com/stylesheet48-max/ss-coding-android",
	GITHUB_URL: "https://github.com/stylesheet48-max/ss-coding-android",
	TELEGRAM_URL: "https://t.me/foxdebug_acode",
	DISCORD_URL: "https://discord.gg/nDqZsh7Rqz",
	TWITTER_URL: "https://x.com/foxbiz_io",
	INSTAGRAM_URL: "https://www.instagram.com/foxbiz.io/",
	FOXBIZ_URL: "https://foxbiz.io",

	get HAS_PRO() {
		return hasPro;
	},

	set HAS_PRO(value) {
		hasPro = value;
	},
};

export default config;
