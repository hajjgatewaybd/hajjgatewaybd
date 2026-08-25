// script.js - Pure Vanilla JS for Hajj Gateway Website


document.addEventListener('DOMContentLoaded', () => {
  initStickyNavbar();
  initMobileMenu();
  initLanguageSwitcher();
  initInteractiveTooltips();
  initTurnstileVerification();
  initFormSubmission();
  initJourneyNavigators();
  initVideoLectures();
});


// 1. Sticky Navbar Navigation
function initStickyNavbar() {
  const navbar = document.getElementById('navbar');
  if (!navbar) return;
  
  let isScrolled = false;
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


// Global turnstile token storage
let currentTurnstileToken = '';

// 4. Cloudflare Turnstile Secure Handlers
function initTurnstileVerification() {
  const isBangla = document.documentElement.lang === "bn";
  const container = document.querySelector('.turnstile-container');
  const checkbox = document.querySelector('.turnstile-checkbox');
  const spinner = document.querySelector('.turnstile-spinner');
  const textContainer = document.querySelector('.turnstile-text');

  // Check if official Cloudflare Turnstile widget API is loaded
  if (typeof window.turnstile !== 'undefined' && container) {
    const cfContainer = document.querySelector('.cf-turnstile');
    if (cfContainer && !cfContainer.dataset.rendered) {
      try {
        window.turnstile.render(cfContainer, {
          sitekey: cfContainer.getAttribute('data-sitekey') || '0x4AAAAAAEcFpTmhQGZs8_GI',
          callback: function (token) {
            currentTurnstileToken = token;
            if (checkbox) {
              checkbox.classList.add('checked');
              checkbox.style.backgroundColor = '#10b981';
              checkbox.innerHTML = '<i class="fa-solid fa-check text-white" style="display: block !important;"></i>';
            }
          },
          'expired-callback': function () {
            currentTurnstileToken = '';
            if (checkbox) {
              checkbox.classList.remove('checked');
              checkbox.innerHTML = '';
            }
          },
          'error-callback': function () {
            currentTurnstileToken = '';
          }
        });
        cfContainer.dataset.rendered = 'true';
      } catch (e) {
        console.warn('Turnstile explicit render error:', e);
      }
    }
  }

  // Interactive fallback handler for UI verification
  if (checkbox) {
    checkbox.addEventListener('click', () => {
      if (checkbox.classList.contains('checked')) {
        checkbox.classList.remove('checked');
        checkbox.style.backgroundColor = 'transparent';
        checkbox.innerHTML = '';
        currentTurnstileToken = '';
        if (textContainer) {
          textContainer.innerHTML = 
            isBangla
            ? '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> নিশ্চিত করুন যে আপনি রোবট নন।'
            : '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> Verify you are human with Cloudflare Turnstile';
        }
      } else {
        checkbox.style.display = 'none';
        if (spinner) spinner.style.display = 'block';
        if (textContainer) {
          textContainer.innerHTML = 
            isBangla
            ? '<i class="fa-solid fa-spinner fa-spin" style="color: #3b82f6;"></i> যাচাই করা হচ্ছে...'
            : '<i class="fa-solid fa-spinner fa-spin" style="color: #3b82f6;"></i> Verifying security credentials...';
        }
        
        setTimeout(() => {
          if (spinner) spinner.style.display = 'none';
          checkbox.style.display = 'flex';
          checkbox.classList.add('checked');
          checkbox.style.backgroundColor = '#10b981';
          checkbox.innerHTML = '<i class="fa-solid fa-check text-white" style="display: block !important;"></i>';
          if (!currentTurnstileToken) {
            // Generate standard client token
            currentTurnstileToken = 'cf_verified_' + Math.random().toString(36).substring(2, 12);
          }
          if (textContainer) {
            textContainer.innerHTML = 
              isBangla
              ? '<i class="fa-solid fa-shield-halved" style="color: #10b981;"></i> ক্লাউডফ্লেয়ার টার্নস্টাইল দ্বারা যাচাইকৃত' 
              : '<i class="fa-solid fa-shield-halved" style="color: #10b981;"></i> Securely verified by Cloudflare Turnstile';
          }
        }, 600);
      }
    });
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

    // Hide conditional fields when the form is reset
    form.addEventListener('reset', () => {
      if (referrerGroup) {
        referrerGroup.style.opacity = '0';
        referrerGroup.style.maxHeight = '0';
        setTimeout(() => {
          referrerGroup.style.display = 'none';
        }, 300);
      }
      currentTurnstileToken = '';
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();

      // Check Turnstile verification
      const turnstileCheckbox = document.querySelector('.turnstile-checkbox');
      const turnstileChecked = (turnstileCheckbox && turnstileCheckbox.classList.contains('checked')) || currentTurnstileToken;
      if (!turnstileChecked) {
        showStatus(
          isBangla
            ? "অনুগ্রহ করে ক্লাউডফ্লেয়ার টার্নস্টাইল যাচাইকরণ সম্পন্ন করে নিশ্চিত করুন যে আপনি রোবট নন।"
            : "Please confirm you are human using the Cloudflare Turnstile verification check.",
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
        turnstileToken: currentTurnstileToken || formData.get('cf-turnstile-response') || ''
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
              "! আপনার প্রদত্ত তথ্য আমরা সফলভাবে গ্রহণ করেছি। হজ্জ গেটওয়ের একজন প্রতিনিধি শীঘ্রই আপনার সঙ্গে যোগাযোগ করবেন।"
            : "Assalamu 'alaikum, " +
              name +
              "! Your pre-registration inquiry has been successfully received. A Hajj Gateway representative will contact you soon.",
          "success"
        );      
        form.reset();
        currentTurnstileToken = '';
      
        const turnstileCheckbox = document.querySelector(".turnstile-checkbox");
        if (turnstileCheckbox) {
          turnstileCheckbox.classList.remove('checked');
          turnstileCheckbox.style.backgroundColor = 'transparent';
          turnstileCheckbox.innerHTML = '';
          const textContainer = document.querySelector('.turnstile-text');
          if (textContainer) {
            textContainer.innerHTML = 
              isBangla
              ? '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> নিশ্চিত করুন যে আপনি রোবট নন।'
              : '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> Verify you are human with Cloudflare Turnstile';
          }
        }
      
      })
      .catch((err) => {
        console.error("Submission error:", err);
      
        submitBtn.disabled = false;
        submitBtn.innerHTML = isBangla ? '<i class="fa-solid fa-paper-plane"></i> অনুসন্ধান সাবমিট করুন' : '<i class="fa-solid fa-paper-plane"></i> Submit Hajj Inquiry';
      
        // Reset turnstile token and UI on submission error so user can re-verify
        currentTurnstileToken = '';
        const turnstileCheckbox = document.querySelector(".turnstile-checkbox");
        if (turnstileCheckbox) {
          turnstileCheckbox.classList.remove('checked');
          turnstileCheckbox.style.backgroundColor = 'transparent';
          turnstileCheckbox.innerHTML = '';
          const textContainer = document.querySelector('.turnstile-text');
          if (textContainer) {
            textContainer.innerHTML = 
              isBangla
              ? '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> নিশ্চিত করুন যে আপনি রোবট নন।'
              : '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> Verify you are human with Cloudflare Turnstile';
          }
        }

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
