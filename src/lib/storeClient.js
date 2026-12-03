import config from "lib/config";

export class StoreApiError extends Error {
	/**
	 * @param {string} message
	 * @param {{ code?: string, status?: number }} [meta]
	 */
	constructor(message, meta = {}) {
		super(message);
		this.name = "StoreApiError";
		this.code = meta.code || "STORE_ERROR";
		this.status = meta.status || 0;
	}
}

/**
 * Classifies HTTP status or thrown network/parse error into an actionable failure.
 * @param {number|Error|unknown} source
 * @returns {{ code: string, status: number, message: string }}
 */
export function classifyStoreError(source) {
	if (typeof navigator !== "undefined" && navigator.onLine === false) {
		return {
			code: "OFFLINE",
			status: 0,
			message: "No internet connection. Check your connection and retry.",
		};
	}

	if (typeof source === "number") {
		if (source === 401) {
			return {
				code: "AUTH_EXPIRED",
				status: 401,
				message: "GitHub session expired. Please sign in again.",
			};
		}
		if (source === 403) {
			return {
				code: "FORBIDDEN",
				status: 403,
				message: "Permission denied by Plugin Store (HTTP 403).",
			};
		}
		if (source === 404) {
			return {
				code: "NOT_FOUND",
				status: 404,
				message: "Plugin Store API endpoint or resource not found (HTTP 404).",
			};
		}
		if (source >= 500) {
			return {
				code: "SERVER_ERROR",
				status: source,
				message: `Plugin Store server error (HTTP ${source}). Please try again later.`,
			};
		}
		return {
			code: "HTTP_ERROR",
			status: source,
			message: `Plugin Store returned HTTP ${source}.`,
		};
	}

	if (source instanceof StoreApiError) {
		return {
			code: source.code,
			status: source.status,
			message: source.message,
		};
	}

	const name = source?.name || "";
	const msg = String(source?.message || "");
	if (name === "AbortError" || /timeout|timed out/i.test(msg)) {
		return {
			code: "TIMEOUT",
			status: 0,
			message: "Plugin Store request timed out. Check connection and retry.",
		};
	}
	if (/json/i.test(name) || /unexpected token|invalid.*json/i.test(msg)) {
		return {
			code: "INVALID_JSON",
			status: 0,
			message: "Invalid response format from Plugin Store.",
		};
	}

	return {
		code: "NETWORK",
		status: 0,
		message:
			"Unable to reach SS Coding Plugin Store. Check connection and retry.",
	};
}

/**
 * Performs a timeout-bounded fetch against the Store API without leaking silent errors.
 * @param {string} urlOrPath
 * @param {RequestInit & { timeoutMs?: number }} [options]
 * @returns {Promise<Response>}
 */
export async function fetchWithTimeout(urlOrPath, options = {}) {
	if (typeof navigator !== "undefined" && navigator.onLine === false) {
		throw new StoreApiError(
			"No internet connection. Check your connection and retry.",
			{ code: "OFFLINE", status: 0 },
		);
	}

	const { timeoutMs = 12_000, ...init } = options;
	const fullUrl = /^https?:\/\//i.test(urlOrPath)
		? urlOrPath
		: `${config.API_BASE}/${String(urlOrPath).replace(/^\/+/, "")}`;

	const controller =
		typeof AbortController !== "undefined" ? new AbortController() : null;
	const timer =
		controller && timeoutMs > 0
			? setTimeout(() => controller.abort(), timeoutMs)
			: null;

	try {
		const isStoreApi =
			typeof config.isStoreApiUrl === "function"
				? config.isStoreApiUrl(fullUrl)
				: typeof config.API_BASE === "string" &&
					fullUrl.startsWith(config.API_BASE);
		const headers = new Headers(init.headers || {});
		if (isStoreApi) {
			if (!headers.has("x-requested-with")) {
				headers.set("x-requested-with", "XMLHttpRequest");
			}
			const token =
				typeof window !== "undefined" ? window.__sscAuthToken : null;
			if (
				token &&
				!headers.has("x-auth-token") &&
				!headers.has("authorization")
			) {
				headers.set("x-auth-token", token);
			}
		}

		return await fetch(fullUrl, {
			...init,
			headers,
			...(isStoreApi && !init.credentials ? { credentials: "include" } : {}),
			...(controller && !init.signal ? { signal: controller.signal } : {}),
		});
	} catch (error) {
		const info = classifyStoreError(error);
		throw new StoreApiError(info.message, info);
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/**
 * Fetches JSON from Store API and validates response status and payload syntax.
 * @param {string} urlOrPath
 * @param {RequestInit & { timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
export async function fetchStoreJson(urlOrPath, options = {}) {
	const res = await fetchWithTimeout(urlOrPath, options);
	if (!res.ok) {
		const info = classifyStoreError(res.status);
		throw new StoreApiError(info.message, info);
	}

	try {
		return await res.json();
	} catch (error) {
		const info = classifyStoreError(error);
		throw new StoreApiError("Invalid response format from Plugin Store.", {
			code: "INVALID_JSON",
			status: res.status,
		});
	}
}

export const fetchJsonSafe = fetchStoreJson;

/**
 * Probes Store health endpoint cleanly for UI diagnostics.
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, code: string, status: number, message: string, data?: any }>}
 */
export async function checkStoreHealth(options = {}) {
	try {
		const res = await fetchWithTimeout(`${config.API_BASE}/health`, {
			timeoutMs: options.timeoutMs ?? 10_000,
		});
		if (!res.ok) {
			const info = classifyStoreError(res.status);
			return { ok: false, ...info };
		}
		let data = null;
		try {
			data = await res.json();
		} catch {
			return {
				ok: false,
				code: "INVALID_JSON",
				status: res.status,
				message: "Invalid health response from Plugin Store.",
			};
		}
		if (data?.ok === false) {
			return {
				ok: false,
				code: "SERVER_ERROR",
				status: 503,
				message: data.error || "Plugin Store reported degraded service.",
				data,
			};
		}
		return { ok: true, code: "OK", status: res.status, message: "OK", data };
	} catch (error) {
		const info = classifyStoreError(error);
		return { ok: false, ...info };
	}
}
