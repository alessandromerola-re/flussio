import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

test('compact navigation covers fractional widths above 767px and mobile takes over at 767px', async t => {
  const css = await readFile(new URL('../src/styles/studio-shell.css', import.meta.url), 'utf8');
  const { window } = new JSDOM(`<style>${css}</style>
    <div class="studio-shell">
      <nav class="studio-nav-bar"><div class="studio-nav-inner">
        <a class="studio-destination" data-section="registry"></a>
        <a class="studio-destination" data-section="recurring"></a>
        <button class="studio-destination studio-more"></button>
      </div></nav>
      <nav class="studio-bottom"></nav>
      <button class="floating-add-button"></button>
    </div>`);
  t.after(() => window.close());
  const { document } = window;
  // jsdom parses media rules but does not apply viewport changes. Check the
  // actual selectors and their conditions in source order, including the FAB.
  const screen = [...document.styleSheets[0].cssRules].filter(rule => rule.media && rule.media.mediaText !== 'print');
  function declarations(selector, property) {
    const element = document.querySelector(selector);
    return screen.flatMap(group => [...group.cssRules]
      .filter(rule => rule.style?.[property] && element.matches(rule.selectorText))
      .map(rule => [group.media.mediaText, rule.style[property]]));
  }

  const compact = '(max-width: 1000px)';
  const mobile = '(max-width: 767px)';
  for (const section of ['registry', 'recurring']) {
    assert.deepEqual(declarations(`[data-section="${section}"]`, 'display'), [[compact, 'none']]);
  }
  assert.deepEqual(declarations('.studio-more', 'display'), []);
  assert.deepEqual(declarations('.studio-nav-bar', 'display'), [[mobile, 'none']]);
  assert.deepEqual(declarations('.studio-bottom', 'display'), [[mobile, 'grid']]);
  assert.deepEqual(declarations('.floating-add-button', 'bottom'), [
    [compact, 'calc(16px + env(safe-area-inset-bottom))'],
    [mobile, 'calc(82px + env(safe-area-inset-bottom))'],
  ]);
});
