import config from "./config";
import {
	classifyStoreError,
	fetchWithTimeout,
	StoreApiError,
} from "./storeClient";

/**
 * @typedef {object} User
 * @property {number} id
 * @property {string} name
 * @property {string} role
 * @property {string} email
 * @property {string} github
 * @property {string} website
 * @property {number} verified
 * @property {number} threshold
 * @property {number} acode_pro
 * @property {number} github_id
 * @property {number} google_id
 * @property {string} avatar_url
 * @property {string} pro_purchased_at
 * @property {string} created_at
 * @property {string} updated_at
 * @property {boolean} isAdmin
 */

/**@type {User|null} */
let loggedInUser = null;
/**@type {number} */
let cacheTimeout = null;

const CACHE_USER_KEY = "cached-logged-in-user";
const LOGIN_RESUME_TIMEOUT_MS = 15_000;

const loginEvents = {
	listeners: new Set(),
	emit(data) {
		for (const listener of this.listeners) {
			listener(data);
		}
	},
	addListener(callback) {
		this.listeners.add(callback);
	},
	removeListener(callback) {
		this.listeners.delete(callback);
	},
};

class AuthService {
	#loginCallbacks = new Set();
	#loginTimeout = null;
	#pendingUserRequest = null;

	constructor() {
		loginEvents.addListener(() => {
			clearTimeout(this.#loginTimeout);
			for (const callback of this.#loginCallbacks) {
				callback.resolve();
			}
			this.#loginCallbacks.clear();
		});
		document.addEventListener("resume", () => {
			clearTimeout(this.#loginTimeout);
			this.#loginTimeout = setTimeout(() => {
				for (const callback of this.#loginCallbacks) {
					callback.reject("Login timed out");
				}

				this.#loginCallbacks.clear();
			}, LOGIN_RESUME_TIMEOUT_MS);
		});
	}

	/**
	 * Helper to wrap cordova.exec in a Promise
	 */
	#exec(action, args = []) {
		return new Promise((resolve, reject) => {
			if (
				typeof cordova === "undefined" ||
				typeof cordova.exec !== "function"
			) {
				resolve("");
				return;
			}
			cordova.exec(resolve, reject, "Authenticator", action, args);
		});
	}

	async #ensureTokenLoaded() {
		if (window.__sscAuthToken) return window.__sscAuthToken;
		try {
			const token = await this.#exec("getToken");
			if (typeof token === "string" && token.trim()) {
				window.__sscAuthToken = token.trim();
				return window.__sscAuthToken;
			}
		} catch {}
		return null;
	}

	async logout() {
		await this.#ensureTokenLoaded();
		try {
			const res = await fetchWithTimeout(`${config.API_BASE}/login`, {
				method: "DELETE",
				timeoutMs: 10_000,
			});
			if (!res.ok && res.status !== 400 && res.status !== 401) {
				throw new Error("Unable to logout.");
			}
		} catch (error) {
			console.error("Error during logout:", error);
		}

		loggedInUser = null;
		this.#pendingUserRequest = null;
		window.__sscAuthToken = null;
		localStorage.removeItem(CACHE_USER_KEY);
		clearTimeout(cacheTimeout);

		try {
			await this.#exec("logout");
			loginEvents.emit(null);
			return true;
		} catch (error) {
			console.error("Failed to logout.", error);
			loginEvents.emit(null);
			return false;
		}
	}

	/**
	 * @param {boolean} forceFetch
	 * @returns {Promise<User|null>}
	 */
	async getLoggedInUser(forceFetch = false) {
		if (loggedInUser && !forceFetch) return loggedInUser;
		if (!forceFetch && this.#pendingUserRequest) {
			return this.#pendingUserRequest;
		}

		const request = (async () => {
			await this.#ensureTokenLoaded();

			try {
				const res = await fetchWithTimeout(`${config.API_BASE}/login`, {
					timeoutMs: 12_000,
				});

				if (res.ok) {
					const user = await res.json();
					if (this.#pendingUserRequest !== request) return null;
					loggedInUser = user;
					localStorage.setItem(CACHE_USER_KEY, JSON.stringify(loggedInUser));
					clearTimeout(cacheTimeout);
					cacheTimeout = setTimeout(() => (loggedInUser = null), 600_000);
					return loggedInUser;
				}

				if (res.status === 401) {
					loggedInUser = null;
					window.__sscAuthToken = null;
					localStorage.removeItem(CACHE_USER_KEY);
					loginEvents.emit(null);
					return null;
				}

				const info = classifyStoreError(res.status);
				throw new StoreApiError(info.message, info);
			} catch (error) {
				const info = classifyStoreError(error);
				const cachedRaw = localStorage.getItem(CACHE_USER_KEY);
				if (
					(info.code === "OFFLINE" ||
						info.code === "TIMEOUT" ||
						info.code === "NETWORK") &&
					cachedRaw
				) {
					try {
						return JSON.parse(cachedRaw);
					} catch {}
				}
				console.error("Unable to fetch user info:", info.message, error);
				throw error instanceof StoreApiError
					? error
					: new StoreApiError(info.message, info);
			} finally {
				if (this.#pendingUserRequest === request) {
					this.#pendingUserRequest = null;
				}
			}
		})();

		this.#pendingUserRequest = request;
		return request;
	}

	getCachedUser() {
		if (loggedInUser) return loggedInUser;
		try {
			const raw = localStorage.getItem(CACHE_USER_KEY);
			return raw ? JSON.parse(raw) : null;
		} catch {
			return null;
		}
	}

	async syncAccount() {
		await this.#ensureTokenLoaded();
		const res = await fetchWithTimeout(`${config.API_BASE}/app/sync`, {
			timeoutMs: 12_000,
		});
		if (res.status === 401) {
			loggedInUser = null;
			window.__sscAuthToken = null;
			localStorage.removeItem(CACHE_USER_KEY);
			loginEvents.emit(null);
			return null;
		}
		if (!res.ok) {
			const info = classifyStoreError(res.status);
			throw new StoreApiError(info.message, info);
		}
		const data = await res.json();
		if (data?.user) {
			loggedInUser = data.user;
			localStorage.setItem(CACHE_USER_KEY, JSON.stringify(loggedInUser));
		}
		return data;
	}

	async login() {
		return new Promise((resolve, reject) => {
			const callback = { resolve, reject };
			this.#loginCallbacks.add(callback);
			this.#exec("login", [
				{
					baseUrl: config.BASE_URL,
					appVersionCode: window.BuildInfo?.versionCode || 0,
					androidPackage:
						window.BuildInfo?.packageName || "com.stylesheet.sscoding",
				},
			])
				.then((token) => {
					if (typeof token === "string" && token.trim()) {
						window.__sscAuthToken = token.trim();
					}
					loginEvents.emit();
				})
				.catch((err) => {
					console.error("Native login error", err);
					this.#loginCallbacks.delete(callback);
					reject(typeof err === "string" ? err : "Failed to login");
				});
		});
	}
}

export default new AuthService();
export { loginEvents };
