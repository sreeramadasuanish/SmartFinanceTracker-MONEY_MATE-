
const API_BASE_URL = "/api";

const state = {
    csrfHeaderName: "",
    csrfToken: "",
    csrfPromise: null,
    isAuthenticated: false
};

export function setRequestAuthenticated(value) {
    state.isAuthenticated = Boolean(value);
}

export async function request(path, options = {}) {
    let response;
    let raw;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    const method = String(options.method || "GET").toUpperCase();

    if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)
        && (!state.csrfHeaderName || !state.csrfToken)) {
        await loadCsrfToken(true);
    }

    const headers = {
        ...(options.body instanceof FormData ? {} : { Accept: "application/json" }),
        ...options.headers
    };

    if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)
        && state.csrfHeaderName && state.csrfToken) {
        headers[state.csrfHeaderName] = state.csrfToken;
    }

    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            credentials: "same-origin",
            signal: options.signal || controller.signal,
            headers
        });

        raw = await response.text();
    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error(
                "The request timed out. Check that SmartFinanceTracker is running, then try again."
            );
        }

        throw new Error(
            "Cannot connect to SmartFinanceTracker. Refresh the page and make sure the app is running."
        );
    } finally {
        window.clearTimeout(timeoutId);
    }

    let body = null;

    if (raw) {
        try {
            body = JSON.parse(raw);
        } catch {
            body = { message: raw };
        }
    }

    if (!response.ok) {
        if (
            response.status === 403 &&
            !options._csrfRetried &&
            /verification failed|csrf|token/i.test(body?.message || "")
        ) {
            state.csrfHeaderName = "";
            state.csrfToken = "";

            await loadCsrfToken(true);

            const retryOptions = { ...options, _csrfRetried: true };
            delete retryOptions.signal;

            return request(path, retryOptions);
        }

        if (response.status === 401 && state.isAuthenticated) {
            window.location.reload();
        }

        throw new Error(
            body?.message ||
            body?.error ||
            `Request failed with HTTP ${response.status}`
        );
    }

    return body;
}

export function loadCsrfToken(refresh = false) {
    if (state.csrfPromise) return state.csrfPromise;

    if (!refresh && state.csrfToken) {
        return Promise.resolve();
    }

    state.csrfPromise = request("/auth/csrf")
        .then(token => {
            state.csrfHeaderName = token.headerName;
            state.csrfToken = token.token;
        })
        .finally(() => {
            state.csrfPromise = null;
        });

    return state.csrfPromise;
}

export function resetCsrfToken() {
    state.csrfHeaderName = "";
    state.csrfToken = "";
}
