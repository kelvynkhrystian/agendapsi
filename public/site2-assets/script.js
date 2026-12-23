(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = window.matchMedia('(max-width: 767px)');
  var stacked = window.matchMedia('(max-width: 900px)');
  var hasIO = 'IntersectionObserver' in window;
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function startLoader() {
    var loader = document.getElementById('site2-loader');
    if (!loader || reduce || !doc.classList.contains('site2-loading')) return;

    var counter = loader.querySelector('[data-loader-value]');
    var icon = loader.querySelector('.site2-loader__icon-base');
    var portrait = document.querySelector('.hero__media img');
    var minimumMs = 1500;
    var start = performance.now();
    var frame;
    var listeners = new AbortController();

    function setProgress(value) {
      counter.textContent = String(value).padStart(2, '0');
      loader.style.setProperty('--load-progress', value / 100);
    }

    function update(now) {
      var elapsed = clamp((now - start) / minimumMs, 0, 1);
      setProgress(Math.round((1 - (1 - elapsed) ** 2.35) * 99));
      if (elapsed < 1) frame = window.requestAnimationFrame(update);
    }

    function wait(ms) {
      return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
    }

    function waitForImage(image) {
      if (!image || image.complete) return Promise.resolve();
      return new Promise(function (resolve) {
        var options = { once: true, signal: listeners.signal };
        image.addEventListener('load', resolve, options);
        image.addEventListener('error', resolve, options);
      });
    }

    if (icon) {
      function hideBrokenIcon() { icon.parentElement.hidden = true; }
      if (icon.complete && !icon.naturalWidth) hideBrokenIcon();
      else icon.addEventListener('error', hideBrokenIcon, { once: true, signal: listeners.signal });
    }
    frame = window.requestAnimationFrame(update);

    var imagesReady = Promise.all([waitForImage(icon), waitForImage(portrait)]);
    Promise.all([wait(minimumMs), Promise.race([imagesReady, wait(2300)])]).then(function () {
      listeners.abort();
      window.cancelAnimationFrame(frame);
      setProgress(100);
      return wait(120);
    }).then(function () {
      loader.dataset.state = 'fading';
      return wait(180);
    }).then(function () {
      loader.dataset.state = 'opening';
      loader.setAttribute('aria-hidden', 'true');
      return wait(1730);
    }).then(function () {
      doc.classList.remove('site2-loading');
    });
  }
  startLoader();

  /* Acompanha o mouse só dentro da área do botão. */
  var buttonPointer = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  document.querySelectorAll('.btn').forEach(function (button) {
    var bounds;

    function reset() {
      bounds = undefined;
      button.classList.remove('is-pointer-active');
      button.style.removeProperty('--pointer-x');
      button.style.removeProperty('--pointer-y');
    }

    button.addEventListener('pointerenter', function (event) {
      if (!buttonPointer.matches || event.pointerType !== 'mouse') return;
      bounds = button.getBoundingClientRect();
    });
    button.addEventListener('pointermove', function (event) {
      if (!bounds || !buttonPointer.matches || event.pointerType !== 'mouse') return;
      var x = event.clientX - bounds.left - bounds.width / 2;
      var y = event.clientY - bounds.top - bounds.height / 2;
      button.style.setProperty('--pointer-x', clamp(x * .12, -7, 7) + 'px');
      button.style.setProperty('--pointer-y', clamp(y * .2, -5, 5) + 'px');
      button.classList.add('is-pointer-active');
    });
    button.addEventListener('pointerleave', reset);
    button.addEventListener('pointercancel', reset);
  });

  /* Ano no rodapé */
  var ano = document.getElementById('ano');
  if (ano) ano.textContent = new Date().getFullYear();

  /* Imagens: mostra o espaço reservado até a foto existir */
  document.querySelectorAll('.ph').forEach(function (box) {
    var img = box.querySelector('img');
    if (!img) return;
    function ok() { box.classList.add('has-img'); box.classList.remove('is-empty'); }
    function fail() { box.classList.add('is-empty'); box.classList.remove('has-img'); }
    img.addEventListener('load', ok);
    img.addEventListener('error', fail);
    if (img.complete) { img.naturalWidth > 0 ? ok() : fail(); }
  });

  /* Menu mobile */
  var burger = document.querySelector('.burger');
  var nav = document.getElementById('menu');
  function setMenu(open) {
    burger.setAttribute('aria-expanded', open);
    burger.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    nav.classList.toggle('is-open', open);
    doc.style.overflow = open ? 'hidden' : '';
  }
  burger.addEventListener('click', function () {
    setMenu(burger.getAttribute('aria-expanded') !== 'true');
  });
  nav.addEventListener('click', function (e) {
    if (e.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); burger.focus(); }
  });
  window.matchMedia('(min-width: 961px)').addEventListener('change', function (m) {
    if (m.matches) setMenu(false);
  });

  /* Link ativo no menu */
  var links = document.querySelectorAll('.nav ul a');
  var map = {};
  links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
  if (hasIO) {
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && map[en.target.id]) {
          links.forEach(function (a) { a.classList.remove('is-active'); });
          map[en.target.id].classList.add('is-active');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(map).forEach(function (id) {
      var s = document.getElementById(id);
      if (s) so.observe(s);
    });
  }

  /* ---------- Títulos revelados palavra a palavra ---------- */
  function splitWords(el) {
    var i = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span'); w.className = 'w';
            var s = document.createElement('span'); s.textContent = part; s.style.setProperty('--i', i++);
            w.appendChild(s); frag.appendChild(w);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) { walk(n); }
      });
    })(el);
  }

  var splits = document.querySelectorAll('.split');
  if (reduce) {
    splits.forEach(function (el) { el.classList.add('in'); });
  } else {
    splits.forEach(splitWords);
  }

  /* ---------- Entrada dos elementos ---------- */
  var reveals = document.querySelectorAll('.reveal, .split');
  if (hasIO && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach(function (el, i) {
      if (el.classList.contains('reveal')) el.style.transitionDelay = (i % 4) * 80 + 'ms';
      io.observe(el);
    });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  /* Hero: entrada assim que a página estiver pronta */
  window.requestAnimationFrame(function () {
    window.requestAnimationFrame(function () { doc.classList.add('is-ready'); });
  });

  /* ---------- Parallax em camadas ---------- */
  var items = [];
  var vh = window.innerHeight;
  function addItem(el, ref, speed, axis, suffix, imgMode) {
    items.push({ el: el, ref: ref || el, speed: speed, axis: axis || 'y', suffix: suffix || '', img: !!imgMode, base: 0, v: 0, max: 0, vis: false });
  }
  if (!reduce) {
    document.querySelectorAll('[data-speed]').forEach(function (el) {
      addItem(el, null, parseFloat(el.getAttribute('data-speed')), el.getAttribute('data-axis'));
    });
    document.querySelectorAll('.ph img').forEach(function (img) {
      if (img.closest('.ph--static')) return;
      addItem(img, img.closest('.ph'), 0.06, 'y', ' scale(1.16)', true);
    });
  }
  var spinners = reduce ? [] : Array.prototype.slice.call(document.querySelectorAll('[data-spin]'));

  function measure() {
    vh = window.innerHeight;
    var sy = window.pageYOffset;
    items.forEach(function (it) {
      var r = it.ref.getBoundingClientRect();
      var own = (it.ref === it.el && it.axis === 'y') ? it.v : 0;
      it.base = r.top + sy - own + r.height / 2;
      it.max = it.img ? r.height * 0.07 : 0;
    });
  }

  if (hasIO && items.length) {
    var vio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        items.forEach(function (it) { if (it.ref === en.target) it.vis = en.isIntersecting; });
      });
      requestTick();
    }, { rootMargin: '25% 0px 25% 0px' });
    var seen = [];
    items.forEach(function (it) { if (seen.indexOf(it.ref) < 0) { seen.push(it.ref); vio.observe(it.ref); } });
  } else {
    items.forEach(function (it) { it.vis = true; });
  }

  /* ---------- Rolagem: progresso, header, parallax, linha do tempo ---------- */
  var header = document.querySelector('.header');
  var hero = document.getElementById('inicio');
  var footer = document.querySelector('.footer');
  var floatingWhatsApp = document.querySelector('.floating-actions__whatsapp');
  var backToTop = document.querySelector('.floating-actions__top');
  var bar = document.querySelector('.progress');
  var steps = document.querySelector('.steps');
  var stepEls = steps ? Array.prototype.slice.call(steps.children) : [];
  var ticking = false;

  function requestTick() {
    if (!ticking) { ticking = true; window.requestAnimationFrame(tick); }
  }

  function tick() {
    ticking = false;
    var sy = window.pageYOffset;
    var max = doc.scrollHeight - vh;

    header.classList.toggle('is-scrolled', sy > 8);
    var heroVisible = hero && hero.getBoundingClientRect().bottom > header.getBoundingClientRect().bottom;
    if (floatingWhatsApp && footer) {
      var footerBounds = footer.getBoundingClientRect();
      var footerVisible = footerBounds.top < vh && footerBounds.bottom > 0;
      floatingWhatsApp.inert = footerVisible || (small.matches && heroVisible);
    }
    if (backToTop && hero) {
      backToTop.inert = heroVisible;
    }
    if (bar && max > 0) bar.style.setProperty('--sp', clamp(sy / max, 0, 1).toFixed(4));

    if (!reduce) {
      var mid = sy + vh / 2;
      var k = small.matches ? 0.5 : 1;
      items.forEach(function (it) {
        if (!it.vis) return;
        var v = (mid - it.base) * it.speed * k;
        if (it.max) v = clamp(v, -it.max, it.max);
        it.v = v;
        it.el.style.transform = it.axis === 'x'
          ? 'translate3d(' + v.toFixed(1) + 'px,0,0)'
          : 'translate3d(0,' + v.toFixed(1) + 'px,0)' + it.suffix;
      });
      spinners.forEach(function (s) { s.style.transform = 'rotate(' + (sy * 0.07).toFixed(1) + 'deg)'; });
    }

    /* linha do tempo acompanha a rolagem */
    if (steps) {
      var r = steps.getBoundingClientRect();
      if (r.bottom > -100 && r.top < vh + 100) {
        var vert = stacked.matches;
        var desktopStart = vh * 0.8;
        var desktopFinish = Math.min(vh * 0.5, vh - r.height);
        var p = vert ? (vh * 0.62 - r.top) / r.height
          : (desktopStart - r.top) / (desktopStart - desktopFinish);
        p = clamp(p, 0, 1);
        if (reduce) p = 1;
        steps.style.setProperty('--p', p.toFixed(3));
        stepEls.forEach(function (s, i) {
          var on = vert ? s.getBoundingClientRect().top < vh * 0.62 : p >= i / stepEls.length + 0.01;
          if (reduce) on = true;
          s.classList.toggle('on', on);
        });
      }
    }
  }

  window.addEventListener('scroll', requestTick, { passive: true });
  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { measure(); requestTick(); }, 150);
  });
  window.addEventListener('load', function () { measure(); requestTick(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { measure(); requestTick(); });
  measure();
  tick();

  /* Diferenciais: item em foco */
  var whyItems = document.querySelectorAll('.why__list li');
  if (hasIO && whyItems.length) {
    var wio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { en.target.classList.toggle('is-current', en.isIntersecting); });
    }, { rootMargin: '-42% 0px -42% 0px' });
    whyItems.forEach(function (li) { wio.observe(li); });
  }

  /* Contador discreto: +20 */
  var num = document.querySelector('[data-count]');
  if (num && hasIO && !reduce) {
    var target = parseInt(num.getAttribute('data-count'), 10);
    var cio = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      cio.disconnect();
      var t0 = null;
      (function step(t) {
        if (t0 === null) t0 = t;
        var p = clamp((t - t0) / 1400, 0, 1);
        num.textContent = '+' + Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) window.requestAnimationFrame(step);
      })(performance.now());
    }, { threshold: 0.6 });
    cio.observe(num);
  }

})();
