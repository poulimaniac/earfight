/* Keeps casual visitors out: without the password every page sends you to enter.html.
   The site is static and its code is public, so this is a curtain, not a safe.
   CHECK is a fingerprint of the password; README.md says how to change it. */
(function (root) {
  'use strict';
  const CHECK = 'd81d288d9ffe2acf26eff0b79184b49fc0fd6068b42c5f5ca761737e7dc6c6df', KEY = 'earfight.pass';
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const bytes = s => new TextEncoder().encode(s);
  const Lock = root.Lock = {
    // slow on purpose, so guessing takes long
    async key(word) {
      const k = await crypto.subtle.importKey('raw', bytes(word), 'PBKDF2', false, ['deriveBits']);
      return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('earfight'), iterations: 600000 }, k, 256));
    },
    async print(key) { return hex(await crypto.subtle.digest('SHA-256', bytes(key))); },
    async open(word) {
      const key = await Lock.key(word.trim().toLowerCase());
      if (await Lock.print(key) !== CHECK) return false;
      localStorage.setItem(KEY, key);
      return true;
    },
  };
  const page = location.pathname.split('/').pop() || 'index.html';
  if (page === 'enter.html' || location.hostname === 'localhost') return; // localhost: working on the site
  const leave = () => location.replace('enter.html?to=' + encodeURIComponent(page) + location.hash);
  let key = null;
  try { key = localStorage.getItem(KEY); } catch (e) { /* storage is off */ }
  if (!key) { document.documentElement.style.display = 'none'; leave(); }
  else Lock.print(key).then(p => { if (p !== CHECK) leave(); });
})(window);
