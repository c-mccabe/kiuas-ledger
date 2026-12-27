// Usage counts for the plain text pages; the map and Saunas page do their own.
import { track } from './common.js';

document.addEventListener('click', (e) => {
  const out = e.target.closest('[data-book]');
  if (out) track('book_click', out.dataset.book, out.dataset.kind);
});
track('pageview');
