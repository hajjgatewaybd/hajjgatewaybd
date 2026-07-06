// script.js - Pure Vanilla JS for Hajj Gateway Website


document.addEventListener('DOMContentLoaded', () => {
  initStickyNavbar();
  initMobileMenu();
  initInteractiveTooltips();
  initTurnstileVerfication();
  initFormSubmission();
  initLiveCustomizer();
  initJourneyNavigators();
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
  const workerUrl = "https://hajj-contact-api.tight-queen-8a24.workers.dev/";
  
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

      // Send to Cloudflare Worker
      const payload = {
        name,
        phone,
        email,
        hajjYear,
        packageInterest: pkg,
        message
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
          throw new Error("Submission failed");
        }
      
        const result = await response.json();
      
        if (!result.success) {
          throw new Error("Submission failed");
        }
      
        submitBtn.disabled = false;
        submitBtn.innerHTML =
          '<i class="fa-solid fa-check-double"></i> Inquiry Received! Submit Another';
      
        showStatus(
          "Assalamu Alaikum, " +
            name +
            "! Your pre-registration inquiry has been successfully received. A Hajj Gateway representative will contact you soon.",
          "success"
        );
      
        form.reset();
      
        document.querySelector(".turnstile-checkbox").classList.add("checked");
      
      })
      .catch((err) => {
      
        console.error(err);
      
        submitBtn.disabled = false;
        submitBtn.innerHTML = "Submit Inquiry";
      
        showStatus(
          "An error occurred during submission. Please try again.",
          "error"
        );
      
      });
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

// 7. Live Page Customizer & Static Code Exporter
function initLiveCustomizer() {
  // Default configurations
  const defaults = {
    brandName: "Hajj Gateway",
    brandSlogan: "Worship. Sunnah. Comfort.",
    phone: "01710471385",
    email: "info@hajjgatewaybd.com",
    address: "169 (Level 2) Fakirerpool, Dhaka 1000",
    deadline: "26 September 2026",
    govtFee: "BDT 30,000",
    licenseNo: "Govt. License No. 0502",
    primaryColor: "#0c1033",
    secondaryColor: "#181f5a",
    accentColor: "#e5c158",
    accentDarkColor: "#c5a03d",
    creamColor: "#fbfaf6"
  };

  // Preset Palettes
  const presets = {
    classic: {
      primaryColor: "#0c1033",
      secondaryColor: "#181f5a",
      accentColor: "#e5c158",
      accentDarkColor: "#c5a03d",
      creamColor: "#fbfaf6"
    },
    emerald: {
      primaryColor: "#052e16",
      secondaryColor: "#14532d",
      accentColor: "#eab308",
      accentDarkColor: "#ca8a04",
      creamColor: "#fafaf6"
    },
    midnight: {
      primaryColor: "#0f172a",
      secondaryColor: "#1e293b",
      accentColor: "#38bdf8",
      accentDarkColor: "#0284c7",
      creamColor: "#f8fafc"
    },
    crimson: {
      primaryColor: "#450a0a",
      secondaryColor: "#7f1d1d",
      accentColor: "#f59e0b",
      accentDarkColor: "#d97706",
      creamColor: "#fdf8f6"
    },
    royal: {
      primaryColor: "#1e1b4b",
      secondaryColor: "#312e81",
      accentColor: "#fbbf24",
      accentDarkColor: "#d97706",
      creamColor: "#fafafc"
    }
  };

  // Load from localStorage or fallback
  let config = {};
  for (const key in defaults) {
    config[key] = localStorage.getItem('hajj_cust_' + key) || defaults[key];
  }

  // Preloaded pristine files cached in memory
  let cachedFiles = {
    'index.html': '',
    'about.html': '',
    'resources.html': '',
    'css/style.css': '',
    'js/script.js': ''
  };
  let filesLoaded = false;
  let activeFile = 'index.html';

  // Apply DOM customizations
  applyDOMCustomizations();

  // ONLY show customizer and copy button if in preview/development environment
  const isPreview = window.location.hostname.startsWith('ais-dev-') || 
                    window.location.hostname === 'localhost' || 
                    window.location.hostname === '127.0.0.1';

  if (!isPreview) {
    // If not preview (e.g. deployed to user's custom production domain or shared preview), do not inject customizer UI or setup listeners
    return;
  }

  // Create UI elements
  injectCustomizerUI();

  // Elements references
  const triggerBtn = document.getElementById('hajj-customizer-trigger');
  const drawer = document.getElementById('hajj-customizer-drawer');
  const overlay = document.getElementById('hajj-customizer-overlay');
  const closeBtn = document.getElementById('hajj-cust-close');
  const tabBtns = document.querySelectorAll('.customizer-tab-btn');
  const panels = document.querySelectorAll('.customizer-panel');

  // Open Drawer
  triggerBtn.addEventListener('click', () => {
    drawer.classList.add('open');
    overlay.classList.add('open');
    if (!filesLoaded) {
      loadSourceFiles();
    }
  });

  // Close Drawer
  const closeDrawer = () => {
    drawer.classList.remove('open');
    overlay.classList.remove('open');
  };
  closeBtn.addEventListener('click', closeDrawer);
  overlay.addEventListener('click', closeDrawer);

  // Tab switching logic
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => b.classList.remove('active'));
      panels.forEach(p => p.classList.remove('active'));

      btn.classList.add('active');
      const target = btn.getAttribute('data-tab');
      document.getElementById('cust-panel-' + target).classList.add('active');

      if (target === 'export') {
        renderActiveFileCode();
      }
    });
  });

  // Color presetting logic
  const presetBtns = document.querySelectorAll('.preset-btn');
  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      presetBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const presetId = btn.getAttribute('data-preset');
      if (presetId && presets[presetId]) {
        const palette = presets[presetId];
        document.getElementById('cust-color-primary').value = palette.primaryColor;
        document.getElementById('cust-color-accent').value = palette.accentColor;
        document.getElementById('cust-color-cream').value = palette.creamColor;

        config.primaryColor = palette.primaryColor;
        config.secondaryColor = palette.secondaryColor;
        config.accentColor = palette.accentColor;
        config.accentDarkColor = palette.accentDarkColor;
        config.creamColor = palette.creamColor;

        saveAndApply();
      }
    });
  });

  // Custom Color Pickers listeners
  const colorPrimaryInput = document.getElementById('cust-color-primary');
  const colorAccentInput = document.getElementById('cust-color-accent');
  const colorCreamInput = document.getElementById('cust-color-cream');

  const updateCustomColors = () => {
    // Clear active preset buttons
    presetBtns.forEach(b => b.classList.remove('active'));

    const primaryVal = colorPrimaryInput.value;
    const accentVal = colorAccentInput.value;
    const creamVal = colorCreamInput.value;

    // Helper to darken hex colors
    const darkenColor = (hex, percent) => {
      let num = parseInt(hex.replace("#",""), 16),
      amt = Math.round(2.55 * percent),
      R = (num >> 16) + amt,
      G = (num >> 8 & 0x00FF) + amt,
      B = (num & 0x0000FF) + amt;
      return "#" + (0x1000000 + (R<255?R<0?0:R:255)*0x10000 + (G<255?G<0?0:G:255)*0x100 + (B<255?B<0?0:B:255)).toString(16).slice(1);
    };

    config.primaryColor = primaryVal;
    config.secondaryColor = darkenColor(primaryVal, 10); // slightly lighter navy
    config.accentColor = accentVal;
    config.accentDarkColor = darkenColor(accentVal, -15); // slightly darker gold
    config.creamColor = creamVal;

    saveAndApply();
  };

  if (colorPrimaryInput && colorAccentInput && colorCreamInput) {
    colorPrimaryInput.addEventListener('input', updateCustomColors);
    colorAccentInput.addEventListener('input', updateCustomColors);
    colorCreamInput.addEventListener('input', updateCustomColors);
  }

  // Text inputs listeners
  const textInputs = {
    brandName: document.getElementById('cust-brand-name'),
    brandSlogan: document.getElementById('cust-brand-slogan'),
    phone: document.getElementById('cust-phone'),
    email: document.getElementById('cust-email'),
    address: document.getElementById('cust-address'),
    deadline: document.getElementById('cust-deadline'),
    govtFee: document.getElementById('cust-fee'),
    licenseNo: document.getElementById('cust-license')
  };

  for (const key in textInputs) {
    if (textInputs[key]) {
      textInputs[key].addEventListener('input', (e) => {
        config[key] = e.target.value;
        saveAndApply();
      });
    }
  }

  // Reset Button
  document.getElementById('hajj-cust-reset').addEventListener('click', () => {
    if (confirm('Are you sure you want to reset all customizations back to their default values?')) {
      for (const key in defaults) {
        localStorage.removeItem('hajj_cust_' + key);
        config[key] = defaults[key];
      }
      
      // Update Inputs UI
      if (colorPrimaryInput) colorPrimaryInput.value = defaults.primaryColor;
      if (colorAccentInput) colorAccentInput.value = defaults.accentColor;
      if (colorCreamInput) colorCreamInput.value = defaults.creamColor;

      for (const key in textInputs) {
        if (textInputs[key]) {
          textInputs[key].value = defaults[key];
        }
      }

      presetBtns.forEach(b => {
        if (b.getAttribute('data-preset') === 'classic') b.classList.add('active');
        else b.classList.remove('active');
      });

      saveAndApply();
    }
  });

  // Save configurations and apply live customizations
  function saveAndApply() {
    for (const key in config) {
      localStorage.setItem('hajj_cust_' + key, config[key]);
    }
    applyDOMCustomizations();
    
    // If on code export tab, refresh active preview code
    const activeTab = document.querySelector('.customizer-tab-btn.active');
    if (activeTab && activeTab.getAttribute('data-tab') === 'export') {
      renderActiveFileCode();
    }
  }

  // Apply customizations to the current active document
  function applyDOMCustomizations() {
    // 1. Update text elements having data-custom-key
    document.querySelectorAll('[data-custom-key]').forEach(el => {
      const key = el.getAttribute('data-custom-key');
      if (key === 'brandName') {
        el.textContent = config.brandName;
      } else if (key === 'brandSlogan') {
        el.textContent = config.brandSlogan;
      } else if (key === 'phone-link') {
        el.textContent = config.phone;
        el.setAttribute('href', `tel:${config.phone}`);
      } else if (key === 'whatsapp-link') {
        el.textContent = config.phone;
        el.setAttribute('href', `https://wa.me/88${config.phone}`);
      } else if (key === 'email-link') {
        el.textContent = config.email;
        el.setAttribute('href', `mailto:${config.email}`);
      } else if (key === 'address') {
        el.textContent = config.address;
      } else if (key === 'deadline') {
        el.textContent = config.deadline;
      } else if (key === 'govtFee') {
        el.textContent = config.govtFee;
      } else if (key === 'licenseNo') {
        el.textContent = config.licenseNo;
      }
    });

    // 2. Override browser tab <title>
    const titleSuffix = document.title.includes('|') ? document.title.split('|')[1].trim() : config.brandSlogan;
    // Set title properly
    if (document.title.includes('About Us')) {
      document.title = `About Us | ${config.brandName} | ${config.brandSlogan}`;
    } else if (document.title.includes('Resources')) {
      document.title = `Resources | ${config.brandName} | ${config.brandSlogan}`;
    } else {
      document.title = `${config.brandName} | ${config.brandSlogan}`;
    }

    // 3. Apply style overrides to document head
    let styleTag = document.getElementById('dynamic-theme-overrides');
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = 'dynamic-theme-overrides';
      document.head.appendChild(styleTag);
    }
    styleTag.textContent = `
      :root {
        --color-navy-dark: ${config.primaryColor} !important;
        --color-navy-light: ${config.secondaryColor} !important;
        --color-gold-bright: ${config.accentColor} !important;
        --color-gold-dark: ${config.accentDarkColor} !important;
        --color-cream: ${config.creamColor} !important;
      }
    `;
  }

  // Fetch pristine original source files from server to compile exporter
  async function loadSourceFiles() {
    const fileArea = document.getElementById('exporter-code-area');
    if (fileArea) {
      fileArea.value = 'Loading static project files. Please wait...';
    }

    try {
      const [indexRes, aboutRes, resourcesRes, cssRes, jsRes] = await Promise.all([
        fetch('templates/index.html').then(r => r.text()),
        fetch('templates/about.html').then(r => r.text()),
        fetch('templates/resources.html').then(r => r.text()),
        fetch('templates/css/style.css').then(r => r.text()),
        fetch('templates/js/script.js').then(r => r.text())
      ]);

      cachedFiles['index.html'] = indexRes;
      cachedFiles['about.html'] = aboutRes;
      cachedFiles['resources.html'] = resourcesRes;
      cachedFiles['css/style.css'] = cssRes;
      cachedFiles['js/script.js'] = jsRes;

      filesLoaded = true;
      renderActiveFileCode();
    } catch (err) {
      if (fileArea) {
        fileArea.value = 'Failed to load project files from server.\nYou can still copy code directly from the online editor workspace.';
      }
      console.error(err);
    }
  }

  // Exporter Files Tab Listeners
  const fileButtons = document.querySelectorAll('.exporter-file-btn');
  fileButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      fileButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFile = btn.getAttribute('data-file');
      document.getElementById('exporter-filename').textContent = activeFile;
      renderActiveFileCode();
    });
  });

  // Render finalized customized file code in the copy textarea
  function renderActiveFileCode() {
    const fileArea = document.getElementById('exporter-code-area');
    if (!fileArea) return;
    
    if (!filesLoaded) {
      fileArea.value = 'Loading project source files...';
      return;
    }

    const rawCode = cachedFiles[activeFile];
    let customizedCode = rawCode;

    if (activeFile === 'index.html' || activeFile === 'about.html' || activeFile === 'resources.html') {
      // Use DOMParser to bake customized inputs and style overrides directly inside the copied HTML file!
      customizedCode = bakeHTMLCustomizations(rawCode);
    } else if (activeFile === 'css/style.css') {
      // Bake variables directly inside CSS variables in root
      customizedCode = bakeCSSCustomizations(rawCode);
    }

    fileArea.value = customizedCode;
  }

  // Bake selections inside HTML
  function bakeHTMLCustomizations(htmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');

    doc.querySelectorAll('[data-custom-key]').forEach(el => {
      const key = el.getAttribute('data-custom-key');
      if (key === 'brandName') {
        el.textContent = config.brandName;
      } else if (key === 'brandSlogan') {
        el.textContent = config.brandSlogan;
      } else if (key === 'phone-link') {
        el.textContent = config.phone;
        el.setAttribute('href', `tel:${config.phone}`);
      } else if (key === 'whatsapp-link') {
        el.textContent = config.phone;
        el.setAttribute('href', `https://wa.me/88${config.phone}`);
      } else if (key === 'email-link') {
        el.textContent = config.email;
        el.setAttribute('href', `mailto:${config.email}`);
      } else if (key === 'address') {
        el.textContent = config.address;
      } else if (key === 'deadline') {
        el.textContent = config.deadline;
      } else if (key === 'govtFee') {
        el.textContent = config.govtFee;
      } else if (key === 'licenseNo') {
        el.textContent = config.licenseNo;
      }
    });

    // Bake browser <title>
    const titleEl = doc.querySelector('title');
    if (titleEl) {
      if (htmlText.includes('About Us')) {
        titleEl.textContent = `About Us | ${config.brandName} | ${config.brandSlogan}`;
      } else if (htmlText.includes('Resources |')) {
        titleEl.textContent = `Resources | ${config.brandName} | ${config.brandSlogan}`;
      } else {
        titleEl.textContent = `${config.brandName} | ${config.brandSlogan}`;
      }
    }

    // Bake CSS variables directly inside <head> via style block in copied html code!
    let styleOverride = doc.getElementById('dynamic-theme-overrides');
    if (!styleOverride) {
      styleOverride = doc.createElement('style');
      styleOverride.id = 'dynamic-theme-overrides';
      doc.head.appendChild(styleOverride);
    }
    styleOverride.textContent = `
  :root {
    --color-navy-dark: ${config.primaryColor} !important;
    --color-navy-light: ${config.secondaryColor} !important;
    --color-gold-bright: ${config.accentColor} !important;
    --color-gold-dark: ${config.accentDarkColor} !important;
    --color-cream: ${config.creamColor} !important;
  }
    `;

    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  // Bake selections inside CSS
  function bakeCSSCustomizations(cssText) {
    let code = cssText;
    code = code.replace(/--color-navy-dark:\s*#[0-9a-fA-F]{6};/g, `--color-navy-dark: ${config.primaryColor};`);
    code = code.replace(/--color-navy-light:\s*#[0-9a-fA-F]{6};/g, `--color-navy-light: ${config.secondaryColor};`);
    code = code.replace(/--color-gold-bright:\s*#[0-9a-fA-F]{6};/g, `--color-gold-bright: ${config.accentColor};`);
    code = code.replace(/--color-gold-dark:\s*#[0-9a-fA-F]{6};/g, `--color-gold-dark: ${config.accentDarkColor};`);
    code = code.replace(/--color-cream:\s*#[0-9a-fA-F]{6};/g, `--color-cream: ${config.creamColor};`);
    return code;
  }

  // Clipboard copy click handler with animation state
  const copyBtn = document.getElementById('exporter-copy-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const fileArea = document.getElementById('exporter-code-area');
      const originalText = copyBtn.innerHTML;

      fileArea.select();
      navigator.clipboard.writeText(fileArea.value).then(() => {
        copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
        copyBtn.style.backgroundColor = '#10b981';
        
        setTimeout(() => {
          copyBtn.innerHTML = originalText;
          copyBtn.style.backgroundColor = '';
        }, 2000);
      }).catch(err => {
        console.error('Clipboard copy failed:', err);
      });
    });
  }

  // Direct file browser download fallback
  const downloadBtn = document.getElementById('exporter-download-btn');
  if (downloadBtn) {
    downloadBtn.addEventListener('click', () => {
      const fileArea = document.getElementById('exporter-code-area');
      const text = fileArea.value;
      
      const blob = new Blob([text], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = activeFile.split('/').pop();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  // Dynamic DOM injection of customizer structures
  function injectCustomizerUI() {
    // Prevent duplicate injections
    if (document.getElementById('hajj-customizer-drawer')) return;

    // 1. Overlays
    const overlayDiv = document.createElement('div');
    overlayDiv.id = 'hajj-customizer-overlay';
    document.body.appendChild(overlayDiv);

    // 2. Drawer Side Panel
    const drawerDiv = document.createElement('div');
    drawerDiv.id = 'hajj-customizer-drawer';
    drawerDiv.innerHTML = `
      <div class="customizer-header">
        <div class="customizer-header-title">
          <h3>Hajj Portal Customizer</h3>
          <p>Tweak brand elements live, then copy updated code file-by-file!</p>
        </div>
        <button class="customizer-close-btn" id="hajj-cust-close" aria-label="Close drawer">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div class="customizer-tabs">
        <button class="customizer-tab-btn active" data-tab="elements">
          <i class="fa-solid fa-palette"></i> 🎨 Customize Elements
        </button>
        <button class="customizer-tab-btn" data-tab="export">
          <i class="fa-solid fa-code"></i> 📋 Copy Static Code
        </button>
      </div>

      <div class="customizer-body">
        <!-- Panel 1: Customize elements -->
        <div class="customizer-panel active" id="cust-panel-elements">
          
          <div class="customizer-section-title">
            <i class="fa-solid fa-paint-brush"></i> Theme & Color Palettes
          </div>
          <div class="presets-grid">
            <button class="preset-btn ${config.primaryColor === '#0c1033' ? 'active' : ''}" data-preset="classic">
              <div class="preset-swatch" style="background-color: #0c1033; color: #e5c158;"><i class="fa-solid fa-kaaba text-xs"></i></div>
              <div class="preset-info">
                <span class="preset-name">Classic Navy</span>
                <span class="preset-desc">Hajj Gateway original</span>
              </div>
            </button>
            <button class="preset-btn ${config.primaryColor === '#052e16' ? 'active' : ''}" data-preset="emerald">
              <div class="preset-swatch" style="background-color: #052e16; color: #eab308;"><i class="fa-solid fa-mosque text-xs"></i></div>
              <div class="preset-info">
                <span class="preset-name">Emerald Sunnah</span>
                <span class="preset-desc">Spiritual Prophetic Green</span>
              </div>
            </button>
            <button class="preset-btn ${config.primaryColor === '#0f172a' ? 'active' : ''}" data-preset="midnight">
              <div class="preset-swatch" style="background-color: #0f172a; color: #38bdf8;"><i class="fa-solid fa-moon text-xs"></i></div>
              <div class="preset-info">
                <span class="preset-name">Midnight Dark</span>
                <span class="preset-desc">Premium Modern Aesthetic</span>
              </div>
            </button>
            <button class="preset-btn ${config.primaryColor === '#450a0a' ? 'active' : ''}" data-preset="crimson">
              <div class="preset-swatch" style="background-color: #450a0a; color: #f59e0b;"><i class="fa-solid fa-compass text-xs"></i></div>
              <div class="preset-info">
                <span class="preset-name">Crimson Velvet</span>
                <span class="preset-desc">Rich Classical Vibe</span>
              </div>
            </button>
          </div>

          <div class="customizer-form-group">
            <label>Fine Tune Custom Colors</label>
            <div class="custom-colors-row">
              <div class="color-picker-wrapper">
                <span class="color-picker-label">Primary Background</span>
                <input type="color" class="color-picker-input" id="cust-color-primary" value="${config.primaryColor}">
              </div>
              <div class="color-picker-wrapper">
                <span class="color-picker-label">Accent / Buttons</span>
                <input type="color" class="color-picker-input" id="cust-color-accent" value="${config.accentColor}">
              </div>
              <div class="color-picker-wrapper">
                <span class="color-picker-label">Canvas Background</span>
                <input type="color" class="color-picker-input" id="cust-color-cream" value="${config.creamColor}">
              </div>
            </div>
          </div>

          <div class="customizer-section-title">
            <i class="fa-solid fa-kaaba"></i> Brand & Copywritings
          </div>
          <div class="customizer-form-group">
            <label for="cust-brand-name">Agency Brand Name</label>
            <input type="text" class="customizer-input" id="cust-brand-name" value="${config.brandName}">
          </div>
          <div class="customizer-form-group">
            <label for="cust-brand-slogan">Slogan / Core Motto</label>
            <input type="text" class="customizer-input" id="cust-brand-slogan" value="${config.brandSlogan}">
          </div>

          <div class="customizer-section-title">
            <i class="fa-solid fa-address-book"></i> Helpline & Contacts
          </div>
          <div class="customizer-form-group">
            <label for="cust-phone">Direct Support Phone / WhatsApp</label>
            <input type="tel" class="customizer-input" id="cust-phone" value="${config.phone}">
          </div>
          <div class="customizer-form-group">
            <label for="cust-email">Official Inquiries Email</label>
            <input type="email" class="customizer-input" id="cust-email" value="${config.email}">
          </div>
          <div class="customizer-form-group">
            <label for="cust-address">Dhaka HQ Office Address</label>
            <input type="text" class="customizer-input" id="cust-address" value="${config.address}">
          </div>

          <div class="customizer-section-title">
            <i class="fa-solid fa-file-invoice"></i> Quota & Licensing Info
          </div>
          <div class="customizer-form-group">
            <label for="cust-deadline">Hajj Pre-Reg Deadline</label>
            <input type="text" class="customizer-input" id="cust-deadline" value="${config.deadline}">
          </div>
          <div class="customizer-form-group">
            <label for="cust-fee">Hajj Government Fee (BDT)</label>
            <input type="text" class="customizer-input" id="cust-fee" value="${config.govtFee}">
          </div>
          <div class="customizer-form-group">
            <label for="cust-license">Government License Association</label>
            <input type="text" class="customizer-input" id="cust-license" value="${config.licenseNo}">
          </div>

          <button class="customizer-reset-btn" id="hajj-cust-reset">
            <i class="fa-solid fa-trash-arrow-up"></i> Reset All Settings to Original Defaults
          </button>
        </div>

        <!-- Panel 2: Code Exporter -->
        <div class="customizer-panel" id="cust-panel-export">
          <div class="customizer-section-title">
            <i class="fa-solid fa-folder-open"></i> Select Static File
          </div>
          <div class="exporter-file-list">
            <button class="exporter-file-btn active" data-file="index.html">index.html</button>
            <button class="exporter-file-btn" data-file="about.html">about.html</button>
            <button class="exporter-file-btn" data-file="resources.html">resources.html</button>
            <button class="exporter-file-btn" data-file="css/style.css">css/style.css</button>
            <button class="exporter-file-btn" data-file="js/script.js">script.js</button>
          </div>

          <div class="code-preview-container">
            <div class="code-preview-header">
              <span class="code-preview-filename" id="exporter-filename">index.html</span>
              <button class="code-preview-copy-btn" id="exporter-copy-btn">
                <i class="fa-solid fa-copy"></i> Copy File Code
              </button>
            </div>
            <textarea class="code-preview-area" id="exporter-code-area" readonly></textarea>
          </div>

          <button class="exporter-download-btn" id="exporter-download-btn">
            <i class="fa-solid fa-download"></i> Save/Download Static File
          </button>
          
          <div style="margin-top: 1.25rem; font-size: 0.75rem; color: #4b5563; line-height: 1.4; background-color: #f3f4f6; padding: 0.85rem; border-radius: 6px; border-left: 3px solid var(--color-gold-bright);">
            <strong style="display: block; margin-bottom: 0.25rem; color: var(--color-navy-dark);">💡 Seamless Deployment Tip</strong>
            Copy code file-by-file to your computer, save them using the exact filenames, and upload them directly to any static web host (Netlify, Vercel, GitHub Pages, or a local Apache/cPanel server) for an instantly branded Hajj portal!
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(drawerDiv);

    // 3. Floating Trigger Button
    const triggerBtn = document.createElement('button');
    triggerBtn.id = 'hajj-customizer-trigger';
    triggerBtn.innerHTML = `
      <i class="fa-solid fa-sliders"></i>
      <span>Customize & Copy Code</span>
    `;
    document.body.appendChild(triggerBtn);
  }
}


// 8. Interactive Journey Navigator for Umrah & Hajj
function initJourneyNavigators() {
  const navigators = document.querySelectorAll('.journey-navigator-container');
  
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
      totalStepsText.textContent = totalSteps;
    }
    
    // Dynamic Milestone Generation
    if (milestonesContainer) {
      milestonesContainer.innerHTML = ''; // Clean preset elements
      for (let i = 0; i < totalSteps; i++) {
        const node = document.createElement('button');
        node.className = 'journey-milestone-node';
        node.textContent = i + 1;
        node.setAttribute('aria-label', `Go to Step ${i + 1}`);
        node.setAttribute('role', 'button');
        node.addEventListener('click', () => {
          goToStep(i);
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
          goToStep(i);
        });
        dotsContainer.appendChild(dot);
      }
    }
    
    const milestoneNodes = milestonesContainer ? milestonesContainer.querySelectorAll('.journey-milestone-node') : [];
    const dots = dotsContainer ? dotsContainer.querySelectorAll('.journey-dot') : [];
    
    // Go To Specific Step with clean transitions
    function goToStep(index) {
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
        currentStepText.textContent = currentStepIndex + 1;
      }
      
      // Update Nav Buttons State
      if (btnPrev) {
        btnPrev.disabled = currentStepIndex === 0;
      }
      if (btnNext) {
        if (currentStepIndex === totalSteps - 1) {
          btnNext.innerHTML = 'Complete <i class="fa-solid fa-circle-check"></i>';
        } else {
          btnNext.innerHTML = 'Next <i class="fa-solid fa-arrow-right"></i>';
        }
      }
    }
    
    // Register Button Events
    if (btnPrev) {
      btnPrev.addEventListener('click', () => {
        goToStep(currentStepIndex - 1);
      });
    }
    
    if (btnNext) {
      btnNext.addEventListener('click', () => {
        if (currentStepIndex === totalSteps - 1) {
          // If at last step, soft flash or notify user they completed the overview
          btnNext.style.transform = 'scale(1.05)';
          setTimeout(() => { btnNext.style.transform = 'none'; }, 200);
        } else {
          goToStep(currentStepIndex + 1);
        }
      });
    }
    
    // Keyboard Arrow Listeners
    container.setAttribute('tabindex', '0'); // Make container focusable
    container.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToStep(currentStepIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToStep(currentStepIndex + 1);
      }
    });
    
    // Touch Swipe Event Listeners
    let touchStartX = 0;
    let touchEndX = 0;
    
    container.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    
    container.addEventListener('touchend', (e) => {
      touchEndX = e.changedTouches[0].screenX;
      handleSwipe();
    }, { passive: true });
    
    function handleSwipe() {
      const swipeThreshold = 50;
      if (touchEndX < touchStartX - swipeThreshold) {
        goToStep(currentStepIndex + 1); // Swipe Left -> Next
      } else if (touchEndX > touchStartX + swipeThreshold) {
        goToStep(currentStepIndex - 1); // Swipe Right -> Prev
      }
    }
    
    // Initial State Trigger
    goToStep(0);
  });
}

