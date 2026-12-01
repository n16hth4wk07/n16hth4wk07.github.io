/* Itachi theme — interactions */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- mobile nav ---------------- */
  var navToggle = document.getElementById('navToggle');
  var siteNav = document.getElementById('siteNav');
  if (navToggle && siteNav) {
    navToggle.addEventListener('click', function () {
      var open = siteNav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    siteNav.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        siteNav.classList.remove('open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------------- writeup filter (home) ---------------- */
  var input = document.getElementById('wsearch');
  if (input) {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
    var groups = Array.prototype.slice.call(document.querySelectorAll('.wgroup'));
    var counter = document.getElementById('resultCount');
    var empty = document.getElementById('emptyState');
    var clear = document.getElementById('clearFilter');

    var apply = function (q) {
      var term = (q || '').trim().toLowerCase();
      var shown = 0;

      cards.forEach(function (card) {
        var hay = (card.getAttribute('data-title') || '') + ' ' +
                  (card.getAttribute('data-tags') || '') + ' ' +
                  (card.textContent || '').toLowerCase();
        var hit = !term || hay.indexOf(term) !== -1;
        card.hidden = !hit;
        if (hit) shown++;
      });

      groups.forEach(function (g) {
        var any = g.querySelectorAll('.card:not([hidden])').length > 0;
        g.hidden = !any;
      });

      if (counter) {
        counter.textContent = term
          ? shown + ' / ' + cards.length + ' match'
          : cards.length + ' writeups';
      }
      if (empty) empty.hidden = shown !== 0;
    };

    var debounce = function (fn, ms) {
      var t;
      return function () {
        var args = arguments;
        clearTimeout(t);
        t = setTimeout(function () { fn.apply(null, args); }, ms);
      };
    };

    input.addEventListener('input', debounce(function () { apply(input.value); }, 90));

    document.addEventListener('keydown', function (e) {
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        input.focus();
        input.select();
      } else if (e.key === 'Escape' && document.activeElement === input) {
        input.value = '';
        apply('');
        input.blur();
      }
    });

    if (clear) {
      clear.addEventListener('click', function () {
        input.value = '';
        apply('');
        input.focus();
      });
    }

    apply('');
  }

  /* ---------------- reading progress ---------------- */
  var bar = document.getElementById('progress');
  if (bar) {
    var update = function () {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var pct = max > 0 ? (window.scrollY / max) * 100 : 0;
      bar.style.width = Math.min(100, Math.max(0, pct)) + '%';
    };
    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () { update(); ticking = false; });
    }, { passive: true });
    update();
  }

  /* ---------------- post: read time + TOC ---------------- */
  var prose = document.getElementById('prose');
  if (prose) {
    var words = (prose.textContent || '').trim().split(/\s+/).length;
    var rt = document.getElementById('readTime');
    if (rt) rt.textContent = Math.max(1, Math.round(words / 220)) + ' min read · ' + words.toLocaleString() + ' words';

    var heads = Array.prototype.slice.call(prose.querySelectorAll('h2, h3'));
    var toc = document.getElementById('toc');
    var list = document.getElementById('tocList');

    if (heads.length >= 2 && toc && list) {
      var slug = function (s) {
        return s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60);
      };
      heads.forEach(function (h, i) {
        if (!h.id) h.id = slug(h.textContent) || ('section-' + i);
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = '#' + h.id;
        a.textContent = h.textContent.trim();
        if (h.tagName === 'H3') li.style.paddingLeft = '10px';
        li.appendChild(a);
        list.appendChild(li);
      });
      toc.hidden = false;
      if (toc.parentElement) toc.parentElement.classList.add('with-toc');

      if ('IntersectionObserver' in window) {
        var links = Array.prototype.slice.call(list.querySelectorAll('a'));
        var byId = {};
        links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) {
              links.forEach(function (a) { a.classList.remove('active'); });
              var cur = byId[en.target.id];
              if (cur) cur.classList.add('active');
            }
          });
        }, { rootMargin: '-90px 0px -70% 0px', threshold: 0 });
        heads.forEach(function (h) { io.observe(h); });
      }
    }
  }

  /* ---------------- image zoom ---------------- */
  /* Terminal screenshots are 1400-2600px wide; scaled into a phone column the text is
     unreadable. Defer loading, then let a tap open the image at natural size with scroll. */
  var prose = document.querySelector('.prose');
  var zoom = null;

  function closeZoom() {
    if (!zoom) return;
    zoom.classList.remove('open');
    document.body.classList.remove('no-scroll');
    if (zoom.querySelector('img')) zoom.querySelector('img').src = '';
  }

  function openZoom(img) {
    if (!zoom) {
      zoom = document.createElement('div');
      zoom.className = 'img-zoom';
      zoom.setAttribute('role', 'dialog');
      zoom.setAttribute('aria-modal', 'true');
      zoom.setAttribute('aria-label', 'Full size image');
      zoom.innerHTML = '<img alt=""><p class="img-zoom-hint">tap anywhere or press esc to close</p>';
      document.body.appendChild(zoom);
      zoom.addEventListener('click', closeZoom);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeZoom();
      });
    }
    var big = zoom.querySelector('img');
    big.src = img.currentSrc || img.src;
    big.alt = img.alt || '';
    zoom.classList.add('open');
    zoom.scrollTop = 0;
    zoom.scrollLeft = 0;
    document.body.classList.add('no-scroll');
  }

  if (prose) {
    var pimgs = prose.querySelectorAll('img');
    Array.prototype.forEach.call(pimgs, function (img) {
      if (!img.getAttribute('loading')) {
        img.loading = 'lazy';
        img.decoding = 'async';
      }
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Open image full size');
      img.addEventListener('click', function () { openZoom(img); });
      img.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openZoom(img);
        }
      });
    });
  }

  /* ---------------- back to top (no smooth if reduced motion) ---------------- */
  var toTop = document.getElementById('toTop');
  if (toTop) {
    toTop.addEventListener('click', function (e) {
      if (reduceMotion) return;
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
})();
