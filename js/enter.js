/* The password page */
(function () {
  'use strict';
  const say = document.querySelector('#say'), word = document.querySelector('#word'), btn = document.querySelector('.btn');
  document.querySelector('#enter').onsubmit = async e => {
    e.preventDefault();
    btn.disabled = true; say.textContent = 'Checking…';
    let ok = false, why = "That's not the password.";
    try { ok = await Lock.open(word.value); } catch (x) { why = 'This browser is blocking storage, so it can\'t remember you. Turn off private mode and try again.'; }
    if (ok) {
      const to = new URLSearchParams(location.search).get('to');
      location.replace((['play.html', 'lineups.html', 'games.html', 'help.html'].includes(to) ? to : './') + location.hash);
    } else { btn.disabled = false; say.textContent = why; word.select(); }
  };
})();
