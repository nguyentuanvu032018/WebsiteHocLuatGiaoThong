import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml } from '../src/utils/html.js';

test('escapes HTML-sensitive characters before rendering interpolated text', () => {
  assert.equal(escapeHtml(`<img src="x" onerror='run()'>&`), '&lt;img src=&quot;x&quot; onerror=&#39;run()&#39;&gt;&amp;');
});

test('converts nullish values to empty text and preserves ordinary text', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml('Nguyễn Văn An'), 'Nguyễn Văn An');
});
