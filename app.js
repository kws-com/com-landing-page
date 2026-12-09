document.addEventListener('DOMContentLoaded', () => {
  const track = document.getElementById('sections-track');
  const sections = Array.from(document.querySelectorAll('.lp-section'));
  const railLabelEl = document.getElementById('rail-section-name');
  const railNodes = Array.from(document.querySelectorAll('.rail-node'));
  const lastSectionEl = sections[sections.length - 1];

  let activeSection = 0;
  let heroMixTarget = 1.0;

  const svgCache = new Map();

  // Slabší stroj / bez GPU: pozadí se vykreslí staticky (jako při reduced motion, jen se mění barva).
  let lowPower = false;
  const isStaticBg = () => rmQuery.matches || lowPower;

  // Serializované starty: těžší věci se spouštějí po jedné, každá až po vykreslení snímku
  // a ve volné chvíli, aby se nesrazily s prvním vykreslením a navzájem.
  const startQueue = [];
  const whenIdle = (fn) => {
    requestAnimationFrame(() => {
      if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 500 });
      else setTimeout(fn, 60);
    });
  };
  const queueStart = (fn) => { startQueue.push(fn); };
  function runStartQueue() {
    const next = () => {
      const fn = startQueue.shift();
      if (!fn) return;
      try { fn(); } catch (err) { console.error(err); }
      whenIdle(next);
    };
    whenIdle(next);
  }

  async function loadCleanSvg(url) {
    if (svgCache.has(url)) return svgCache.get(url);
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const text = await res.text();
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const svg = doc.querySelector('svg');
      if (!svg) return null;

      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');

      svg.querySelectorAll('[fill]').forEach((el) => {
        const val = el.getAttribute('fill');
        if (val && val.toLowerCase() !== 'none') {
          el.setAttribute('fill', 'currentColor');
        }
      });
      svg.querySelectorAll('[stroke]').forEach((el) => {
        const val = el.getAttribute('stroke');
        if (val && val.toLowerCase() !== 'none') {
          el.setAttribute('stroke', 'currentColor');
        }
      });
      if (!svg.querySelector('[fill], [stroke]')) {
        svg.setAttribute('fill', 'currentColor');
      }

      const serialized = svg.outerHTML;
      svgCache.set(url, serialized);
      return serialized;
    } catch {
      return null;
    }
  }

  function initInlineSvgs() {
    document.querySelectorAll('[data-inline-svg]').forEach(async (el) => {
      const markup = await loadCleanSvg(el.dataset.inlineSvg);
      if (markup) el.innerHTML = markup;
    });
  }

  // Fixed on load: com-logo.svg in Top-Left & Bottom-Right; random die in Top-Right & Bottom-Left
  const DICE_POOL = [
    './assets/svg/com-d12.svg',
    './assets/svg/com-d4.svg',
    './assets/svg/com-d6.svg',
    './assets/svg/com-d8.svg',
    './assets/svg/com-d10.svg',
    './assets/svg/com-d20.svg'
  ];

  async function initCornerSvgs() {
    const fileA = './assets/svg/com-logo.svg';
    const fileB = DICE_POOL[Math.floor(Math.random() * DICE_POOL.length)];

    const [svgA, svgB] = await Promise.all([loadCleanSvg(fileA), loadCleanSvg(fileB)]);

    document.querySelectorAll('[data-corner-slot="A"]').forEach((slot) => {
      if (svgA) slot.innerHTML = svgA;
    });
    document.querySelectorAll('[data-corner-slot="B"]').forEach((slot) => {
      if (svgB) slot.innerHTML = svgB;
    });
  }

  queueStart(() => { initInlineSvgs(); initCornerSvgs(); });

  const DODECA_STATES = [
    { x: -0.34, y: 0.14, scale: 1.32 },
    { x: -0.26, y: 0.08, scale: 1.36 },
    { x: -0.19, y: 0.05, scale: 1.41 },
    { x: -0.12, y: 0.02, scale: 1.46 },
    { x: -0.06, y: 0.00, scale: 1.52 },
    { x: -0.02, y: -0.02, scale: 1.58 },
    { x: 0.00,  y: -0.04, scale: 1.65 },
    { x: 0.00,  y: -0.06, scale: 1.72 }
  ];
  let targetPose = { ...DODECA_STATES[0] };

  // Flow režim (nativní scroll): úzké NEBO nízké okno. Musí odpovídat @media bloku "FLOW" ve styles.css.
  const FLOW_QUERY = [
    '(max-width: 960px)',
    '(max-width: 1100px) and (max-height: 1300px)',
    '(max-width: 1140px) and (max-height: 960px)',
    '(max-width: 1180px) and (max-height: 870px)',
    '(max-width: 1230px) and (max-height: 790px)',
    '(max-width: 1280px) and (max-height: 710px)',
    '(min-width: 1281px) and (max-height: 750px)'
  ].join(', ');
  const mobileQuery = window.matchMedia(FLOW_QUERY);
  const isMobileFlow = () => mobileQuery.matches;
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const chromeEl = document.getElementById('frame-chrome');
  const lastIndex = sections.length - 1;
  const hashes = sections.map((s) => s.dataset.hash || '');
  const poseFor = (idx) => ({ ...DODECA_STATES[isStaticBg() ? 0 : idx] });

  function setHash(idx) {
    const h = hashes[idx] ? '#' + hashes[idx] : '';
    if (location.hash === h) return;
    try {
      history.replaceState(null, '', h || location.pathname + location.search);
    } catch {}
  }

  // Společný stav pro desktop i flow: třídy, popisek, kuličky, inert, hash, 3D pozice
  function applyActive(idx, updateHash = true) {
    activeSection = idx;
    heroMixTarget = idx === 0 ? 1.0 : 0.0;
    targetPose = poseFor(idx);

    document.body.classList.toggle('is-hero', idx === 0);
    document.body.classList.toggle('is-opona', idx === lastIndex);

    const railText = sections[idx]?.dataset.railLabel || '';
    if (railText) railLabelEl.textContent = railText;

    railNodes.forEach((node) => {
      const isCurrent = Number(node.dataset.goto) === idx;
      node.classList.toggle('is-active', isCurrent);
      if (isCurrent) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    });

    const flow = isMobileFlow();
    sections.forEach((s, i) => {
      s.classList.toggle('is-current', i === idx);
      s.inert = !flow && i !== idx; // mimo obrazovku nejde tabovat ani číst čtečkou
    });
    chromeEl.inert = idx === 0;      // na hero je chrome neviditelný => i nedostupný

    if (updateHash) setHash(idx);
  }

  function navigateTo(index, opts = {}) {
    const idx = Math.max(0, Math.min(lastIndex, index));
    if (isMobileFlow()) {
      sections[idx].scrollIntoView({ behavior: rmQuery.matches || opts.instant ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    if (idx === activeSection && !opts.instant && !opts.focus) return;

    if (opts.instant) track.style.transition = 'none';
    track.style.transform = `translate3d(0, -${idx * 100}dvh, 0)`;
    if (opts.instant) {
      void track.offsetHeight;
      track.style.transition = '';
    }
    applyActive(idx, !opts.noHash);

    // fokus nesmí zůstat v sekci/chromu, která se právě stala inert
    const ae = document.activeElement;
    if (opts.focus || (ae && ae.closest && ae.closest('[inert]'))) {
      sections[idx].focus({ preventScroll: true });
    }
  }

  // Vstup se bere hned; jen minimální prodleva proti dvojitému spuštění jedním gestem
  const NAV_COOLDOWN = 120;
  let lastNavAt = 0;
  function navStep(dir, cooldown = NAV_COOLDOWN) {
    const now = performance.now();
    if (now - lastNavAt < cooldown) return;
    lastNavAt = now;
    navigateTo(activeSection + dir);
  }

  // Sync stavu při nativním scrollu (flow režim): aktivní je sekce, která protíná střed okna
  if ('IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        if (!isMobileFlow()) return;
        entries.forEach((entry) => {
          if (entry.isIntersecting) applyActive(Number(entry.target.dataset.index || 0), false);
        });
      },
      { rootMargin: '-45% 0px -45% 0px', threshold: 0 }
    );
    sections.forEach((sec) => sectionObserver.observe(sec));
  }

  mobileQuery.addEventListener('change', (e) => {
    if (e.matches) {
      track.style.transform = '';
      sections.forEach((s) => { s.inert = false; });
    } else {
      window.scrollTo(0, 0);
      navigateTo(activeSection, { instant: true, noHash: true });
    }
  });

  rmQuery.addEventListener('change', () => { targetPose = poseFor(activeSection); });

  // --- Kolečko: jedno gesto = jeden krok; setrvačnost (klesající delty) se ignoruje
  const WHEEL_THRESHOLD = 25;
  const GESTURE_GAP = 70;
  let lastWheelAt = 0;
  let lastWheelAbs = 0;

  window.addEventListener('wheel', (e) => {
    if (isMobileFlow()) return;
    if (e.ctrlKey || e.metaKey) return; // nativní zoom (ctrl+kolečko, pinch)

    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1; // Firefox: řádky
    const dy = e.deltaY * unit;
    const abs = Math.abs(dy);
    const now = performance.now();
    const fresh = now - lastWheelAt > GESTURE_GAP || abs > lastWheelAbs * 1.8 + 10;
    lastWheelAt = now;
    lastWheelAbs = abs;

    if (activeSection === lastIndex && lastSectionEl) {
      const canScrollDown =
        lastSectionEl.scrollTop + lastSectionEl.clientHeight < lastSectionEl.scrollHeight - 4;
      const canScrollUp = lastSectionEl.scrollTop > 4;
      if (dy > 0 && canScrollDown) return;
      if (dy < 0 && canScrollUp) return;
    }

    e.preventDefault();
    if (abs < WHEEL_THRESHOLD || !fresh) return;
    navStep(dy > 0 ? 1 : -1);
  }, { passive: false });

  // --- Dotyk (desktopový režim, např. tablet na šířku): swipe přepíná sekce, vnitřní scroll poslední sekce zůstává
  let touchStart = null;
  window.addEventListener('touchstart', (e) => {
    if (isMobileFlow()) return;
    const t = e.touches[0];
    touchStart = e.touches.length > 1 || !t ? null : { x: t.clientX, y: t.clientY, inner: lastSectionEl.scrollTop };
  }, { passive: true });

  window.addEventListener('touchend', (e) => {
    if (isMobileFlow() || !touchStart) return;
    const t = e.changedTouches[0];
    const start = touchStart;
    touchStart = null;
    if (!t) return;
    const dy = start.y - t.clientY;
    const dx = start.x - t.clientX;
    if (Math.abs(dy) < 45 || Math.abs(dx) > Math.abs(dy)) return;
    if (activeSection === lastIndex && (dy > 0 || start.inner > 4 || lastSectionEl.scrollTop > 4)) return;
    navStep(dy > 0 ? 1 : -1);
  }, { passive: true });

  // --- Klávesnice
  const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [contenteditable], [role="button"], [tabindex]:not([tabindex="-1"])';
  const isInteractive = (el) => !!(el && el.closest && el.closest(INTERACTIVE));

  window.addEventListener('keydown', (e) => {
    if (isMobileFlow() || e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    const tag = (target && target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) return;

    let dir = 0;
    let page = true;
    switch (e.key) {
      case ' ':
        if (isInteractive(target)) return; // mezerník patří tlačítkům a odkazům
        dir = e.shiftKey ? -1 : 1;
        break;
      case 'PageDown': dir = 1; break;
      case 'PageUp': dir = -1; break;
      case 'ArrowDown': dir = 1; page = false; break;
      case 'ArrowUp': dir = -1; page = false; break;
      case 'Home': e.preventDefault(); navigateTo(0); return;
      case 'End': e.preventDefault(); navigateTo(lastIndex); return;
      default: return;
    }
    e.preventDefault();

    // poslední sekce má vlastní scroll: nejdřív se posouvá obsah, až na okraji se přepne sekce
    if (activeSection === lastIndex) {
      const el = lastSectionEl;
      const canDown = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
      const canUp = el.scrollTop > 4;
      if (dir > 0 ? canDown : canUp) {
        el.scrollBy({ top: dir * (page ? el.clientHeight * 0.85 : 60), behavior: rmQuery.matches ? 'auto' : 'smooth' });
        return;
      }
    }
    navStep(dir, e.repeat ? 220 : NAV_COOLDOWN);
  });

  // --- Hash = název sekce (levý popisek)
  const indexFromHash = () => {
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch {}
    return h ? hashes.indexOf(h) : -1;
  };

  window.addEventListener('hashchange', () => {
    if (isMobileFlow()) return; // flow: scrolluje nativně na #id
    const i = indexFromHash();
    if (i >= 0) navigateTo(i, { focus: true, noHash: true });
  });

  applyActive(0, false);
  const initialIdx = indexFromHash();
  if (initialIdx > 0 && !isMobileFlow()) navigateTo(initialIdx, { instant: true, noHash: true });

  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = Number(btn.dataset.goto);
      if (!Number.isNaN(idx)) {
        navigateTo(idx);
      }
    });
  });

  const nextCueBtn = document.getElementById('next-section-cue');
  if (nextCueBtn) {
    nextCueBtn.addEventListener('click', () => {
      navigateTo(activeSection + 1);
    });
  }

  const painItems = Array.from(document.querySelectorAll('#pain-accordion .pain-item'));

  painItems.forEach((item) => {
    const trigger = item.querySelector('.pain-trigger');
    trigger.addEventListener('click', () => {
      const wasOpen = item.classList.contains('is-open');

      painItems.forEach((other) => {
        other.classList.remove('is-open');
        other.querySelector('.pain-trigger').setAttribute('aria-expanded', 'false');
      });

      if (!wasOpen) {
        item.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });

  const QUOTES = [
    '„Rozhodují jiní, ale já nesu faktickou odpovědnost.“',
    '„Všechno musím nakonec stejně rozhodnout sám.“',
    '„Na poradách se mluví hodiny, ale výstup nikdo nedrží.“',
    '„Dohodneme se, ale za měsíc je všechno při starém.“',
    '„Operativa nám bere energii na jakoukoli změnu.“'
  ];

  const QUOTE_CASES = ['clot', 'one', 'loop', 'scatter', 'fog'];

  let quoteIndex = 0;
  const quoteTextEl = document.getElementById('quote-text');
  const quoteDotsEl = document.getElementById('quote-dots');
  const painFlowCanvas = document.getElementById('viz-pain-flow');

  function renderQuoteDots() {
    quoteDotsEl.innerHTML = '';
    QUOTES.forEach((_, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'quote-dot' + (idx === quoteIndex ? ' is-active' : '');
      dot.setAttribute('aria-label', `Citát ${idx + 1}`);
      dot.setAttribute('aria-current', idx === quoteIndex ? 'true' : 'false');
      dot.addEventListener('click', () => setQuote(idx));
      quoteDotsEl.appendChild(dot);
    });
  }

  function setQuote(idx) {
    quoteIndex = (idx + QUOTES.length) % QUOTES.length;
    quoteTextEl.style.opacity = '0';
    window.setTimeout(() => {
      quoteTextEl.textContent = QUOTES[quoteIndex];
      quoteTextEl.style.opacity = '1';
    }, 120);
    if (painFlowCanvas && window.CoMViz) {
      painFlowCanvas.dataset.case = QUOTE_CASES[quoteIndex] || 'clot';
      window.CoMViz.refresh(painFlowCanvas);
    }
    renderQuoteDots();
  }

  document.getElementById('quote-prev').addEventListener('click', () => setQuote(quoteIndex - 1));
  document.getElementById('quote-next').addEventListener('click', () => setQuote(quoteIndex + 1));
  renderQuoteDots();

  const contactForm = document.getElementById('contact-form');
  const contactField = document.getElementById('contact-field');
  const contactStatus = document.getElementById('contact-status');

  if (contactForm && contactField && contactStatus) {
    // Formulář otevře výchozí poštovní program: příjemce Silvie, předmět "Ozvěte se mi",
    // v textu krátká zpráva a pod ní kontakt, který návštěvník vyplnil. Nic se neposílá z webu.
    const CONTACT_TO = 'silvia.habartova@courtofmoravia.com';
    const CONTACT_SUBJECT = 'Ozvěte se mi';
    const contactGmail = document.getElementById('contact-gmail');
    const contactCopy = document.getElementById('contact-copy');
    let copyTimer = 0;

    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = contactField.value.trim();
      if (!value) return;

      const body = 'Dobrý den,\n\npíšu Vám s prosbou, abyste se mi ozvali. Kontakt na mě najdete níže.\n\nDěkuji\n' + value;
      const subject = encodeURIComponent(CONTACT_SUBJECT);
      const text = encodeURIComponent(body);

      // Záloha pro systémy bez poštovního klienta (třeba Linux bez handleru pro mailto:)
      if (contactGmail) {
        contactGmail.href =
          'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(CONTACT_TO) +
          '&su=' + subject + '&body=' + text;
      }
      contactStatus.hidden = false;

      window.location.href = 'mailto:' + CONTACT_TO + '?subject=' + subject + '&body=' + text;
    });

    if (contactCopy) {
      contactCopy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(CONTACT_TO);
        } catch (err) {
          return;
        }
        contactCopy.textContent = 'ZKOPÍROVÁNO';
        window.clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => { contactCopy.textContent = 'ZKOPÍROVAT ADRESU'; }, 2000);
      });
    }
  }

  /* ------------------------------------------------------------------------
       WebGL pozadí: scéna -> rozmazání -> kontrast + dither (vše v shaderu)

       Proč ne CSS filter: blur() a contrast() v CSS vracejí výsledek zpátky do 8 bitů
       bez ditheringu, takže se jemný přechod rozpadne na pásy po jedné úrovni (banding).
       Šum vložený před blur se zprůměruje, šum za ním (overlay) pásy jen maskuje.
       Tady se blur a kontrast počítá ve floatu a 8bitová kvantizace přijde až na konci,
       s trojúhelníkovým ditherem ±1 LSB v plném rozlišení. Barvy, kontrast a gamma
       zůstávají stejné jako dřív (σ 48/32 px, contrast 1.1, zoom 1.12, pow 0.88).
       ------------------------------------------------------------------------ */
  function initBackground() {
  const canvas = document.getElementById('dodecahedron-canvas');
  if (canvas) {
    const ctxOptions = {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    };
    // Nejdřív jen s rychlým (hardwarovým) WebGL. Když ho prohlížeč nenabídne, jedeme staticky.
    let gl = canvas.getContext('webgl2', { ...ctxOptions, failIfMajorPerformanceCaveat: true });
    if (!gl) {
      lowPower = true;
      gl = canvas.getContext('webgl2', ctxOptions);
    }
    if (gl && !lowPower) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) lowPower = true;
    }
    if (lowPower) {
      document.documentElement.classList.add('low-power');
      window.__comLowPower = true;
      targetPose = poseFor(activeSection);
    }
    if (!gl) {
      // úplně bez WebGL: CSS gradient (viz .no-webgl ve styles.css)
      document.documentElement.classList.add('no-webgl');
      return;
    }

    {
      // Parametry převzaté z původního CSS (#dodecahedron-canvas)
      const SCENE_SCALE = 0.28;                 // rozlišení scény vůči oknu
      const BLUR_HERO = 48;                     // blur(48px)
      const BLUR_SECTION = 32;                  // body:not(.is-hero) blur(32px)
      const BLUR_TRANSITION_MS = 900;           // transition: filter 0.9s cubic-bezier(0.22,1,0.36,1)
      const CONTRAST = 1.1;                     // contrast(1.1): x * 1.1 - 0.05
      const ZOOM = 1.12;                        // transform: scale(1.12)
      const MAX_OUTPUT_PIXELS = 8.3e6;          // strop pro finální průchod (cca 4K)

      const VERTEX_SHADER = `#version 300 es
        in vec2 a_position;
        out vec2 v_uv;
        void main() {
          v_uv = a_position * 0.5 + 0.5;
          gl_Position = vec4(a_position, 0.0, 1.0);
        }
      `;

      const SCENE_FRAGMENT = `#version 300 es
        precision highp float;

        in vec2 v_uv;
        out vec4 fragColor;

        uniform float u_time;
        uniform vec2 u_resolution;
        uniform vec2 u_origin;
        uniform float u_heroMix;
        uniform vec2 u_offset;
        uniform float u_scale;

        const float PHI = 1.61803398875;

        mat2 rot(float a) {
          float s = sin(a);
          float c = cos(a);
          return mat2(c, -s, s, c);
        }

        vec3 oklchToSrgb(float L, float C, float hDeg) {
          float h = radians(hDeg);
          float a = C * cos(h);
          float b = C * sin(h);

          float l_ = L + 0.3963377774 * a + 0.2158037573 * b;
          float m_ = L - 0.1055613458 * a - 0.0638541728 * b;
          float s_ = L - 0.0894841775 * a - 1.2914855480 * b;

          float l = l_ * l_ * l_;
          float m = m_ * m_ * m_;
          float s = s_ * s_ * s_;

          vec3 rgb = vec3(
            +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
          );
          return clamp(rgb, 0.0, 1.0);
        }

        float sdDodecahedron(vec3 p, float r) {
          vec3 n1 = normalize(vec3(0.0, 1.0, PHI));
          vec3 n2 = normalize(vec3(1.0, PHI, 0.0));
          vec3 n3 = normalize(vec3(PHI, 0.0, 1.0));

          p = abs(p);
          float d = dot(p, n1);
          d = max(d, dot(p, n2));
          d = max(d, dot(p, n3));
          d = max(d, dot(p, vec3(-n1.x, n1.y, n1.z)));
          d = max(d, dot(p, vec3(n2.x, -n2.y, n2.z)));
          d = max(d, dot(p, vec3(n3.x, n3.y, -n3.z)));
          return (d - r) - 0.065;
        }

        float mapScene(vec3 p) {
          p.xz *= rot(u_time * 0.032 + 0.45);
          p.xy *= rot(u_time * 0.021 - 0.25);
          p.yz *= rot(sin(u_time * 0.028) * 0.28);
          return sdDodecahedron(p, 1.05 * u_scale);
        }

        vec3 calcNormal(vec3 p) {
          vec2 e = vec2(0.006, 0.0);
          return normalize(vec3(
            mapScene(p + e.xyy) - mapScene(p - e.xyy),
            mapScene(p + e.yxy) - mapScene(p - e.yxy),
            mapScene(p + e.yyx) - mapScene(p - e.yyx)
          ));
        }

        float staticGaussNoise(vec2 p) {
          float n1 = fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          float n2 = fract(sin(dot(p + 19.37, vec2(269.5, 183.3))) * 24634.6345);
          float n3 = fract(sin(dot(p + 41.13, vec2(419.2, 371.9))) * 59182.1294);
          return ((n1 + n2 + n3) / 3.0) - 0.5;
        }

        void main() {
          vec2 fc = gl_FragCoord.xy - u_origin;
          vec2 uv = (fc - 0.5 * u_resolution.xy) / min(u_resolution.x, u_resolution.y);

          vec3 ro = vec3(-u_offset * 1.15, 3.8);
          vec3 rd = normalize(vec3(uv - u_offset * 0.45, -1.35));

          float t = 0.0;
          float minDist = 100.0;
          bool hit = false;

          for (int i = 0; i < 44; i++) {
            vec3 p = ro + rd * t;
            float d = mapScene(p);
            minDist = min(minDist, d);
            if (d < 0.005) {
              hit = true;
              break;
            }
            if (t > 8.0) break;
            t += d * 0.9;
          }

          // OKLCH color stops (Hue 26deg crimson for Hero, Chroma 0.0 for Subsections)
          vec3 heroRim       = oklchToSrgb(0.72, 0.19, 26.0);
          vec3 heroHighlight = oklchToSrgb(0.54, 0.17, 25.0);
          vec3 heroMid       = oklchToSrgb(0.32, 0.11, 24.0);
          vec3 heroShadow    = oklchToSrgb(0.10, 0.03, 22.0);

          // Controlled metallic silver-grey stops for sections 2..8 so text stays crisp
          vec3 monoRim       = oklchToSrgb(0.52, 0.0, 0.0);
          vec3 monoHighlight = oklchToSrgb(0.38, 0.0, 0.0);
          vec3 monoMid       = oklchToSrgb(0.22, 0.0, 0.0);
          vec3 monoShadow    = oklchToSrgb(0.08, 0.0, 0.0);

          float halo = exp(-max(minDist, 0.0) * 2.8) * 0.52;
          vec3 col = mix(monoMid, heroMid, u_heroMix) * halo;

          if (hit) {
            vec3 p = ro + rd * t;
            vec3 n = calcNormal(p);
            vec3 viewDir = -rd;

            vec3 keyDir = normalize(vec3(-0.55, 0.80, 0.60));
            vec3 fillDir = normalize(vec3(0.85, -0.30, 0.50));

            vec3 halfKey = normalize(keyDir + viewDir);
            vec3 halfFill = normalize(fillDir + viewDir);

            float diffKey = max(dot(n, keyDir), 0.0);
            float diffFill = max(dot(n, fillDir), 0.0);
            float specKey = pow(max(dot(n, halfKey), 0.0), 22.0);
            float specFill = pow(max(dot(n, halfFill), 0.0), 12.0);
            float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.2);

            float facetTone = clamp(diffKey * 0.62 + diffFill * 0.28, 0.0, 1.0);
            float specTone  = clamp(specKey * 0.85 + specFill * 0.45 + fresnel * 0.75, 0.0, 1.0);

            vec3 heroSurface = mix(heroShadow, heroMid, smoothstep(0.05, 0.65, facetTone));
            heroSurface = mix(heroSurface, heroHighlight, smoothstep(0.55, 0.95, facetTone));
            heroSurface += heroRim * specTone * 0.85;

            vec3 monoSurface = mix(monoShadow, monoMid, smoothstep(0.05, 0.65, facetTone));
            monoSurface = mix(monoSurface, monoHighlight, smoothstep(0.55, 0.95, facetTone));
            monoSurface += monoRim * specTone * 0.80;

            col = mix(monoSurface, heroSurface, u_heroMix);
          }

          // Gentle gamma lift without washing out dark background contrast
          col = pow(max(col, 0.0), vec3(0.88));

          // Předrozmazací šum a clamp: jeho tmavé zkreslení je součástí vzhledu, necháváme ho beze změny.
          // Samotný banding řeší až finální dither (FINAL_FRAGMENT), protože tenhle šum blur zprůměruje pryč.
          float grainA = staticGaussNoise(fc);
          float grainB = staticGaussNoise(fc + vec2(37.0, 91.0));
          float dither = (grainA + grainB) * 0.085;
          col = clamp(col + dither, 0.0, 1.0);

          fragColor = vec4(col, 1.0);
        }
      `;

      // Oddělitelný Gaussův blur. Dva vzorky na krok (lineární filtrování), takže 48 čtení
      // místo 97. Okraj textury je průhledná černá, stejně jako okraj elementu u CSS blur.
      const BLUR_FRAGMENT = `#version 300 es
        precision highp float;

        in vec2 v_uv;
        out vec4 fragColor;

        uniform sampler2D u_tex;
        uniform vec2 u_step;     // posun o 1 texel po ose blur
        uniform float u_sigma;   // σ v texelech

        void main() {
          // Jádro pokrývá 48 texelů na stranu; u větších σ se vzorkuje s rozestupem s.
          float s = max(1.0, u_sigma / 14.0);
          float k = 0.5 / ((u_sigma / s) * (u_sigma / s));

          vec4 acc = texture(u_tex, v_uv);
          float wsum = 1.0;
          for (int j = 0; j < 24; j++) {
            float a = float(2 * j + 1);
            float b = a + 1.0;
            float wa = exp(-k * a * a);
            float wb = exp(-k * b * b);
            float w = wa + wb;
            vec2 o = ((a * wa + b * wb) / w * s) * u_step;
            acc += w * (texture(u_tex, v_uv + o) + texture(u_tex, v_uv - o));
            wsum += 2.0 * w;
          }
          fragColor = acc / wsum;
        }
      `;

      // Zoom 1.12, contrast(1.1) na nepředenásobené barvě, složení přes černé body
      // pozadí a nakonec trojúhelníkový dither před 8bitovým zápisem.
      const FINAL_FRAGMENT = `#version 300 es
        precision highp float;
        precision highp int;

        in vec2 v_uv;
        out vec4 fragColor;

        uniform sampler2D u_tex;
        uniform vec4 u_map;      // (scaleX, scaleY, offsetX, offsetY): element uv -> uv v texuře
        uniform float u_zoom;
        uniform float u_contrast;
        uniform float u_ditherOn;

        uint pcg(uint v) {
          uint st = v * 747796405u + 2891336453u;
          uint w = ((st >> ((st >> 28u) + 4u)) ^ st) * 277803737u;
          return (w >> 22u) ^ w;
        }

        float rnd(uvec2 p, uint seed) {
          return float(pcg(p.x + pcg(p.y + seed))) * (1.0 / 4294967296.0);
        }

        void main() {
          vec2 local = (v_uv - 0.5) / u_zoom + 0.5;
          vec4 t = texture(u_tex, local * u_map.xy + u_map.zw);

          float a = clamp(t.a, 0.0, 1.0);
          vec3 c = a > 1e-5 ? t.rgb / a : vec3(0.0);
          c = clamp((c - 0.5) * u_contrast + 0.5, 0.0, 1.0);
          vec3 outc = c * a;

          uvec2 px = uvec2(gl_FragCoord.xy);
          float tri = rnd(px, 17u) + rnd(px, 4099u) - 1.0;     // trojúhelníkové, ±1 LSB
          outc += (tri * u_ditherOn) / 255.0;

          fragColor = vec4(clamp(outc, 0.0, 1.0), 1.0);
        }
      `;

      function compileShader(type, source) {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      }

      function buildProgram(fragmentSource) {
        const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
        const fs = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
        if (!vs || !fs) return null;
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.bindAttribLocation(prog, 0, 'a_position');
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
        const u = {};
        const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
          const name = gl.getActiveUniform(prog, i).name;
          u[name] = gl.getUniformLocation(prog, name);
        }
        return { prog, u };
      }

      const sceneP = buildProgram(SCENE_FRAGMENT);
      const blurP = buildProgram(BLUR_FRAGMENT);
      const finalP = buildProgram(FINAL_FRAGMENT);

      if (sceneP && blurP && finalP) {
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
          gl.STATIC_DRAW
        );
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        // Mezivýsledky ve float16, aby blur nezaokrouhloval do 8 bitů. Bez podpory
        // vykreslování do float textur spadne na RGBA8 (pořád s ditherem na konci).
        gl.getExtension('EXT_color_buffer_float');
        gl.getExtension('EXT_color_buffer_half_float');

        function makeTarget(w, h, useFloat) {
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (useFloat) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
          } else {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          }
          const fbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
          return { tex, fbo, ok };
        }

        let targets = null;           // [A, B], včetně 1 texelu průhledného okraje
        let sceneW = 0;
        let sceneH = 0;
        let outW = 0;
        let outH = 0;
        let cssW = 1;
        let cssH = 1;
        let dirty = true;

        function disposeTargets() {
          if (!targets) return;
          targets.forEach((t) => {
            gl.deleteTexture(t.tex);
            gl.deleteFramebuffer(t.fbo);
          });
          targets = null;
        }

        function resize() {
          cssW = canvas.clientWidth || window.innerWidth;
          cssH = canvas.clientHeight || window.innerHeight;

          // Scéna zůstává v původním nízkém rozlišení (ten vzhled je zamýšlený).
          const w = Math.max(160, Math.floor(cssW * SCENE_SCALE));
          const h = Math.max(120, Math.floor(cssH * SCENE_SCALE));

          // Finální průchod 1:1 na fyzické pixely, aby dither měl zrno velikosti jednoho pixelu.
          let k = Math.min(window.devicePixelRatio || 1, 2);
          if (cssW * cssH * k * k > MAX_OUTPUT_PIXELS) {
            k = Math.max(1, Math.sqrt(MAX_OUTPUT_PIXELS / (cssW * cssH)));
          }
          const ow = Math.max(1, Math.round(cssW * k));
          const oh = Math.max(1, Math.round(cssH * k));

          if (canvas.width !== ow || canvas.height !== oh) {
            canvas.width = ow;
            canvas.height = oh;
          }
          outW = ow;
          outH = oh;

          if (!targets || w !== sceneW || h !== sceneH) {
            disposeTargets();
            sceneW = w;
            sceneH = h;
            let useFloat = true;
            let a = makeTarget(w + 2, h + 2, true);
            let b = makeTarget(w + 2, h + 2, true);
            if (!a.ok || !b.ok) {
              useFloat = false;
              gl.deleteTexture(a.tex); gl.deleteFramebuffer(a.fbo);
              gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo);
              a = makeTarget(w + 2, h + 2, false);
              b = makeTarget(w + 2, h + 2, false);
            }
            targets = [a, b];
            targets.useFloat = useFloat;
          }
          dirty = true;
        }

        // Přechod blur 48 -> 32 px (a zpět) jako dřív v CSS: 0.9 s, cubic-bezier(0.22, 1, 0.36, 1)
        function cubicBezier(x1, y1, x2, y2) {
          const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
          const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
          const sx = (t) => ((ax * t + bx) * t + cx) * t;
          const sy = (t) => ((ay * t + by) * t + cy) * t;
          const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
          return (x) => {
            if (x <= 0) return 0;
            if (x >= 1) return 1;
            let t = x;
            for (let i = 0; i < 6; i++) {
              const e = sx(t) - x;
              if (Math.abs(e) < 1e-5) return sy(t);
              const d = dx(t);
              if (Math.abs(d) < 1e-6) break;
              t -= e / d;
            }
            let lo = 0, hi = 1;
            t = x;
            for (let i = 0; i < 24; i++) {
              const e = sx(t) - x;
              if (Math.abs(e) < 1e-5) break;
              if (e > 0) hi = t; else lo = t;
              t = (lo + hi) / 2;
            }
            return sy(t);
          };
        }
        const blurEase = cubicBezier(0.22, 1, 0.36, 1);

        let blurFrom = document.body.classList.contains('is-hero') ? BLUR_HERO : BLUR_SECTION;
        let blurTo = blurFrom;
        let blurStart = 0;
        let blurNow = blurFrom;

        function updateBlur(now, snap) {
          const target = document.body.classList.contains('is-hero') ? BLUR_HERO : BLUR_SECTION;
          if (target !== blurTo) {
            blurFrom = blurNow;
            blurTo = target;
            blurStart = now;
          }
          const p = snap ? 1 : Math.min(1, Math.max(0, (now - blurStart) / BLUR_TRANSITION_MS));
          const prev = blurNow;
          blurNow = p >= 1 ? blurTo : blurFrom + (blurTo - blurFrom) * blurEase(p);
          return Math.abs(blurNow - prev) > 1e-3;
        }

        let heroMixCurrent = 1.0;
        let currentPose = { ...DODECA_STATES[0] };
        const startTime = performance.now();

        resize();
        window.addEventListener('resize', resize);
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(canvas);

        function drawFullscreen() {
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        // Rotace na max. 24 fps (je pomalá a rozmazaná o 48 px, rozdíl není vidět).
        // Při přechodu mezi sekcemi se kreslí plynule naplno.
        const FRAME_MS = 1000 / 24;
        let lastFrame = 0;
        let ready = false;
        const perfSamples = [];

        // Pokud ani omezená rotace nestíhá, přepneme na statický režim.
        function watchPerformance(dt) {
          if (lowPower || rmQuery.matches || document.hidden || dt > 3000) return;
          perfSamples.push(dt);
          if (perfSamples.length < 20) return;
          const sample = perfSamples.slice(8);
          const avg = sample.reduce((x, y) => x + y, 0) / sample.length;
          perfSamples.length = 0;
          if (avg > 90) {
            lowPower = true;
            document.documentElement.classList.add('low-power');
            window.__comLowPower = true;
            targetPose = poseFor(activeSection);
            dirty = true;
          } else {
            perfSamples.push(...sample.slice(-8));
          }
        }

        function render(now) {
          const staticMode = isStaticBg();
          const blurMoved = updateBlur(now, lowPower);
          const dMix = heroMixTarget - heroMixCurrent;
          const poseMoving =
            Math.abs(targetPose.x - currentPose.x) > 0.003 ||
            Math.abs(targetPose.y - currentPose.y) > 0.003 ||
            Math.abs(targetPose.scale - currentPose.scale) > 0.003;
          const moving = Math.abs(dMix) > 0.002 || poseMoving || blurMoved;

          if (!staticMode && !moving && !dirty && now - lastFrame < FRAME_MS - 2) {
            requestAnimationFrame(render);
            return;
          }

          const rawDt = lastFrame ? now - lastFrame : 16.7;
          const dt = Math.min(100, rawDt);
          // původní krok na snímek při 60 fps, přepočtený na skutečný čas
          const step = (f) => 1 - Math.pow(1 - f, dt / 16.667);
          lastFrame = now;
          if (ready) watchPerformance(rawDt);

          if (staticMode) {
            // statický režim: žádný pohyb, mění se jen barva; když je ustáleno, nekreslí se
            currentPose.x = targetPose.x;
            currentPose.y = targetPose.y;
            currentPose.scale = targetPose.scale;
            if (lowPower) heroMixCurrent = heroMixTarget;
            else heroMixCurrent += dMix * step(0.035);
            if (Math.abs(dMix) < 0.002 && !dirty && !blurMoved) {
              requestAnimationFrame(render);
              return;
            }
          } else {
            heroMixCurrent += dMix * step(0.035);
            currentPose.x += (targetPose.x - currentPose.x) * step(0.028);
            currentPose.y += (targetPose.y - currentPose.y) * step(0.028);
            currentPose.scale += (targetPose.scale - currentPose.scale) * step(0.028);
          }
          dirty = false;

          const TW = sceneW + 2;
          const TH = sceneH + 2;
          const [A, B] = targets;

          // 1) scéna do A (1 texel průhledného okraje kolem)
          gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo);
          gl.viewport(0, 0, TW, TH);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.viewport(1, 1, sceneW, sceneH);
          gl.useProgram(sceneP.prog);
          gl.uniform1f(sceneP.u.u_time, staticMode ? 0 : (now - startTime) * 0.001);
          gl.uniform2f(sceneP.u.u_resolution, sceneW, sceneH);
          gl.uniform2f(sceneP.u.u_origin, 1, 1);
          gl.uniform1f(sceneP.u.u_heroMix, heroMixCurrent);
          gl.uniform2f(sceneP.u.u_offset, currentPose.x, currentPose.y);
          gl.uniform1f(sceneP.u.u_scale, currentPose.scale);
          drawFullscreen();

          // 2) horizontální blur A -> B, 3) vertikální blur B -> A
          // σ v CSS px -> σ v texelech scény (po ose x a y zvlášť)
          const sigmaX = blurNow * (sceneW / cssW);
          const sigmaY = blurNow * (sceneH / cssH);
          gl.useProgram(blurP.prog);
          gl.activeTexture(gl.TEXTURE0);
          gl.uniform1i(blurP.u.u_tex, 0);
          gl.viewport(0, 0, TW, TH);

          gl.bindFramebuffer(gl.FRAMEBUFFER, B.fbo);
          gl.bindTexture(gl.TEXTURE_2D, A.tex);
          gl.uniform2f(blurP.u.u_step, 1 / TW, 0);
          gl.uniform1f(blurP.u.u_sigma, sigmaX);
          drawFullscreen();

          gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo);
          gl.bindTexture(gl.TEXTURE_2D, B.tex);
          gl.uniform2f(blurP.u.u_step, 0, 1 / TH);
          gl.uniform1f(blurP.u.u_sigma, sigmaY);
          drawFullscreen();

          // 4) zoom + contrast + dither do canvasu
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, outW, outH);
          gl.useProgram(finalP.prog);
          gl.bindTexture(gl.TEXTURE_2D, A.tex);
          gl.uniform1i(finalP.u.u_tex, 0);
          gl.uniform4f(finalP.u.u_map, sceneW / TW, sceneH / TH, 1 / TW, 1 / TH);
          gl.uniform1f(finalP.u.u_zoom, ZOOM);
          gl.uniform1f(finalP.u.u_contrast, CONTRAST);
          gl.uniform1f(finalP.u.u_ditherOn, 1);
          drawFullscreen();

          if (!ready) {
            ready = true;
            canvas.classList.add('is-ready');
          }
          requestAnimationFrame(render);
        }

        requestAnimationFrame(render);
      }
    }
  }
  }
  queueStart(initBackground);
  /* ------------------------------------------------------------------------
       6. FLOW & PCD CANVAS VISUALIZATIONS (STACKED FULL-BLEED, RETINA SHARP)
       ------------------------------------------------------------------------ */
    function initComVisualizations() {
      const RED = '223,23,23';     // --accent (#DF1717)
      const RED_L = '246,86,86';   // --accent-l (#F65656)
      const CREAM = '235,231,224'; // --color-grey-l (#EBE7E0)
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      function rng(seed) {
        let s = seed >>> 0;
        return function () {
          s = (s * 1664525 + 1013904223) >>> 0;
          return s / 4294967296;
        };
      }

      function glow(cx, x, y, r, rgb, a) {
        if (!Number.isFinite(r) || r <= 0) return;
        const g = cx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
        g.addColorStop(1, 'rgba(' + rgb + ',0)');
        cx.fillStyle = g;
        cx.beginPath();
        cx.arc(x, y, r, 0, 6.283);
        cx.fill();
      }

      function flowPrep(W, H, cv) {
        const mode = (cv && cv.dataset.case) || 'free';
        const zoneType = (cv && cv.dataset.zone) || 'pain';
        const isDesktop = window.innerWidth > 960;
        const R = rng(23);

        const section = cv && cv.closest('.lp-section');
        const band = section && section.querySelector('.viz-band');

        let z;
        if (band && cv) {
          const cvRect = cv.getBoundingClientRect();
          const bRect = band.getBoundingClientRect();
          if (bRect.width > 20 && cvRect.width > 20) {
            const x0 = bRect.left - cvRect.left;
            const y0 = bRect.top - cvRect.top;
            const w = Math.max(160, bRect.width);
            const h = Math.max(140, bRect.height);
            z = { x0, y0, x1: x0 + w, y1: y0 + h, w, h };
          }
        }

        if (!z) {
          const w = isDesktop ? Math.min(780, W * 0.56) : Math.max(160, W - 40);
          const h = isDesktop ? 250 : 210;
          const x0 = (W - w) * 0.5;
          const y0 = (H - h) * 0.5;
          z = { x0, y0, x1: x0 + w, y1: y0 + h, w, h };
        }

        // Velkorysé měřítko uzlů, záře a částic jako v původním návrhu
        const refW = zoneType === 'level' ? 760 : 560;
        const sc = isDesktop
          ? Math.max(0.9, Math.min(1.32, z.w / refW))
          : Math.max(0.72, Math.min(1.0, z.w / 420));

        function P(u, v) {
          if (zoneType === 'level') {
            const uPad = isDesktop ? 0.01 : 0.04;
            const uSpan = isDesktop ? 0.84 : 0.90;
            return [
              z.x0 + z.w * (uPad + u * uSpan),
              z.y0 + z.h * (0.06 + v * 0.88)
            ];
          }
          const uPad = isDesktop ? 0.04 : 0.04;
          const uSpan = isDesktop ? 0.92 : 0.90;
          return [
            z.x0 + z.w * (uPad + u * uSpan),
            z.y0 + z.h * (0.08 + v * 0.78)
          ];
        }

        const N = {
          M: [0.04, 0.5],
          R: [0.28, 0.5],
          V0: [0.54, 0.16],
          V1: [0.54, 0.5],
          V2: [0.54, 0.84]
        };
        const tv = [0.04, 0.22, 0.4, 0.6, 0.78, 0.96];
        tv.forEach((v, i) => {
          N['T' + i] = [0.84, v];
        });

        const E = [];
        const EI = {};

        function edge(a, b) {
          const A = N[a], B = N[b], um = (A[0] + B[0]) / 2, pts = [];
          let len = 0;
          for (let i = 0; i <= 24; i++) {
            const s = i / 24, m = 1 - s;
            const u = m * m * m * A[0] + 3 * m * m * s * um + 3 * m * s * s * um + s * s * s * B[0];
            const v = m * m * m * A[1] + 3 * m * m * s * A[1] + 3 * m * s * s * B[1] + s * s * s * B[1];
            const p = P(u, v);
            if (i) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
            pts.push(p);
          }
          EI[a + '-' + b] = E.length;
          E.push({ a, b, pts, len });
        }

        edge('M', 'R');
        ['V0', 'V1', 'V2'].forEach((v) => edge('R', v));
        const VT = { V0: [0, 1, 2], V1: [2, 3], V2: [3, 4, 5] };
        Object.keys(VT).forEach((v) => VT[v].forEach((t) => edge(v, 'T' + t)));

        const mPos = P(N.M[0], N.M[1]);
        const leadIn = [[0, mPos[1]], mPos];
        const leadOuts = tv.map((v) => {
          const tPos = P(0.84, v);
          return [tPos, [W, tPos[1]]];
        });

        function at(e, s) {
          const f = Math.max(0, Math.min(0.9999, s)) * 24;
          const i = Math.floor(f), k = f - i, a = e.pts[i], b = e.pts[i + 1];
          return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        }

        const st = {
          nl: !!(cv && cv.dataset.labels === '0'),
          mode, sc, z, W, H, P, N, E, EI, at, R,
          leadIn, leadOuts,
          ps: [], clotS: 0.62, stallS: 0.6, clk: 0, last: null,
          speed: Math.max(320, z.w) / 4800
        };
        st.good = [EI['M-R'], EI['R-V1'], EI['V1-T3']];

        function route() {
          const v = ['V0', 'V1', 'V2'][Math.floor(R() * 3)];
          const ts = VT[v];
          const t = ts[Math.floor(R() * ts.length)];
          return [EI['M-R'], EI['R-' + v], EI[v + '-T' + t]];
        }

        st.newHot = function (h) {
          let c;
          do { c = Math.floor(R() * E.length); } while (st.good.indexOf(c) > -1);
          h.e = c; h.s = 0.3 + R() * 0.4; h.age = 0; h.life = 2200 + R() * 2600;
          return h;
        };
        st.bursts = [];
        st.hot = mode === 'fog' ? [0, 1, 2].map(() => { const h = st.newHot({}); h.age = R() * h.life; return h; }) : [];
        st.spawn = function (p, warm) {
          p.good = mode === 'fog' && R() < 0.34;
          p.r = p.good ? st.good.slice() : route();
          p.k = 0; p.s = warm ? R() : 0; p.sp = 0.7 + R() * 0.6; p.q = R(); p.st = 'go'; p.life = 0; p.exit = false;
          p.pass = mode === 'clot' ? R() < 0.18 : mode === 'loop' ? R() < 0.2 : mode === 'one' ? R() < 0.12 : mode === 'scatter' ? R() < 0.14 : mode === 'stall' ? R() < 0.1 : mode === 'astray' ? R() < 0.12 : true;
          p.derail = mode === 'fog' && !p.good && R() < 0.75;
          p.dk = 1 + Math.floor(R() * 2);
          p.ds = 0.15 + R() * 0.7;
          if (warm) p.k = Math.floor(R() * 3);
        };

        for (let j = 0; j < 160; j++) { const p = {}; st.spawn(p, true); st.ps.push(p); }
        for (let w = 0; w < 260; w++) flowStep(st, 33);
        return st;
      }

      function flowStep(st, dt) {
        st.clk += dt;
        const R = st.R, E = st.E, m = st.mode;
        st.hot.forEach((h) => { h.age += dt; if (h.age > h.life) st.newHot(h); });
        st.bursts.forEach((b) => { b.age += dt; });
        st.bursts = st.bursts.filter((b) => b.age < b.life);

        st.ps.forEach((p) => {
          if (p.st === 'off') {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (!p.exit) {
              p.vx *= 0.992;
              p.vy = p.vy * 0.992 + (p.g || 0) * dt;
            }
            p.life -= dt;
            if (p.life < 0 || p.x > st.W + 24) st.spawn(p);
            return;
          }
          if (p.st === 'stuck' || p.st === 'orbit') {
            p.life -= dt;
            if (p.st === 'orbit') p.ang += dt * 0.0024 * p.sp;
            if (p.life < 0) {
              if (m === 'one' && p.st === 'orbit' && R() < 0.42) {
                const c = st.P(st.N.R[0], st.N.R[1]), rr = (16 + p.q * 38) * st.sc;
                const x = c[0] + Math.cos(p.ang) * rr, y = c[1] + Math.sin(p.ang) * rr * 0.8;
                const ox = Math.cos(p.ang), oy = Math.sin(p.ang);
                p.st = 'off'; p.exit = false; p.x = x; p.y = y;
                if (R() < 0.5) {
                  p.vx = ox * st.speed * 0.5; p.vy = oy * st.speed * 0.3 - st.speed * 0.2; p.g = st.speed * 0.0016; p.life = p.L0 = 1400 + R() * 900;
                } else {
                  st.bursts.push({ x, y, age: 0, life: 650 });
                  p.vx = ox * st.speed * 1.6; p.vy = oy * st.speed * 1.6; p.g = 0; p.life = p.L0 = 320 + R() * 220;
                }
                return;
              }
              st.spawn(p);
            }
            return;
          }
          const e = E[p.r[p.k]];
          if (!e) { st.spawn(p); return; }
          let mult = 1;
          const s0 = p.s;
          if (m === 'one' && p.k === 0) mult = 1 - 0.35 * p.s;
          p.s += dt * st.speed * p.sp * mult / e.len;

          if (m === 'fog' && !p.good) {
            if (p.derail && p.k === p.dk && p.s >= p.ds) {
              const a = st.at(e, p.s), b = st.at(e, Math.min(1, p.s + 0.03));
              const dx = b[0] - a[0], dy = b[1] - a[1];
              const an = Math.atan2(dy, dx) + (R() < 0.5 ? -1 : 1) * (0.55 + R() * 0.9);
              const v = st.speed * p.sp * 1.1;
              p.st = 'off'; p.exit = false; p.x = a[0]; p.y = a[1]; p.vx = Math.cos(an) * v; p.vy = Math.sin(an) * v; p.life = p.L0 = 900 + R() * 1100;
              return;
            }
            for (let hi = 0; hi < st.hot.length; hi++) {
              const h = st.hot[hi];
              if (p.r[p.k] === h.e && s0 < h.s && p.s >= h.s && R() < 0.75) {
                p.s = h.s - p.q * 0.05; p.st = 'stuck'; p.life = 700 + R() * 1500;
                return;
              }
            }
          }
          if (m === 'stall' && p.k === 2 && !p.pass) {
            const sp2 = st.stallS - p.q * 0.18;
            if (p.s >= sp2) { p.s = sp2; p.st = 'stuck'; p.life = 1600 + R() * 3000; return; }
          }
          if (m === 'clot' && p.k === 0 && !p.pass) {
            const stop = st.clotS - p.q * 0.16;
            if (p.s >= stop) { p.s = stop; p.st = 'stuck'; p.life = 1500 + R() * 3500; return; }
          }
          if (p.s >= 1) {
            p.s = 0; p.k++;
            if (m === 'one' && p.k === 1 && !p.pass) { p.st = 'orbit'; p.ang = R() * 6.28; p.life = 2200 + R() * 3200; p.c = 'R'; return; }
            if (m === 'astray' && p.k === 2 && !p.pass) {
              const nk = E[p.r[1]].b, nd = st.N[nk], dv = nk === 'V0' ? -1 : nk === 'V2' ? 1 : -0.55;
              const a0 = st.P(nd[0], nd[1]), a1 = st.P(nd[0] + 0.025, nd[1] + dv * 0.05);
              const ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]) + (p.q - 0.5) * 0.07;
              const v3 = st.speed * p.sp * 1.15;
              p.st = 'off'; p.exit = false; p.x = a0[0]; p.y = a0[1]; p.vx = Math.cos(ang) * v3; p.vy = Math.sin(ang) * v3; p.g = 0; p.life = p.L0 = 2600 + R() * 900;
              return;
            }
            if (m === 'scatter' && p.k === 2 && !p.pass) {
              const c0 = st.P(st.N[E[p.r[1]].b][0], st.N[E[p.r[1]].b][1]);
              const an2 = R() * 6.283, v2 = st.speed * (0.18 + R() * 0.32);
              p.st = 'off'; p.exit = false; p.x = c0[0] + Math.cos(an2) * 6 * st.sc; p.y = c0[1] + Math.sin(an2) * 6 * st.sc;
              p.vx = Math.cos(an2) * v2; p.vy = Math.sin(an2) * v2; p.g = 0; p.life = p.L0 = 1500 + R() * 1600;
              return;
            }
            if (m === 'loop' && p.k === 2 && !p.pass) { p.st = 'orbit'; p.ang = R() * 6.28; p.life = 2500 + R() * 3000; p.c = E[p.r[1]].b; return; }
            if (p.k >= p.r.length) {
              // Částice po průchodu uzlem T plynule pokračují po vodorovné lince k pravému okraji
              const lastEdge = E[p.r[p.r.length - 1]];
              const exitPt = lastEdge.pts[lastEdge.pts.length - 1];
              const vOut = st.speed * p.sp * 1.05;
              const remDist = Math.max(120, st.W - exitPt[0]);
              p.st = 'off';
              p.exit = true;
              p.x = exitPt[0];
              p.y = exitPt[1];
              p.vx = vOut;
              p.vy = 0;
              p.g = 0;
              p.life = p.L0 = (remDist / Math.max(0.02, vOut)) * (0.75 + R() * 0.35);
            }
          }
        });
      }

      function flow(cx, W, H, t, st, q) {
        const dt = st.last == null ? 0 : Math.min(80, Math.max(0, t - st.last));
        st.last = t;
        if (dt) flowStep(st, dt);

        cx.setTransform(q, 0, 0, q, 0, 0);
        cx.clearRect(0, 0, W, H);

        const sc = st.sc, m = st.mode, E = st.E, N = st.N, P = st.P, z = st.z;
        const pul = 0.5 + 0.5 * Math.sin(st.clk * 0.003);
        function np(k) { return P(N[k][0], N[k][1]); }

        // 1. Zář v aktivní zóně
        if (m === 'clot') { const c = st.at(E[0], st.clotS); glow(cx, c[0], c[1], 145 * sc * (1 + 0.08 * pul), RED, 0.18); }
        if (m === 'loop') { const v = np('V1'); glow(cx, v[0], v[1], 240 * sc, RED, 0.10); }
        if (m === 'one') { const r = np('R'); glow(cx, r[0], r[1], 230 * sc * (1 + 0.1 * pul), RED, 0.17); }
        if (m === 'fog') { st.hot.forEach((h) => { const hp = st.at(E[h.e], h.s), k = Math.sin(Math.PI * Math.min(1, h.age / h.life)); glow(cx, hp[0], hp[1], 130 * sc, RED, 0.13 * k); }); }
        if (m === 'free') { const f = np('V1'); glow(cx, f[0], f[1], 260 * sc, RED, 0.07); }
        if (m === 'astray') { ['V0', 'V1', 'V2'].forEach((k) => { const v = np(k); glow(cx, v[0], v[1], 120 * sc, RED, 0.07); }); }
        if (m === 'scatter') { ['V0', 'V1', 'V2'].forEach((k) => { const v = np(k); glow(cx, v[0], v[1], 150 * sc * (1 + 0.08 * pul), RED, 0.09); }); }
        if (m === 'stall') { const sv = st.at(E[st.EI['V1-T3']], st.stallS); glow(cx, sv[0], sv[1], 260 * sc * (1 + 0.06 * pul), RED, 0.11); }

        function weak(e) {
          if (m === 'clot') return e !== E[0];
          if (m === 'loop') return e.a.charAt(0) === 'V' || e.a.charAt(0) === 'T';
          if (m === 'one') return e !== E[0];
          if (m === 'scatter') return e.a.charAt(0) === 'V' || e.a.charAt(0) === 'T';
          if (m === 'stall') return e.a.charAt(0) === 'T';
          if (m === 'astray') return e.a.charAt(0) === 'V' || e.a.charAt(0) === 'T';
          return false;
        }

        // 2. Přívodní a výstupní linky od kraje do kraje obrazovky
        cx.save();
        cx.lineCap = 'round';
        cx.lineWidth = Math.max(1, sc * 0.9);

        const inEndX = Math.max(1, st.leadIn[1][0]);
        const inGrad = cx.createLinearGradient(0, 0, inEndX, 0);
        inGrad.addColorStop(0, 'rgba(' + CREAM + ', 0.04)');
        inGrad.addColorStop(0.65, 'rgba(' + CREAM + ', 0.12)');
        inGrad.addColorStop(1, 'rgba(' + CREAM + ', 0.22)');
        cx.strokeStyle = inGrad;
        cx.beginPath();
        cx.moveTo(st.leadIn[0][0], st.leadIn[0][1]);
        cx.lineTo(st.leadIn[1][0], st.leadIn[1][1]);
        cx.stroke();

        const outStartX = st.leadOuts[0][0][0];
        const outWeak = m !== 'free';
        const outStartAlpha = outWeak ? 0.09 : 0.22;
        const outEndAlpha = outWeak ? 0.02 : 0.05;
        const outGrad = cx.createLinearGradient(outStartX, 0, Math.max(outStartX + 1, W), 0);
        outGrad.addColorStop(0, 'rgba(' + CREAM + ', ' + outStartAlpha + ')');
        outGrad.addColorStop(1, 'rgba(' + CREAM + ', ' + outEndAlpha + ')');
        cx.strokeStyle = outGrad;
        st.leadOuts.forEach((pts) => {
          cx.beginPath();
          cx.moveTo(pts[0][0], pts[0][1]);
          cx.lineTo(pts[1][0], pts[1][1]);
          cx.stroke();
        });
        cx.restore();

        // 3. Vnitřní hrany
        cx.lineCap = 'round';
        E.forEach((e, ei) => {
          const wk = weak(e), thick = (m === 'one' && e === E[0]) || (m === 'fog' && st.good.indexOf(ei) > -1);
          cx.strokeStyle = 'rgba(' + CREAM + ',' + (wk ? 0.09 : thick ? 0.32 : 0.22) + ')';
          cx.lineWidth = (thick ? 2.4 : 1) * Math.max(1, sc * 0.9);
          cx.beginPath();
          e.pts.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])));
          cx.stroke();
        });

        if (m === 'clot') {
          cx.strokeStyle = 'rgba(' + RED + ',0.38)';
          cx.lineWidth = 2.4 * sc;
          cx.beginPath();
          const e0 = E[0];
          for (let i = 0; i <= 24 * st.clotS; i++) {
            const p = e0.pts[i];
            i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]);
          }
          cx.stroke();
        }

        // 4. Uzly
        Object.keys(N).forEach((k) => {
          const p = np(k), r = (k === 'M' || k === 'R' ? 4.4 : 3.4) * sc;
          const dim = (m === 'clot' && k !== 'M') || ((m === 'loop' || m === 'scatter' || m === 'stall' || m === 'astray') && k.charAt(0) === 'T') || (m === 'one' && k !== 'M' && k !== 'R');
          cx.fillStyle = '#070505';
          cx.strokeStyle = 'rgba(' + CREAM + ',' + (dim ? 0.2 : 0.58) + ')';
          cx.lineWidth = 1.25;
          cx.beginPath();
          cx.arc(p[0], p[1], r, 0, 6.283);
          cx.fill();
          cx.stroke();
        });

        // 5. Částice s plynulým dozvukem směrem k okraji
        cx.save();
        cx.globalCompositeOperation = 'lighter';
        st.ps.forEach((p) => {
          let pos;
          const e = E[p.r[p.k]];
          if (p.st === 'off') {
            pos = [p.x, p.y];
          } else if (p.st === 'orbit') {
            const c = np(p.c), rr = (m === 'one' ? 16 + p.q * 38 : 14 + p.q * 16) * sc;
            pos = [c[0] + Math.cos(p.ang) * rr, c[1] + Math.sin(p.ang) * rr * 0.8];
          } else {
            if (!e) return;
            pos = st.at(e, p.s);
            if (p.st === 'stuck') {
              pos = [pos[0] + Math.sin(st.clk * 0.01 + p.q * 50) * 1.2 * sc, pos[1] + Math.cos(st.clk * 0.012 + p.q * 30) * 1.2 * sc];
            }
          }

          const edgeFade = pos[0] > W - 140 ? Math.max(0, (W - pos[0]) / 140) : 1;
          const dyOut = Math.max(0, z.y0 - pos[1], pos[1] - z.y1);
          const vertFade = dyOut > 0 ? Math.max(0.2, 1 - dyOut / (140 * sc)) : 1;

          const down = (m === 'clot' && p.k > 0) || (m === 'loop' && p.k > 1 && p.st === 'go') || (m === 'one' && p.k > 0 && p.st === 'go') || (m === 'scatter' && p.k > 1 && p.st === 'go') || (m === 'stall' && p.k > 2 && p.st === 'go');
          const baseA = down
            ? 0.42
            : p.st === 'off'
              ? p.exit
                ? (down ? 0.42 : 0.88) * Math.min(1, 1.4 * Math.max(0, p.life / p.L0))
                : (m === 'astray' ? 0.9 * Math.min(1, 2.2 * Math.max(0, p.life / p.L0)) : 0.85 * Math.max(0, p.life / p.L0))
              : 0.92;
          const a = baseA * edgeFade * vertFade;
          if (a <= 0.01) return;

          if (p.st === 'off' && !p.exit) {
            const vl = Math.hypot(p.vx, p.vy) || 1, tl = (m === 'astray' ? 34 : 18) * sc;
            cx.strokeStyle = 'rgba(' + RED_L + ',' + (a * (m === 'astray' ? 0.55 : 0.35)).toFixed(3) + ')';
            cx.lineWidth = 1.2 * sc;
            cx.beginPath();
            cx.moveTo(pos[0], pos[1]);
            cx.lineTo(pos[0] - (p.vx / vl) * tl, pos[1] - (p.vy / vl) * tl);
            cx.stroke();
          }
          cx.fillStyle = 'rgba(' + RED + ',' + (a * 0.17).toFixed(3) + ')';
          cx.beginPath();
          cx.arc(pos[0], pos[1], 5.6 * sc, 0, 6.283);
          cx.fill();
          cx.fillStyle = 'rgba(' + RED_L + ',' + a.toFixed(3) + ')';
          cx.beginPath();
          cx.arc(pos[0], pos[1], 1.7 * sc, 0, 6.283);
          cx.fill();
        });
        cx.restore();

        st.bursts.forEach((b) => {
          const k = b.age / b.life, rr = (3 + 16 * k) * sc, a = (1 - k) * 0.5;
          cx.strokeStyle = 'rgba(' + RED + ',' + a.toFixed(3) + ')';
          cx.lineWidth = 1;
          cx.beginPath();
          cx.arc(b.x, b.y, rr, 0, 6.283);
          cx.stroke();
          for (let j = 0; j < 4; j++) {
            const an = j * 1.571 + b.x * 0.01, r1 = rr * 0.6, r2 = rr * 1.25;
            cx.beginPath();
            cx.moveTo(b.x + Math.cos(an) * r1, b.y + Math.sin(an) * r1);
            cx.lineTo(b.x + Math.cos(an) * r2, b.y + Math.sin(an) * r2);
            cx.stroke();
          }
        });

        if (m === 'fog') {
          st.hot.forEach((h) => {
            const hp = st.at(E[h.e], Math.min(1, h.s + 0.02)), k = Math.sin(Math.PI * Math.min(1, h.age / h.life));
            if (k < 0.05) return;
            cx.save();
            cx.globalAlpha = k;
            cx.shadowColor = 'rgba(' + RED + ',0.9)';
            cx.shadowBlur = 12 * sc;
            cx.fillStyle = '#120707';
            cx.strokeStyle = 'rgba(' + CREAM + ',0.5)';
            cx.lineWidth = 1.2;
            cx.beginPath();
            cx.arc(hp[0], hp[1], 4.5 * sc, 0, 6.283);
            cx.fill();
            cx.stroke();
            cx.restore();
          });
        }

        if (m === 'clot') {
          const c2 = st.at(E[0], st.clotS + 0.02);
          cx.save();
          cx.shadowColor = 'rgba(' + RED + ',0.9)';
          cx.shadowBlur = 18 * sc;
          cx.fillStyle = '#120707';
          cx.strokeStyle = 'rgba(' + CREAM + ',0.55)';
          cx.lineWidth = 1.4;
          cx.beginPath();
          cx.arc(c2[0], c2[1], 7 * sc, 0, 6.283);
          cx.fill();
          cx.stroke();
          cx.restore();
        }

        // 6. Popisky uzlů v Sekci 3
        if (st.nl) return;
        const isNarrow = z.w < 440;
        const fontPx = isNarrow ? 11 : Math.round(13 * Math.max(0.95, sc * 0.92));
        cx.fillStyle = 'rgba(' + CREAM + ',0.82)';
        cx.font = fontPx + 'px "Geist Mono", ui-monospace, monospace';
        cx.textAlign = 'center';
        const qMark = m === 'one' ? ' ?' : '';
        const L = [['M', 'MAJITEL'], ['R', 'ŘEDITEL'], ['V2', 'VEDENÍ' + qMark], ['T5', 'TÝM' + qMark]];
        L.forEach((l) => {
          const p = np(l[0]);
          const dy = (m === 'one' && l[0] === 'R' ? -56 : l[0] === 'V2' ? 34 : 24) * sc;
          cx.fillText(l[1], p[0], p[1] + dy);
        });
      }

      const LIB = { flow: { d: flow, p: flowPrep } };
      let items = [];

      function setup(cv) {
        const k = cv.dataset.viz, lib = LIB[k];
        if (!lib) return;
        const section = cv.closest('.lp-section');
        const band = section && section.querySelector('.viz-band');
        const it = { cv, cx: cv.getContext('2d'), lib, W: 0, H: 0, q: 1, zKey: '', s: null, on: true, t0: 4200 };

        function size(force) {
          const r = cv.getBoundingClientRect();
          const b = band ? band.getBoundingClientRect() : r;
          const q = Math.min(window.devicePixelRatio || 1, 2);
          const newW = Math.max(2, Math.round(r.width));
          const newH = Math.max(2, Math.round(r.height));
          const newZKey = [
            Math.round(b.left - r.left),
            Math.round(b.top - r.top),
            Math.round(b.width),
            Math.round(b.height)
          ].join(':');

          if (!force && newW === it.W && newH === it.H && q === it.q && newZKey === it.zKey && it.s) return;

          it.W = newW;
          it.H = newH;
          it.q = q;
          it.zKey = newZKey;
          cv.width = Math.round(newW * q);
          cv.height = Math.round(newH * q);
          it.s = lib.p ? lib.p(it.W, it.H, cv) : null;
          it.lib.d(it.cx, it.W, it.H, it.t0, it.s, it.q);
        }

        it.size = size;
        if ('ResizeObserver' in window) {
          const ro = new ResizeObserver(() => size(false));
          ro.observe(cv);
          if (band) ro.observe(band);
        } else {
          window.addEventListener('resize', () => size(false));
        }
        if ('IntersectionObserver' in window) {
          new IntersectionObserver((es) => { it.on = es[0].isIntersecting; }, { threshold: 0.05 }).observe(cv);
        }
        size(true);
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => size(true));
        }
        items.push(it);
      }

      function scan() {
        document.querySelectorAll('canvas.viz').forEach((cv) => {
          if (cv.dataset.vizOn) return;
          cv.dataset.vizOn = '1';
          setup(cv);
        });
      }

      window.CoMViz = {
        scan,
        refresh(cv) {
          items.forEach((it) => { if (it.cv === cv) it.size(true); });
        }
      };

      scan();
      if (reduceMotion) return;

      let last = 0;
      (function loop(t) {
        if (t - last > 33 && !window.__comLowPower) {
          last = t;
          items = items.filter((it) => it.cv.isConnected);
          items.forEach((it) => {
            if (!it.on) return;
            it.t0 += 33;
            it.lib.d(it.cx, it.W, it.H, it.t0, it.s, it.q);
          });
        }
        requestAnimationFrame(loop);
      })(0);
    }
    queueStart(initComVisualizations);

    // Fotky týmu a loga se nejdřív nenačítají (loading="lazy"). Až je klid, doběhnou na pozadí,
    // aby se při přechodu na sekci nečekalo na načtení.
    queueStart(() => {
      document.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
    });

    // ?debug: diagnostický panel dole (rozměry viewportu, přetékající prvky, režim pozadí).
    // Slouží k ladění na zařízeních, kde layout nejde reprodukovat. Bez ?debug se nespustí.
    if (/[?&]debug(=|&|$)/.test(location.search)) {
      const box = document.createElement('pre');
      box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9999;margin:0;padding:8px;' +
        'background:rgba(0,0,0,.85);color:#0f0;font:11px/1.35 monospace;white-space:pre-wrap;pointer-events:none';
      document.body.appendChild(box);
      const unitPx = (u) => {
        const d = document.createElement('div');
        d.style.cssText = 'position:absolute;visibility:hidden;width:1px;height:100' + u;
        document.body.appendChild(d);
        const h = d.offsetHeight;
        d.remove();
        return h;
      };
      const update = () => {
        const de = document.documentElement;
        const vv = window.visualViewport;
        const wide = [];
        document.querySelectorAll('body *').forEach((e) => {
          const r = e.getBoundingClientRect();
          if (r.width && (r.right > window.innerWidth + 1 || r.left < -1)) {
            const cn = e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className;
            wide.push(e.tagName.toLowerCase() + '.' + String(cn).slice(0, 28) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
          }
        });
        const cv = document.getElementById('dodecahedron-canvas');
        const cr = cv ? cv.getBoundingClientRect() : { width: 0, height: 0, top: 0 };
        box.textContent = [
          'inner ' + window.innerWidth + 'x' + window.innerHeight + '  visual ' + (vv ? Math.round(vv.width) + 'x' + Math.round(vv.height) + ' @' + vv.scale.toFixed(2) : '-') + '  dpr ' + window.devicePixelRatio,
          'scrollW ' + de.scrollWidth + ' / clientW ' + de.clientWidth + '  scrollX ' + Math.round(window.scrollX),
          'svh ' + unitPx('svh') + '  dvh ' + unitPx('dvh') + '  lvh ' + unitPx('lvh'),
          'canvas ' + Math.round(cr.width) + 'x' + Math.round(cr.height) + ' top ' + Math.round(cr.top) + ' ' + (cv && cv.classList.contains('is-ready') ? 'ready' : 'not-ready'),
          'bg: ' + (de.classList.contains('no-webgl') ? 'FALLBACK' : 'webgl') + '  lowPower ' + lowPower + '  html.' + de.className,
          'overflow (' + wide.length + '): ' + wide.slice(0, 4).join(' | ')
        ].join('\n');
      };
      update();
      window.setInterval(update, 500);
    }

    runStartQueue();
});
