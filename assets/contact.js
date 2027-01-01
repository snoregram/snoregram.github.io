/* The support form: sent to a small script that forwards it by email. */
(function () {
  var f = document.getElementById('contact');
  if (!f) return;
  var state = f.querySelector('.state'), btn = f.querySelector('button'), msg = f.querySelector('textarea');
  function set(s, key) { f.dataset.state = s; state.textContent = f.getAttribute('data-' + key) || ''; }
  f.addEventListener('submit', async function (e) {
    e.preventDefault();
    var d = new FormData(f);
    if (d.get('website')) { set('sent', 'sent'); f.reset(); return; }
    var text = String(d.get('message') || '').trim();
    if (!text) { set('failed', 'empty'); msg.focus(); return; }
    var email = String(d.get('email') || '').trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      set('failed', 'bad-email');
      f.querySelector('[name=email]').focus();
      return;
    }
    d.set('message', '[Snoregram]\n' + text);
    d.set('page', location.host + location.pathname);
    btn.disabled = true;
    set('sending', 'sending');
    try {
      await fetch(f.action, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(d).toString() });
      f.reset();
      set('sent', 'sent');
    } catch (err) {
      set('failed', 'failed');
    }
    btn.disabled = false;
  });
})();
