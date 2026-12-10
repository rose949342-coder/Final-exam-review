/**
 * Lightweight Hash Router for pure-static SPA navigation.
 * Supports static paths, :param segments, and ?query=string parameters.
 */

/**
 * Parse a location hash (e.g. "#/practice/topic-1?mode=wrong") into path + query.
 * @param {string} hash
 * @returns {{ path: string, query: Record<string, string> }}
 */
export function parseHash(hash) {
  const raw = (hash || '').replace(/^#/, '');
  if (!raw) {
    return { path: '/', query: {} };
  }
  const separator = raw.indexOf('?');
  const rawPath = separator < 0 ? raw : raw.slice(0, separator);
  const rawQuery = separator < 0 ? '' : raw.slice(separator + 1);
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const path = normalizedPath.length > 1 ? normalizedPath.replace(/\/+$/, '') : normalizedPath;

  const query = Object.fromEntries(new URLSearchParams(rawQuery));
  return { path, query };
}

/**
 * Match a normalized path against registered route definitions.
 * @param {string} path
 * @param {Array<{ path: string, name?: string, title?: string, render: Function }>} routes
 * @returns {{ route: object | null, params: Record<string, string> }}
 */
export function matchRoute(path, routes) {
  const targetSegments = path === '/' ? [] : path.slice(1).split('/');

  for (const route of routes) {
    if (route.path === '*') continue;
    const patternSegments = route.path === '/' ? [] : route.path.slice(1).split('/');
    if (patternSegments.length !== targetSegments.length) continue;

    const params = {};
    let matched = true;
    for (let i = 0; i < patternSegments.length; i += 1) {
      const patternSeg = patternSegments[i];
      const targetSeg = targetSegments[i];
      if (patternSeg.startsWith(':')) {
        try {
          params[patternSeg.slice(1)] = decodeURIComponent(targetSeg);
        } catch {
          matched = false;
          break;
        }
      } else if (patternSeg !== targetSeg) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return { route, params };
    }
  }

  const fallback = routes.find((r) => r.path === '*') || null;
  return { route: fallback, params: {} };
}

/**
 * Build a hash URL string from path and optional query params.
 * @param {string} path
 * @param {Record<string, string | number | boolean | undefined | null>} [query]
 * @returns {string}
 */
export function buildHash(path, query = {}) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const entries = Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (entries.length === 0) {
    return `#${normalized}`;
  }
  const search = new URLSearchParams();
  for (const [k, v] of entries) {
    search.set(k, String(v));
  }
  return `#${normalized}?${search.toString()}`;
}

/**
 * Create a browser hash router instance.
 * @param {Array<{ path: string, name?: string, title?: string, render: Function }>} routes
 * @param {{ onChange?: (match: { route: object | null, path: string, params: Record<string, string>, query: Record<string, string> }) => void }} [options]
 */
export function createRouter(routes, options = {}) {
  const listeners = new Set();
  if (typeof options.onChange === 'function') {
    listeners.add(options.onChange);
  }

  let currentMatch = null;
  let started = false;

  const resolveCurrent = () => {
    const hash = typeof window !== 'undefined' ? window.location.hash : '#/';
    const { path, query } = parseHash(hash);
    const { route, params } = matchRoute(path, routes);
    currentMatch = { route, path, params, query };

    if (typeof document !== 'undefined' && route?.title) {
      document.title = `${route.title} · 学科复习助手`;
    }
    for (const listener of listeners) {
      listener(currentMatch);
    }
    return currentMatch;
  };

  const handleHashChange = () => {
    resolveCurrent();
  };

  return {
    start() {
      if (started) return currentMatch;
      started = true;
      if (typeof window !== 'undefined') {
        window.addEventListener('hashchange', handleHashChange);
      }
      return resolveCurrent();
    },

    stop() {
      if (!started) return;
      started = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('hashchange', handleHashChange);
      }
    },

    navigate(path, query = {}) {
      const targetHash = buildHash(path, query);
      if (typeof window !== 'undefined') {
        if (window.location.hash === targetHash) {
          resolveCurrent();
        } else {
          window.location.hash = targetHash;
        }
      }
    },

    getCurrent() {
      return currentMatch;
    },

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
