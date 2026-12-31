// The filter, the same on the Briefing, under Tasks and under Mail: where it comes from, then the bucket
// within email, then how pressing it is. What is chosen on one holds on all three until it is cleared, and
// each time the page opens it starts with everything. The buckets follow what they are now, so a new name,
// a new rule or a message moved by hand shows here at once.
(function () {
  'use strict';
  var B = window.briefing, M = B.mail;
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var chosen = { from: '', bucket: '', level: '' }, before = null, tab = 'open', PLACES = ['briefing', 'tasks', 'mail'], bars = {};
  PLACES.forEach(function (on) {
    var box = document.querySelector('[data-filter="' + on + '"]'), by = {};
    all('[data-by]', box).forEach(function (x) { by[x.getAttribute('data-by')] = x; });
    bars[on] = { box: box, by: by, says: document.querySelector('[data-says="' + on + '"]'), open: document.querySelector('[aria-controls="filter-' + on + '"]') };
  });
  var parts = all('[data-in]').map(function (el) { return { el: el, mail: el.getAttribute('data-in').split(' ').filter(Boolean) }; });
  /** Only email has buckets. "a0" is the first mailbox. */
  var isMail = function (from) { return !from || /^(mail|a\d+)$/.test(from); };
  var has = function (pick, value) { return !!pick && all('option', pick).some(function (o) { return o.value === value; }); };

  /** What holds on one place. What it cannot filter by does not count there: texts under Mail, or how pressing something done was. */
  function of(on) {
    var by = bars[on].by;
    return { from: has(by.from, chosen.from) ? chosen.from : '', bucket: chosen.bucket, level: on === 'tasks' && tab === 'done' ? '' : chosen.level };
  }
  function set(change) {
    Object.keys(change).forEach(function (k) { chosen[k] = change[k]; });
    // The last word counts: a bucket is of email, and a text is in none.
    if (chosen.bucket && !isMail(chosen.from)) { if (change.bucket) chosen.from = ''; else chosen.bucket = ''; }
    draw(true);
  }
  function clear() { before = null; if (chosen.from || chosen.bucket || chosen.level) set({ from: '', bucket: '', level: '' }); }

  /** The buckets by the names they have now, and which of them each part of the page is in. */
  function draw(anew) {
    var list = M.buckets(), places = M.places(), name = {};
    list.forEach(function (b) { name[b.id] = b.name; });
    if (chosen.bucket && !name[chosen.bucket]) chosen.bucket = ''; // it was deleted
    PLACES.forEach(function (on) {
      var pick = bars[on].by.bucket, now = JSON.stringify(list.map(function (b) { return [b.id, b.name]; }));
      if (!pick || pick.drawn === now) return;
      pick.drawn = now; pick.textContent = '';
      [{ id: '', name: 'All buckets' }].concat(list).forEach(function (b) { var o = document.createElement('option'); o.value = b.id; o.name = b.name; o.textContent = b.name; pick.appendChild(o); });
      pick.parentNode.hidden = list.length < 2;
    });
    parts.forEach(function (p) {
      p.el.buckets = p.mail.map(function (k) { return places[k]; }).filter(function (id, i, ids) { return id && ids.indexOf(id) === i; });
      var tag = p.el.querySelector('.in-bucket');
      if (tag) tag.textContent = list.length < 2 ? '' : p.el.buckets.map(function (id) { return name[id]; }).join(', ');
    });
    B.narrow({ briefing: of('briefing'), tasks: of('tasks') });
    M.draw(anew);
    var n = function (count, one, many) { return count ? count + ' ' + (count === 1 ? one : many) : ''; };
    var here = [n(all('.story:not(.off)').length, 'story', 'stories'), n(M.fresh(), 'new message', 'new messages')].filter(Boolean);
    bar('briefing', null, here.length ? 'Showing ' + here.join(' and ') + '.' : 'Nothing in this briefing fits.');
  }

  /**
   * One bar as it is now: what is chosen, how many each choice would show, and in words what is shown.
   * `items` are what the place holds otherwise, each as { via: [], buckets: [], level: '' }.
   */
  function bar(on, items, words, more) {
    var x = bars[on], f = of(on), n = 0, mail = isMail(f.from);
    Object.keys(x.by).forEach(function (k) {
      var pick = x.by[k];
      all('option', pick).forEach(function (o) {
        var name = o.name || (o.name = o.textContent), g = { from: f.from, bucket: f.bucket, level: f.level };
        g[k] = o.value;
        if (k === 'from' && !isMail(o.value)) g.bucket = '';
        if (k === 'bucket' && !o.value) name = mail ? name : 'Only for email';
        o.textContent = items && o.value ? name + ' (' + items.filter(function (i) { return fits(i, g); }).length + ')' : name;
      });
      pick.value = f[k];
      if (f[k]) n++;
      pick.classList.toggle('on', !!f[k]);
    });
    if (x.by.bucket) x.by.bucket.disabled = !mail;
    x.by.level.parentNode.hidden = on === 'tasks' && tab === 'done';
    if (more) n++;
    // On a phone the choices are folded away, so the button says when one is on.
    x.open.textContent = n ? 'Filter, ' + n + ' on' : 'Filter';
    x.open.classList.toggle('on', !!n);
    x.says.hidden = !n;
    x.says.firstElementChild.textContent = n ? words : '';
  }
  function fits(i, f) { return (!f.from || i.via.indexOf(f.from) >= 0) && (!f.bucket || i.buckets.indexOf(f.bucket) >= 0) && (!f.level || i.level === f.level); }

  function counted(n, of, what) { return n ? 'Showing ' + n + ' of ' + of + ' ' + what + (of === 1 ? '.' : 's.') : 'No ' + what + ' fits.'; }

  PLACES.forEach(function (on) {
    var x = bars[on];
    Object.keys(x.by).forEach(function (k) { x.by[k].addEventListener('change', function () { var change = {}; before = null; change[k] = x.by[k].value; set(change); }); });
    x.open.addEventListener('click', function () { x.open.setAttribute('aria-expanded', String(x.box.classList.toggle('all'))); });
    x.says.querySelector('[data-clear]').addEventListener('click', function () {
      var project = document.getElementById('task-project');
      if (on === 'tasks' && project.value) { project.value = ''; project.dispatchEvent(new Event('input')); }
      clear();
      var to = x.box.offsetParent ? x.box.querySelector('select') : x.open;
      if (to) to.focus({ preventScroll: true });
    });
  });

  B.filter = {
    of: of, clear: clear,
    /** A bucket pressed on the Briefing opens its mail. Back there, everything is as it was. */
    visit: function (id) { var was = { from: chosen.from, bucket: chosen.bucket, level: chosen.level }; set({ bucket: id }); before = was; },
    tab: function (is) { tab = is; B.narrow({ briefing: of('briefing'), tasks: of('tasks') }); },
    tasks: function (rows, shown, more) {
      bar('tasks', rows.map(function (r) { return { via: (r.getAttribute('data-via') || '').split(' '), buckets: r.buckets || [], level: r.getAttribute('data-level') }; }), counted(shown, rows.length, 'task'), more);
    },
    mail: function (rows, shown) {
      bar('mail', rows.map(function (r) { return { via: ['mail', r.via], buckets: [r.in], level: r.v }; }), counted(shown, rows.length, 'message'));
    }
  };
  document.getElementById('mail-page').addEventListener('close', function () { if (before) { var was = before; before = null; set(was); } });
  B.choices.watch(function () { draw(false); });
})();
