/* ═══════════════════════════════════════════
   CANVAS PRINT — Main JavaScript
   ═══════════════════════════════════════════ */

// ════════════════════════════════
// CAMPAIGN CONFIG — chỉnh tại đây
// ════════════════════════════════
const CAMPAIGN_CONFIG = {
  active: true,                          // true = hiện campaign, false = hiện product
  title: "FLASH SALE\nIN LY NHỰA",
  subtitle: "Giảm 30% đơn từ 1.000 ly — chỉ trong 72 giờ",
  endTime: new Date(Date.now() + 72 * 60 * 60 * 1000), // 72 giờ từ bây giờ
  ctaText: "Đặt ngay — ưu đãi có hạn",
  ctaLink: "#contact"
};

// ════════════════════════════════
// GSAP SETUP
// ════════════════════════════════
gsap.registerPlugin(ScrollTrigger);

// ════════════════════════════════
// CUSTOM CURSOR
// ════════════════════════════════
(function initCursor() {
  const dot  = document.getElementById('cursorDot');
  const ring = document.getElementById('cursorRing');
  if (!dot || !ring) return;

  let mx = 0, my = 0, rx = 0, ry = 0;

  document.addEventListener('mousemove', e => {
    mx = e.clientX; my = e.clientY;
    dot.style.left  = mx + 'px';
    dot.style.top   = my + 'px';
  });

  (function follow() {
    rx += (mx - rx) * 0.12;
    ry += (my - ry) * 0.12;
    ring.style.left = rx + 'px';
    ring.style.top  = ry + 'px';
    requestAnimationFrame(follow);
  })();

  // Hide on mobile
  if ('ontouchstart' in window) {
    dot.style.display = 'none';
    ring.style.display = 'none';
    document.body.style.cursor = 'auto';
  }
})();

// ════════════════════════════════
// CAMPAIGN LOGIC
// ════════════════════════════════
(function initCampaign() {
  const heroCampaign = document.getElementById('heroCampaign');
  const heroDefault  = document.getElementById('heroDefault');

  if (CAMPAIGN_CONFIG.active) {
    heroCampaign.style.display = 'flex';
    heroCampaign.style.flexDirection = 'column';
    heroCampaign.style.alignItems = 'center';
    heroDefault.style.display  = 'none';

    // Apply campaign content
    const titleEl = document.getElementById('campaignTitle');
    const subEl   = document.getElementById('campaignSub');
    if (titleEl) titleEl.innerHTML = CAMPAIGN_CONFIG.title.replace('\n', '<br>');
    if (subEl)   subEl.textContent = CAMPAIGN_CONFIG.subtitle;

    // Countdown
    startCountdown(CAMPAIGN_CONFIG.endTime);

    // Hero layout fix for campaign
    const hero = document.getElementById('hero');
    if (hero) {
      hero.style.gridTemplateColumns = '1fr';
      hero.style.textAlign = 'center';
    }
  } else {
    heroCampaign.style.display = 'none';
    heroDefault.style.display  = 'block';
    animateHeroText();
  }
})();

function startCountdown(endTime) {
  const hEl = document.getElementById('cd-h');
  const mEl = document.getElementById('cd-m');
  const sEl = document.getElementById('cd-s');
  if (!hEl || !mEl || !sEl) return;

  function tick() {
    const diff = Math.max(0, endTime - Date.now());
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    hEl.textContent = String(h).padStart(2, '0');
    mEl.textContent = String(m).padStart(2, '0');
    sEl.textContent = String(s).padStart(2, '0');
    if (diff > 0) setTimeout(tick, 1000);
  }
  tick();
}

// ════════════════════════════════
// HERO TEXT ANIMATION
// ════════════════════════════════
function animateHeroText() {
  const lines = document.querySelectorAll('.ht-line');
  lines.forEach(line => {
    const delay = parseFloat(line.dataset.delay || 0);
    line.style.animationDelay = delay + 's';
  });

  // Animate stats
  gsap.from('.hero-stats .stat', {
    opacity: 0, y: 20, stagger: 0.1, delay: 0.8, duration: 0.6
  });
}

// ════════════════════════════════
// NAV SCROLL BEHAVIOR
// ════════════════════════════════
(function initNav() {
  const nav = document.getElementById('mainNav');
  let lastScroll = 0;

  window.addEventListener('scroll', () => {
    const scroll = window.scrollY;
    nav.classList.toggle('scrolled', scroll > 60);

    // Back to top
    const bt = document.getElementById('backTop');
    if (bt) bt.classList.toggle('visible', scroll > 400);

    lastScroll = scroll;
  });
})();

// ════════════════════════════════
// MOBILE MENU
// ════════════════════════════════
const hamburger = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

if (hamburger && mobileMenu) {
  hamburger.addEventListener('click', () => {
    mobileMenu.classList.toggle('open');
  });
}

function closeMobileMenu() {
  if (mobileMenu) mobileMenu.classList.remove('open');
}

// ════════════════════════════════
// CUP CAROUSEL
// ════════════════════════════════
(function initCarousel() {
  const slides = document.querySelectorAll('.cc-slide');
  const dots   = document.querySelectorAll('.cc-dot');
  const prev   = document.getElementById('ccPrev');
  const next   = document.getElementById('ccNext');
  let current = 0;
  let timer;

  function goTo(idx) {
    slides[current].classList.remove('active');
    dots[current].classList.remove('active');
    current = (idx + slides.length) % slides.length;
    slides[current].classList.add('active');
    dots[current].classList.add('active');

    // GSAP entrance
    gsap.from(slides[current], {
      opacity: 0, y: 20, duration: 0.45, ease: 'power2.out'
    });
  }

  function autoPlay() {
    timer = setInterval(() => goTo(current + 1), 4000);
  }

  if (prev) prev.addEventListener('click', () => { clearInterval(timer); goTo(current - 1); autoPlay(); });
  if (next) next.addEventListener('click', () => { clearInterval(timer); goTo(current + 1); autoPlay(); });
  dots.forEach(dot => {
    dot.addEventListener('click', () => {
      clearInterval(timer);
      goTo(parseInt(dot.dataset.idx));
      autoPlay();
    });
  });

  autoPlay();
})();

// ════════════════════════════════
// CUP SIZE BUTTONS
// ════════════════════════════════
(function initSizeBtns() {
  const btns = document.querySelectorAll('.size-btn');
  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      btns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
})();

// ════════════════════════════════
// PORTFOLIO FILTER
// ════════════════════════════════
(function initFilter() {
  const filterBtns = document.querySelectorAll('.filter-btn');
  const items      = document.querySelectorAll('.port-item');

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const filter = btn.dataset.filter;

      items.forEach(item => {
        const show = filter === 'all' || item.dataset.cat === filter;
        gsap.to(item, {
          opacity: show ? 1 : 0.15,
          scale: show ? 1 : 0.96,
          duration: 0.35,
          ease: 'power2.out'
        });
      });
    });
  });
})();

// ════════════════════════════════
// BACK TO TOP
// ════════════════════════════════
(function initBackTop() {
  const btn = document.getElementById('backTop');
  if (btn) btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
})();

// ════════════════════════════════
// FORM SUBMISSION
// ════════════════════════════════
(function initForm() {
  const form = document.getElementById('quoteForm');
  if (!form) return;

  form.addEventListener('submit', e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    const span = btn.querySelector('span');
    const original = span.textContent;

    span.textContent = '✓ Đã gửi! Chúng tôi sẽ liên hệ trong 2 giờ.';
    btn.style.background = '#27ae60';
    btn.disabled = true;

    setTimeout(() => {
      span.textContent = original;
      btn.style.background = '';
      btn.disabled = false;
      form.reset();
    }, 5000);
  });
})();

// ════════════════════════════════
// GSAP SCROLL ANIMATIONS
// ════════════════════════════════
window.addEventListener('load', () => {
  // Ticker pause on hover
  const ticker = document.querySelector('.ticker-track');
  if (ticker) {
    ticker.addEventListener('mouseenter', () => ticker.style.animationPlayState = 'paused');
    ticker.addEventListener('mouseleave', () => ticker.style.animationPlayState = 'running');
  }

  // Service cards
  gsap.utils.toArray('.service-card').forEach((card, i) => {
    gsap.from(card, {
      scrollTrigger: { trigger: card, start: 'top 85%' },
      opacity: 0, y: 40,
      duration: 0.65, delay: i * 0.07,
      ease: 'power3.out'
    });
  });

  // Process steps
  gsap.utils.toArray('.ps-item').forEach((item, i) => {
    gsap.from(item, {
      scrollTrigger: { trigger: item, start: 'top 80%' },
      opacity: 0, x: -30,
      duration: 0.6, delay: i * 0.1,
      ease: 'power3.out'
    });
  });

  // Portfolio items
  gsap.utils.toArray('.port-item').forEach((item, i) => {
    gsap.from(item, {
      scrollTrigger: { trigger: item, start: 'top 85%' },
      opacity: 0, scale: 0.94,
      duration: 0.55, delay: i * 0.06,
      ease: 'power3.out'
    });
  });

  // Testimonials
  gsap.utils.toArray('.testimonial').forEach((t, i) => {
    gsap.from(t, {
      scrollTrigger: { trigger: t, start: 'top 85%' },
      opacity: 0, y: 30,
      duration: 0.6, delay: i * 0.12,
      ease: 'power3.out'
    });
  });

  // Section titles
  gsap.utils.toArray('.section-title').forEach(el => {
    gsap.from(el, {
      scrollTrigger: { trigger: el, start: 'top 80%' },
      opacity: 0, y: 40,
      duration: 0.7, ease: 'power3.out'
    });
  });

  // CS info
  gsap.from('.cs-info', {
    scrollTrigger: { trigger: '.cup-showcase', start: 'top 70%' },
    opacity: 0, x: -50,
    duration: 0.8, ease: 'power3.out'
  });
  gsap.from('.cs-visual', {
    scrollTrigger: { trigger: '.cup-showcase', start: 'top 70%' },
    opacity: 0, x: 50,
    duration: 0.8, ease: 'power3.out'
  });

  // Hero visual float already in CSS animation
  // Parallax on hero grid
  gsap.to('.hero-grid', {
    scrollTrigger: {
      trigger: '.hero', scrub: 1,
      start: 'top top', end: 'bottom top'
    },
    y: -80, ease: 'none'
  });

  // Contact section
  gsap.from('.contact-title', {
    scrollTrigger: { trigger: '.contact', start: 'top 75%' },
    opacity: 0, x: -40,
    duration: 0.8, ease: 'power3.out'
  });
  gsap.from('.quote-form', {
    scrollTrigger: { trigger: '.contact', start: 'top 75%' },
    opacity: 0, x: 40,
    duration: 0.8, ease: 'power3.out'
  });
});
