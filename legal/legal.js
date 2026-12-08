(function () {
  var BASE = '../assets/svg/';
  var DICE = ['com-d12', 'com-d4', 'com-d6', 'com-d8', 'com-d10', 'com-d20'];

  function load(name) {
    return fetch(BASE + name + '.svg')
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (text) {
        if (!text) return null;
        var svg = new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('svg');
        if (!svg) return null;
        svg.removeAttribute('width');
        svg.removeAttribute('height');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.querySelectorAll('[fill],[stroke]').forEach(function (el) {
          ['fill', 'stroke'].forEach(function (a) {
            var v = el.getAttribute(a);
            if (v && v.toLowerCase() !== 'none') el.setAttribute(a, 'currentColor');
          });
        });
        if (!svg.querySelector('[fill],[stroke]')) svg.setAttribute('fill', 'currentColor');
        return svg.outerHTML;
      })
      .catch(function () { return null; });
  }

  function fill(selector, name) {
    load(name).then(function (markup) {
      if (!markup) return;
      document.querySelectorAll(selector).forEach(function (el) { el.innerHTML = markup; });
    });
  }

  fill('[data-corner-slot="A"]', 'com-logo');
  fill('[data-corner-slot="B"]', DICE[Math.floor(Math.random() * DICE.length)]);
  fill('[data-inline-svg="radio"]', 'com-radio');
  fill('[data-inline-svg="radio-hover"]', 'com-radio-hover');
  fill('[data-inline-svg="radio-active"]', 'com-radio-active');

  // Rail: aktivní tečka a popisek podle toho, která sekce je na obrazovce
  var nodes = Array.prototype.slice.call(document.querySelectorAll('.rail-node'));
  var label = document.getElementById('rail-section-name');
  var sections = nodes.map(function (n) { return document.querySelector(n.getAttribute('href')); });

  function setActive(i) {
    nodes.forEach(function (n, k) {
      n.classList.toggle('is-active', k === i);
      if (k === i) n.setAttribute('aria-current', 'true'); else n.removeAttribute('aria-current');
    });
    if (label && nodes[i]) label.textContent = nodes[i].getAttribute('data-label');
  }

  function update() {
    var line = window.innerHeight * 0.4;
    var idx = 0;
    sections.forEach(function (s, i) {
      if (s && s.getBoundingClientRect().top <= line) idx = i;
    });
    var atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    setActive(atEnd ? sections.length - 1 : idx);
  }

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
})();
