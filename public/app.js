(function () {
  var initial = window.__INITIAL_STATE__ || {};

  var csrfToken = (initial && initial.csrfToken) || '';
  if (!csrfToken) {
    var meta = document.querySelector('meta[name="csrf-token"]');
    csrfToken = meta ? String(meta.getAttribute('content') || '') : '';
  }

  var state = {
    tasks: Array.isArray(initial.tasks) ? initial.tasks : [],
    filter: 'all',
    query: '',
    sort: 'createdAt'
  };

  var els = {
    list: document.getElementById('taskList'),
    empty: document.getElementById('emptyState'),
    addForm: document.getElementById('addForm'),
    title: document.getElementById('taskTitle'),
    due: document.getElementById('taskDue'),
    prio: document.getElementById('taskPriority'),
    titleError: document.getElementById('taskTitleError'),
    tabs: Array.prototype.slice.call(document.querySelectorAll('[data-filter]')),
    search: document.getElementById('searchInput'),
    sort: document.getElementById('sortSelect'),
    countTotal: document.getElementById('countTotal'),
    countPending: document.getElementById('countPending'),
    countCompleted: document.getElementById('countCompleted'),
    toast: document.querySelector('.toast-region'),
    modal: document.getElementById('confirmModal'),
    themeToggle: document.getElementById('themeToggle'),
    profileBtn: document.getElementById('profileBtn'),
    profileMenu: document.getElementById('profileMenu')
  };

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('theme', theme);
    } catch (e) {}
  }

  function toggleTheme() {
    var current = document.documentElement.getAttribute('data-theme') || 'light';
    setTheme(current === 'dark' ? 'light' : 'dark');
  }

  if (els.themeToggle) els.themeToggle.addEventListener('click', toggleTheme);

  function toast(kind, title, desc) {
    if (!els.toast) return;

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

    els.toast.appendChild(node);

    window.setTimeout(function () {
      node.style.opacity = '0';
      node.style.transform = 'translateY(6px)';
      node.style.transition = 'opacity 200ms, transform 200ms';
      window.setTimeout(function () {
        node.remove();
      }, 220);
    }, 2200);
  }

  function safeText(s) {
    return String(s || '').replace(/[\u0000-\u001f\u007f]/g, '');
  }

  function priorityLabel(priority) {
    if (priority === 'high') return 'High';
    if (priority === 'low') return 'Low';
    return 'Medium';
  }

  function dueLabel(dueDate) {
    if (!dueDate) return null;
    try {
      var parts = String(dueDate).split('-');
      if (parts.length !== 3) return null;
      var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch (e) {
      return null;
    }
  }

  function dueStatus(dueDate) {
    if (!dueDate) return 'none';
    try {
      var parts = String(dueDate).split('-');
      if (parts.length !== 3) return 'none';
      var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      dt.setHours(0, 0, 0, 0);

      var now = new Date();
      now.setHours(0, 0, 0, 0);

      var diffDays = Math.round((dt.getTime() - now.getTime()) / 86400000);
      if (diffDays < 0) return 'overdue';
      if (diffDays <= 2) return 'soon';
      return 'ok';
    } catch (e) {
      return 'none';
    }
  }

  function sortTasks(tasks) {
    var arr = tasks.slice();

    if (state.sort === 'dueDate') {
      arr.sort(function (a, b) {
        var ad = a.dueDate ? String(a.dueDate) : '9999-99-99';
        var bd = b.dueDate ? String(b.dueDate) : '9999-99-99';
        var c = ad.localeCompare(bd);
        if (c !== 0) return c;

        var rank = { high: 0, medium: 1, low: 2 };
        var pr = (rank[a.priority] || 1) - (rank[b.priority] || 1);
        if (pr !== 0) return pr;

        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      return arr;
    }

    if (state.sort === 'priority') {
      var rank = { high: 0, medium: 1, low: 2 };
      arr.sort(function (a, b) {
        var pr = (rank[a.priority] || 1) - (rank[b.priority] || 1);
        if (pr !== 0) return pr;

        var ad = a.dueDate ? String(a.dueDate) : '9999-99-99';
        var bd = b.dueDate ? String(b.dueDate) : '9999-99-99';
        var c = ad.localeCompare(bd);
        if (c !== 0) return c;

        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      return arr;
    }

    arr.sort(function (a, b) {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    return arr;
  }

  function filteredTasks() {
    var q = state.query.trim().toLowerCase();
    var tasks = state.tasks;

    if (state.filter === 'active') tasks = tasks.filter(function (t) { return !t.completed; });
    if (state.filter === 'completed') tasks = tasks.filter(function (t) { return !!t.completed; });

    if (q) {
      tasks = tasks.filter(function (t) {
        return String(t.title || '').toLowerCase().indexOf(q) >= 0;
      });
    }

    return sortTasks(tasks);
  }

  function updateCounters() {
    var total = state.tasks.length;
    var completed = state.tasks.filter(function (t) { return !!t.completed; }).length;
    var pending = total - completed;

    if (els.countTotal) els.countTotal.textContent = total + ' total';
    if (els.countPending) els.countPending.textContent = pending + ' pending';
    if (els.countCompleted) els.countCompleted.textContent = completed + ' done';
  }

  function setEmptyVisible(isEmpty) {
    if (!els.empty) return;
    els.empty.hidden = !isEmpty;
  }

  function icon(name) {
    if (name === 'trash') {
      return '<svg viewBox="0 0 24 24" fill="none" width="18" height="18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 6l1 16h10l1-16"/></svg>';
    }
    if (name === 'edit') {
      return '<svg viewBox="0 0 24 24" fill="none" width="18" height="18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z"/></svg>';
    }
    return '';
  }

  function render() {
    if (!els.list) return;

    els.list.innerHTML = '';
    var tasks = filteredTasks();

    updateCounters();
    setEmptyVisible(tasks.length === 0);

    tasks.forEach(function (t) {
      els.list.appendChild(renderTask(t));
    });
  }

  function renderTask(task) {
    var row = document.createElement('div');
    row.className = 'task';
    row.setAttribute('role', 'listitem');
    row.dataset.id = String(task.id);

    var checkWrap = document.createElement('div');
    checkWrap.className = 'check';

    var check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = !!task.completed;
    check.setAttribute('aria-label', 'Mark task complete');

    check.addEventListener('change', function () {
      patchTask(task.id, { completed: check.checked }).catch(function () {
        check.checked = !check.checked;
      });
    });

    checkWrap.appendChild(check);

    var main = document.createElement('div');
    main.className = 'task-main';

    var top = document.createElement('div');
    top.className = 'task-top';

    var title = document.createElement('p');
    title.className = 'task-title' + (task.completed ? ' is-completed' : '');
    title.textContent = safeText(task.title);

    var actions = document.createElement('div');
    actions.className = 'actions';

    var editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'action-btn';
    editBtn.setAttribute('aria-label', 'Edit task');
    editBtn.innerHTML = icon('edit');

    var delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'action-btn danger';
    delBtn.setAttribute('aria-label', 'Delete task');
    delBtn.innerHTML = icon('trash');

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    top.appendChild(title);
    top.appendChild(actions);

    var meta = document.createElement('div');
    meta.className = 'meta';

    var prioDot = document.createElement('span');
    prioDot.className = 'prio ' + (task.priority || 'medium');
    prioDot.setAttribute('role', 'img');
    prioDot.setAttribute('aria-label', 'Priority: ' + priorityLabel(task.priority));

    var prioBadge = document.createElement('span');
    prioBadge.className = 'badge';
    prioBadge.textContent = 'Priority: ' + priorityLabel(task.priority);

    meta.appendChild(prioDot);
    meta.appendChild(prioBadge);

    var dueText = dueLabel(task.dueDate);
    if (dueText) {
      var due = document.createElement('span');
      var st = dueStatus(task.dueDate);
      due.className = 'badge due' + (st === 'overdue' ? ' overdue' : st === 'soon' ? ' soon' : '');
      due.textContent = (st === 'overdue' ? 'Overdue ' : 'Due ') + dueText;
      meta.appendChild(due);
    }

    main.appendChild(top);
    main.appendChild(meta);

    delBtn.addEventListener('click', function () {
      confirmDelete(task.id, row);
    });

    editBtn.addEventListener('click', function () {
      startEdit(task, row, title);
    });

    row.appendChild(checkWrap);
    row.appendChild(main);

    requestAnimationFrame(function () {
      row.classList.add('is-entering');
      requestAnimationFrame(function () {
        row.classList.remove('is-entering');
      });
    });

    return row;
  }

  var modalState = { resolve: null, trigger: null, onKey: null };

  function openModal(trigger) {
    if (!els.modal) return;

    modalState.trigger = trigger || null;
    els.modal.hidden = false;
    document.body.style.overflow = 'hidden';

    var confirmBtn = els.modal.querySelector('[data-confirm]');
    if (confirmBtn) confirmBtn.focus();

    modalState.onKey = function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(false);
        return;
      }

      if (e.key !== 'Tab') return;

      var focusables = els.modal.querySelectorAll(
        'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])'
      );
      focusables = Array.prototype.slice.call(focusables);
      if (!focusables.length) return;

      var first = focusables[0];
      var last = focusables[focusables.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', modalState.onKey);
  }

  function closeModal(result) {
    if (!els.modal) return;

    els.modal.hidden = true;
    document.body.style.overflow = '';

    if (modalState.onKey) document.removeEventListener('keydown', modalState.onKey);
    modalState.onKey = null;

    var trigger = modalState.trigger;
    modalState.trigger = null;

    if (trigger && trigger.focus) trigger.focus();

    if (modalState.resolve) {
      var r = modalState.resolve;
      modalState.resolve = null;
      r(result);
    }
  }

  function confirmDialog(trigger) {
    return new Promise(function (resolve) {
      modalState.resolve = resolve;
      openModal(trigger);
    });
  }

  function confirmDelete(taskId, row) {
    if (!els.modal) {
      deleteTask(taskId, row);
      return;
    }

    var confirmBtn = els.modal.querySelector('[data-confirm]');
    var cancelBtn = els.modal.querySelector('[data-cancel]');
    var backdrop = els.modal.querySelector('[data-close]');

    function cleanup() {
      if (confirmBtn) confirmBtn.onclick = null;
      if (cancelBtn) cancelBtn.onclick = null;
      if (backdrop) backdrop.onclick = null;
    }

    confirmDialog(document.activeElement).then(function (ok) {
      cleanup();
      if (ok) deleteTask(taskId, row);
    });

    if (confirmBtn) confirmBtn.onclick = function () { closeModal(true); };
    if (cancelBtn) cancelBtn.onclick = function () { closeModal(false); };
    if (backdrop) backdrop.onclick = function () { closeModal(false); };
  }

  function startEdit(task, row, titleEl) {
    if (!row) return;
    if (row.dataset.editing === '1') return;

    row.dataset.editing = '1';

    var input = document.createElement('input');
    input.className = 'input';
    input.type = 'text';
    input.value = task.title;
    input.setAttribute('aria-label', 'Edit task title');

    var dueInput = document.createElement('input');
    dueInput.className = 'input';
    dueInput.type = 'date';
    dueInput.value = task.dueDate ? String(task.dueDate) : '';
    dueInput.setAttribute('aria-label', 'Edit due date');

    var prioSelect = document.createElement('select');
    prioSelect.className = 'select';
    prioSelect.setAttribute('aria-label', 'Edit priority');
    prioSelect.innerHTML =
      '<option value="low">Low</option>' +
      '<option value="medium">Medium</option>' +
      '<option value="high">High</option>';
    prioSelect.value = task.priority || 'medium';

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = 'Save';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn';
    cancelBtn.textContent = 'Cancel';

    var bar = document.createElement('div');
    bar.className = 'edit-row';

    var fields = document.createElement('div');
    fields.className = 'edit-fields';
    fields.appendChild(dueInput);
    fields.appendChild(prioSelect);

    var actions = document.createElement('div');
    actions.className = 'edit-actions';
    actions.appendChild(cancelBtn);
    actions.appendChild(saveBtn);

    bar.appendChild(fields);
    bar.appendChild(actions);

    titleEl.replaceWith(input);

    var meta = row.querySelector('.meta');
    if (meta) meta.appendChild(bar);

    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);

    function cleanup() {
      row.dataset.editing = '0';
      bar.remove();
      input.replaceWith(titleEl);
      titleEl.textContent = task.title;
      titleEl.className = 'task-title' + (task.completed ? ' is-completed' : '');
    }

    function save() {
      var next = input.value.trim();
      if (!next) {
        toast('danger', 'Title required', 'Please enter a task title.');
        input.focus();
        return;
      }

      patchTask(task.id, {
        title: next,
        dueDate: dueInput.value ? dueInput.value : null,
        priority: prioSelect.value
      })
        .then(function (updated) {
          task.title = updated.title;
          task.dueDate = updated.dueDate;
          task.priority = updated.priority;
          toast('success', 'Task updated', 'Saved your changes.');
          cleanup();
        })
        .catch(function (err) {
          toast('danger', 'Couldn\'t update', err.message || 'Try again.');
        });
    }

    saveBtn.addEventListener('click', save);
    cancelBtn.addEventListener('click', function () { cleanup(); });

    function onKey(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        save();
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        cleanup();
      }
    }

    input.addEventListener('keydown', onKey);
    dueInput.addEventListener('keydown', onKey);
    prioSelect.addEventListener('keydown', onKey);
  }

  function setLoading(btn, loading) {
    if (!btn) return;
    if (loading) {
      btn.classList.add('is-loading');
      btn.setAttribute('disabled', 'disabled');
    } else {
      btn.classList.remove('is-loading');
      btn.removeAttribute('disabled');
    }
  }

  function showTitleError(msg) {
    if (!els.titleError) return;
    if (!msg) {
      els.titleError.hidden = true;
      els.titleError.textContent = '';
      return;
    }
    els.titleError.hidden = false;
    els.titleError.textContent = msg;
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = opts.headers || {};
    if (csrfToken) headers['x-csrf-token'] = csrfToken;
    opts.headers = headers;

    return fetch(path, opts).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          var err = new Error(data.error || 'Request failed');
          err.status = r.status;
          throw err;
        });
      }
      return r.json();
    });
  }

  function createTask(payload) {
    return api('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (d) {
      return d.task;
    });
  }

  function patchTask(id, payload) {
    return api('/api/tasks/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (d) {
      var idx = state.tasks.findIndex(function (t) { return t.id === id; });
      if (idx >= 0) state.tasks[idx] = d.task;
      render();
      return d.task;
    });
  }

  function deleteTask(id, row) {
    if (row) row.classList.add('is-leaving');

    return api('/api/tasks/' + id, { method: 'DELETE', headers: { Accept: 'application/json' } })
      .then(function () {
        state.tasks = state.tasks.filter(function (t) { return t.id !== id; });
        render();
        toast('success', 'Task deleted', 'Removed from your list.');
      })
      .catch(function (err) {
        if (row) row.classList.remove('is-leaving');
        toast('danger', 'Couldn\'t delete', err.message || 'Try again.');
      });
  }

  if (els.addForm) {
    els.addForm.addEventListener('submit', function (e) {
      e.preventDefault();
      showTitleError(null);

      var title = els.title ? els.title.value.trim() : '';
      var dueDate = els.due && els.due.value ? els.due.value : null;
      var priority = els.prio ? els.prio.value : 'medium';

      if (!title) {
        showTitleError('Please enter a task title.');
        if (els.title) els.title.focus();
        return;
      }

      var submitBtn = els.addForm.querySelector('[data-loading]');
      setLoading(submitBtn, true);

      createTask({ title: title, dueDate: dueDate, priority: priority })
        .then(function (task) {
          state.tasks.unshift(task);
          if (els.title) els.title.value = '';
          if (els.due) els.due.value = '';
          if (els.prio) els.prio.value = 'medium';
          render();
          toast('success', 'Task added', 'Added to your list.');
          if (els.title) els.title.focus();
        })
        .catch(function (err) {
          showTitleError(err.message || 'Could not add task.');
          toast('danger', 'Couldn\'t add', err.message || 'Try again.');
        })
        .finally(function () {
          setLoading(submitBtn, false);
        });
    });
  }

  if (els.title) {
    els.title.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        els.title.value = '';
        showTitleError(null);
      }
    });
  }

  function applyTabState() {
    els.tabs.forEach(function (b) {
      var active = b.dataset.filter === state.filter;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  els.tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.filter = btn.dataset.filter;
      applyTabState();
      render();
    });
  });

  if (els.search) {
    els.search.addEventListener('input', function () {
      state.query = els.search.value || '';
      render();
    });
  }

  if (els.sort) {
    els.sort.addEventListener('change', function () {
      state.sort = els.sort.value;
      render();
    });
  }

  function closeProfile() {
    if (!els.profileMenu || !els.profileBtn) return;
    els.profileMenu.classList.remove('is-open');
    els.profileBtn.setAttribute('aria-expanded', 'false');
  }

  function openProfile() {
    if (!els.profileMenu || !els.profileBtn) return;
    els.profileMenu.classList.add('is-open');
    els.profileBtn.setAttribute('aria-expanded', 'true');

    var item = els.profileMenu.querySelector('button');
    if (item) item.focus();
  }

  function toggleProfile() {
    if (!els.profileMenu || !els.profileBtn) return;
    var isOpen = els.profileMenu.classList.contains('is-open');
    if (isOpen) closeProfile();
    else openProfile();
  }

  if (els.profileBtn) {
    els.profileBtn.addEventListener('click', function (e) {
      e.preventDefault();
      toggleProfile();
    });
  }

  var logoutForm = els.profileMenu ? els.profileMenu.querySelector('form[action="/auth/logout"]') : null;
  if (logoutForm) {
    logoutForm.addEventListener('submit', function (e) {
      e.preventDefault();
      closeProfile();

      api('/auth/logout', { method: 'POST', headers: { Accept: 'application/json' } })
        .then(function () {
          try {
            sessionStorage.setItem('toast_logged_out', '1');
          } catch (err) {}
          window.location.assign('/auth?mode=login&logged_out=1');
        })
        .catch(function () {
          window.location.assign('/auth?mode=login&logged_out=1');
        });
    });
  }

  document.addEventListener('click', function (e) {
    if (!els.profileMenu || !els.profileBtn) return;

    var t = e.target;
    var inside = (t && t.closest && (t.closest('#profileMenu') || t.closest('#profileBtn')));
    if (!inside) closeProfile();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closeProfile();
    }
  });

  applyTabState();
  render();
})();
