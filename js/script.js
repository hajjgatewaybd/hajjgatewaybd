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


// ==============================================
// 1. Sticky Navbar Navigation
// ==============================================

function initStickyNavbar() {
  const navbar = document.getElementById('navbar');

  if (!navbar) return;

  let isScrolled = false;
  let ticking = false;

  window.addEventListener(
    'scroll',
    () => {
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
    },
    { passive: true }
  );
}


// ==============================================
// 2. Mobile Responsive Toggle Menu
// ==============================================

function initMobileMenu() {
  const toggleBtn = document.getElementById('nav-toggle');
  const navMenu = document.getElementById('nav-menu');

  if (!toggleBtn || !navMenu) return;

  toggleBtn.addEventListener('click', () => {
    const expanded =
      toggleBtn.getAttribute('aria-expanded') === 'true';

    toggleBtn.setAttribute(
      'aria-expanded',
      String(!expanded)
    );

    toggleBtn.classList.toggle('active');
    navMenu.classList.toggle('active');
  });

  const navLinks = navMenu.querySelectorAll('a');

  navLinks.forEach(link => {
    link.addEventListener('click', () => {
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.classList.remove('active');
      navMenu.classList.remove('active');
    });
  });
}


// ==============================================
// 3. Interactive Tooltips
// ==============================================

function initInteractiveTooltips() {
  if (window.innerWidth <= 1024) return;

  let tooltipElement =
    document.getElementById('global-tooltip');

  const triggers =
    document.querySelectorAll('[data-tooltip]');

  if (triggers.length === 0) return;

  if (!tooltipElement) {
    tooltipElement = document.createElement('div');
    tooltipElement.id = 'global-tooltip';
    tooltipElement.className =
      'interactive-tooltip';

    document.body.appendChild(tooltipElement);
  }

  triggers.forEach(trigger => {

    trigger.addEventListener(
      'mouseenter',
      () => {
        const tooltipText =
          trigger.getAttribute('data-tooltip');

        if (!tooltipText) return;

        tooltipElement.textContent = tooltipText;

        tooltipElement.classList.add('visible');

        positionTooltip(
          trigger,
          tooltipElement
        );
      }
    );

    trigger.addEventListener(
      'mouseleave',
      () => {
        tooltipElement.classList.remove(
          'visible'
        );
      }
    );
  });

  function positionTooltip(
    trigger,
    tooltip
  ) {
    const triggerRect =
      trigger.getBoundingClientRect();

    const tooltipRect =
      tooltip.getBoundingClientRect();

    let top =
      triggerRect.top +
      window.scrollY -
      tooltipRect.height -
      10;

    let left =
      triggerRect.left +
      window.scrollX +
      triggerRect.width / 2 -
      tooltipRect.width / 2;

    if (top < window.scrollY) {
      top =
        triggerRect.bottom +
        window.scrollY +
        10;
    }

    if (left < 10) {
      left = 10;
    } else if (
      left + tooltipRect.width >
      window.innerWidth - 10
    ) {
      left =
        window.innerWidth -
        tooltipRect.width -
        10;
    }

    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${left}px`;
  }
}


// ==============================================
// 4. Cloudflare Turnstile
// ==============================================

// Stores ONLY a genuine token returned by Cloudflare.
let currentTurnstileToken = '';

// Stores the Turnstile widget ID so it can be reset.
let turnstileWidgetId = null;


function initTurnstileVerification() {
  const cfContainer =
    document.querySelector('.cf-turnstile');

  const checkbox =
    document.querySelector('.turnstile-checkbox');

  const textContainer =
    document.querySelector('.turnstile-text');

  const isBangla =
    document.documentElement.lang === 'bn';

  if (!cfContainer) {
    console.warn(
      'Cloudflare Turnstile container not found.'
    );

    return;
  }


  function updateVerificationUI(isVerified) {
    if (checkbox) {
      if (isVerified) {
        checkbox.classList.add('checked');
        checkbox.style.backgroundColor = '#10b981';

        checkbox.innerHTML =
          '<i class="fa-solid fa-check text-white"></i>';

      } else {
        checkbox.classList.remove('checked');
        checkbox.style.backgroundColor =
          'transparent';

        checkbox.innerHTML = '';
      }
    }

    if (textContainer) {
      if (isVerified) {
        textContainer.innerHTML =
          isBangla
            ? '<i class="fa-solid fa-shield-halved" style="color:#10b981;"></i> নিরাপত্তা যাচাইকরণ সম্পন্ন হয়েছে'
            : '<i class="fa-solid fa-shield-halved" style="color:#10b981;"></i> Security verification complete';

      } else {
        textContainer.innerHTML =
          isBangla
            ? '<i class="fa-solid fa-shield-halved" style="color:#f59e0b;"></i> অনুগ্রহ করে নিরাপত্তা যাচাইকরণ সম্পন্ন করুন'
            : '<i class="fa-solid fa-shield-halved" style="color:#f59e0b;"></i> Please complete security verification';
      }
    }
  }


  function renderTurnstile() {
    if (typeof window.turnstile === 'undefined') {
      console.warn(
        'Cloudflare Turnstile API is not loaded yet.'
      );

      setTimeout(
        renderTurnstile,
        250
      );

      return;
    }

    if (turnstileWidgetId !== null) {
      return;
    }

    const sitekey =
      cfContainer.getAttribute('data-sitekey');

    if (!sitekey) {
      console.error(
        'Cloudflare Turnstile site key is missing.'
      );

      return;
    }

    try {
      turnstileWidgetId =
        window.turnstile.render(
          cfContainer,
          {
            sitekey: sitekey,

            callback: function(token) {
              // This token comes directly from Cloudflare.
              currentTurnstileToken = token;

              console.log(
                'Turnstile verification successful.'
              );

              updateVerificationUI(true);
            },

            'expired-callback': function() {
              console.log(
                'Turnstile token expired.'
              );

              currentTurnstileToken = '';

              updateVerificationUI(false);
            },

            'error-callback': function() {
              console.error(
                'Cloudflare Turnstile verification failed.'
              );

              currentTurnstileToken = '';

              updateVerificationUI(false);
            }
          }
        );

    } catch (error) {
      console.error(
        'Turnstile render error:',
        error
      );
    }
  }


  renderTurnstile();
}


// ==============================================
// Helper: Reset Turnstile
// ==============================================

function resetTurnstileVerification() {
  currentTurnstileToken = '';

  const checkbox =
    document.querySelector('.turnstile-checkbox');

  const textContainer =
    document.querySelector('.turnstile-text');

  const isBangla =
    document.documentElement.lang === 'bn';

  if (checkbox) {
    checkbox.classList.remove('checked');
    checkbox.style.backgroundColor =
      'transparent';

    checkbox.innerHTML = '';
  }

  if (textContainer) {
    textContainer.innerHTML =
      isBangla
        ? '<i class="fa-solid fa-shield-halved" style="color:#f59e0b;"></i> অনুগ্রহ করে নিরাপত্তা যাচাইকরণ সম্পন্ন করুন'
        : '<i class="fa-solid fa-shield-halved" style="color:#f59e0b;"></i> Please complete security verification';
  }

  if (
    turnstileWidgetId !== null &&
    typeof window.turnstile !== 'undefined'
  ) {
    try {
      window.turnstile.reset(
        turnstileWidgetId
      );

    } catch (error) {
      console.warn(
        'Could not reset Turnstile:',
        error
      );
    }
  }
}


// ==============================================
// 5. Inquiry Form Submission
// ==============================================

function initFormSubmission() {
  const form =
    document.getElementById(
      'hajj-inquiry-form'
    );

  const statusEl =
    document.getElementById(
      'form-status-message'
    );

  const submitBtn =
    document.getElementById(
      'form-submit-btn'
    );

  const isProductionDomain =
    window.location.hostname ===
      'hajjgatewaybd.com' ||
    window.location.hostname ===
      'www.hajjgatewaybd.com';

  // IMPORTANT:
  // This points only to the enquiry Worker.
  // It does not affect the chatbot Worker.
  const workerUrl =
    isProductionDomain
      ? 'https://api.hajjgatewaybd.com/'
      : '/api/enquiry';

  const isBangla =
    document.documentElement.lang === 'bn';

  if (!form) return;


  // --------------------------------------------
  // Conditional Referrer Field
  // --------------------------------------------

  const heardAboutSelect =
    form.querySelector(
      '[name="heardAbout"]'
    );

  const referrerGroup =
    form.querySelector(
      '#referrer-group'
    );


  if (
    heardAboutSelect &&
    referrerGroup
  ) {
    heardAboutSelect.addEventListener(
      'change',
      () => {
        if (
          heardAboutSelect.value ===
          'Recommended by someone'
        ) {
          referrerGroup.style.display =
            'block';

          setTimeout(() => {
            referrerGroup.style.opacity =
              '1';

            referrerGroup.style.maxHeight =
              '100px';
          }, 10);

        } else {
          referrerGroup.style.opacity =
            '0';

          referrerGroup.style.maxHeight =
            '0';

          setTimeout(() => {
            if (
              heardAboutSelect.value !==
              'Recommended by someone'
            ) {
              referrerGroup.style.display =
                'none';
            }
          }, 300);

          const referrerInput =
            referrerGroup.querySelector(
              '[name="referrerName"]'
            );

          if (referrerInput) {
            referrerInput.value = '';
          }
        }
      }
    );
  }


  // --------------------------------------------
  // Form Reset
  // --------------------------------------------

  form.addEventListener(
    'reset',
    () => {
      if (referrerGroup) {
        referrerGroup.style.opacity = '0';

        referrerGroup.style.maxHeight =
          '0';

        setTimeout(() => {
          referrerGroup.style.display =
            'none';
        }, 300);
      }

      resetTurnstileVerification();
    }
  );


  // --------------------------------------------
  // Form Submit
  // --------------------------------------------

  form.addEventListener(
    'submit',
    async (e) => {
      e.preventDefault();


      // ----------------------------------------
      // Require a REAL Turnstile token
      // ----------------------------------------

      if (!currentTurnstileToken) {
        showStatus(
          isBangla
            ? 'অনুগ্রহ করে ক্লাউডফ্লেয়ার নিরাপত্তা যাচাইকরণ সম্পন্ন করুন।'
            : 'Please complete the security verification before submitting.',
          'error'
        );

        return;
      }


      // ----------------------------------------
      // Capture Form Data
      // ----------------------------------------

      const formData =
        new FormData(form);

      const name =
        (
          formData.get('name') || ''
        ).trim();

      const phone =
        (
          formData.get('phone') || ''
        ).trim();

      const email =
        (
          formData.get('email') || ''
        ).trim();

      const hajjYear =
        (
          formData.get('hajjYear') || ''
        ).trim();

      const packageInterest =
        (
          formData.get(
            'packageInterest'
          ) || ''
        ).trim();

      const message =
        (
          formData.get('message') || ''
        ).trim();

      const heardAbout =
        (
          formData.get(
            'heardAbout'
          ) || ''
        ).trim();

      const referrerName =
        (
          formData.get(
            'referrerName'
          ) || ''
        ).trim();

      const numPilgrims =
        parseInt(
          formData.get('numPilgrims'),
          10
        ) || 1;


      // ----------------------------------------
      // Client-side Validation
      // ----------------------------------------

      if (
        name.length < 2 ||
        name.length > 100
      ) {
        showStatus(
          isBangla
            ? 'অনুগ্রহ করে আপনার সঠিক নাম লিখুন (২ থেকে ১০০ অক্ষর)।'
            : 'Please enter a valid name (2–100 characters).',
          'error'
        );

        return;
      }


      const phoneRegex =
        /^[+]?[0-9\s\-().]{6,25}$/;

      if (!phoneRegex.test(phone)) {
        showStatus(
          isBangla
            ? 'অনুগ্রহ করে একটি সঠিক ফোন নম্বর লিখুন।'
            : 'Please enter a valid phone number.',
          'error'
        );

        return;
      }


      const emailRegex =
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!emailRegex.test(email)) {
        showStatus(
          isBangla
            ? 'অনুগ্রহ করে একটি সঠিক ইমেল ঠিকানা লিখুন।'
            : 'Please enter a valid email address.',
          'error'
        );

        return;
      }


      // ----------------------------------------
      // Submission State
      // ----------------------------------------

      if (submitBtn) {
        submitBtn.disabled = true;

        submitBtn.innerHTML =
          isBangla
            ? '<i class="fa-solid fa-spinner fa-spin"></i> সাবমিট হচ্ছে...'
            : '<i class="fa-solid fa-spinner fa-spin"></i> Submitting Inquiry...';
      }


      // ----------------------------------------
      // Build Payload
      // ----------------------------------------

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

        // Genuine Cloudflare Turnstile token only.
        turnstileToken:
          currentTurnstileToken
      };


      try {

        const response =
          await fetch(
            workerUrl,
            {
              method: 'POST',

              headers: {
                'Content-Type':
                  'application/json'
              },

              body:
                JSON.stringify(payload)
            }
          );


        const result =
          await response
            .json()
            .catch(() => ({}));


        if (
          !response.ok ||
          !result.success
        ) {
          throw new Error(
            result.error ||
            (
              isBangla
                ? 'তথ্য পাঠানো সম্ভব হয়নি।'
                : 'Submission failed.'
            )
          );
        }


        // --------------------------------------
        // Success
        // --------------------------------------

        if (submitBtn) {
          submitBtn.disabled = false;

          submitBtn.innerHTML =
            isBangla
              ? '<i class="fa-solid fa-check-double"></i> সাবমিট সফল হয়েছে। পরবর্তীটি সাবমিট করুন'
              : '<i class="fa-solid fa-check-double"></i> Inquiry Received! Submit Another';
        }


        showStatus(
          isBangla
            ? "আসসালামু 'আলাইকুম, " +
              name +
              '! আপনার প্রদত্ত তথ্য আমরা সফলভাবে গ্রহণ করেছি। হজ্জ গেটওয়ের একজন প্রতিনিধি শীঘ্রই আপনার সঙ্গে যোগাযোগ করবেন।'
            : "Assalamu 'alaikum, " +
              name +
              '! Your pre-registration inquiry has been successfully received. A Hajj Gateway representative will contact you soon.',
          'success'
        );


        form.reset();


        // form.reset() triggers the reset handler,
        // which resets Turnstile.


      } catch (err) {

        console.error(
          'Submission error:',
          err
        );


        if (submitBtn) {
          submitBtn.disabled = false;

          submitBtn.innerHTML =
            isBangla
              ? '<i class="fa-solid fa-paper-plane"></i> অনুসন্ধান সাবমিট করুন'
              : '<i class="fa-solid fa-paper-plane"></i> Submit Hajj Inquiry';
        }


        // Reset the token because a Turnstile token
        // should not be reused after a failed request.
        resetTurnstileVerification();


        showStatus(
          err.message ||
          (
            isBangla
              ? 'সাবমিট করার সময় একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
              : 'An error occurred during submission. Please try again.'
          ),
          'error'
        );
      }
    }
  );


  // --------------------------------------------
  // Status Message Helper
  // --------------------------------------------

  function showStatus(
    msg,
    type
  ) {
    if (!statusEl) return;

    statusEl.textContent = msg;

    statusEl.className =
      'form-status ' +
      (
        type === 'success'
          ? 'success'
          : 'error'
      );

    statusEl.classList.remove('hidden');

    statusEl.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    });
  }
}


// ==============================================
// 6. Interactive Journey Navigator
// ==============================================

function initJourneyNavigators() {
  const navigators =
    document.querySelectorAll(
      '.journey-navigator-container'
    );

  const isBangla =
    document.documentElement.lang === 'bn';


  function toBilingualNumber(num) {
    if (!isBangla) {
      return num.toString();
    }

    const banglaDigits = [
      '০', '১', '২', '৩', '৪',
      '৫', '৬', '৭', '৮', '৯'
    ];

    return num
      .toString()
      .split('')
      .map(
        digit =>
          banglaDigits[digit] || digit
      )
      .join('');
  }


  navigators.forEach(container => {

    const slides =
      container.querySelectorAll(
        '.journey-step-slide'
      );

    const milestonesContainer =
      container.querySelector(
        '.journey-milestones-container'
      );

    const progressFill =
      container.querySelector(
        '.journey-progress-fill'
      );

    const currentStepText =
      container.querySelector(
        '.current-step-num'
      );

    const totalStepsText =
      container.querySelector(
        '.total-steps-num'
      );

    const btnPrev =
      container.querySelector(
        '.btn-prev-step'
      );

    const btnNext =
      container.querySelector(
        '.btn-next-step'
      );

    const dotsContainer =
      container.querySelector(
        '.journey-dots-indicator'
      );


    if (slides.length === 0) return;


    let currentStepIndex = 0;

    const totalSteps =
      slides.length;


    if (totalStepsText) {
      totalStepsText.textContent =
        toBilingualNumber(totalSteps);
    }


    if (milestonesContainer) {

      milestonesContainer.innerHTML = '';

      for (
        let i = 0;
        i < totalSteps;
        i++
      ) {
        const node =
          document.createElement(
            'button'
          );

        node.className =
          'journey-milestone-node';

        node.textContent =
          toBilingualNumber(i + 1);

        node.setAttribute(
          'aria-label',
          isBangla
            ? `ধাপ ${toBilingualNumber(i + 1)}-এ যান`
            : `Go to Step ${i + 1}`
        );

        node.addEventListener(
          'click',
          () => {
            goToStep(i, true);
          }
        );

        milestonesContainer.appendChild(
          node
        );
      }
    }


    if (dotsContainer) {
      dotsContainer.innerHTML = `
        <div class="journey-slide-progress-track">
          <div class="journey-slide-progress-fill"></div>
        </div>
      `;
    }


    const milestoneNodes =
      milestonesContainer
        ? milestonesContainer.querySelectorAll(
            '.journey-milestone-node'
          )
        : [];


    const track =
      container.querySelector(
        '.journey-progress-track'
      );

    if (
      milestonesContainer &&
      track
    ) {
      milestonesContainer.appendChild(
        track
      );
    }


    function goToStep(
      index,
      shouldScroll = false
    ) {
      if (
        index < 0 ||
        index >= totalSteps
      ) {
        return;
      }


      currentStepIndex = index;


      slides.forEach(
        (slide, i) => {
          if (
            i === currentStepIndex
          ) {
            slide.classList.add(
              'active'
            );

            slide.style.display =
              'block';

          } else {
            slide.classList.remove(
              'active'
            );

            slide.style.display =
              'none';
          }
        }
      );


      milestoneNodes.forEach(
        (node, i) => {
          node.classList.remove(
            'active',
            'completed'
          );

          if (
            i === currentStepIndex
          ) {
            node.classList.add(
              'active'
            );

            node.setAttribute(
              'aria-current',
              'step'
            );

          } else if (
            i < currentStepIndex
          ) {
            node.classList.add(
              'completed'
            );

            node.removeAttribute(
              'aria-current'
            );

          } else {
            node.removeAttribute(
              'aria-current'
            );
          }
        }
      );


      if (dotsContainer) {

        const fill =
          dotsContainer.querySelector(
            '.journey-slide-progress-fill'
          );

        if (
          fill &&
          totalSteps > 0
        ) {
          const percentage =
            (
              (currentStepIndex + 1) /
              totalSteps
            ) * 100;

          fill.style.width =
            `${percentage}%`;
        }
      }


      if (
        progressFill &&
        totalSteps > 1
      ) {
        const fillPercentage =
          (
            currentStepIndex /
            (totalSteps - 1)
          ) * 100;

        progressFill.style.width =
          `${fillPercentage}%`;
      }


      if (currentStepText) {
        currentStepText.textContent =
          toBilingualNumber(
            currentStepIndex + 1
          );
      }


      if (btnPrev) {
        btnPrev.disabled =
          currentStepIndex === 0;
      }


      if (btnNext) {

        if (
          currentStepIndex ===
          totalSteps - 1
        ) {
          btnNext.innerHTML =
            isBangla
              ? 'শেষ <i class="fa-solid fa-circle-check"></i>'
              : 'Complete <i class="fa-solid fa-circle-check"></i>';

        } else {
          btnNext.innerHTML =
            isBangla
              ? 'পরবর্তী <i class="fa-solid fa-arrow-right"></i>'
              : 'Next <i class="fa-solid fa-arrow-right"></i>';
        }
      }


      if (
        milestonesContainer &&
        milestoneNodes[
          currentStepIndex
        ]
      ) {
        const activeNode =
          milestoneNodes[
            currentStepIndex
          ];

        const targetScrollLeft =
          activeNode.offsetLeft -
          milestonesContainer.clientWidth /
            2 +
          activeNode.clientWidth /
            2;

        milestonesContainer.scrollTo({
          left: targetScrollLeft,
          behavior: 'smooth'
        });
      }


      if (shouldScroll) {

        const elementPosition =
          container
            .getBoundingClientRect()
            .top;

        const offsetPosition =
          elementPosition +
          window.scrollY -
          100;

        window.scrollTo({
          top: offsetPosition,
          behavior: 'smooth'
        });
      }
    }


    if (btnPrev) {
      btnPrev.addEventListener(
        'click',
        () => {
          goToStep(
            currentStepIndex - 1,
            true
          );
        }
      );
    }


    if (btnNext) {
      btnNext.addEventListener(
        'click',
        () => {
          if (
            currentStepIndex ===
            totalSteps - 1
          ) {
            btnNext.style.transform =
              'scale(1.05)';

            setTimeout(() => {
              btnNext.style.transform =
                'none';
            }, 200);

          } else {
            goToStep(
              currentStepIndex + 1,
              true
            );
          }
        }
      );
    }


    container.setAttribute(
      'tabindex',
      '0'
    );


    container.addEventListener(
      'keydown',
      e => {
        if (
          e.key === 'ArrowLeft'
        ) {
          e.preventDefault();

          goToStep(
            currentStepIndex - 1,
            true
          );

        } else if (
          e.key === 'ArrowRight'
        ) {
          e.preventDefault();

          goToStep(
            currentStepIndex + 1,
            true
          );
        }
      }
    );


    let touchStartX = 0;
    let touchStartY = 0;
    let isSwiping = false;
    let swipeDirectionLocked = null;


    container.addEventListener(
      'touchstart',
      e => {
        if (
          e.touches.length === 1
        ) {
          touchStartX =
            e.touches[0].clientX;

          touchStartY =
            e.touches[0].clientY;

          isSwiping = true;
          swipeDirectionLocked = null;
        }
      },
      { passive: true }
    );


    container.addEventListener(
      'touchmove',
      e => {
        if (
          !isSwiping ||
          e.touches.length !== 1
        ) {
          return;
        }

        const currentX =
          e.touches[0].clientX;

        const currentY =
          e.touches[0].clientY;

        const diffX =
          Math.abs(
            currentX - touchStartX
          );

        const diffY =
          Math.abs(
            currentY - touchStartY
          );


        if (!swipeDirectionLocked) {
          if (
            diffX > 8 ||
            diffY > 8
          ) {
            if (
              diffX > diffY
            ) {
              swipeDirectionLocked =
                'horizontal';

            } else {
              swipeDirectionLocked =
                'vertical';

              isSwiping = false;
            }
          }
        }


        if (
          swipeDirectionLocked ===
          'horizontal'
        ) {
          if (e.cancelable) {
            e.preventDefault();
          }
        }
      },
      { passive: false }
    );


    container.addEventListener(
      'touchend',
      e => {
        if (
          !isSwiping ||
          swipeDirectionLocked !==
            'horizontal'
        ) {
          isSwiping = false;
          swipeDirectionLocked = null;

          return;
        }


        isSwiping = false;
        swipeDirectionLocked = null;


        if (
          e.changedTouches.length === 0
        ) {
          return;
        }


        const touchEndX =
          e.changedTouches[0].clientX;

        const touchEndY =
          e.changedTouches[0].clientY;

        const diffX =
          touchEndX -
          touchStartX;

        const diffY =
          touchEndY -
          touchStartY;

        const swipeThreshold = 50;


        if (
          Math.abs(diffX) >
            Math.abs(diffY) &&
          Math.abs(diffX) >
            swipeThreshold
        ) {
          if (diffX < 0) {
            goToStep(
              currentStepIndex + 1,
              true
            );

          } else {
            goToStep(
              currentStepIndex - 1,
              true
            );
          }
        }
      },
      { passive: true }
    );


    goToStep(0);
  });
}


// ==============================================
// 7. Language Switcher
// ==============================================

function initLanguageSwitcher() {
  const langBtn =
    document.getElementById(
      'lang-btn'
    );

  const langSwitcher =
    document.querySelector(
      '.lang-switcher'
    );


  if (
    langBtn &&
    langSwitcher
  ) {
    langBtn.addEventListener(
      'click',
      e => {
        e.preventDefault();
        e.stopPropagation();

        langSwitcher.classList.toggle(
          'active'
        );
      }
    );


    document.addEventListener(
      'click',
      e => {
        if (
          !langSwitcher.contains(
            e.target
          )
        ) {
          langSwitcher.classList.remove(
            'active'
          );
        }
      }
    );


    let langTicking = false;

    window.addEventListener(
      'scroll',
      () => {
        if (
          langSwitcher.classList.contains(
            'active'
          )
        ) {
          if (!langTicking) {
            window.requestAnimationFrame(
              () => {
                langSwitcher.classList.remove(
                  'active'
                );

                langTicking = false;
              }
            );

            langTicking = true;
          }
        }
      },
      { passive: true }
    );
  }


  function updateLanguageLinks() {
    const currentHash =
      window.location.hash;

    const langBtns =
      document.querySelectorAll(
        '.lang-toggle-btn'
      );

    langBtns.forEach(btn => {
      const href =
        btn.getAttribute('href');

      if (
        href &&
        href !== '#'
      ) {
        const baseUrl =
          href.split('#')[0];

        btn.setAttribute(
          'href',
          currentHash
            ? baseUrl + currentHash
            : baseUrl
        );
      }
    });
  }


  updateLanguageLinks();

  window.addEventListener(
    'hashchange',
    updateLanguageLinks
  );
}


// ==============================================
// 8. Lecture Video Playlist
// ==============================================

function initVideoLectures() {
  const player =
    document.getElementById(
      'lecture-series-player'
    );

  const toggleBtn =
    document.getElementById(
      'playlist-toggle-btn'
    );

  const itemsContainer =
    document.getElementById(
      'playlist-items-list'
    );

  const progressBadge =
    document.getElementById(
      'playlist-progress'
    );

  const prevBtn =
    document.getElementById(
      'playlist-prev-btn'
    );

  const nextBtn =
    document.getElementById(
      'playlist-next-btn'
    );

  const wrapper =
    document.getElementById(
      'lecture-player-wrapper'
    );

  const overlayPrev =
    document.getElementById(
      'playlist-overlay-prev'
    );

  const overlayNext =
    document.getElementById(
      'playlist-overlay-next'
    );

  const clickShield =
    document.getElementById(
      'playlist-click-shield'
    );

  const drawerOverlay =
    document.getElementById(
      'lecture-drawer-overlay'
    );

  const drawerPanel =
    document.getElementById(
      'lecture-drawer'
    );

  const drawerCloseBtn =
    document.getElementById(
      'lecture-drawer-close'
    );


  if (
    !player ||
    !toggleBtn ||
    !itemsContainer
  ) {
    return;
  }


  const isBangla =
    document.documentElement.lang === 'bn';


  const lectures = [
    {
      youtubeId: 'VAxBKq2Y85U',
      titleEn:
        'Why Perform Hajj? — Hajj & Umrah Series 1/5',
      titleBn:
        'হজ্জ্ব কেন করবেন? : হজ্জ্ব-উমরা সিরিজ ১/৫'
    },
    {
      youtubeId: 'wRrBl66Nmi8',
      titleEn:
        'Prerequisites, Women, Children, & Debts — Hajj & Umrah Series 2/5',
      titleBn:
        'হজ্জ্বের শর্ত, বদলী হজ্জ্ব, নারী, শিশু ও ঋণগ্রস্তের হজ্জ্ব : হজ্জ্ব-উমরা সিরিজ ২/৫'
    },
    {
      youtubeId: 'jXWtFqK8how',
      titleEn:
        'Preparation for Hajj — Hajj & Umrah Series 3/5',
      titleBn:
        'হজ্জ্বের পূর্বপ্রস্তুতি : হজ্জ্ব-উমরা সিরিজ ৩/৫'
    },
    {
      youtubeId: 'sS6LNyJi2mA',
      titleEn:
        'Method of Performing Umrah — Hajj & Umrah Series 4/5',
      titleBn:
        'উমরার পদ্ধতি : হজ্জ্ব-উমরা সিরিজ ৪/৫'
    },
    {
      youtubeId: '3lfxTYM_I4Y',
      titleEn:
        'Method of Performing Hajj — Hajj & Umrah Series 5/5',
      titleBn:
        'হজ্জ্বের পদ্ধতি : হজ্জ্ব-উমরা সিরিজ ৫/৫'
    }
  ];


  let currentPlayingIndex = 0;
  let isVideoPlaying = false;
  let overlaysVisible = false;


  function toBilingualNumber(num) {
    if (!isBangla) {
      return num.toString();
    }

    const banglaDigits = [
      '০', '১', '২', '৩', '৪',
      '৫', '৬', '৭', '৮', '৯'
    ];

    return num
      .toString()
      .split('')
      .map(
        digit =>
          banglaDigits[digit] || digit
      )
      .join('');
  }


  function openDrawer() {
    if (
      drawerOverlay &&
      drawerPanel
    ) {
      drawerOverlay.classList.add(
        'active'
      );

      drawerPanel.classList.add(
        'active'
      );

      drawerOverlay.setAttribute(
        'aria-hidden',
        'false'
      );

      drawerPanel.setAttribute(
        'aria-hidden',
        'false'
      );

      document.body.style.overflow =
        'hidden';
    }
  }


  function closeDrawer() {
    if (
      drawerOverlay &&
      drawerPanel
    ) {
      drawerOverlay.classList.remove(
        'active'
      );

      drawerPanel.classList.remove(
        'active'
      );

      drawerOverlay.setAttribute(
        'aria-hidden',
        'true'
      );

      drawerPanel.setAttribute(
        'aria-hidden',
        'true'
      );

      document.body.style.overflow = '';
    }
  }


  function selectLesson(index) {
    if (
      index < 0 ||
      index >= lectures.length
    ) {
      return;
    }

    currentPlayingIndex = index;
    isVideoPlaying = true;

    player.src =
      `https://www.youtube.com/embed/${lectures[index].youtubeId}?autoplay=1&enablejsapi=1`;

    renderPlaylist();

    closeDrawer();
  }


  function renderPlaylist() {
    itemsContainer.innerHTML = '';


    if (progressBadge) {
      const playedCount =
        currentPlayingIndex + 1;

      progressBadge.textContent =
        isBangla
          ? `${toBilingualNumber(playedCount)}/${toBilingualNumber(lectures.length)}টি প্লে হয়েছে`
          : `${playedCount}/${lectures.length} Played`;
    }


    if (prevBtn) {
      prevBtn.disabled =
        currentPlayingIndex === 0;

      prevBtn.style.opacity =
        currentPlayingIndex === 0
          ? '0.5'
          : '1';

      prevBtn.style.cursor =
        currentPlayingIndex === 0
          ? 'not-allowed'
          : 'pointer';
    }


    if (nextBtn) {
      nextBtn.disabled =
        currentPlayingIndex ===
        lectures.length - 1;

      nextBtn.style.opacity =
        nextBtn.disabled
          ? '0.5'
          : '1';

      nextBtn.style.cursor =
        nextBtn.disabled
          ? 'not-allowed'
          : 'pointer';
    }


    if (overlayPrev) {
      overlayPrev.style.display =
        currentPlayingIndex === 0
          ? 'none'
          : 'flex';
    }


    if (overlayNext) {
      overlayNext.style.display =
        currentPlayingIndex ===
        lectures.length - 1
          ? 'none'
          : 'flex';
    }


    lectures.forEach(
      (lecture, index) => {

        const item =
          document.createElement(
            'button'
          );

        item.type = 'button';

        item.style.width = '100%';
        item.style.display = 'flex';
        item.style.alignItems =
          'center';
        item.style.gap =
          '0.75rem';
        item.style.padding =
          '0.85rem 1rem';
        item.style.border =
          '1px solid rgba(197, 160, 61, 0.15)';
        item.style.borderRadius =
          '6px';
        item.style.textAlign =
          'left';
        item.style.fontFamily =
          'var(--font-sans)';
        item.style.fontSize =
          '0.88rem';
        item.style.cursor =
          'pointer';
        item.style.transition =
          'all 0.2s';
        item.style.outline =
          'none';


        let statusIcon = '';
        let statusLabel = '';


        if (
          index < currentPlayingIndex
        ) {
          item.style.backgroundColor =
            'rgba(16, 185, 129, 0.04)';

          item.style.borderColor =
            'rgba(16, 185, 129, 0.2)';

          item.style.color =
            'var(--color-charcoal)';

          statusIcon =
            '<span style="color:#10b981;font-weight:bold;flex-shrink:0;"><i class="fa-solid fa-circle-check"></i></span>';

        } else if (
          index === currentPlayingIndex
        ) {
          item.style.backgroundColor =
            'rgba(197, 160, 61, 0.12)';

          item.style.borderColor =
            'var(--color-gold-bright)';

          item.style.color =
            'var(--color-navy-dark)';

          item.style.fontWeight =
            '600';

          statusIcon =
            '<span style="color:var(--color-gold-dark);flex-shrink:0;"><i class="fa-solid fa-circle-play"></i></span>';

          statusLabel =
            `<span style="font-size:0.72rem;color:var(--color-navy-dark);background-color:var(--color-gold-bright);font-weight:600;padding:0.15rem 0.5rem;border-radius:4px;margin-left:auto;white-space:nowrap;">${isBangla ? 'এখন চলছে' : 'Currently Playing'}</span>`;

        } else {
          item.style.backgroundColor =
            'var(--color-white)';

          item.style.color =
            'var(--color-text-light)';

          statusIcon =
            '<span style="color:#cbd5e1;flex-shrink:0;"><i class="fa-regular fa-circle"></i></span>';
        }


        const titleText =
          isBangla
            ? lecture.titleBn
            : lecture.titleEn;


        item.innerHTML = `
          ${statusIcon}
          <span style="flex-grow:1;text-align:left;display:block;overflow:hidden;text-overflow:ellipsis;line-height:1.4;">
            ${titleText}
          </span>
          ${statusLabel}
        `;


        item.addEventListener(
          'click',
          () => {
            selectLesson(index);
          }
        );


        itemsContainer.appendChild(
          item
        );
      }
    );
  }


  toggleBtn.addEventListener(
    'click',
    openDrawer
  );


  if (drawerCloseBtn) {
    drawerCloseBtn.addEventListener(
      'click',
      closeDrawer
    );
  }


  if (drawerOverlay) {
    drawerOverlay.addEventListener(
      'click',
      closeDrawer
    );
  }


  document.addEventListener(
    'keydown',
    e => {
      if (
        e.key === 'Escape' &&
        drawerPanel &&
        drawerPanel.classList.contains(
          'active'
        )
      ) {
        closeDrawer();
      }
    }
  );


  if (prevBtn) {
    prevBtn.addEventListener(
      'click',
      () => {
        if (
          currentPlayingIndex > 0
        ) {
          selectLesson(
            currentPlayingIndex - 1
          );
        }
      }
    );
  }


  if (nextBtn) {
    nextBtn.addEventListener(
      'click',
      () => {
        if (
          currentPlayingIndex <
          lectures.length - 1
        ) {
          selectLesson(
            currentPlayingIndex + 1
          );
        }
      }
    );
  }


  function togglePlayPause() {
    if (
      !player ||
      !player.contentWindow
    ) {
      return;
    }

    if (isVideoPlaying) {
      player.contentWindow.postMessage(
        '{"event":"command","func":"pauseVideo","args":""}',
        '*'
      );

      isVideoPlaying = false;

    } else {
      player.contentWindow.postMessage(
        '{"event":"command","func":"playVideo","args":""}',
        '*'
      );

      isVideoPlaying = true;
    }
  }


  const showOverlays = () => {

    if (
      currentPlayingIndex > 0 &&
      overlayPrev
    ) {
      overlayPrev.style.opacity = '1';

      overlayPrev.style.pointerEvents =
        'auto';
    }

    if (
      currentPlayingIndex <
        lectures.length - 1 &&
      overlayNext
    ) {
      overlayNext.style.opacity = '1';

      overlayNext.style.pointerEvents =
        'auto';
    }

    overlaysVisible = true;
  };


  const hideOverlays = () => {

    if (overlayPrev) {
      overlayPrev.style.opacity = '0';

      overlayPrev.style.pointerEvents =
        'none';
    }

    if (overlayNext) {
      overlayNext.style.opacity = '0';

      overlayNext.style.pointerEvents =
        'none';
    }

    overlaysVisible = false;
  };


  if (overlayPrev) {
    overlayPrev.addEventListener(
      'click',
      e => {
        e.stopPropagation();

        if (
          currentPlayingIndex > 0
        ) {
          selectLesson(
            currentPlayingIndex - 1
          );

          showOverlays();
        }
      }
    );
  }


  if (overlayNext) {
    overlayNext.addEventListener(
      'click',
      e => {
        e.stopPropagation();

        if (
          currentPlayingIndex <
          lectures.length - 1
        ) {
          selectLesson(
            currentPlayingIndex + 1
          );

          showOverlays();
        }
      }
    );
  }


  if (clickShield) {
    clickShield.addEventListener(
      'click',
      e => {
        e.stopPropagation();

        togglePlayPause();

        if (overlaysVisible) {
          hideOverlays();
        } else {
          showOverlays();
        }
      }
    );
  }


  if (
    wrapper &&
    overlayPrev &&
    overlayNext
  ) {
    wrapper.addEventListener(
      'mouseenter',
      showOverlays
    );

    wrapper.addEventListener(
      'mouseleave',
      hideOverlays
    );


    let touchTimer;

    wrapper.addEventListener(
      'touchstart',
      () => {
        showOverlays();

        if (touchTimer) {
          clearTimeout(
            touchTimer
          );
        }

        touchTimer =
          setTimeout(
            hideOverlays,
            3000
          );
      },
      { passive: true }
    );
  }


  renderPlaylist();
}
