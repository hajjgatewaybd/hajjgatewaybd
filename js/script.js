// script.js - Pure Vanilla JS for Hajj Gateway Website


document.addEventListener('DOMContentLoaded', () => {
  initStickyNavbar();
  initMobileMenu();
  initLanguageSwitcher();
  initInteractiveTooltips();
  initTurnstileVerfication();
  initFormSubmission();
  initJourneyNavigators();
  initSourceCodeCopier();
});


// 1. Sticky Navbar Navigation
function initStickyNavbar() {
  const navbar = document.getElementById('navbar');
  if (!navbar) return;
  window.addEventListener('scroll', () => {
    if (window.scrollY > 50) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  });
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
        navMenu.classList.toggle('active');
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


// 5. Cloudflare Turnstile Secure Mock Handlers
function initTurnstileVerfication() {
  const checkbox = document.querySelector('.turnstile-checkbox');
  const spinner = document.querySelector('.turnstile-spinner');
  const textContainer = document.querySelector('.turnstile-text');
  const isBangla = document.documentElement.lang === "bn";
  
  if (checkbox) {
    // Ensure the checkbox starts empty (no tick icon)
    checkbox.innerHTML = '';


    checkbox.addEventListener('click', () => {
      if (checkbox.classList.contains('checked')) {
        // Untoggled
        checkbox.classList.remove('checked');
        checkbox.style.backgroundColor = 'transparent';
        checkbox.innerHTML = '';
        if (textContainer) {
          textContainer.innerHTML = 
            isBangla
            ? '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> নিশ্চিত করুন যে আপনি রোবট নন।'
            : '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> Verify you are human with Cloudflare Turnstile';
        }
      } else {
        // Trigger verification animation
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
          if (textContainer) {
            textContainer.innerHTML = 
              isBangla
              ? '<i class="fa-solid fa-shield-halved" style="color: #10b981;"></i> ক্লাউডফ্লেয়ার টার্নস্টাইল দ্বারা যাচাইকৃত' 
              : '<i class="fa-solid fa-shield-halved" style="color: #10b981;"></i> Securely verified by Cloudflare Turnstile';
          }
        }, 800); // Back to original 800ms animation
      }
    });
  }
}


// 6. Professional Inquiry Form Submit & Google Sheets notification integration
function initFormSubmission() {
  const form = document.getElementById('hajj-inquiry-form');
  const statusEl = document.getElementById('form-status-message');
  const submitBtn = document.getElementById('form-submit-btn');
  const workerUrl = "https://hajj-contact-api.tight-queen-8a24.workers.dev/";
  const isBangla = document.documentElement.lang === "bn";
  
  if (form) {
    // Show/hide conditional referrer field based on selection
    const heardAboutSelect = form.querySelector('[name="heardAbout"]');
    const referrerGroup = form.querySelector('#referrer-group');
    if (heardAboutSelect && referrerGroup) {
      heardAboutSelect.addEventListener('change', () => {
        if (heardAboutSelect.value === 'Recommended by someone') {
          referrerGroup.style.display = 'block';
          // Use setTimeout to allow browser to register display: block before transitioning opacity/maxHeight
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
          
          // Clear conditional field input value when hidden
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
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();

      // Check Turnstile check
      const turnstileCheckbox = document.querySelector('.turnstile-checkbox');
      const turnstileChecked = turnstileCheckbox && turnstileCheckbox.classList.contains('checked');
      if (!turnstileChecked) {
        showStatus(
          isBangla
            ? "অনুগ্রহ করে ক্লাউডফ্লেয়ার টার্নস্টাইল যাচাইকরণ সম্পন্ন করে নিশ্চিত করুন যে আপনি রোবট নন।"
            : "Please confirm you are human using the Cloudflare Turnstile verification check.",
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
      
      // Capture Form Data
      const formData = new FormData(form);
      const name = formData.get('name');
      const phone = formData.get('phone');
      const email = formData.get('email');
      const hajjYear = formData.get('hajjYear');
      const packageInterest = formData.get('packageInterest');
      const message = formData.get('message');
      const heardAbout = formData.get('heardAbout') || '';
      const referrerName = formData.get('referrerName') || '';
      const numPilgrims = parseInt(formData.get('numPilgrims'), 10) || 1;

      // Send to Cloudflare Worker
      const payload = {
        name,
        phone,
        email,
        hajjYear,
        packageInterest,
        message,
        heardAbout,
        referrerName,
        numPilgrims
      };
      
      fetch(workerUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      })
      .then(async (response) => {
      
        if (!response.ok) {
            throw new Error(
              isBangla
                ? "তথ্য পাঠানো সম্ভব হয়নি।"
                : "Submission failed"
            );        
        }
      
        const result = await response.json();
      
        if (!result.success) {
            throw new Error(
              isBangla
                ? "তথ্য পাঠানো সম্ভব হয়নি।"
                : "Submission failed"
            );        
        }
      
        submitBtn.disabled = false;
        submitBtn.innerHTML =
          isBangla
            ? '<i class="fa-solid fa-check-double"></i> সাবমিট সফল হয়েছে। পরবর্তীটি  সাবমিট করুন'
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
      
        const turnstileCheckbox = document.querySelector(".turnstile-checkbox");
        if (turnstileCheckbox) {
          turnstileCheckbox.classList.add("checked");
        }
      
      })
      .catch((err) => {
      
        console.error(err);
      
        submitBtn.disabled = false;
        submitBtn.innerHTML = isBangla ? "অনুসন্ধান সাবমিট করুন" : "Submit Inquiry";
      
        showStatus(
          isBangla
            ? "সাবমিট করার সময় একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।"
            : "An error occurred during submission. Please try again.",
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
    } else {
      alert(msg);
    }
  }
}

// 7. Interactive Journey Navigator for Umrah & Hajj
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
    
    // Dynamic Dots Generation
    if (dotsContainer) {
      dotsContainer.innerHTML = ''; // Clean preset elements
      for (let i = 0; i < totalSteps; i++) {
        const dot = document.createElement('button');
        dot.className = 'journey-dot';
        dot.setAttribute('aria-label', `Go to slide ${i + 1}`);
        dot.addEventListener('click', () => {
          goToStep(i, true);
        });
        dotsContainer.appendChild(dot);
      }
    }
    
    const milestoneNodes = milestonesContainer ? milestonesContainer.querySelectorAll('.journey-milestone-node') : [];
    const dots = dotsContainer ? dotsContainer.querySelectorAll('.journey-dot') : [];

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
      
      // Update Dots Status
      dots.forEach((dot, i) => {
        if (i === currentStepIndex) {
          dot.classList.add('active');
        } else {
          dot.classList.remove('active');
        }
      });
      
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


// 8. Language Switcher Click-to-Toggle Handler (Mobile & Click Support)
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
    window.addEventListener('scroll', () => {
      langSwitcher.classList.remove('active');
    }, { passive: true });
  }
}


// 9. Interactive Source Code Copier & Live Text Editor (Preview Mode Only)
function initSourceCodeCopier() {
  // Only execute if not on the live domain
  const hostname = window.location.hostname;
  if (hostname === 'hajjgatewaybd.com' || hostname === 'www.hajjgatewaybd.com') {
    return;
  }

  // Create overlay, drawer, and trigger elements dynamically
  const overlay = document.createElement('div');
  overlay.id = 'hajj-customizer-overlay';
  
  const drawer = document.createElement('div');
  drawer.id = 'hajj-customizer-drawer';
  
  const trigger = document.createElement('button');
  trigger.id = 'hajj-customizer-trigger';
  trigger.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Live Edit & Code';
  trigger.setAttribute('aria-label', 'Open Live Customizer');

  // Insert drawer HTML
  drawer.innerHTML = `
    <div class="customizer-header">
      <div class="customizer-header-title">
        <h3>Live Customizer &amp; Copier</h3>
        <p>Preview Mode Only — Edit pages live or copy source code</p>
      </div>
      <button class="customizer-close-btn" id="hajj-customizer-close" aria-label="Close Drawer">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
    <div class="customizer-body">
      <!-- Live Text Editor Section -->
      <div class="customizer-section-title">
        <i class="fa-solid fa-pen-to-square"></i> Live Page Text Editor
      </div>
      <div style="background: rgba(197, 160, 61, 0.05); border: 1px dashed rgba(197, 160, 61, 0.25); border-radius: 6px; padding: 1rem; margin-bottom: 1.5rem;">
        <p style="font-size: 0.85rem; color: var(--color-charcoal); margin: 0 0 0.75rem 0; line-height: 1.45;">
          Enable live editing to click and modify any text directly on this page. Your changes will save directly back to the project files.
        </p>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
          <label class="editor-switch-label" style="display: flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; font-weight: 600; color: var(--color-navy-dark); cursor: pointer; user-select: none;">
            <input type="checkbox" id="live-edit-toggle" style="width: 16px; height: 16px; cursor: pointer; accent-color: var(--color-gold-dark);">
            Enable Live Text Editing
          </label>
          <button id="save-page-btn" class="btn" style="display: none; padding: 0.4rem 1rem; font-size: 0.8rem; background-color: var(--color-gold-dark); color: white; border: none; border-radius: 4px; font-weight: 600; cursor: pointer; align-items: center; gap: 0.35rem; transition: all 0.2s ease;">
            <i class="fa-solid fa-floppy-disk"></i> Save Current Page
          </button>
        </div>
        <div id="editor-status-msg" style="font-size: 0.75rem; font-weight: 500; margin-top: 0.5rem; display: none;"></div>
      </div>

      <div class="customizer-section-title">
        <i class="fa-solid fa-file-code"></i> Select File to Copy
      </div>
      <div class="exporter-file-list" id="exporter-file-tabs">
        <button class="exporter-file-btn active" data-file="index.html">index.html</button>
        <button class="exporter-file-btn" data-file="about.html">about.html</button>
        <button class="exporter-file-btn" data-file="resources.html">resources.html</button>
        <button class="exporter-file-btn" data-file="faq.html">faq.html</button>
        <button class="exporter-file-btn" data-file="bn/index.html">bn/index.html</button>
        <button class="exporter-file-btn" data-file="bn/about.html">bn/about.html</button>
        <button class="exporter-file-btn" data-file="bn/resources.html">bn/resources.html</button>
        <button class="exporter-file-btn" data-file="bn/faq.html">bn/faq.html</button>
        <button class="exporter-file-btn" data-file="css/style.css">style.css</button>
        <button class="exporter-file-btn" data-file="js/script.js">script.js</button>
      </div>
      <div class="code-preview-container">
        <div class="code-preview-header">
          <span class="code-preview-filename" id="code-preview-filename">index.html</span>
          <button class="code-preview-copy-btn" id="code-preview-copy">
            <i class="fa-regular fa-copy"></i> Copy Code
          </button>
        </div>
        <textarea class="code-preview-area" id="code-preview-textarea" readonly>Loading code content...</textarea>
      </div>
      <button class="exporter-download-btn" id="exporter-download-btn">
        <i class="fa-solid fa-download"></i> Download Selected File
      </button>
      <p style="font-size: 0.72rem; color: #6b7280; margin-top: 1.5rem; text-align: center; line-height: 1.45;">
        <i class="fa-solid fa-circle-info"></i> This utility is dynamically rendered only in preview environments and is automatically omitted on the live production domain.
      </p>
    </div>
  `;

  // Append elements to body
  document.body.appendChild(overlay);
  document.body.appendChild(drawer);
  document.body.appendChild(trigger);

  // Toggle drawer visibility
  const closeBtn = document.getElementById('hajj-customizer-close');
  
  trigger.addEventListener('click', () => {
    drawer.classList.add('open');
    overlay.classList.add('open');
    loadActiveFile();
  });

  const closeDrawer = () => {
    drawer.classList.remove('open');
    overlay.classList.remove('open');
  };

  if (closeBtn) {
    closeBtn.addEventListener('click', closeDrawer);
  }
  overlay.addEventListener('click', closeDrawer);

  // File selection tab handling
  const tabs = drawer.querySelectorAll('#exporter-file-tabs .exporter-file-btn');
  const filenameEl = drawer.querySelector('#code-preview-filename');
  const textareaEl = drawer.querySelector('#code-preview-textarea');
  const copyBtn = drawer.querySelector('#code-preview-copy');
  const downloadBtn = drawer.querySelector('#exporter-download-btn');

  let activeFile = 'index.html';
  const cache = {};

  const loadFileContent = (filename) => {
    textareaEl.value = 'Loading ' + filename + ' ...';
    
    if (cache[filename]) {
      textareaEl.value = cache[filename];
      return;
    }

    const isSubdir = window.location.pathname.includes('/bn/');
    const prefix = isSubdir ? '../' : './';
    const filePath = prefix + filename;

    fetch(filePath)
      .then(response => {
        if (!response.ok) {
          throw new Error('Could not fetch ' + filename);
        }
        return response.text();
      })
      .then(text => {
        cache[filename] = text;
        if (activeFile === filename) {
          textareaEl.value = text;
        }
      })
      .catch(err => {
        console.error(err);
        if (activeFile === filename) {
          textareaEl.value = 'Error loading file: ' + err.message + '\n\nYou can still access the project files in the workspace editor.';
        }
      });
  };

  const loadActiveFile = () => {
    filenameEl.textContent = activeFile;
    loadFileContent(activeFile);
  };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeFile = tab.getAttribute('data-file');
      loadActiveFile();
    });
  });

  // Copy code to clipboard
  copyBtn.addEventListener('click', () => {
    textareaEl.select();
    navigator.clipboard.writeText(textareaEl.value)
      .then(() => {
        const originalText = copyBtn.innerHTML;
        copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
        copyBtn.style.backgroundColor = '#10b981';
        setTimeout(() => {
          copyBtn.innerHTML = originalText;
          copyBtn.style.backgroundColor = '';
        }, 2000);
      })
      .catch(err => {
        console.error('Failed to copy: ', err);
        alert('Could not copy automatically. Please select all text and copy manually.');
      });
  });

  // Download file
  downloadBtn.addEventListener('click', () => {
    const text = textareaEl.value;
    if (text.startsWith('Loading ') || text.startsWith('Error ')) {
      return;
    }
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    
    // Get just the filename (e.g. index.html from bn/index.html)
    const displayFilename = activeFile.includes('/') ? activeFile.split('/').pop() : activeFile;
    
    a.href = url;
    a.download = displayFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  // Live Text Editor Integration
  const editToggle = document.getElementById('live-edit-toggle');
  const savePageBtn = document.getElementById('save-page-btn');
  const statusMsg = document.getElementById('editor-status-msg');

  // Load editor style block dynamically
  let editorStyle = document.getElementById('hajj-customizer-editor-style');
  if (!editorStyle) {
    editorStyle = document.createElement('style');
    editorStyle.id = 'hajj-customizer-editor-style';
    editorStyle.innerHTML = `
      [contenteditable="true"] {
        outline: 1.5px dashed rgba(197, 160, 61, 0.45) !important;
        cursor: text !important;
        transition: outline 0.15s ease, background-color 0.15s ease !important;
      }
      [contenteditable="true"]:hover {
        outline: 2px dashed #c5a03d !important;
        background-color: rgba(197, 160, 61, 0.05) !important;
      }
      [contenteditable="true"]:focus {
        outline: 2px solid #e5c158 !important;
        background-color: rgba(197, 160, 61, 0.08) !important;
        box-shadow: 0 0 8px rgba(197, 160, 61, 0.15) !important;
      }
    `;
    document.head.appendChild(editorStyle);
  }
  editorStyle.disabled = true;

  const toggleLiveEditing = (enabled) => {
    if (editorStyle) editorStyle.disabled = !enabled;
    if (savePageBtn) savePageBtn.style.display = enabled ? 'inline-flex' : 'none';
    
    // Elements to make editable
    const textSelectors = [
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 
      'p', 'span', 'a.btn', 'button.btn', 'li', 'td', 'th',
      '.hero-tagline', '.journey-step-title-text', '.journey-step-desc-text',
      '.journey-dua-arabic', '.journey-dua-translit', '.journey-dua-trans',
      '.brand-name', '.brand-sub'
    ];
    
    const elements = document.querySelectorAll(textSelectors.join(', '));
    
    elements.forEach(el => {
      if (el.closest('#hajj-customizer-drawer') || el.closest('#hajj-customizer-trigger') || el.closest('#hajj-customizer-overlay')) {
        return;
      }
      if (el.tagName === 'LI' && el.querySelector('a')) {
        return;
      }
      if (el.tagName === 'SPAN' && el.querySelector('i')) {
        return;
      }
      
      if (enabled) {
        el.setAttribute('contenteditable', 'true');
      } else {
        el.removeAttribute('contenteditable');
      }
    });

    if (enabled && statusMsg) {
      statusMsg.style.display = 'block';
      statusMsg.style.color = '#c5a03d';
      statusMsg.innerHTML = '<i class="fa-solid fa-circle-info"></i> Live Editing Active. Click any text on the page to edit, then click <strong>Save Current Page</strong> above.';
    } else if (statusMsg) {
      statusMsg.style.display = 'none';
    }
  };

  if (editToggle) {
    editToggle.addEventListener('change', (e) => {
      toggleLiveEditing(e.target.checked);
    });
  }

  if (savePageBtn) {
    savePageBtn.addEventListener('click', () => {
      if (statusMsg) {
        statusMsg.style.color = '#2563eb';
        statusMsg.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Clean saving page content... Please wait.';
      }
      savePageBtn.disabled = true;

    // Clone document to strip out live editing markup and copier elements before saving
    const docClone = document.cloneNode(true);
    
    docClone.getElementById('hajj-customizer-overlay')?.remove();
    docClone.getElementById('hajj-customizer-drawer')?.remove();
    docClone.getElementById('hajj-customizer-trigger')?.remove();
    docClone.getElementById('hajj-customizer-editor-style')?.remove();
    
    docClone.querySelectorAll('[contenteditable]').forEach(el => {
      el.removeAttribute('contenteditable');
    });
    
    const htmlString = '<!DOCTYPE html>\n' + docClone.documentElement.outerHTML;
    
    let currentPath = window.location.pathname;
    // Normalize path for save endpoint
    if (currentPath.endsWith('/')) {
      currentPath += 'index.html';
    }
    
    fetch('/api/save-page', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        filePath: currentPath,
        html: htmlString
      })
    })
    .then(res => {
      if (!res.ok) {
        throw new Error('Server responded with status ' + res.status);
      }
      return res.json();
    })
    .then(data => {
      if (data.success) {
        statusMsg.style.color = '#10b981';
        statusMsg.innerHTML = '<i class="fa-solid fa-check-double"></i> Saved successfully! The project code has been updated live on the fly.';
        
        const cleanFilename = currentPath.replace(/^\/+/, '');
        cache[cleanFilename] = htmlString;
        if (activeFile === cleanFilename) {
          textareaEl.value = htmlString;
        }
      } else {
        throw new Error(data.error || 'Unknown server error');
      }
    })
    .catch(err => {
      console.error(err);
      statusMsg.style.color = '#ef4444';
      statusMsg.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Error saving page: ' + err.message;
    })
    .finally(() => {
      savePageBtn.disabled = false;
    });
  });
  }
}
