/**
 * Vishva ERP — Website CMS content hydrator.
 * Fetches /api/public/website and applies Super Admin saved content over the
 * static markup. If the API is unreachable the static markup stays untouched
 * (it is the fallback), so the page always renders something sensible.
 *
 * Attributes consumed:
 *   data-cms="path"          -> textContent = config value (strings only)
 *   data-cms-accent="path"   -> hero title: wraps accent in .lp-gradient-text
 *   data-cms-href="path"     -> href = config value (skipped when empty)
 *   data-cms-meta="path"     -> <title> text / <meta> content
 *   data-cms-brand="path"    -> brand wordmark (keeps inner <strong>/<span>)
 *   data-cms-list="path"     -> array rendered into this container
 *   data-cms-render="name"   -> renderer used for the list above
 */
(function () {
  'use strict';

  var API = '/api/public/website';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getPath(obj, path) {
    if (!obj || !path) return undefined;
    var parts = String(path).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // Tailwind palette names used by the modern landing cards. A renderer picks
  // the colour already present on the original element (so an in-place CMS
  // edit keeps each card's tint) and falls back to this cycle when rebuilding.
  var TINTS = ['indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald', 'amber', 'orange', 'rose', 'purple', 'violet', 'fuchsia'];

  function tint(el, fallback) {
    var cls = el && typeof el.className === 'string' ? el.className : '';
    var m = cls.match(/\b(?:text|bg)-(indigo|blue|sky|cyan|teal|emerald|amber|orange|rose|purple|violet|fuchsia)-\d/);
    return m ? m[1] : fallback;
  }

  function tintIn(orig, sel, idx, fallback) {
    var el = orig && sel ? orig.querySelector(sel) : orig;
    return tint(el, fallback || TINTS[idx % TINTS.length]);
  }

  // Pricing cards: modern enterprise Tailwind shells.
  var PLAN_DEFAULT_CLASS = 'vp-card group relative p-8 rounded-2xl flex flex-col';
  var PLAN_FEATURED_CLASS = 'group relative p-8 rounded-2xl flex flex-col bg-indigo-50/60 dark:bg-indigo-950/35 border-2 border-indigo-600 dark:border-indigo-500 shadow-xl shadow-indigo-500/10';

  // ── Item renderers (innerHTML for ONE child of the container) ──────────
  var RENDERERS = {
    heroTags: function (item) {
      return '<i class="' + esc(item.icon) + ' text-indigo-600 dark:text-indigo-400"></i> ' + esc(item.label);
    },
    proof: function (item) {
      return '<i class="fas fa-check text-emerald-600 dark:text-emerald-400"></i> ' + esc(item);
    },
    featureCard: function (item, i, orig) {
      if (i === 0) {
        return '<div class="lg:col-span-12"><div class="flex items-center gap-3 mb-4"><span class="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-indigo-600 text-white text-xs font-extrabold">' +
          pad2(i + 1) + '</span><span class="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Academic Core</span></div>' +
          '<h3 class="font-display text-2xl font-extrabold text-slate-900 dark:text-white mb-2.5" data-cms-feature="title">' +
          esc(item.title) + '</h3><p class="text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-400 max-w-3xl mb-0" data-cms-feature="desc">' +
          esc(item.description) + '</p></div>';
      }
      var c = tintIn(orig, '.w-11, .w-12', i);
      return '<div class="w-11 h-11 rounded-xl bg-' + c + '-50 dark:bg-' + c + '-500/15 border border-' + c + '-100 dark:border-' + c + '-500/25 flex items-center justify-center text-' + c +
        '-600 dark:text-' + c + '-400 text-lg mb-5 shrink-0"><i class="' + esc(item.icon || 'fas fa-star') + '"></i></div>' +
        '<h3 class="font-display text-lg font-extrabold text-slate-900 dark:text-white mb-2" data-cms-feature="title">' + esc(item.title) +
        '</h3><p class="text-sm leading-relaxed text-slate-600 dark:text-slate-400 mb-0" data-cms-feature="desc">' +
        esc(item.description) + '</p>';
    },
    opsRow: function (item, i, orig) {
      var c = tintIn(orig, 'i', i, ['indigo', 'emerald', 'sky'][i % 3]);
      return '<div class="w-10 h-10 rounded-xl bg-' + c + '-50 dark:bg-' + c + '-500/15 text-' + c + '-600 dark:text-' + c + '-400 flex items-center justify-center shrink-0 border border-' + c + '-100 dark:border-' + c + '-500/25"><i class="' +
        esc(item.icon) + ' text-sm"></i></div><div class="min-w-0"><strong class="block font-display text-[15px] font-bold text-slate-900 dark:text-white mb-1">' +
        esc(item.title) + '</strong><span class="text-sm leading-relaxed text-slate-600 dark:text-slate-400 block">' +
        esc(item.description) + '</span></div>';
    },
    engineCard: function (item, i, orig) {
      var c = tintIn(orig, '.w-12, .w-14', i, ['indigo', 'cyan', 'violet'][i % 3]);
      return '<div class="w-12 h-12 rounded-2xl bg-' + c + '-500/15 border border-' + c + '-400/25 flex items-center justify-center text-' + c +
        '-400 text-xl mb-6 shrink-0"><i class="' +
        esc(item.icon) + '"></i></div><strong class="block font-display text-lg font-bold text-white mb-2.5">' + esc(item.title) +
        '</strong><p class="text-sm leading-relaxed text-slate-400 mb-0">' + esc(item.description) + '</p>';
    },
    moduleCard: function (item, i, orig) {
      var c = tintIn(orig, '.w-10, .w-12', i);
      var catEl = orig ? orig.querySelector('[data-module-cat]') : null;
      var catLabel = catEl ? catEl.textContent : 'Module';
      return '<div class="flex items-start justify-between gap-2 mb-4"><div class="w-10 h-10 rounded-xl bg-' + c + '-50 dark:bg-' + c + '-500/15 border border-' + c + '-100 dark:border-' + c + '-500/25 flex items-center justify-center text-' + c +
        '-600 dark:text-' + c + '-400 text-base shrink-0 group-hover:scale-105 transition-transform"><i class="' + esc(item.icon) +
        '"></i></div><span data-module-cat class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">' + esc(catLabel) + '</span></div>' +
        '<h3 class="font-display text-[15px] font-bold text-slate-900 dark:text-white mb-1.5">' + esc(item.title) +
        '</h3><p class="text-[13px] leading-relaxed text-slate-600 dark:text-slate-400 mb-0">' + esc(item.description) + '</p>';
    },
    flowNodes: function (item, i, orig) {
      var c = tintIn(orig, 'i', i);
      return '<span class="w-11 h-11 rounded-xl bg-' + c + '-50 dark:bg-' + c + '-500/15 text-' + c + '-600 dark:text-' + c + '-400 flex items-center justify-center text-lg border border-' + c + '-100 dark:border-' + c + '-500/25"><i class="' + esc(item.icon) + '"></i></span>' +
        '<strong class="font-display text-sm font-bold text-slate-900 dark:text-white">' + esc(item.title) +
        '</strong><span class="text-xs text-slate-500 dark:text-slate-400 leading-snug">' + esc(item.description) + '</span>';
    },
    roleCard: function (item, i, orig) {
      var c = tintIn(orig, 'span', i);
      return '<div class="flex items-start justify-between w-full mb-4"><span class="w-11 h-11 rounded-xl bg-' + c + '-50 dark:bg-' + c + '-500/15 border border-' + c + '-100 dark:border-' + c + '-500/25 flex items-center justify-center text-' + c +
        '-600 dark:text-' + c + '-400 text-lg shrink-0 group-hover:scale-105 transition-transform"><i class="' + esc(item.icon) +
        '"></i></span><span class="text-xs font-semibold text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors flex items-center gap-1">Open <i class="fas fa-arrow-up-right-from-square text-[10px]"></i></span></div>' +
        '<h3 class="font-display text-base font-bold text-slate-900 dark:text-white mb-1.5 w-full">' + esc(item.title) +
        '</h3><p class="text-[13px] leading-relaxed text-slate-600 dark:text-slate-400 mb-0 w-full">' +
        esc(item.description) + '</p>';
    },
    insightRow: function (item, i, orig) {
      var c = tintIn(orig, 'i', i, 'indigo');
      return '<div class="w-8 h-8 rounded-lg bg-' + c + '-50 dark:bg-' + c + '-500/15 text-' + c + '-600 dark:text-' + c + '-400 flex items-center justify-center shrink-0"><i class="' + esc(item.icon) + ' text-xs"></i></div>' +
        '<span class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">' + esc(item.text) + '</span>';
    },
    installFeature: function (item, i, orig) {
      var c = tintIn(orig, '.w-10', i);
      return '<div class="w-10 h-10 rounded-xl bg-' + c + '-50 dark:bg-' + c + '-500/15 border border-' + c + '-100 dark:border-' + c + '-500/25 flex items-center justify-center text-' + c +
        '-600 dark:text-' + c + '-400 shrink-0"><i class="' + esc(item.icon) + ' text-sm"></i></div><div><strong class="block font-display text-sm font-bold text-slate-900 dark:text-white mb-0.5">' +
        esc(item.title) + '</strong><span class="text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">' +
        esc(item.description) + '</span></div>';
    },
    stepCard: function (item) {
      return '<div class="w-10 h-10 rounded-full bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center mb-4 shrink-0 shadow-md shadow-indigo-500/25 relative z-10">' +
        esc(item.num) + '</div><strong class="block font-display text-sm font-bold text-slate-900 mb-1.5 dark:text-white">' +
        esc(item.title) + '</strong><em class="not-italic text-xs leading-relaxed text-slate-600 dark:text-slate-400">' +
        esc(item.description) + '</em>';
    },
    securityPoint: function (item, i, orig) {
      var c = tintIn(orig, 'i', i, 'indigo');
      return '<div class="w-9 h-9 rounded-lg bg-' + c + '-50 dark:bg-' + c + '-500/15 text-' + c + '-600 dark:text-' + c + '-400 flex items-center justify-center shrink-0"><i class="' + esc(item.icon) + ' text-sm"></i></div>' +
        '<span class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">' + esc(item.text) + '</span>';
    },
    planCard: function (item) {
      var featured = !!item.featured;
      var badge = featured && item.badge
        ? '<div class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold tracking-wider uppercase lp-badge-shine">' + esc(item.badge) + '</div>'
        : '';
      var btn = featured
        ? '<a href="' + esc(item.ctaHref || '#') + '" class="mt-auto w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg shadow-indigo-500/25 transition-all">' + esc(item.ctaLabel) + ' <i class="fas fa-arrow-right text-xs"></i></a>'
        : '<a href="' + esc(item.ctaHref || '#') + '" class="mt-auto w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-sm hover:border-indigo-300 hover:bg-indigo-50/50 dark:hover:bg-slate-800 transition-all">' + esc(item.ctaLabel) + '</a>';
      return badge + '<h3 class="font-display text-xl font-extrabold text-slate-900 mb-2 dark:text-white" data-cms-plan="name">' +
        esc(item.title) + '</h3><p class="text-sm leading-relaxed text-slate-600 dark:text-slate-400 mb-5" data-cms-plan="desc">' +
        esc(item.description) + '</p><strong class="block text-sm font-bold text-indigo-600 mb-6 dark:text-indigo-400">' +
        esc(item.highlight) + '</strong>' + btn;
    }
  };

  var LIST_ATTRS = {
    roleCard: function (child, item) {
      child.setAttribute('href', item.href || '#');
    },
    planCard: function (child, item) {
      // Keep the modern card shell and just move the "featured" treatment.
      child.className = item.featured ? PLAN_FEATURED_CLASS : PLAN_DEFAULT_CLASS;
    }
  };

  // Generic list: in-place edit when counts match, else rebuild from shells
  // captured from the original children (keeps classes/attrs of card 0/1).
  function applyList(container, items, name) {
    var children = Array.prototype.slice.call(container.children);
    if (!children.length) return;
    var shellA = children[0].cloneNode(false);
    var shellB = (children[1] || children[0]).cloneNode(false);
    var render = RENDERERS[name];
    var attrs = LIST_ATTRS[name];

    if (items.length === children.length) {
      items.forEach(function (item, i) {
        children[i].innerHTML = render(item, i, children[i]);
        if (attrs) attrs(children[i], item, i);
      });
    } else {
      var frag = document.createDocumentFragment();
      items.forEach(function (item, i) {
        var shell = (i === 0 ? shellA : shellB).cloneNode(false);
        shell.innerHTML = render(item, i, null);
        if (attrs) attrs(shell, item, i);
        frag.appendChild(shell);
      });
      container.innerHTML = '';
      container.appendChild(frag);
    }
  }

  // Flow: nodes interleaved with arrow divs — only nodes carry content.
  function applyFlow(container, items) {
    var kids = Array.prototype.slice.call(container.children);
    // Modern arrows are plain divs wrapping a fa-arrow-right icon; the legacy
    // .lp-flow-arrow/.lp-flow-node classes are also honoured if present.
    function isArrow(k) {
      return (k.classList && k.classList.contains('lp-flow-arrow')) || !!k.querySelector('.fa-arrow-right');
    }
    var nodes = kids.filter(function (k) { return !isArrow(k); });
    var arrow = kids.filter(isArrow)[0];
    if (!nodes.length) return;
    var shellA = nodes[0].cloneNode(false);
    var shellB = (nodes[1] || nodes[0]).cloneNode(false);

    if (items.length === nodes.length) {
      items.forEach(function (item, i) {
        nodes[i].innerHTML = RENDERERS.flowNodes(item, i, nodes[i]);
      });
    } else {
      container.innerHTML = '';
      items.forEach(function (item, i) {
        var shell = (i === 0 ? shellA : shellB).cloneNode(false);
        shell.innerHTML = RENDERERS.flowNodes(item, i, null);
        container.appendChild(shell);
        if (i < items.length - 1 && arrow) container.appendChild(arrow.cloneNode(true));
      });
    }
  }

  // Footer grid: brand block first, then .lp-footer-col children only.
  function footerColInner(item) {
    var links = (item.links || []).map(function (l) {
      return '<a href="' + esc(l.href || '#') + '" class="block text-sm text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 transition-colors py-1">' + esc(l.label) + '</a>';
    }).join('');
    return '<strong class="block text-xs font-extrabold uppercase tracking-wider text-slate-900 mb-3.5 dark:text-white">' + esc(item.title) + '</strong>' + links;
  }

  function applyFooterCols(container, items) {
    // HTML DOM tagName is always uppercase ('STRONG').
    var cols = Array.prototype.filter.call(container.children, function (c) {
      return c.firstElementChild && c.firstElementChild.tagName.toUpperCase() === 'STRONG';
    });
    if (!cols.length) return;
    var shellA = cols[0].cloneNode(false);
    var shellB = (cols[1] || cols[0]).cloneNode(false);

    if (items.length === cols.length) {
      items.forEach(function (item, i) { cols[i].innerHTML = footerColInner(item); });
    } else {
      cols.forEach(function (c) { c.parentNode.removeChild(c); });
      items.forEach(function (item, i) {
        var shell = (i === 0 ? shellA : shellB).cloneNode(false);
        shell.innerHTML = footerColInner(item);
        container.appendChild(shell);
      });
    }
  }

  // ── Section visibility ─────────────────────────────────────────────────
  var VISIBILITY = [
    ['hero.enabled', '.lp-hero'],
    ['sections.features.enabled', '#features'],
    ['sections.platform.enabled', '#platform'],
    ['sections.engine.enabled', '@sections.engine.cards'],
    ['sections.modules.enabled', '#modules'],
    ['sections.flow.enabled', '@sections.flow.nodes'],
    ['sections.roles.enabled', '#roles'],
    ['sections.ai.enabled', '#ai'],
    ['sections.install.enabled', '@sections.install.items'],
    ['sections.implementation.enabled', '@sections.implementation.steps'],
    ['sections.security.enabled', '#security'],
    ['pricing.enabled', '#pricing'],
    ['cta.enabled', '#cta']
  ];

  function applyVisibility(cfg) {
    VISIBILITY.forEach(function (entry) {
      var val = getPath(cfg, entry[0]);
      if (val !== false) return;
      var el = null;
      if (entry[1].charAt(0) === '@') {
        var list = document.querySelector('[data-cms-list="' + entry[1].slice(1) + '"]');
        el = list ? list.closest('section') : null;
      } else {
        el = document.querySelector(entry[1]);
      }
      if (el) el.style.display = 'none';
    });
  }

  // ── Branding ───────────────────────────────────────────────────────────
  function applyBrand(el, siteName) {
    if (!siteName) return;
    var inner = el.querySelector('strong, span, b');
    var tag = inner ? inner.tagName.toLowerCase() : null;
    var idx = siteName.lastIndexOf(' ');
    if (tag && idx > 0) {
      el.innerHTML = esc(siteName.slice(0, idx)) + ' <' + tag + '>' +
        esc(siteName.slice(idx + 1)) + '</' + tag + '>';
    } else {
      el.textContent = siteName;
    }
  }

  function applyAccent(el, title, accent) {
    if (!title) return;
    if (accent && title.indexOf(accent) !== -1) {
      var i = title.indexOf(accent);
      el.innerHTML = esc(title.slice(0, i)) + '<span class="lp-gradient-text">' +
        esc(accent) + '</span>' + esc(title.slice(i + accent.length));
    } else {
      el.textContent = title;
    }
  }

  function applyAnnouncement(cfg) {
    var bar = document.getElementById('lp-announcement');
    if (!bar) return;
    var ann = cfg.announcement;
    if (!ann || ann.enabled !== true) return;
    var textEl = document.getElementById('lp-announcement-text');
    var linkEl = document.getElementById('lp-announcement-link');
    if (textEl && ann.text) textEl.textContent = ann.text;
    if (linkEl) {
      if (ann.link) {
        linkEl.hidden = false;
        linkEl.textContent = ann.linkLabel || 'Learn more';
        linkEl.setAttribute('href', ann.link);
      } else {
        linkEl.hidden = true;
      }
    }
    bar.hidden = false;
    var h = bar.offsetHeight;
    var nav = document.querySelector('.lp-nav');
    if (nav) nav.style.top = h + 'px';
    var pad = parseFloat(window.getComputedStyle(document.body).paddingTop) || 0;
    document.body.style.paddingTop = (pad + h) + 'px';
  }

  function apply(cfg) {
    // SEO meta / title
    document.querySelectorAll('[data-cms-meta]').forEach(function (el) {
      var v = getPath(cfg, el.getAttribute('data-cms-meta'));
      if (typeof v !== 'string' || !v) return;
      if (el.tagName === 'TITLE') el.textContent = v;
      else el.setAttribute('content', v);
    });

    // Lists first (they replace children of containers)
    document.querySelectorAll('[data-cms-list]').forEach(function (el) {
      var items = getPath(cfg, el.getAttribute('data-cms-list'));
      if (!Array.isArray(items) || !items.length) return;
      var name = el.getAttribute('data-cms-render');
      try {
        if (name === 'flowNodes') applyFlow(el, items);
        else if (name === 'footerCol') applyFooterCols(el, items);
        else if (RENDERERS[name]) applyList(el, items, name);
      } catch (e) {
        console.warn('[cms] list render failed:', name, e);
      }
    });

    // Plain text nodes
    document.querySelectorAll('[data-cms]').forEach(function (el) {
      if (el.hasAttribute('data-cms-accent')) return;
      var v = getPath(cfg, el.getAttribute('data-cms'));
      if (typeof v === 'string' && v) el.textContent = v;
    });

    // Accent title (hero h1)
    document.querySelectorAll('[data-cms-accent]').forEach(function (el) {
      var title = getPath(cfg, el.getAttribute('data-cms'));
      var accent = getPath(cfg, el.getAttribute('data-cms-accent'));
      applyAccent(el, typeof title === 'string' ? title : null, typeof accent === 'string' ? accent : null);
    });

    // Links
    document.querySelectorAll('[data-cms-href]').forEach(function (el) {
      var v = getPath(cfg, el.getAttribute('data-cms-href'));
      if (typeof v === 'string' && v) el.setAttribute('href', v);
    });

    // Brand wordmarks + logo
    var brandName = getPath(cfg, 'branding.siteName');
    if (typeof brandName === 'string' && brandName) {
      document.querySelectorAll('[data-cms-brand]').forEach(function (el) {
        applyBrand(el, brandName);
      });
    }
    var logoUrl = getPath(cfg, 'branding.logoUrl');
    if (typeof logoUrl === 'string' && logoUrl) {
      document.querySelectorAll('.lp-brand-icon img, .brand-icon img').forEach(function (img) {
        img.setAttribute('src', logoUrl);
      });
    }

    applyVisibility(cfg);
    applyAnnouncement(cfg);
  }

  fetch(API, { cache: 'no-store' })
    .then(function (res) { return res.ok ? res.json() : Promise.reject(res.status); })
    .then(function (data) {
      if (!data || !data.success || !data.website) return;
      var cfg = data.website;
      // branding may be served at top level as a fallback
      if (!cfg.branding && data.branding) cfg.branding = data.branding;
      apply(cfg);
      document.dispatchEvent(new CustomEvent('vishva:cms-applied', { detail: cfg }));
    })
    .catch(function (err) {
      console.info('[cms] website content API unavailable — static content kept.', err);
    });
})();
