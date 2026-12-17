/**
 * ACTRA Shared UI Preferences Helper
 * Centralized, safe localStorage persistence for non-sensitive UI view preferences
 * (sort order, chart period/metric, panel layout) with allowlist validation and
 * unified URL > storage > fallback resolution.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.UiPrefs = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const STORAGE_KEY = 'actra_ui_prefs_v1'; // gitleaks:allow

    function getStorage() {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                return window.localStorage;
            }
            if (typeof localStorage !== 'undefined') {
                return localStorage;
            }
        } catch (_) {
            // Private browsing / restricted iframe
        }
        return null;
    }

    function isAllowed(value, allowed) {
        if (value === undefined || value === null || value === '') return false;
        if (!allowed) return true;
        if (allowed instanceof Set) return allowed.has(value);
        if (Array.isArray(allowed)) return allowed.includes(value);
        return true;
    }

    function readStore() {
        const storage = getStorage();
        if (!storage) return {};
        try {
            const raw = storage.getItem(STORAGE_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    function writeStore(store) {
        const storage = getStorage();
        if (!storage) return false;
        try {
            storage.setItem(STORAGE_KEY, JSON.stringify(store || {}));
            return true;
        } catch (_) {
            return false;
        }
    }

    function get(key, fallback = null, allowed = null) {
        if (!key) return fallback;
        const store = readStore();
        if (!Object.prototype.hasOwnProperty.call(store, key)) {
            return fallback;
        }
        const value = store[key];
        return isAllowed(value, allowed) ? value : fallback;
    }

    function set(key, value) {
        if (!key) return false;
        const store = readStore();
        if (value === undefined || value === null) {
            delete store[key];
        } else {
            store[key] = value;
        }
        return writeStore(store);
    }

    function remove(key) {
        if (!key) return false;
        const store = readStore();
        if (!Object.prototype.hasOwnProperty.call(store, key)) return true;
        delete store[key];
        return writeStore(store);
    }

    function clear() {
        const storage = getStorage();
        if (!storage) return false;
        try {
            storage.removeItem(STORAGE_KEY);
            return true;
        } catch (_) {
            return false;
        }
    }

    /**
     * Resolve a choice using strict priority:
     * 1. Explicit URL param (if valid)
     * 2. Saved localStorage preference (if valid)
     * 3. Fallback default
     */
    function resolveChoice({ urlValue = null, key = '', allowed = null, fallback = null } = {}) {
        if (isAllowed(urlValue, allowed)) {
            return urlValue;
        }
        if (key) {
            const saved = get(key, null, allowed);
            if (saved !== null) {
                return saved;
            }
        }
        return fallback;
    }

    return {
        STORAGE_KEY,
        get,
        set,
        remove,
        clear,
        resolveChoice,
    };
}));
