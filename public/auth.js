(function () {
  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('theme', theme);
    } catch (e) {}
  }

  function toast(kind, title, desc) {
    var region = document.querySelector('.toast-region');
    if (!region) return;

    var node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');

    var dot = document.createElement('div');
    dot.className = 'toast-dot ' + (kind || '');

    var text = document.createElement('div');

    var h = document.createElement('p');
    h.className = 'toast-title';
    h.textContent = title || '';

    var p = document.createElement('p');
    p.className = 'toast-desc';
    p.textContent = desc || '';

    text.appendChild(h);
    text.appendChild(p);

    node.appendChild(dot);
    node.appendChild(text);

    region.appendChild(node);

    window.setTimeout(function () {
      node.style.opacity = '0';
      node.style.transform = 'translateY(6px)';
      node.style.transition = 'opacity 200ms, transform 200ms';
      window.setTimeout(function () {
        node.remove();
      }, 220);
    }, 2200);
  }

  function toggleTheme() {
    var current = document.documentElement.getAttribute('data-theme') || 'light';
    setTheme(current === 'dark' ? 'light' : 'dark');
  }

  var themeToggle = document.getElementById('themeToggle');
  if (themeToggle) themeToggle.addEventListener('click', toggleTheme);

  document.addEventListener('click', function (e) {
    var t = e.target;
    var btn = t && t.closest ? t.closest('[data-toggle-password]') : null;
    if (!btn) return;

    var field = btn.parentElement && btn.parentElement.querySelector('input');
    if (!field) return;

    var isPassword = field.type === 'password';
    field.type = isPassword ? 'text' : 'password';
    btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
  });

  var card = document.querySelector('.auth-card');
  function switchMode(mode) {
    if (!card) return;
    card.setAttribute('data-mode', mode);
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('mode', mode);
      window.history.replaceState({}, '', url.toString());
    } catch (e) {}

    var panel = document.getElementById(mode === 'signup' ? 'signupPanel' : 'loginPanel');
    var firstInput = panel ? panel.querySelector('input') : null;
    if (firstInput) firstInput.focus();
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var sw = t && t.closest ? t.closest('[data-switch]') : null;
    if (!sw) return;
    switchMode(sw.getAttribute('data-switch'));
  });

  function setLoading(form, loading) {
    var btn = form.querySelector('[data-loading]');
    if (!btn) return;
    if (loading) {
      btn.classList.add('is-loading');
      btn.setAttribute('disabled', 'disabled');
    } else {
      btn.classList.remove('is-loading');
      btn.removeAttribute('disabled');
    }
  }

  document.querySelectorAll('form[data-loading], form .btn[data-loading]').forEach(function () {});

  document.querySelectorAll('form').forEach(function (form) {
    if (!form.querySelector('[data-loading]')) return;

    form.addEventListener('submit', function () {
      setLoading(form, true);
    });
  });

  try {
    var flagged = sessionStorage.getItem('toast_logged_out');
    if (flagged === '1') {
      sessionStorage.removeItem('toast_logged_out');
      toast('success', 'Logged out', 'See you next time.');
    }
  } catch (e) {}
})();
