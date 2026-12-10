/* ============================================================================
   Cookie lišta (ano/ne) a měření návštěvnosti přes Google Analytics 4.

   Pravidla:
   - GA4 se nenačte, dokud návštěvník nekliknul na SOUHLASÍM (žádný skript, žádné cookies).
   - Volba se pamatuje v localStorage (klíč com-consent, 12 měsíců), pak se lišta zeptá znovu.
   - Souhlas jde kdykoli změnit tlačítkem s atributem data-cookie-settings (viz /legal).
   - Do událostí se nikdy neposílá nic, co návštěvník píše do formuláře.
   ============================================================================ */
(() => {
  'use strict';

  // TODO: doplnit Measurement ID z GA4 (Admin > Data streams). Dokud je tu placeholder, GA se nenačte.
  const GA_ID = 'G-XXXXXXXXXX';
  const CONSENT_KEY = 'com-consent';
  const CONSENT_TTL = 365 * 24 * 60 * 60 * 1000;
  const COOKIE_LIFETIME_S = 395 * 24 * 60 * 60; // 13 měsíců

  const isLegal = document.documentElement.classList.contains('is-legal');
  const legalHref = isLegal ? '#cookies' : 'legal/#cookies';
  const hasGaId = !/X{4,}/.test(GA_ID);

  let granted = false;
  let gaLoaded = false;
  let observer = null;

  /* ---------------------------------------------------------------- souhlas */

  const readConsent = () => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(CONSENT_KEY));
      if (raw && (raw.v === 'granted' || raw.v === 'denied') && Date.now() - raw.t < CONSENT_TTL) return raw.v;
    } catch (err) { /* localStorage nedostupný: zeptáme se příště */ }
    return null;
  };

  const writeConsent = (value) => {
    try {
      window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ v: value, t: Date.now() }));
    } catch (err) { /* nevadí, volba platí do zavření stránky */ }
  };

  const updateStatus = (value) => {
    const label = value === 'granted' ? 'souhlas udělen' : value === 'denied' ? 'souhlas neudělen' : 'zatím jste se nerozhodli';
    document.querySelectorAll('[data-consent-status]').forEach((el) => { el.textContent = label; });
  };

  /* -------------------------------------------------------------------- GA4 */

  const eventFn = (name, params) => {
    if (granted && gaLoaded && window.gtag && !window['ga-disable-' + GA_ID]) window.gtag('event', name, params || {});
  };
  window.comTrack = eventFn;

  const sectionOf = (el) => {
    const s = el.closest('.lp-section');
    return s ? (s.dataset.hash || 'hero') : 'chrome';
  };

  function observeSections() {
    if (observer || !('IntersectionObserver' in window)) return;
    const seen = new Set();
    const timers = new Map();
    // Sekce se počítá, až když na obrazovce zůstane aspoň 800 ms. Při přejezdu přes víc sekcí
    // (klik na PROMLUVME SI) se tím nezapočítají ty, které jen proletěly kolem.
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const id = entry.target.dataset.hash || 'hero';
        if (!entry.isIntersecting) {
          window.clearTimeout(timers.get(id));
          timers.delete(id);
          return;
        }
        if (seen.has(id) || timers.has(id)) return;
        timers.set(id, window.setTimeout(() => {
          timers.delete(id);
          seen.add(id);
          eventFn('section_view', { section_id: id });
        }, 800));
      });
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    document.querySelectorAll('.lp-section').forEach((s) => observer.observe(s));
  }

  function loadGA() {
    if (gaLoaded) {
      window['ga-disable-' + GA_ID] = false;
      return;
    }
    if (!hasGaId) {
      console.info('[analytics] GA_ID není nastavené, GA se nenačítá.');
      return;
    }
    gaLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage: 'granted', // souhlas už byl udělen, jinak bychom sem nedošli
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: COOKIE_LIFETIME_S
    });
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
  }

  function deleteGaCookies() {
    const parts = window.location.hostname.split('.');
    const domains = [''];
    for (let i = 0; i < parts.length - 1; i += 1) domains.push('; domain=.' + parts.slice(i).join('.'));
    document.cookie.split(';').forEach((c) => {
      const name = c.split('=')[0].trim();
      if (!/^_ga(_|$)/.test(name)) return;
      domains.forEach((d) => {
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d;
      });
    });
  }

  function apply(value) {
    updateStatus(value);
    if (value === 'granted') {
      granted = true;
      loadGA();
      observeSections();
    } else {
      const wasGranted = granted;
      granted = false;
      if (wasGranted || gaLoaded) window['ga-disable-' + GA_ID] = true;
      deleteGaCookies();
      if (observer) { observer.disconnect(); observer = null; }
    }
  }

  /* ----------------------------------------------------------------- lišta */

  function hideBanner() {
    const el = document.getElementById('cookie-banner');
    if (el) el.remove();
  }

  function showBanner() {
    if (document.getElementById('cookie-banner')) return;
    const el = document.createElement('section');
    el.id = 'cookie-banner';
    el.className = 'cookie-banner';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Cookies');
    el.innerHTML =
      '<p class="cookie-banner__text">Pro měření návštěvnosti používáme Google Analytics. ' +
      'Cookies nastavíme jen s vaším souhlasem, web funguje i bez nich. ' +
      '<a href="' + legalHref + '">Podrobnosti</a></p>' +
      '<div class="cookie-banner__actions">' +
      '<button type="button" class="pill-btn pill-btn--sm" data-consent="denied">NESOUHLASÍM</button>' +
      '<button type="button" class="pill-btn pill-btn--sm" data-consent="granted">SOUHLASÍM</button>' +
      '</div>';
    // Hned za odkazy "Přeskočit na obsah", ať se k liště dostane klávesnice jako k první věci
    const skip = document.querySelector('.skip-links');
    if (skip) skip.after(el); else document.body.prepend(el);
  }

  document.addEventListener('click', (e) => {
    const choice = e.target.closest('[data-consent]');
    if (choice) {
      const value = choice.getAttribute('data-consent');
      writeConsent(value);
      apply(value);
      hideBanner();
      return;
    }
    if (e.target.closest('[data-cookie-settings]')) {
      showBanner();
      return;
    }

    // Události (jen po souhlasu, jinak comTrack nic neudělá). Nikdy neposíláme text z formuláře.
    const a = e.target.closest('a[href^="mailto:"], a[href^="tel:"], #contact-gmail');
    if (a) {
      if (a.id === 'contact-gmail') eventFn('contact_gmail_click');
      else if (a.href.indexOf('mailto:') === 0) eventFn('email_click', { link_location: sectionOf(a) });
      else eventFn('phone_click', { link_location: sectionOf(a) });
      return;
    }
    if (e.target.closest('#contact-copy')) { eventFn('contact_copy'); return; }
    const cta = e.target.closest('[data-goto]');
    if (cta) eventFn('cta_click', { cta_location: sectionOf(cta), cta_target: cta.getAttribute('data-goto') });
  });

  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'contact-form') return;
    const field = e.target.querySelector('input');
    const value = field ? field.value.trim() : '';
    if (!value) return;
    eventFn('contact_submit', { contact_type: value.indexOf('@') > -1 ? 'email' : 'phone' });
  });

  /* ------------------------------------------------------------------ start */

  const saved = readConsent();
  updateStatus(saved);
  if (saved) apply(saved); else showBanner();
})();
