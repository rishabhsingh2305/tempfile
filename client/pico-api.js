(function (global) {
    "use strict";

    // Set window.TEMPFILE_PICO_API_URL before this script for local development.
    const DEFAULT_API_URL = "https://pico-prod-api.b-cdn.net";
    const API_URL = (global.TEMPFILE_PICO_API_URL || DEFAULT_API_URL).replace(/\/+$/, "");

    const ACCESS_KEY = "tempfile.pico.accessToken";
    const REFRESH_KEY = "tempfile.pico.refreshToken";
    const USER_KEY = "tempfile.pico.user";
    const ORG_KEY_PREFIX = "tempfile.pico.orgId.";

    const ORG_TAG = "tempfile";
    const ORG_NAME = "Tempfile";

    class ApiError extends Error {
        constructor(status, message, details) {
            super(message || "Request failed");
            this.name = "ApiError";
            this.status = status || 0;
            this.details = details;
        }
    }

    function getAccessToken() {
        try {
            return localStorage.getItem(ACCESS_KEY) || "";
        } catch (_) {
            return "";
        }
    }

    function getRefreshToken() {
        try {
            return localStorage.getItem(REFRESH_KEY) || "";
        } catch (_) {
            return "";
        }
    }

    function getUser() {
        try {
            const raw = localStorage.getItem(USER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function setSession(data) {
        if (!data || typeof data !== "object") return;
        try {
            if (data.accessToken) localStorage.setItem(ACCESS_KEY, data.accessToken);
            if (data.refreshToken) localStorage.setItem(REFRESH_KEY, data.refreshToken);
            if (data.user) localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        } catch (_) {
            // Storage can be unavailable in private or restricted contexts.
        }
    }

    function clearSession() {
        try {
            localStorage.removeItem(ACCESS_KEY);
            localStorage.removeItem(REFRESH_KEY);
            localStorage.removeItem(USER_KEY);
        } catch (_) {
            // Nothing to clear.
        }
    }

    function isLoggedIn() {
        return Boolean(getAccessToken() || getRefreshToken());
    }

    async function parseBody(response) {
        if (response.status === 204) return null;
        const text = await response.text();
        if (!text) return null;
        try {
            return JSON.parse(text);
        } catch (_) {
            return text;
        }
    }

    function errorMessage(data, response) {
        if (data && typeof data === "object" && typeof data.error === "string") {
            return data.error;
        }
        if (typeof data === "string" && data.trim()) return data;
        return response.statusText || "Request failed";
    }

    let refreshPromise = null;

    async function refreshTokens() {
        if (refreshPromise) return refreshPromise;

        const token = getRefreshToken();
        if (!token) throw new ApiError(401, "Session expired");

        refreshPromise = (async () => {
            let response;
            try {
                response = await fetch(`${API_URL}/auth/refresh`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ refreshToken: token }),
                });
            } catch (_) {
                throw new ApiError(0, "Network error");
            }

            const data = await parseBody(response);
            if (!response.ok) {
                if (response.status === 401) clearSession();
                throw new ApiError(response.status, errorMessage(data, response), data);
            }

            setSession(data);
            return data;
        })();

        try {
            return await refreshPromise;
        } finally {
            refreshPromise = null;
        }
    }

    async function request(path, options = {}, config = {}) {
        const auth = config.auth !== false;
        const retry = config.retry !== false;
        const refreshOn403 = Boolean(config.refreshOn403);
        const headers = new Headers(options.headers || {});
        const hasBody = options.body !== undefined && options.body !== null;

        if (hasBody && !headers.has("Content-Type")) {
            headers.set("Content-Type", "application/json");
        }
        if (auth) {
            const token = getAccessToken();
            if (token) headers.set("Authorization", `Bearer ${token}`);
        }

        const init = {
            method: options.method || "GET",
            headers,
        };
        if (hasBody) {
            init.body = typeof options.body === "string"
                ? options.body
                : JSON.stringify(options.body);
        }

        let response;
        try {
            response = await fetch(`${API_URL}${path}`, init);
        } catch (_) {
            throw new ApiError(0, "Network error");
        }

        if (response.status === 401 && auth && retry && getRefreshToken()) {
            try {
                await refreshTokens();
            } catch (err) {
                clearSession();
                throw err;
            }
            return request(path, options, { ...config, retry: false });
        }

        if (response.status === 403 && auth && refreshOn403 && retry && getRefreshToken()) {
            try {
                await refreshTokens();
                return request(path, options, { ...config, retry: false, refreshOn403: false });
            } catch (err) {
                if (err?.status === 401) throw err;
                // Fall through and report the original response.
            }
        }

        const data = await parseBody(response);
        if (!response.ok) {
            if (response.status === 401) clearSession();
            throw new ApiError(response.status, errorMessage(data, response), data);
        }
        return data;
    }

    function orgCacheKey(userId) {
        return `${ORG_KEY_PREFIX}${userId}`;
    }

    function cachedOrgId(userId) {
        try {
            return localStorage.getItem(orgCacheKey(userId)) || "";
        } catch (_) {
            return "";
        }
    }

    function cacheOrgId(userId, orgId) {
        try {
            if (userId && orgId) localStorage.setItem(orgCacheKey(userId), orgId);
        } catch (_) {
            // Ignore storage failures.
        }
    }

    async function signup(input) {
        return request("/users", { method: "POST", body: input }, { auth: false, retry: false });
    }

    async function verifyEmail(email, code) {
        return request("/auth/verify-email/otp", {
            method: "POST",
            body: { email, code },
        }, { auth: false, retry: false });
    }

    async function resendVerification(email) {
        return request("/auth/verify-email/resend", {
            method: "POST",
            body: { email },
        }, { auth: false, retry: false });
    }

    async function login(email, password) {
        const data = await request("/auth/login", {
            method: "POST",
            body: { email, password },
        }, { auth: false, retry: false });
        setSession(data);
        return data;
    }

    async function session() {
        const data = await request("/auth/session", {}, { auth: true });
        setSession(data);
        return data;
    }

    async function logout() {
        try {
            await request("/auth/logout", { method: "POST" }, { auth: true, retry: false });
        } catch (_) {
            // Local tokens are cleared even when the API call fails.
        }
        clearSession();
    }

    async function listOrgs(tags = ORG_TAG) {
        const params = new URLSearchParams();
        if (tags) params.set("tags", tags);
        params.set("limit", "100");
        return request(`/orgs?${params.toString()}`);
    }

    async function createOrg() {
        return request("/orgs", {
            method: "POST",
            body: { name: ORG_NAME, tags: [ORG_TAG] },
        });
    }

    async function ensureOrg({ currentOrgId = "", refresh = false } = {}) {
        const user = getUser();
        if (!user?.id) throw new ApiError(401, "Not signed in");

        // Reuse the org already in memory / localStorage. The list call is only
        // needed for a new browser, a new account, or a forced refresh.
        const cached = refresh ? "" : (currentOrgId || cachedOrgId(user.id));
        if (cached) return { id: cached };

        const page = await listOrgs(ORG_TAG);
        const items = Array.isArray(page?.items) ? page.items : [];
        const stored = cachedOrgId(user.id);
        let org = items.find((item) => item.id === stored) ||
            items.find((item) => Array.isArray(item.tags) && item.tags.includes(ORG_TAG)) ||
            items[0] ||
            null;

        if (!org) {
            org = await createOrg();
            try {
                await refreshTokens();
            } catch (_) {
                // The org exists and media calls can retry after a 403.
            }
        }

        if (org?.id) cacheOrgId(user.id, org.id);
        return org;
    }

    function orgPath(orgId) {
        return `/orgs/${encodeURIComponent(orgId)}`;
    }

    function orgMediaPath(orgId, suffix = "") {
        const query = `orgId=${encodeURIComponent(orgId)}`;
        return `${orgPath(orgId)}/media${suffix}?${query}`;
    }

    async function listMedia(orgId, options = {}) {
        const limit = Number.isFinite(options.limit) ? options.limit : 100;
        const offset = Number.isFinite(options.offset) ? options.offset : 0;
        const params = new URLSearchParams({
            orgId,
            limit: String(limit),
            offset: String(offset),
        });
        return request(
            `${orgPath(orgId)}/media?${params.toString()}`,
            {},
            { refreshOn403: true }
        );
    }

    async function createMedia(orgId, body) {
        return request(
            orgMediaPath(orgId),
            { method: "POST", body },
            { refreshOn403: true }
        );
    }

    async function startMediaUpload(orgId, mediaId, body) {
        return request(
            orgMediaPath(orgId, `/${encodeURIComponent(mediaId)}/upload`),
            { method: "POST", body },
            { refreshOn403: true }
        );
    }

    async function completeMedia(orgId, mediaId) {
        return request(
            orgMediaPath(orgId, `/${encodeURIComponent(mediaId)}/complete`),
            { method: "POST" },
            { refreshOn403: true }
        );
    }

    async function updateMedia(orgId, mediaId, body) {
        return request(
            orgMediaPath(orgId, `/${encodeURIComponent(mediaId)}`),
            { method: "PATCH", body },
            { refreshOn403: true }
        );
    }

    async function deleteMedia(orgId, mediaId) {
        return request(
            orgMediaPath(orgId, `/${encodeURIComponent(mediaId)}`),
            { method: "DELETE" },
            { refreshOn403: true }
        );
    }

    global.TempfilePico = {
        API_URL,
        ORG_TAG,
        ORG_NAME,
        ApiError,
        getAccessToken,
        getRefreshToken,
        getUser,
        setSession,
        clearSession,
        isLoggedIn,
        refreshTokens,
        signup,
        verifyEmail,
        resendVerification,
        login,
        session,
        logout,
        listOrgs,
        createOrg,
        ensureOrg,
        listMedia,
        createMedia,
        startMediaUpload,
        completeMedia,
        updateMedia,
        deleteMedia,
    };
})(window);
