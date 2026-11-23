// script.js - Pure Vanilla JS for Hajj Gateway Website

// 0. Scroll Context & Language Switch Restoration Engine
function captureCurrentScrollContext() {
  const currentY = window.scrollY;
  const docHeight = document.documentElement.scrollHeight;
  const winHeight = window.innerHeight;
  const maxScroll = Math.max(1, docHeight - winHeight);
  const scrollRatio = Math.min(1, Math.max(0, currentY / maxScroll));

  // If very near the top, mark as top
  if (currentY < 100) {
    return {
      sectionId: 'top',
      sectionOffset: 0,
      scrollRatio: 0,
      scrollY: 0,
      timestamp: Date.now()
    };
  }

  // If near the bottom of the document
  if (currentY + winHeight >= docHeight - 60) {
    return {
      sectionId: 'bottom',
      sectionOffset: 0,
      scrollRatio: 1,
      scrollY: currentY,
      timestamp: Date.now()
    };
  }

  const sectionSelectors = [
    'section[id]',
    'header[id]',
    'div[id="packages"]',
    'div[id="about"]',
    'div[id="contact"]'
  ];
  const candidateElements = Array.from(document.querySelectorAll(sectionSelectors.join(', ')));

  const validSections = candidateElements.filter(el => {
    if (!el.id || el.id === 'navbar' || el.id === 'global-tooltip' || el.id === 'nav-menu') return false;
    const rect = el.getBoundingClientRect();
    return rect.height > 30;
  });

  const navbar = document.getElementById('navbar');
  const navHeight = navbar ? navbar.offsetHeight : 80;

  let bestSection = null;
  let bestOffset = 0;
  let bestScore = -Infinity;

  validSections.forEach(section => {
    const rect = section.getBoundingClientRect();
    const sectionTop = rect.top;
    const sectionBottom = rect.bottom;

    // Check overlap with reading zone [navHeight, winHeight * 0.75]
    const readingTop = navHeight;
    const readingBottom = winHeight * 0.75;
    const visibleTop = Math.max(readingTop, sectionTop);
    const visibleBottom = Math.min(readingBottom, sectionBottom);
    const overlapHeight = Math.max(0, visibleBottom - visibleTop);

    if (sectionTop <= winHeight * 0.55 && sectionBottom > navHeight + 30) {
      const score = overlapHeight - Math.abs(sectionTop - navHeight) * 0.4;
      if (score > bestScore) {
        bestScore = score;
        bestSection = section;
        bestOffset = Math.max(0, Math.round(navHeight - sectionTop));
      }
    }
  });

  if (!bestSection && validSections.length > 0) {
    for (let i = validSections.length - 1; i >= 0; i--) {
      const rect = validSections[i].getBoundingClientRect();
      if (rect.top <= winHeight * 0.55) {
        bestSection = validSections[i];
        bestOffset = Math.max(0, Math.round(navHeight - rect.top));
        break;
      }
    }
  }

  return {
    sectionId: bestSection ? bestSection.id : null,
    sectionOffset: bestOffset,
    scrollRatio: scrollRatio,
    scrollY: currentY,
    timestamp: Date.now()
  };
}

let currentRestoredState = null;

function restoreLanguageSwitchPosition() {
  if (currentRestoredState) return currentRestoredState;

  let raw = null;
  try {
    raw = sessionStorage.getItem('hajj_lang_switch');
  } catch (e) {}
  if (!raw) return null;

  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (e) {}

  // Remove immediately so subsequent reloads (F5) will NOT restore
  try {
    sessionStorage.removeItem('hajj_lang_switch');
  } catch (e) {}

  if (!data || (Date.now() - data.timestamp > 15000)) {
    return null;
  }

  if (data.sectionId === 'top' || (data.scrollY !== undefined && data.scrollY < 100)) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    currentRestoredState = { targetY: 0, sectionId: 'top' };
    return currentRestoredState;
  }

  const docHeight = document.documentElement.scrollHeight;
  const winHeight = window.innerHeight;
  const maxScroll = Math.max(0, docHeight - winHeight);

  if (data.sectionId === 'bottom' || (data.scrollRatio && data.scrollRatio >= 0.98)) {
    window.scrollTo({ top: maxScroll, behavior: 'instant' });
    const navbar = document.getElementById('navbar');
    if (navbar && maxScroll > 50) navbar.classList.add('scrolled');
    currentRestoredState = { targetY: maxScroll, sectionId: 'bottom' };
    return currentRestoredState;
  }

  let targetY = 0;
  const navbar = document.getElementById('navbar');
  const navHeight = navbar ? navbar.offsetHeight : 80;

  if (data.sectionId) {
    const targetEl = document.getElementById(data.sectionId);
    if (targetEl) {
      const rect = targetEl.getBoundingClientRect();
      const sectionTop = rect.top + window.scrollY;
      targetY = Math.max(0, sectionTop - navHeight + 10);
      if (data.sectionOffset && data.sectionOffset > 0) {
        const maxOffset = Math.max(0, targetEl.offsetHeight - winHeight + navHeight);
        targetY += Math.min(data.sectionOffset, maxOffset);
      }
    }
  }

  // Fallback to proportional scrollRatio or scrollY if section wasn't found
  if (targetY === 0 && (data.scrollRatio > 0 || data.scrollY > 0)) {
    if (data.scrollRatio > 0 && maxScroll > 0) {
      targetY = Math.round(data.scrollRatio * maxScroll);
    } else if (data.scrollY > 0) {
      targetY = Math.min(data.scrollY, maxScroll);
    }
  }

  if (targetY > 0) {
    window.scrollTo({ top: targetY, behavior: 'instant' });
    if (navbar && targetY > 50) {
      navbar.classList.add('scrolled');
    }
    currentRestoredState = { targetY: targetY, sectionId: data.sectionId };
    return currentRestoredState;
  }

  return null;
}

// Navigation Type Detection Utility
function getAppNavigationType() {
  try {
    const entries = performance.getEntriesByType && performance.getEntriesByType('navigation');
    if (entries && entries.length > 0) {
      return entries[0].type; // 'reload', 'navigate', 'back_forward', 'prerender'
    }
    if (performance.navigation) {
      if (performance.navigation.type === 1) return 'reload';
      if (performance.navigation.type === 2) return 'back_forward';
    }
  } catch (e) {}
  return 'navigate';
}

const initialNavType = getAppNavigationType();
const isReloadNavigation = initialNavType === 'reload';
const isBackForwardNavigation = initialNavType === 'back_forward';
const hasInitialAnchorHash = !!(window.location.hash && window.location.hash.length > 1 && window.location.hash !== '#');

// On Back/Forward navigation, allow automatic scroll restoration so browser restores previous position
if (isBackForwardNavigation && 'scrollRestoration' in history) {
  history.scrollRestoration = 'auto';
} else if ('scrollRestoration' in history) {
  // On reloads (F5, Ctrl+F5, Reload button) and fresh visits, set manual scroll restoration so page starts at top
  history.scrollRestoration = 'manual';
}

// Attempt immediate restore for language switch (protected mechanism)
const initialRestoredLanguageState = restoreLanguageSwitchPosition();

// If this is a page reload (F5, Ctrl+F5, Reload button) without anchor hash and not language switch:
// guarantee top scroll position immediately before any rendering or animation binding
if (isReloadNavigation && !initialRestoredLanguageState && !hasInitialAnchorHash) {
  if (window.scrollY !== 0) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

// Ensure manual scroll restoration before reload/refresh unless switching language
window.addEventListener('beforeunload', () => {
  try {
    if (!sessionStorage.getItem('hajj_lang_switch') && 'scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
  } catch (e) {}
});

// Restore auto scroll restoration for bfcache
window.addEventListener('pageshow', (event) => {
  if (event.persisted && 'scrollRestoration' in history) {
    history.scrollRestoration = 'auto';
  }
});

// When user navigates forward to another page via an internal link, allow browser
// to record this page's scroll position in session history so Back/Forward can restore it
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  const href = link.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('javascript:') || link.classList.contains('lang-toggle-btn')) {
    return;
  }
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'auto';
  }
}, true);


function initAllApp() {
  const restoredState = restoreLanguageSwitchPosition();
  const currentNavType = getAppNavigationType();
  const isReload = currentNavType === 'reload';
  const hasAnchor = !!(window.location.hash && window.location.hash.length > 1 && window.location.hash !== '#');

  // If reload without anchor and not language switch, ensure top scroll and reset navbar
  if (isReload && !restoredState && !hasAnchor) {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    if (window.scrollY !== 0) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    const navbar = document.getElementById('navbar');
    if (navbar) {
      navbar.classList.remove('scrolled');
    }
  }

  initStickyNavbar();
  initMobileMenu();
  initLanguageSwitcher();
  initInteractiveTooltips();
  initTurnstileVerification();
  initFormSubmission();
  initPilgrimStepper();
  initJourneyNavigators();
  initVideoLectures();
  initScrollAnimations(restoredState);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAllApp);
} else {
  initAllApp();
}


// 1. Sticky Navbar Navigation
function initStickyNavbar() {
  const navbar = document.getElementById('navbar');
  if (!navbar) return;
  
  if (window.scrollY > 50) {
    navbar.classList.add('scrolled');
  }

  let isScrolled = window.scrollY > 50;
  let ticking = false;
  
  window.addEventListener('scroll', () => {
    if (!ticking) {
      window.requestAnimationFrame(() => {
        const scrolledState = window.scrollY > 50;
        if (scrolledState !== isScrolled) {
          isScrolled = scrolledState;
          if (isScrolled) {
            navbar.classList.add('scrolled');
          } else {
            navbar.classList.remove('scrolled');
          }
        }
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });
}


// 2. Mobile Responsive Toggle Menu
function initMobileMenu() {
  const toggleBtn = document.getElementById('nav-toggle');
  const navMenu = document.getElementById('nav-menu');


  if (toggleBtn && navMenu) {
    toggleBtn.addEventListener('click', () => {
      const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      toggleBtn.setAttribute('aria-expanded', !expanded);
      toggleBtn.classList.toggle('active');
      navMenu.classList.toggle('active');
    });


    // Close mobile menu when clicking any link
    const navLinks = navMenu.querySelectorAll('a');
    navLinks.forEach(link => {
      link.addEventListener('click', () => {
        toggleBtn.setAttribute('aria-expanded', 'false');
        toggleBtn.classList.remove('active');
        navMenu.classList.remove('active');
      });
    });
  }
}


// 3. Custom Interactive Tooltips Engine (Meets user request: "interactive tooltip would be nice")
function initInteractiveTooltips() {
  if (window.innerWidth <= 1024) return; // Disable on mobile/tablet to avoid overflow and touch interaction bugs

  let tooltipElement = document.getElementById('global-tooltip');
  const triggers = document.querySelectorAll('[data-tooltip]');

  if (triggers.length === 0) return;

  if (!tooltipElement) {
    tooltipElement = document.createElement('div');
    tooltipElement.id = 'global-tooltip';
    tooltipElement.className = 'interactive-tooltip';
    document.body.appendChild(tooltipElement);
  }

  triggers.forEach(trigger => {
    // Show tooltip
    trigger.addEventListener('mouseenter', (e) => {
      const tooltipText = trigger.getAttribute('data-tooltip');
      if (!tooltipText) return;


      tooltipElement.textContent = tooltipText;
      tooltipElement.classList.add('visible');


      // Position tooltip accurately
      positionTooltip(trigger, tooltipElement);
    });


    // Hide tooltip
    trigger.addEventListener('mouseleave', () => {
      tooltipElement.classList.remove('visible');
    });
  });


  // Position function
  function positionTooltip(trigger, tooltip) {
    const triggerRect = trigger.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    
    // Default position: above trigger
    let top = triggerRect.top + window.scrollY - tooltipRect.height - 10;
    let left = triggerRect.left + window.scrollX + (triggerRect.width / 2) - (tooltipRect.width / 2);


    // Guard viewport boundaries
    if (top < window.scrollY) {
      // Position below trigger instead
      top = triggerRect.bottom + window.scrollY + 10;
    }
    if (left < 10) {
      left = 10;
    } else if (left + tooltipRect.width > window.innerWidth - 10) {
      left = window.innerWidth - tooltipRect.width - 10;
    }


    tooltip.style.top = top + 'px';
    tooltip.style.left = left + 'px';
  }
}


// Global Turnstile verification state
let currentTurnstileToken = '';
let turnstileWidgetId = null;
let isTurnstileRendered = false;

// Renders the Cloudflare Turnstile widget exactly once
function renderTurnstileWidget() {
  if (isTurnstileRendered) {
    return;
  }

  const container = document.getElementById('turnstile-widget');
  if (!container) {
    return;
  }

  if (
    typeof window.turnstile === 'undefined' ||
    typeof window.turnstile.render !== 'function'
  ) {
    return;
  }

  const sitekey = container.getAttribute('data-sitekey') || '0x4AAAAAAEcFpTmhQGZs8_GI';
  const theme = container.getAttribute('data-theme') || 'light';
  const action = container.getAttribute('data-action') || 'hajj_enquiry_submit';

  try {
    turnstileWidgetId = window.turnstile.render(container, {
      sitekey: sitekey,
      theme: theme,
      action: action,
      callback: function (token) {
        currentTurnstileToken = token;
        const statusEl = document.getElementById('form-status-message');
        if (statusEl && statusEl.classList.contains('error')) {
          statusEl.classList.add('hidden');
          statusEl.textContent = '';
        }
      },
      'expired-callback': function () {
        currentTurnstileToken = '';
      },
      'error-callback': function () {
        currentTurnstileToken = '';
        console.warn('Turnstile verification encountered an error.');
      }
    });

    isTurnstileRendered = true;
  } catch (err) {
    console.error('Turnstile render exception:', err);
  }
}

// Global hook for Cloudflare Turnstile API script onload parameter
window.onloadTurnstileCallback = function () {
  renderTurnstileWidget();
};

// Cloudflare Turnstile handler
function initTurnstileVerification() {
  currentTurnstileToken = '';
  isTurnstileRendered = false;
  turnstileWidgetId = null;

  // If the Turnstile API script was already parsed and ready
  if (typeof window.turnstile !== 'undefined') {
    renderTurnstileWidget();
  }
}

// 5. Professional Inquiry Form Submit & Google Sheets notification integration
function initFormSubmission() {
  const form = document.getElementById('hajj-inquiry-form');
  const statusEl = document.getElementById('form-status-message');
  const submitBtn = document.getElementById('form-submit-btn');
  // Use production Cloudflare Worker when on the live domain, local /api/enquiry endpoint otherwise
  const isProductionDomain = window.location.hostname === 'hajjgatewaybd.com' || window.location.hostname === 'www.hajjgatewaybd.com';
  const workerUrl = isProductionDomain ? 'https://api.hajjgatewaybd.com/' : '/api/enquiry';
  const isBangla = document.documentElement.lang === "bn";
  
  if (form) {
    // Show/hide conditional referrer field based on selection
    const heardAboutSelect = form.querySelector('[name="heardAbout"]');
    const referrerGroup = form.querySelector('#referrer-group');
    if (heardAboutSelect && referrerGroup) {
      heardAboutSelect.addEventListener('change', () => {
        if (heardAboutSelect.value === 'Recommended by someone') {
          referrerGroup.style.display = 'block';
          setTimeout(() => {
            referrerGroup.style.opacity = '1';
            referrerGroup.style.maxHeight = '100px';
          }, 10);
        } else {
          referrerGroup.style.opacity = '0';
          referrerGroup.style.maxHeight = '0';
          setTimeout(() => {
            if (heardAboutSelect.value !== 'Recommended by someone') {
              referrerGroup.style.display = 'none';
            }
          }, 300);
          
          const referrerInput = referrerGroup.querySelector('[name="referrerName"]');
          if (referrerInput) referrerInput.value = '';
        }
      });
    }

    // Hide conditional fields and reset token when the form is reset
    form.addEventListener('reset', () => {
      if (referrerGroup) {
        referrerGroup.style.opacity = '0';
        referrerGroup.style.maxHeight = '0';
        setTimeout(() => {
          referrerGroup.style.display = 'none';
        }, 300);
      }
      currentTurnstileToken = '';
      if (
        typeof window.turnstile !== 'undefined' &&
        turnstileWidgetId !== null &&
        typeof window.turnstile.reset === 'function'
      ) {
        try {
          window.turnstile.reset(turnstileWidgetId);
        } catch (e) {
          console.warn('Turnstile reset error:', e);
        }
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();

      // Check Cloudflare Turnstile verification
      const turnstileToken =
        currentTurnstileToken ||
        form.querySelector('[name="cf-turnstile-response"]')?.value ||
        '';
      
      if (!turnstileToken) {
        showStatus(
          isBangla
            ? "অনুগ্রহ করে ক্লাউডফ্লেয়ার টার্নস্টাইল যাচাইকরণ সম্পন্ন করুন।"
            : "Please complete the Cloudflare Turnstile verification.",
          "error"
        );
        return;
      }      
       
      // Capture Form Data
      const formData = new FormData(form);
      const name = (formData.get('name') || '').trim();
      const phone = (formData.get('phone') || '').trim();
      const email = (formData.get('email') || '').trim();
      const hajjYear = (formData.get('hajjYear') || '').trim();
      const packageInterest = (formData.get('packageInterest') || '').trim();
      const message = (formData.get('message') || '').trim();
      const heardAbout = (formData.get('heardAbout') || '').trim();
      const referrerName = (formData.get('referrerName') || '').trim();
      const numPilgrims = parseInt(formData.get('numPilgrims'), 10) || 1;
      const contactExt = (formData.get('contactExt') || '').trim();

      // Client-side pre-validation
      if (name.length < 2 || name.length > 100) {
        showStatus(
          isBangla ? "অনুগ্রহ করে আপনার সঠিক নাম লিখুন (২ থেকে ১০০ অক্ষর)।" : "Please enter a valid name (2-100 characters).",
          "error"
        );
        return;
      }

      const phoneRegex = /^[+]?[0-9\s\-().]{6,25}$/;
      if (!phoneRegex.test(phone)) {
        showStatus(
          isBangla ? "অনুগ্রহ করে একটি সঠিক ফোন নম্বর লিখুন।" : "Please enter a valid phone number (6-25 digits).",
          "error"
        );
        return;
      }

      const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
      if (!emailRegex.test(email)) {
        showStatus(
          isBangla ? "অনুগ্রহ করে একটি সঠিক ইমেল ঠিকানা লিখুন।" : "Please enter a valid email address.",
          "error"
        );
        return;
      }

      // Show submitting state
      submitBtn.disabled = true;
      submitBtn.innerHTML =
        isBangla
          ? '<i class="fa-solid fa-spinner fa-spin"></i> সাবমিট হচ্ছে...'
          : '<i class="fa-solid fa-spinner fa-spin"></i> Submitting Inquiry...';

      // Send to Cloudflare Worker with Turnstile Token
      const payload = {
        name,
        phone,
        email,
        hajjYear,
        packageInterest,
        message,
        heardAbout,
        referrerName,
        numPilgrims,
        contactExt,
        turnstileToken
      };
      
      fetch(workerUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
      
        if (!response.ok || !result.success) {
            const errorMsg = result.error || (isBangla ? "তথ্য পাঠানো সম্ভব হয়নি।" : "Submission failed");
            throw new Error(errorMsg);        
        }
      
        submitBtn.disabled = false;
        submitBtn.innerHTML =
          isBangla
            ? '<i class="fa-solid fa-check-double"></i> সাবমিট সফল হয়েছে। পরবর্তীটি সাবমিট করুন'
            : '<i class="fa-solid fa-check-double"></i> Inquiry Received! Submit Another';
        
        showStatus(
          isBangla
            ? "আসসালামু 'আলাইকুম, " +
              name +
              "! আপনার তথ্য সফলভাবে গ্রহণ করা হয়েছে। আপনার হজ্জ পরিকল্পনা নিয়ে আলোচনার জন্য হজ্জ গেটওয়ের একজন প্রতিনিধি শীঘ্রই আপনার সাথে যোগাযোগ করবেন।"
            : "Assalamu 'alaikum, " +
              name +
              "! Your inquiry has been successfully received. A Hajj Gateway representative will contact you soon to discuss your Hajj plans.",
          "success"
        );      
        form.reset();
        currentTurnstileToken = '';
        
        if (
          typeof window.turnstile !== 'undefined' &&
          turnstileWidgetId !== null &&
          typeof window.turnstile.reset === 'function'
        ) {
          try {
            window.turnstile.reset(turnstileWidgetId);
          } catch (e) {
            console.warn('Turnstile reset error:', e);
          }
        }      
      })
      .catch((err) => {
        console.error("Submission error:", err);
      
        submitBtn.disabled = false;
        submitBtn.innerHTML = isBangla ? "অনুসন্ধান সাবমিট করুন" : "Submit Inquiry";
      
        showStatus(
          err.message || (isBangla
            ? "সাবমিট করার সময় একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।"
            : "An error occurred during submission. Please try again."),
          "error"
        );
      });
    });
  }

  function showStatus(msg, type) {
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.className = 'form-status ' + (type === 'success' ? 'success' : 'error');
      statusEl.classList.remove('hidden');
      
      // Auto-scroll to status
      statusEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

// 5b. Pilgrim Count Stepper Buttons (Up / Down arrows & Keyboard support)
function initPilgrimStepper() {
  const inputs = document.querySelectorAll('input[name="numPilgrims"]');
  inputs.forEach(input => {
    const wrapper = input.closest('.input-wrapper');
    if (!wrapper) return;

    const decBtn = wrapper.querySelector('.stepper-dec') || wrapper.querySelector('#pilgrim-dec');
    const incBtn = wrapper.querySelector('.stepper-inc') || wrapper.querySelector('#pilgrim-inc');

    function decrement() {
      let val = parseInt(input.value, 10);
      if (isNaN(val) || val <= 1) {
        input.value = 1;
      } else {
        input.value = val - 1;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function increment() {
      let val = parseInt(input.value, 10);
      if (isNaN(val) || val < 1) {
        input.value = 1;
      } else {
        input.value = val + 1;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (decBtn) {
      decBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        decrement();
      });
    }

    if (incBtn) {
      incBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        increment();
      });
    }

    // Keyboard ArrowUp and ArrowDown event support
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        increment();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        decrement();
      }
    });
  });
}

// 6. Interactive Journey Navigator for Umrah & Hajj
function initJourneyNavigators() {
  const navigators = document.querySelectorAll('.journey-navigator-container');
  const isBangla = document.documentElement.lang === "bn";

  function toBilingualNumber(num) {
    if (!isBangla) return num.toString();
    const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return num.toString().split('').map(digit => banglaDigits[digit] || digit).join('');
  }
  
  navigators.forEach(container => {
    const slides = container.querySelectorAll('.journey-step-slide');
    const milestonesContainer = container.querySelector('.journey-milestones-container');
    const progressFill = container.querySelector('.journey-progress-fill');
    const currentStepText = container.querySelector('.current-step-num');
    const totalStepsText = container.querySelector('.total-steps-num');
    const btnPrev = container.querySelector('.btn-prev-step');
    const btnNext = container.querySelector('.btn-next-step');
    const dotsContainer = container.querySelector('.journey-dots-indicator');
    
    if (slides.length === 0) return;
    
    let currentStepIndex = 0;
    const totalSteps = slides.length;
    
    // Set total steps text
    if (totalStepsText) {
      totalStepsText.textContent = toBilingualNumber(totalSteps);
    }
    
    // Dynamic Milestone Generation
    if (milestonesContainer) {
      milestonesContainer.innerHTML = ''; // Clean preset elements
      for (let i = 0; i < totalSteps; i++) {
        const node = document.createElement('button');
        node.className = 'journey-milestone-node';
        node.textContent = toBilingualNumber(i + 1);
        node.setAttribute('aria-label', isBangla ? `ধাপ ${toBilingualNumber(i + 1)}-এ যান` : `Go to Step ${i + 1}`);
        node.setAttribute('role', 'button');
        node.addEventListener('click', () => {
          goToStep(i, true);
        });
        milestonesContainer.appendChild(node);
      }
    }
    
    // Dynamic Slide Progress Bar Generation
    if (dotsContainer) {
      dotsContainer.innerHTML = `
        <div class="journey-slide-progress-track">
          <div class="journey-slide-progress-fill"></div>
        </div>
      `;
    }
    
    const milestoneNodes = milestonesContainer ? milestonesContainer.querySelectorAll('.journey-milestone-node') : [];

    // Move progress track inside milestones container to scroll together on overflow
    const track = container.querySelector('.journey-progress-track');
    if (milestonesContainer && track) {
      milestonesContainer.appendChild(track);
    }
    
    // Go To Specific Step with clean transitions
    function goToStep(index, shouldScroll = false) {
      if (index < 0 || index >= totalSteps) return;
      
      // Update index
      currentStepIndex = index;
      
      // Update step slides visibility
      slides.forEach((slide, i) => {
        if (i === currentStepIndex) {
          slide.classList.add('active');
          slide.style.display = 'block';
        } else {
          slide.classList.remove('active');
          slide.style.display = 'none';
        }
      });
      
      // Update Milestones Status
      milestoneNodes.forEach((node, i) => {
        node.classList.remove('active', 'completed');
        if (i === currentStepIndex) {
          node.classList.add('active');
          node.setAttribute('aria-current', 'step');
        } else if (i < currentStepIndex) {
          node.classList.add('completed');
          node.removeAttribute('aria-current');
        } else {
          node.removeAttribute('aria-current');
        }
      });
      
      // Update Slide Progress Bar Fill
      if (dotsContainer) {
        const fill = dotsContainer.querySelector('.journey-slide-progress-fill');
        if (fill && totalSteps > 0) {
          const percentage = ((currentStepIndex + 1) / totalSteps) * 100;
          fill.style.width = `${percentage}%`;
        }
      }
      
      // Update Progress Fill line
      if (progressFill && totalSteps > 1) {
        const fillPercentage = (currentStepIndex / (totalSteps - 1)) * 100;
        progressFill.style.width = `${fillPercentage}%`;
      }
      
      // Update textual label indicator
      if (currentStepText) {
        currentStepText.textContent = toBilingualNumber(currentStepIndex + 1);
      }
      
      // Update Nav Buttons State
      if (btnPrev) {
        btnPrev.disabled = currentStepIndex === 0;
      }
      if (btnNext) {
        if (currentStepIndex === totalSteps - 1) {
          btnNext.innerHTML = isBangla 
            ? 'শেষ <i class="fa-solid fa-circle-check"></i>' 
            : 'Complete <i class="fa-solid fa-circle-check"></i>';
        } else {
          btnNext.innerHTML = isBangla 
            ? 'পরবর্তী <i class="fa-solid fa-arrow-right"></i>' 
            : 'Next <i class="fa-solid fa-arrow-right"></i>';
        }
      }

      // Smooth scroll active milestone node into view within milestones container
      if (milestonesContainer && milestoneNodes[currentStepIndex]) {
        const activeNode = milestoneNodes[currentStepIndex];
        const containerWidth = milestonesContainer.clientWidth;
        const nodeLeft = activeNode.offsetLeft;
        const nodeWidth = activeNode.clientWidth;
        
        // Center the active node inside the scrollable container viewport
        const targetScrollLeft = nodeLeft - (containerWidth / 2) + (nodeWidth / 2);
        
        milestonesContainer.scrollTo({
          left: targetScrollLeft,
          behavior: 'smooth'
        });
      }

      // Smooth scroll back to the top of the container if triggered by an interaction
      if (shouldScroll) {
        const elementPosition = container.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.scrollY - 100; // 100px offset for the fixed navbar
        window.scrollTo({
          top: offsetPosition,
          behavior: 'smooth'
        });
      }
    }
    
    // Register Button Events
    if (btnPrev) {
      btnPrev.addEventListener('click', () => {
        goToStep(currentStepIndex - 1, true);
      });
    }
    
    if (btnNext) {
      btnNext.addEventListener('click', () => {
        if (currentStepIndex === totalSteps - 1) {
          // If at last step, soft flash or notify user they completed the overview
          btnNext.style.transform = 'scale(1.05)';
          setTimeout(() => { btnNext.style.transform = 'none'; }, 200);
        } else {
          goToStep(currentStepIndex + 1, true);
        }
      });
    }
    
    // Keyboard Arrow Listeners
    container.setAttribute('tabindex', '0'); // Make container focusable
    container.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToStep(currentStepIndex - 1, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToStep(currentStepIndex + 1, true);
      }
    });
    
    // Touch Swipe Event Listeners
    let touchStartX = 0;
    let touchStartY = 0;
    let isSwiping = false;
    let swipeDirectionLocked = null; // 'horizontal', 'vertical', or null
    
    container.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        isSwiping = true;
        swipeDirectionLocked = null;
      }
    }, { passive: true });
    
    container.addEventListener('touchmove', (e) => {
      if (!isSwiping || e.touches.length !== 1) return;
      
      const currentX = e.touches[0].clientX;
      const currentY = e.touches[0].clientY;
      
      const diffX = Math.abs(currentX - touchStartX);
      const diffY = Math.abs(currentY - touchStartY);
      
      // Lock the movement direction once a small threshold is met
      if (!swipeDirectionLocked) {
        if (diffX > 8 || diffY > 8) {
          if (diffX > diffY) {
            swipeDirectionLocked = 'horizontal';
          } else {
            swipeDirectionLocked = 'vertical';
            isSwiping = false; // Cancel any potential horizontal swipe action
          }
        }
      }
      
      // If horizontal swipe is active, prevent standard vertical viewport scroll
      if (swipeDirectionLocked === 'horizontal') {
        if (e.cancelable) {
          e.preventDefault();
        }
      }
    }, { passive: false });
    
    container.addEventListener('touchend', (e) => {
      if (!isSwiping || swipeDirectionLocked !== 'horizontal') {
        isSwiping = false;
        swipeDirectionLocked = null;
        return;
      }
      isSwiping = false;
      swipeDirectionLocked = null;
      
      if (e.changedTouches.length === 0) return;
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      
      const diffX = touchEndX - touchStartX;
      const diffY = touchEndY - touchStartY;
      const swipeThreshold = 50;
      
      // Process swipe action if horizontal movement is dominant and meets the threshold
      if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > swipeThreshold) {
        if (diffX < 0) {
          goToStep(currentStepIndex + 1, true); // Swipe Left -> Next
        } else {
          goToStep(currentStepIndex - 1, true); // Swipe Right -> Prev
        }
      }
    }, { passive: true });
    
    // Initial State Trigger
    goToStep(0);
  });
}


// 7. Language Switcher Click-to-Toggle Handler (Mobile & Click Support)
function initLanguageSwitcher() {
  const langBtn = document.getElementById('lang-btn');
  const langSwitcher = document.querySelector('.lang-switcher');
  
  if (langBtn && langSwitcher) {
    langBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      langSwitcher.classList.toggle('active');
    });
    
    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
      if (!langSwitcher.contains(e.target)) {
        langSwitcher.classList.remove('active');
      }
    });
    
    // Close dropdown on scroll
    let langTicking = false;
    window.addEventListener('scroll', () => {
      if (langSwitcher.classList.contains('active')) {
        if (!langTicking) {
          window.requestAnimationFrame(() => {
            langSwitcher.classList.remove('active');
            langTicking = false;
          });
          langTicking = true;
        }
      }
    }, { passive: true });
  }

  // Hash preservation for language toggle links (e.g. keeping #contact when switching EN <-> বাং)
  function updateLanguageLinks() {
    const currentHash = window.location.hash;
    const langBtns = document.querySelectorAll('.lang-toggle-btn');
    langBtns.forEach(btn => {
      const href = btn.getAttribute('href');
      if (href && href !== '#') {
        const baseUrl = href.split('#')[0];
        if (currentHash) {
          btn.setAttribute('href', baseUrl + currentHash);
        } else {
          btn.setAttribute('href', baseUrl);
        }
      }
    });
  }

  // Run on load and listen for hash changes
  updateLanguageLinks();
  window.addEventListener('hashchange', updateLanguageLinks);

  // Capture position on language toggle click to preserve section in target language
  const langBtns = document.querySelectorAll('.lang-toggle-btn');
  langBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const href = btn.getAttribute('href');
      if (!href || href === '#' || btn.classList.contains('active')) {
        return;
      }

      const scrollContext = captureCurrentScrollContext();
      try {
        sessionStorage.setItem('hajj_lang_switch', JSON.stringify(scrollContext));
      } catch (err) {}
    });
  });
}


// 8. Custom Lecture Video Playlist Player
function initVideoLectures() {
  const player = document.getElementById('lecture-series-player');
  const toggleBtn = document.getElementById('playlist-toggle-btn');
  const itemsContainer = document.getElementById('playlist-items-list');
  const progressBadge = document.getElementById('playlist-progress');
  const prevBtn = document.getElementById('playlist-prev-btn');
  const nextBtn = document.getElementById('playlist-next-btn');
  const wrapper = document.getElementById('lecture-player-wrapper');
  const overlayPrev = document.getElementById('playlist-overlay-prev');
  const overlayNext = document.getElementById('playlist-overlay-next');
  const clickShield = document.getElementById('playlist-click-shield');

  // Drawer elements
  const drawerOverlay = document.getElementById('lecture-drawer-overlay');
  const drawerPanel = document.getElementById('lecture-drawer');
  const drawerCloseBtn = document.getElementById('lecture-drawer-close');

  if (!player || !toggleBtn || !itemsContainer) return;

  const isBangla = document.documentElement.lang === "bn";

  // Data array for the lecture series (PLPk9HADQN3tS-WDUTntNB3WyIN0SZhxI2)
  const lectures = [
    {
      youtubeId: "VAxBKq2Y85U",
      titleEn: "Why Perform Hajj? — Hajj & Umrah Series 1/5",
      titleBn: "হজ্জ্ব কেন করবেন? : হজ্জ্ব-উমরা সিরিজ ১/৫"
    },
    {
      youtubeId: "wRrBl66Nmi8",
      titleEn: "Prerequisites, Women, Children, & Debts — Hajj & Umrah Series 2/5",
      titleBn: "হজ্জ্বের শর্ত, বদলী হজ্জ্ব, নারী, শিশু ও ঋণগ্রস্তের হজ্জ্ব : হজ্জ্ব-উমরা সিরিজ ২/৫"
    },
    {
      youtubeId: "jXWtFqK8how",
      titleEn: "Preparation for Hajj — Hajj & Umrah Series 3/5",
      titleBn: "হজ্জ্বের পূর্বপ্রস্তুতি : হজ্জ্ব-উমরা সিরিজ ৩/৫"
    },
    {
      youtubeId: "sS6LNyJi2mA",
      titleEn: "Method of Performing Umrah — Hajj & Umrah Series 4/5",
      titleBn: "উমরার পদ্ধতি : হজ্জ্ব-উমরা সিরিজ ৪/৫"
    },
    {
      youtubeId: "3lfxTYM_I4Y",
      titleEn: "Method of Performing Hajj — Hajj & Umrah Series 5/5",
      titleBn: "হজ্জ্বের পদ্ধতি : হজ্জ্ব-উমরা সিরিজ ৫/৫"
    }
  ];

  let currentPlayingIndex = 0;
  let isVideoPlaying = false;
  let overlaysVisible = false;

  function toBilingualNumber(num) {
    if (!isBangla) return num.toString();
    const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return num.toString().split('').map(digit => banglaDigits[digit] || digit).join('');
  }

  // Drawer Open / Close Functions
  function openDrawer() {
    if (drawerOverlay && drawerPanel) {
      drawerOverlay.classList.add('active');
      drawerPanel.classList.add('active');
      drawerOverlay.setAttribute('aria-hidden', 'false');
      drawerPanel.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }
  }

  function closeDrawer() {
    if (drawerOverlay && drawerPanel) {
      drawerOverlay.classList.remove('active');
      drawerPanel.classList.remove('active');
      drawerOverlay.setAttribute('aria-hidden', 'true');
      drawerPanel.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }
  }

  // Single centralized lesson selection function
  function selectLesson(index) {
    if (index < 0 || index >= lectures.length) return;
    
    currentPlayingIndex = index;
    isVideoPlaying = true;

    // Update iframe source
    player.src = `https://www.youtube.com/embed/${lectures[index].youtubeId}?autoplay=1&enablejsapi=1`;

    // Re-render list & navigation states
    renderPlaylist();

    // Close drawer if open
    closeDrawer();

    // NOTE: ZERO window.scrollTo or scrollIntoView is called.
    // The pre-navigation scroll position is 100% preserved.
  }

  // Render the playlist items
  function renderPlaylist() {
    itemsContainer.innerHTML = '';
    
    // Update progress badge
    if (progressBadge) {
      const playedCount = currentPlayingIndex + 1;
      progressBadge.textContent = isBangla 
        ? `${toBilingualNumber(playedCount)}/${toBilingualNumber(lectures.length)}টি প্লে হয়েছে`
        : `${playedCount}/${lectures.length} Played`;
    }

    // Update Navigation Buttons States
    if (prevBtn) {
      if (currentPlayingIndex === 0) {
        prevBtn.disabled = true;
        prevBtn.style.opacity = "0.5";
        prevBtn.style.cursor = "not-allowed";
      } else {
        prevBtn.disabled = false;
        prevBtn.style.opacity = "1";
        prevBtn.style.cursor = "pointer";
      }
    }
    if (nextBtn) {
      if (currentPlayingIndex === lectures.length - 1) {
        nextBtn.disabled = true;
        nextBtn.style.opacity = "0.5";
        nextBtn.style.cursor = "not-allowed";
      } else {
        nextBtn.disabled = false;
        nextBtn.style.opacity = "1";
        nextBtn.style.cursor = "pointer";
      }
    }

    // Update Overlay Navigation Buttons States (hide when out of bounds)
    if (overlayPrev) {
      if (currentPlayingIndex === 0) {
        overlayPrev.style.display = "none";
      } else {
        overlayPrev.style.display = "flex";
      }
    }
    if (overlayNext) {
      if (currentPlayingIndex === lectures.length - 1) {
        overlayNext.style.display = "none";
      } else {
        overlayNext.style.display = "flex";
      }
    }

    lectures.forEach((lecture, index) => {
      const item = document.createElement('button');
      item.setAttribute('type', 'button');
      item.style.width = "100%";
      item.style.display = "flex";
      item.style.alignItems = "center";
      item.style.gap = "0.75rem";
      item.style.padding = "0.85rem 1rem";
      item.style.border = "1px solid rgba(197, 160, 61, 0.15)";
      item.style.borderRadius = "6px";
      item.style.textAlign = "left";
      item.style.fontFamily = "var(--font-sans)";
      item.style.fontSize = "0.88rem";
      item.style.cursor = "pointer";
      item.style.transition = "all 0.2s";
      item.style.outline = "none";

      let statusIcon = '';
      let statusLabel = '';
      
      if (index < currentPlayingIndex) {
        // Completed
        item.style.backgroundColor = "rgba(16, 185, 129, 0.04)";
        item.style.borderColor = "rgba(16, 185, 129, 0.2)";
        item.style.color = "var(--color-charcoal)";
        statusIcon = `<span style="color: #10b981; font-weight: bold; flex-shrink: 0;"><i class="fa-solid fa-circle-check"></i></span>`;
      } else if (index === currentPlayingIndex) {
        // Currently Playing
        item.style.backgroundColor = "rgba(197, 160, 61, 0.12)";
        item.style.borderColor = "var(--color-gold-bright)";
        item.style.color = "var(--color-navy-dark)";
        item.style.fontWeight = "600";
        statusIcon = `<span style="color: var(--color-gold-dark); flex-shrink: 0;"><i class="fa-solid fa-circle-play"></i></span>`;
        statusLabel = `<span style="font-size: 0.72rem; color: var(--color-navy-dark); background-color: var(--color-gold-bright); font-weight: 600; padding: 0.15rem 0.5rem; border-radius: 4px; margin-left: auto; white-space: nowrap;">${isBangla ? 'এখন চলছে' : 'Currently Playing'}</span>`;
      } else {
        // Pending
        item.style.backgroundColor = "var(--color-white)";
        item.style.color = "var(--color-text-light)";
        statusIcon = `<span style="color: #cbd5e1; flex-shrink: 0;"><i class="fa-regular fa-circle"></i></span>`;
      }

      const titleText = isBangla ? lecture.titleBn : lecture.titleEn;
      
      item.innerHTML = `
        ${statusIcon}
        <span style="flex-grow: 1; text-align: left; display: block; overflow: hidden; text-overflow: ellipsis; line-height: 1.4;">${titleText}</span>
        ${statusLabel}
      `;

      // Hover feedback
      item.onmouseover = () => {
        if (index !== currentPlayingIndex) {
          item.style.backgroundColor = "rgba(197, 160, 61, 0.06)";
        }
      };
      item.onmouseout = () => {
        if (index < currentPlayingIndex) {
          item.style.backgroundColor = "rgba(16, 185, 129, 0.04)";
        } else if (index === currentPlayingIndex) {
          item.style.backgroundColor = "rgba(197, 160, 61, 0.12)";
        } else {
          item.style.backgroundColor = "var(--color-white)";
        }
      };

      item.addEventListener('click', () => {
        selectLesson(index);
      });

      itemsContainer.appendChild(item);
    });
  }

  // Toggle drawer on button click
  toggleBtn.addEventListener('click', () => {
    openDrawer();
  });

  if (drawerCloseBtn) {
    drawerCloseBtn.addEventListener('click', closeDrawer);
  }

  if (drawerOverlay) {
    drawerOverlay.addEventListener('click', closeDrawer);
  }

  // Close drawer on Escape key press
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawerPanel && drawerPanel.classList.contains('active')) {
      closeDrawer();
    }
  });

  // Previous and Next button click listeners
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (currentPlayingIndex > 0) {
        selectLesson(currentPlayingIndex - 1);
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (currentPlayingIndex < lectures.length - 1) {
        selectLesson(currentPlayingIndex + 1);
      }
    });
  }

  // Toggle Play/Pause using postMessage API
  function togglePlayPause() {
    if (!player || !player.contentWindow) return;
    if (isVideoPlaying) {
      player.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
      isVideoPlaying = false;
    } else {
      player.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
      isVideoPlaying = true;
    }
  }

  const showOverlays = () => {
    if (currentPlayingIndex > 0 && overlayPrev) {
      overlayPrev.style.opacity = '1';
      overlayPrev.style.pointerEvents = 'auto';
    }
    if (currentPlayingIndex < lectures.length - 1 && overlayNext) {
      overlayNext.style.opacity = '1';
      overlayNext.style.pointerEvents = 'auto';
    }
    overlaysVisible = true;
  };

  const hideOverlays = () => {
    if (overlayPrev) {
      overlayPrev.style.opacity = '0';
      overlayPrev.style.pointerEvents = 'none';
    }
    if (overlayNext) {
      overlayNext.style.opacity = '0';
      overlayNext.style.pointerEvents = 'none';
    }
    overlaysVisible = false;
  };

  // Overlay button click listeners
  if (overlayPrev) {
    overlayPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentPlayingIndex > 0) {
        selectLesson(currentPlayingIndex - 1);
        showOverlays();
      }
    });
  }

  if (overlayNext) {
    overlayNext.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentPlayingIndex < lectures.length - 1) {
        selectLesson(currentPlayingIndex + 1);
        showOverlays();
      }
    });
  }

  // Click shield to toggle play/pause and toggle navigation controls overlay
  if (clickShield) {
    clickShield.addEventListener('click', (e) => {
      e.stopPropagation();
      
      togglePlayPause();
      
      if (overlaysVisible) {
        hideOverlays();
      } else {
        showOverlays();
      }
    });
  }

  // Hover and Touch handlers for the video container overlays
  if (wrapper && overlayPrev && overlayNext) {
    wrapper.addEventListener('mouseenter', showOverlays);
    wrapper.addEventListener('mouseleave', hideOverlays);

    let touchTimer;
    wrapper.addEventListener('touchstart', () => {
      showOverlays();
      if (touchTimer) clearTimeout(touchTimer);
      touchTimer = setTimeout(hideOverlays, 3000);
    }, { passive: true });
  }

  // Initialize
  renderPlaylist();
}

// 9. Subtle & Performant Scroll-Triggered Animation Engine
function initScrollAnimations(restoredState) {
  // Respect user accessibility preference for reduced motion
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReducedMotion) {
    return;
  }

  // Graceful fallback for browsers without IntersectionObserver
  if (!('IntersectionObserver' in window)) {
    return;
  }

  // Refined trigger boundary: triggers smoothly when element enters reading view (~25px inside viewport)
  // Ensures elements below the viewport fold never pre-trigger while still off-screen
  const observerOptions = {
    root: null,
    rootMargin: '0px 0px -25px 0px',
    threshold: 0.02
  };

  function triggerReveal(el, delayMs = 0) {
    if (!el || el.classList.contains('reveal-visible')) return;
    
    if (delayMs > 0) {
      el.style.transitionDelay = `${delayMs}ms`;
    } else {
      el.style.transitionDelay = '0ms';
    }
    
    // Use requestAnimationFrame so the browser commits the transition style
    requestAnimationFrame(() => {
      el.classList.add('reveal-visible');
    });

    // Clean up inline transition-delay after entrance completes so hover/tap animations are immediate
    setTimeout(() => {
      if (el && el.classList.contains('reveal-visible')) {
        el.style.transitionDelay = '';
      }
    }, delayMs + 850);
  }

  // Dynamic Batch Staggering Engine:
  // Elements that enter the viewport concurrently in the same observer batch/frame stagger sequentially.
  // Elements that are still below the viewport remain pending and stagger only within their own entry event.
  let staggerBatchTimer = null;
  let intersectingBatch = [];

  function processBatch() {
    if (intersectingBatch.length === 0) return;
    
    const currentBatch = intersectingBatch.slice();
    intersectingBatch = [];
    
    // Sort batch by visual position (top-to-bottom, then left-to-right)
    currentBatch.sort((a, b) => {
      const rectA = a.el.getBoundingClientRect();
      const rectB = b.el.getBoundingClientRect();
      if (Math.abs(rectA.top - rectB.top) > 20) {
        return rectA.top - rectB.top;
      }
      return rectA.left - rectB.left;
    });

    const groupCounters = {};

    currentBatch.forEach(item => {
      const el = item.el;
      if (!el || el.classList.contains('reveal-visible')) return;

      let delay = 0;
      const explicitDelay = el.dataset.revealDelay ? parseInt(el.dataset.revealDelay, 10) : null;
      const groupId = el.dataset.staggerGroup;
      const baseDelay = parseInt(el.dataset.staggerBase || '0', 10);
      const stepDelay = parseInt(el.dataset.staggerStep || '80', 10);

      if (groupId) {
        if (groupCounters[groupId] === undefined) {
          groupCounters[groupId] = 0;
        }
        const indexInBatch = groupCounters[groupId]++;
        delay = baseDelay + (indexInBatch * stepDelay);
      } else if (explicitDelay !== null && !isNaN(explicitDelay)) {
        delay = explicitDelay;
      }

      triggerReveal(el, delay);
    });
  }

  const observer = new IntersectionObserver((entries, obs) => {
    let hasNewIntersecting = false;

    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const el = entry.target;
        obs.unobserve(el);
        intersectingBatch.push({ el });
        hasNewIntersecting = true;
      }
    });

    if (hasNewIntersecting) {
      if (staggerBatchTimer) {
        cancelAnimationFrame(staggerBatchTimer);
      }
      staggerBatchTimer = requestAnimationFrame(() => {
        processBatch();
      });
    }
  }, observerOptions);

  function registerReveal(el, effectClass = 'reveal-fade-up', delayMs = 0) {
    if (!el || el.dataset.revealBound) return;
    el.dataset.revealBound = 'true';

    // If scroll position was restored to a section down the page,
    // elements strictly above the current viewport should be immediately revealed without delay
    if (restoredState && restoredState.targetY > 0) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 0) {
        el.classList.add('reveal-visible');
        return;
      }
    }

    if (delayMs > 0) {
      el.dataset.revealDelay = delayMs.toString();
    }
    el.classList.add('reveal-init', effectClass);
    observer.observe(el);
  }

  let staggerGroupCounter = 0;

  function registerStaggerGroup(elements, effectClass = 'reveal-fade-up', baseDelay = 0, stepDelay = 90) {
    const groupId = `group-${++staggerGroupCounter}`;
    elements.forEach(el => {
      if (!el || el.dataset.revealBound) return;
      el.dataset.staggerGroup = groupId;
      el.dataset.staggerBase = baseDelay.toString();
      el.dataset.staggerStep = stepDelay.toString();
      registerReveal(el, effectClass);
    });
  }

  // 1. Explicitly tagged elements with data attributes
  document.querySelectorAll('[data-reveal]').forEach(el => {
    const effect = el.getAttribute('data-reveal') || 'fade-up';
    const delay = parseInt(el.getAttribute('data-reveal-delay') || '0', 10);
    registerReveal(el, `reveal-${effect}`, delay);
  });

  // 2. Section Headers across all pages (lead sections with immediate reveal)
  document.querySelectorAll('.section-header, .faq-section-header, .faq-category-header').forEach(header => {
    registerReveal(header, 'reveal-fade-up', 0);
  });

  // 3. Pre-registration Banner (Home)
  const preRegBanner = document.querySelector('.pre-reg-banner');
  if (preRegBanner) {
    registerReveal(preRegBanner, 'reveal-fade-up', 60);
  }

  // 4. Feature Cards / Why Choose Us Grid (Home, About)
  document.querySelectorAll('.features-grid').forEach(grid => {
    const cards = grid.querySelectorAll('.feature-card');
    if (cards.length > 0) {
      registerStaggerGroup(cards, 'reveal-fade-up', 60, 90);
    }
  });

  // 5. Packages Grid (Home)
  const packagesGrid = document.querySelector('.packages-grid');
  if (packagesGrid) {
    const standardCard = packagesGrid.querySelector('.package-card:not(.premium-card)');
    const premiumCard = packagesGrid.querySelector('.premium-card, .card-premiumPkgCard');
    if (standardCard && premiumCard) {
      registerStaggerGroup([standardCard, premiumCard], 'reveal-fade-up', 80, 100);
    } else {
      const allCards = packagesGrid.querySelectorAll('.package-card');
      if (allCards.length > 0) {
        registerStaggerGroup(allCards, 'reveal-fade-up', 80, 90);
      }
    }
  }

  // 6. CTA Hub / Banner Hub
  document.querySelectorAll('.cta-hub-content, .cta-hub-section').forEach(cta => {
    registerReveal(cta, 'reveal-fade-up', 60);
  });

  // 7. Contact Section (Home)
  const contactInfoBlock = document.querySelector('#contact .contact-info-block') || document.querySelector('.contact-info-block');
  const contactFormBlock = document.querySelector('#contact .contact-form-block') || document.querySelector('.contact-form-block');
  if (contactInfoBlock && contactFormBlock) {
    registerReveal(contactInfoBlock, 'reveal-slide-left', 0);
    registerReveal(contactFormBlock, 'reveal-slide-right', 100);
  }

  // 8. About Us Page Sections
  // "Who We Are" (Story Section)
  const storyGrid = document.querySelector('#story .contact-grid');
  if (storyGrid) {
    const leftStory = storyGrid.firstElementChild;
    const rightStory = storyGrid.lastElementChild;
    if (leftStory) registerReveal(leftStory, 'reveal-slide-left', 0);
    if (rightStory) registerReveal(rightStory, 'reveal-slide-right', 100);
  }

  // "The Future Path" (Vision Section)
  const visionGrid = document.querySelector('#vision .contact-grid') || 
                     document.querySelector('.contact-info-block .section-tag:not(#story *)')?.closest('.contact-grid') ||
                     document.querySelectorAll('.contact-grid')[1];
  if (visionGrid && visionGrid !== storyGrid) {
    const leftVision = visionGrid.firstElementChild;
    const rightVision = visionGrid.lastElementChild;
    if (leftVision) registerReveal(leftVision, 'reveal-slide-left', 0);
    if (rightVision) registerReveal(rightVision, 'reveal-slide-right', 100);
  }

  // "Our Founding Team" Section
  const teamSection = document.querySelector('.team-grid') || document.querySelector('#team .contact-grid');
  if (teamSection) {
    registerReveal(teamSection, 'reveal-fade-up', 80);
  }

  // 9. Guides & Resources Page
  // Section 1: Before You Begin & Hajj Mabroor
  const mabroorList = document.querySelector('#mabroor-conditions-list');
  if (mabroorList) {
    const items = mabroorList.querySelectorAll(':scope > div');
    if (items.length > 0) {
      registerStaggerGroup(items, 'reveal-fade-up', 60, 80);
    }
  }

  const mabroorRightCol = document.querySelector('#rewards-column-box') || document.querySelector('#merged-columns-row > div:last-child');
  if (mabroorRightCol && mabroorRightCol !== mabroorList?.parentElement) {
    registerReveal(mabroorRightCol, 'reveal-slide-right', 100);
  }

  const scholarlyCallout = document.querySelector('#scholarly-guidance-callout');
  if (scholarlyCallout) {
    registerReveal(scholarlyCallout, 'reveal-fade-up', 60);
  }

  // Section 1.5: Rulings of Hajj & Umrah + Eligibility
  const rulingSection = document.querySelector('#hajj-umrah-ruling');
  if (rulingSection) {
    const rulingCards = rulingSection.querySelectorAll('.container > div:nth-of-type(2) > div');
    if (rulingCards.length > 0) {
      registerStaggerGroup(rulingCards, 'reveal-fade-up', 60, 90);
    }
  }

  const eligibilityContainer = document.querySelector('#eligibility');
  if (eligibilityContainer) {
    registerReveal(eligibilityContainer, 'reveal-fade-up', 60);
  }

  // Section 2: Step-by-Step Interactive Navigators
  document.querySelectorAll('.journey-navigator-container').forEach(nav => {
    registerReveal(nav, 'reveal-scale', 60);
  });

  // Section 5.1: Madinah Guidelines
  const madinahSection = document.querySelector('#madinah-guidelines');
  if (madinahSection) {
    const madinahCard = madinahSection.querySelector('.container > div:last-child');
    if (madinahCard) {
      registerReveal(madinahCard, 'reveal-fade-up', 60);
    }
  }

  // Section 5.2: Women's Guide
  const womensSection = document.querySelector('#womens-guide');
  if (womensSection) {
    const womensCards = womensSection.querySelectorAll('div[style*="flex: 1 1 260px"], .womens-rule-card');
    if (womensCards.length > 0) {
      registerStaggerGroup(womensCards, 'reveal-scale-card', 60, 80);
    }
    const womensCallout = womensSection.querySelector('div[style*="border-left: 5px solid"]');
    if (womensCallout) {
      registerReveal(womensCallout, 'reveal-fade-up', 60);
    }
  }

  // Section 6: Video Lessons (Each video card reveals independently on its own entry)
  const videoSection = document.querySelector('#video-lectures');
  if (videoSection) {
    const videoCards = videoSection.querySelectorAll('.video-card, .container > div:last-child > div, div[style*="flex-direction:column; gap:2rem"] > div');
    if (videoCards.length > 0) {
      registerStaggerGroup(videoCards, 'reveal-fade-up', 60, 90);
    }
  }

  // Section 7: Literature & Recommended Books
  const booksSection = document.querySelector('#recommended-books') || document.querySelector('.books-grid');
  if (booksSection) {
    const bookCards = booksSection.querySelectorAll('.book-card, .literature-card, [id^="book-card"], .container > div:last-child > div');
    if (bookCards.length > 0) {
      registerStaggerGroup(bookCards, 'reveal-scale-card', 60, 80);
    }
  }

  // Section 8: Luggage & Packing Checklist
  const checklistSection = document.querySelector('#luggage-checklist') || document.querySelector('#checklist');
  if (checklistSection) {
    const checklistCard = checklistSection.querySelector('.container > div:last-child') || checklistSection.querySelector('.checklist-card');
    if (checklistCard) {
      registerReveal(checklistCard, 'reveal-scale-card', 60);
    }
  }

  // Section 9: Resources CTA (Still Have Questions)
  const resourcesCta = document.querySelector('section.why-choose-section:last-of-type .container > div');
  if (resourcesCta && !resourcesCta.dataset.revealBound) {
    registerReveal(resourcesCta, 'reveal-fade-up', 60);
  }

  // 10. FAQ Page
  // FAQ Intro Card
  const faqIntro = document.querySelector('section:first-of-type .faq-container > div, .faq-intro-card');
  if (faqIntro) {
    registerReveal(faqIntro, 'reveal-fade-up', 60);
  }

  // FAQ Accordion Groups (items stagger only when entering together; off-screen items wait)
  document.querySelectorAll('.faq-accordion-group').forEach(group => {
    const accordionItems = group.querySelectorAll('.faq-accordion-item');
    if (accordionItems.length > 0) {
      registerStaggerGroup(accordionItems, 'reveal-fade-up', 40, 70);
    }
  });

  document.querySelectorAll('.section-disclaimer').forEach(el => {
    registerReveal(el, 'reveal-fade-up', 60);
  });

  // 11. Footer Columns
  const footerGrid = document.querySelector('.footer-grid-layout');
  if (footerGrid) {
    const cols = footerGrid.querySelectorAll(':scope > div');
    if (cols.length > 0) {
      registerStaggerGroup(cols, 'reveal-fade-up', 60, 80);
    }
  }
}

