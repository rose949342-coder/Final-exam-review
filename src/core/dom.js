/**
 * Lightweight DOM & HTML-template utilities for vanilla JS views.
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/**
 * Escape untrusted strings before interpolating into HTML templates.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * Query a single element inside root.
 * @param {string} selector
 * @param {ParentNode} [root=document]
 * @returns {Element | null}
 */
export function qs(selector, root = document) {
  return root.querySelector(selector);
}

/**
 * Query all matching elements as an Array.
 * @param {string} selector
 * @param {ParentNode} [root=document]
 * @returns {Element[]}
 */
export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

/**
 * Render an HTML string into a container element.
 * @param {Element} container
 * @param {string} html
 */
export function renderHtml(container, html) {
  if (!container) return;
  container.innerHTML = html;
}

/**
 * Attach an event listener using delegation on a root element.
 * Returns an unsubscribe function.
 * @param {Element} root
 * @param {string} eventType
 * @param {string} selector
 * @param {(event: Event, matchedTarget: Element) => void} handler
 * @returns {() => void}
 */
export function delegate(root, eventType, selector, handler) {
  const listener = (event) => {
    const origin = event.target;
    if (!(origin instanceof Element)) return;
    const matched = origin.closest(selector);
    if (matched && root.contains(matched)) {
      handler(event, matched);
    }
  };
  root.addEventListener(eventType, listener);
  return () => root.removeEventListener(eventType, listener);
}
