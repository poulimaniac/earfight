(function () {
  'use strict';
  const { h } = UI;
  const $ = s => document.querySelector(s);
  $('#twist-table').replaceChildren(...Object.values(Game.TWISTS).map(t => h('tr', {}, h('th', { scope: 'row' }, t.name), h('td', {}, t.rule))));
  $('#copy').onclick = async () => {
    const text = $('#chat-text').textContent;
    try { await navigator.clipboard.writeText(text); $('#copied').textContent = 'Copied. Paste it in your chat.'; } catch (e) { prompt('Copy this:', text); }
  };
})();
