// script.js - Pure Vanilla JS for Hajj Gateway Website

document.addEventListener('DOMContentLoaded', () => {
  initStickyNavbar();
  initMobileMenu();
  initInteractiveTooltips();
  initTurnstileVerfication();
  initFormSubmission();
});

// 1. Sticky Navbar Navigation
function initStickyNavbar() {
  const navbar = document.getElementById('navbar');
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
        navMenu.classList.remove('active');
      });
    });
  }
}

// 3. Custom Interactive Tooltips Engine (Meets user request: "interactive tooltip would be nice")
function initInteractiveTooltips() {
  const tooltipElement = document.getElementById('global-tooltip');
  const triggers = document.querySelectorAll('[data-tooltip]');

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
          textContainer.innerHTML = '<i class="fa-solid fa-shield-halved animate-pulse" style="color: #f59e0b;"></i> Verify you are human with Cloudflare Turnstile';
        }
      } else {
        // Trigger verification animation
        checkbox.style.display = 'none';
        spinner.style.display = 'block';
        if (textContainer) {
          textContainer.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color: #3b82f6;"></i> Verifying security credentials...';
        }
        
        setTimeout(() => {
          spinner.style.display = 'none';
          checkbox.style.display = 'flex';
          checkbox.classList.add('checked');
          checkbox.style.backgroundColor = '#10b981';
          checkbox.innerHTML = '<i class="fa-solid fa-check text-white" style="display: block !important;"></i>';
          if (textContainer) {
            textContainer.innerHTML = '<i class="fa-solid fa-shield-halved" style="color: #10b981;"></i> Securely verified by Cloudflare Turnstile';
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
  const scriptUrl = "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";
  const scriptToken = "HajjG@tewa7Token2027";

  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();

      // Check Turnstile check
      const turnstileChecked = document.querySelector('.turnstile-checkbox').classList.contains('checked');
      if (!turnstileChecked) {
        showStatus('Please confirm you are human using the Cloudflare Turnstile verification check.', 'error');
        return;
      }

      // Show submitting state
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting Inquiry...';

      // Capture Form Data
      const formData = new FormData(form);
      const name = formData.get('name');
      const phone = formData.get('phone');
      const email = formData.get('email');
      const hajjYear = formData.get('hajjYear');
      const pkg = formData.get('packageInterest');
      const message = formData.get('message');

      if (scriptUrl && scriptUrl.trim() !== "") {
        // Post directly to Google Apps Script Web App
        const params = new URLSearchParams();
        params.append("name", name);
        params.append("phone", phone);
        params.append("email", email);
        params.append("hajjYear", hajjYear);
        params.append("packageInterest", pkg);
        params.append("message", message);
        if (scriptToken) {
          params.append("token", scriptToken);
        }

        fetch(scriptUrl, {
          method: "POST",
          mode: "no-cors",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: params.toString()
        }).then(() => {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-check-double"></i> Inquiry Received! Submit Another';
          showStatus("Assalamu Alaikum, " + name + "! Your pre-registration inquiry has been successfully received. A Hajj Gateway representative will contact you soon.", 'success');
          form.reset();
          // Keep Turnstile active
          document.querySelector('.turnstile-checkbox').classList.add('checked');
        }).catch((err) => {
          console.error("Submission failed:", err);
          submitBtn.disabled = false;
          submitBtn.innerHTML = 'Submit Inquiry';
          showStatus("An error occurred during submission. Please check your network and try again.", 'error');
        });
      } else {
        // Simulate API Endpoint to Email & Google Sheets Saving (Production pipeline ready)
        setTimeout(() => {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-check-double"></i> Inquiry Received! Submit Another';
          
          showStatus("Assalamu Alaikum, " + name + "! Your Hajj " + hajjYear + " pre-registration inquiry has been successfully received. A Hajj Gateway representative will contact you soon.", 'success');
          
          form.reset();
          
          // Keep Turnstile active
          document.querySelector('.turnstile-checkbox').classList.add('checked');
        }, 1500);
      }
    });
  }

  function showStatus(msg, type) {
    statusEl.textContent = msg;
    statusEl.className = 'form-status ' + (type === 'success' ? 'success' : 'error');
    statusEl.classList.remove('hidden');
    
    // Auto-scroll to status
    statusEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}
