# Scroll-Triggered Animation Audit Report
**Project:** Hajj Gateway (`hajjgatewaybd.com`)  
**Audit Target:** Scroll-Triggered Animation & Progressive Reveal System  
**Audit Date:** September 2026  
**Deliverable:** Technical & Experiential Review (`SCROLL_ANIMATION_AUDIT.md`)

---

## Executive Summary

The Hajj Gateway website employs a lightweight, dependency-free scroll animation architecture built with native browser **Intersection Observer** and CSS3 hardware-accelerated transitions. The motion design was crafted with deliberate restraint to preserve the reverent, trustworthy, and dignified character expected of an authentic Hajj & Umrah pilgrimage provider.

This audit assesses the technical implementation, perceptual visibility, visual hierarchy, mobile behavior, accessibility compliance, and brand alignment across all pages in both English and Bengali.

---

## 1. Animation System Overview

### 1.1 Architecture & File Locations

The animation subsystem is decoupled into two primary files with zero third-party dependencies:

* **Stylesheet (`/css/style.css`):**
  * Lines 3426–3556 define the base reveal classes (`.reveal-init`, `.reveal-visible`), motion variants (`.reveal-fade-up`, `.reveal-slide-left`, `.reveal-slide-right`, `.reveal-scale`, `.reveal-fade`), keyframes for hero entry (`heroFadeUp`, `heroImageReveal`), mobile media query overrides (`max-width: 768px`), and the accessibility media query (`prefers-reduced-motion: reduce`).
* **JavaScript Engine (`/js/script.js`):**
  * Function `initScrollAnimations()` (lines 1162–1328) initializes on `DOMContentLoaded` (line 14). It inspects user motion preferences, provisions an `IntersectionObserver`, and registers target elements across all pages.

```
┌─────────────────────────────────────────────────────────────┐
│                       Page Load                             │
├─────────────────────────────────────────────────────────────┤
│ 1. Check prefers-reduced-motion (bail if user prefers none) │
│ 2. Instantiate IntersectionObserver                         │
│ 3. Target DOM elements: add .reveal-init + variant class    │
│ 4. Set transition-delay for staggered groups                │
│ 5. On Intersection: add .reveal-visible -> unobserve element │
└─────────────────────────────────────────────────────────────┘
```

### 1.2 Identification & Targeting Logic

Elements are selected and registered through two mechanisms:

1. **Declarative Markup Attributes (`[data-reveal]`):**
   * Elements with `data-reveal="fade-up|slide-left|slide-right|scale"` and optional `data-reveal-delay="[ms]"` are automatically bound.
2. **Automated Semantic Target Queries:**
   * **Section Headers:** `.section-header` across all pages.
   * **Alert Banners:** `.pre-reg-banner` on the homepage.
   * **Feature/Card Grids:** `.features-grid .feature-card`, `.packages-grid .package-card`.
   * **Action Banners:** `.cta-hub-content`, `.cta-hub-section`.
   * **Two-Column Layouts:** `.contact-info-block`, `.contact-form-block`, `#story .contact-grid`, `#vision .contact-grid`.
   * **Learning Resources:** `#mabroor-conditions-list > div`, `.journey-navigator-container`, `.lecture-player-wrapper`, `.checklist-grid`, `.books-grid`.
   * **Accordion Groups:** `.faq-accordion-group .faq-accordion-item`.
   * **Footer:** `.footer-grid-layout > div`.

### 1.3 Trigger Mechanics & Intersection Observer Parameters

```javascript
const observerOptions = {
  root: null,
  rootMargin: '0px 0px -40px 0px',
  threshold: 0.08
};
```

* **Root:** Default browser viewport (`window`).
* **Root Margin:** `'0px 0px -40px 0px'`. Triggers when the element's top edge crosses 40px above the bottom edge of the viewport.
* **Threshold:** `0.08` (8% of element height must enter the trigger boundary).
* **Unobserve on Intersection:** Elements animate exactly once per session. Once `.reveal-visible` is added, `obs.unobserve(entry.target)` removes observer overhead, ensuring zero ongoing CPU overhead.

### 1.4 CSS Transitions, Curves & Keyframe Specifications

* **Base Initial State (`.reveal-init`):**
  * `opacity: 0;`
  * `will-change: opacity, transform;`
  * `transition-property: opacity, transform;`
  * `transition-duration: 0.75s;` (Desktop) / `0.60s;` (Mobile)
  * `transition-timing-function: cubic-bezier(0.16, 1, 0.3, 1);` *(Quintic Ease-Out curve: rapid acceleration out of hidden state, then a long, subtle deceleration into resting position)*
* **Active Resting State (`.reveal-visible`):**
  * `opacity: 1 !important;`
  * `transform: translate(0, 0) scale(1) !important;`
* **Transform Displacements:**
  * `.reveal-fade-up`: `translateY(22px)` (Desktop) → `translateY(14px)` (Mobile)
  * `.reveal-fade-down`: `translateY(-18px)`
  * `.reveal-slide-left`: `translateX(-28px)` (Desktop) → `translateY(14px)` (Mobile fallback)
  * `.reveal-slide-right`: `translateX(28px)` (Desktop) → `translateY(14px)` (Mobile fallback)
  * `.reveal-scale`: `scale(0.96) translateY(12px)` (Desktop) → `translateY(10px)` (Mobile)
* **Hero Initial Animations:**
  * Uses CSS `@keyframes heroFadeUp` (0.85s duration) with staggered delays (0.10s, 0.22s, 0.34s, 0.46s) on the tagline, headline, body, and action buttons.
  * Hero Kaaba image container uses `@keyframes heroImageReveal` (1.00s duration, 0.28s delay) scaling from `0.97` to `1.00`.

---

## 2. Animation Inventory

| Page | Section / Element | Selector / Class | Animation Type | Trigger | Duration | Delay / Stagger | Initial Transform | Initial Opacity | Assessment |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Home (EN/BN)** | Hero Content | `.hero-content > *` | CSS Keyframe `heroFadeUp` | Page Load | `0.85s` | Tagline: `0.10s`<br>Title: `0.22s`<br>Desc: `0.34s`<br>Btns: `0.46s` | `translateY(16px)` | `0.0` | **Subtle but appropriate** — Sets a polished first impression on initial load. |
| **Home (EN/BN)** | Hero Kaaba Image | `.hero-image-container` | CSS Keyframe `heroImageReveal` | Page Load | `1.00s` | Delay: `0.28s` | `scale(0.97)`<br>`translateY(12px)` | `0.0` | **Subtle but appropriate** — Smooth, reverent entrance without jarring shifts. |
| **Home (EN/BN)** | Pre-Reg Banner | `.pre-reg-banner` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | None (`0ms`) | `translateY(22px)` | `0.0` | **Appropriate as-is** — Clear transition as the user initiates downward scroll. |
| **Home (EN/BN)** | Section Headers | `.section-header` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | None (`0ms`) | `translateY(22px)` | `0.0` | **Too subtle / Early trigger** — Triggers near bottom fold before reader's eye lands. |
| **Home (EN/BN)** | Why Choose Us Grid (6 cards) | `.features-grid .feature-card` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `40ms` base, `+75ms`/card | `translateY(22px)` | `0.0` | **Subtle but appropriate** — Stagger creates a clean wave across the 3×2 grid. |
| **Home (EN/BN)** | Packages (Standard & Premium) | `.packages-grid .package-card` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `60ms` base, `+140ms` (card 2) | `translateY(22px)` | `0.0` | **Too subtle** — Premium card has a gold border/badge but moves identically to standard card. |
| **Home (EN/BN)** | CTA Hub Section | `.cta-hub-content` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | None (`0ms`) | `translateY(22px)` | `0.0` | **Appropriate as-is** — Clean entry for the full-width callout. |
| **Home (EN/BN)** | Contact Left Block (Office details) | `.contact-info-block` | `.reveal-slide-left` | IntersectionObserver | `0.75s` | None (`0ms`) | `translateX(-28px)` | `0.0` | **Clearly noticeable** — Distinct directional slide balances against the form. |
| **Home (EN/BN)** | Contact Right Block (Inquiry form) | `.contact-form-block` | `.reveal-slide-right` | IntersectionObserver | `0.75s` | Delay: `100ms` | `translateX(28px)` | `0.0` | **Clearly noticeable** — Form slides in from right smoothly after left block. |
| **Home (EN/BN)** | Contact Info Items | `.info-item` (5 items) | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `120ms` base, `+60ms`/item | `translateY(22px)` | `0.0` | **Too subtle** — Overlaps with parent `.contact-info-block` slide animation. |
| **Home (EN/BN)** | Map Widget Container | `.map-widget-container` | `.reveal-scale` | IntersectionObserver | `0.75s` | Delay: `200ms` | `scale(0.96)`<br>`translateY(12px)` | `0.0` | **Subtle but appropriate** — Gentle expansion anchors the map card. |
| **About (EN/BN)** | Story Section (Left text / Right Quote) | `#story .contact-grid > div` | Left: `slide-left`<br>Right: `slide-right` | IntersectionObserver | `0.75s` | Left: `0ms`<br>Right: `100ms` | Left: `translateX(-28px)`<br>Right: `translateX(28px)` | `0.0` | **Clearly noticeable** — Beautiful symmetrical entrance for quote and narrative. |
| **About (EN/BN)** | Philosophy Grid (4 cards) | `#philosophy .feature-card` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `40ms` base, `+75ms`/card | `translateY(22px)` | `0.0` | **Subtle but appropriate** — Rhythmic stagger across 4 cards. |
| **Resources (EN/BN)** | 5 Mabroor Conditions List | `#mabroor-conditions-list > div` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `40ms` base, `+70ms`/item | `translateY(22px)` | `0.0` | **Subtle but appropriate** — Downward cascade guides the reading flow. |
| **Resources (EN/BN)** | Rewards of Mabroor Box | `#merged-columns-row > div:last-child` | `.reveal-slide-right` | IntersectionObserver | `0.75s` | Delay: `120ms` | `translateX(28px)` | `0.0` | **Clearly noticeable** — Strong complimentary entrance next to the list. |
| **Resources (EN/BN)** | Interactive Journey Navigators | `.journey-navigator-container` | `.reveal-scale` | IntersectionObserver | `0.75s` | Delay: `60ms` | `scale(0.96)`<br>`translateY(12px)` | `0.0` | **Subtle but appropriate** — Centers focus on the interactive stepper. |
| **Resources (EN/BN)** | Video Lecture Player Wrapper | `.lecture-player-wrapper` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Delay: `60ms` | `translateY(22px)` | `0.0` | **Appropriate as-is** — Prevents sudden pop-in of embedded player media. |
| **Resources (EN/BN)** | Checklist Category Blocks | `.checklist-category-card` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `40ms` base, `+70ms`/card | `translateY(22px)` | `0.0` | **Subtle but appropriate** — Structured appearance for packing checklist. |
| **Resources (EN/BN)** | Recommended Literature Cards | `[id^="book-card"]` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `40ms` base, `+80ms`/card | `translateY(22px)` | `0.0` | **Subtle but appropriate** — Smooth display of publication covers. |
| **FAQ (EN/BN)** | FAQ Category Headers & Disclaimers | `.section-disclaimer`, `.faq-category-header` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | None (`0ms`) | `translateY(22px)` | `0.0` | **Appropriate as-is** — Clear intro for each category. |
| **FAQ (EN/BN)** | FAQ Accordion Items (Per Category) | `.faq-accordion-item` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `30ms` base, `+50ms`/item | `translateY(22px)` | `0.0` | **Too subtle / Too fast** — 50ms stagger step blurs during scroll. |
| **All Pages** | Footer Grid Columns | `.footer-grid-layout > div` | `.reveal-fade-up` | IntersectionObserver | `0.75s` | Stagger: `40ms` base, `+70ms`/col | `translateY(22px)` | `0.0` | **Subtle but appropriate** — Calm conclusion at page bottom. |

---

## 3. Visibility Analysis

### 3.1 Why Some Animations Are Hard to Notice

Visitors scrolling through the website sometimes report that the page appears static or that animations are difficult to detect. This is **not a bug in the code**; the IntersectionObserver and CSS transitions are firing as programmed. Rather, it is the result of four specific mechanical factors:

#### Factor 1: Trigger Timing & Viewport Threshold (The "Early Trigger" Effect)
* **Root Margin:** `rootMargin: '0px 0px -40px 0px'`
* **Threshold:** `threshold: 0.08`
* **What happens:** As soon as the top 8% of an element enters 40px above the bottom of the screen, the transition begins. At a typical desktop scrolling velocity (approx. 400–800 px/sec), the user takes 200–400ms to bring the element into central reading view. Because the animation duration is 0.75s and utilizes a front-loaded cubic-bezier (`cubic-bezier(0.16, 1, 0.3, 1)` completes roughly 75% of its physical translation within the first 300ms), **the animation finishes before the visitor's eyes land directly on the content**.

#### Factor 2: Conservative Transform Distances (`22px` for Fade-Up)
* A displacement of `22px` on a high-resolution 1440p or 4K monitor represents less than 1.5% of the viewport height.
* While `22px` prevents jarring visual displacement, when paired with full opacity transition (`opacity: 0` to `1`), the eye registers the opacity change more than the spatial translation. If opacity is already at 0.8 by the time the element reaches central vision, the movement is barely perceptible.

#### Factor 3: Double/Nested Animation Overlap
* In the Contact section on the homepage:
  * `.contact-info-block` translates from `translateX(-28px)`.
  * Simultaneously, `.info-item` children inside that container are animated with `translateY(22px)` and stagger delays.
  * When a child element animates relative to a parent that is also in motion, the human eye averages the vector trajectories, causing the child stagger to feel muddy or invisible.

#### Factor 4: Stagger Step Duration (50ms–70ms)
* In the FAQ accordions (50ms stagger) and checklist items (70ms stagger), 50ms is shorter than the human ocular saccade threshold between adjacent rows. A user scrolling past 4–6 FAQ questions perceives them all moving in a single unified group rather than an intentional cascade.

### 3.2 Visibility Rating Breakdown

```
[ Clearly Noticeable ] ───────> Contact & Story Two-Column Slide-Ins
                                Map Widget Scale Reveal
                                Hero Keyframe Content & Kaaba Image

[ Subtle & Well-Tuned ] ─────> Why Choose Us 6-Card Grid
                               Mabroor 5-Foundations Cascade
                               Literature Book Cover Reveals
                               Footer 4-Column Sequence

[ Too Subtle / Ineffective ] ─> Section Headings (.section-header)
                               FAQ Accordion Items (50ms step)
                               Nested Contact Info Items (inside animated parent)
                               Premium Package Card (lacks distinct emphasis)
```

---

## 4. Visual Hierarchy & Composition

### 4.1 What Works Well in the Current Hierarchy
1. **Hero Staging:** The staggered entry of the hero tagline (`0.10s`), title (`0.22s`), description (`0.34s`), and CTA buttons (`0.46s`) establishes immediate reading priority.
2. **Two-Column Narrative Balance:** On the About page (`#story` and `#vision`), the left narrative block and right spiritual quote box slide inward from opposite sides (`-28px` and `+28px`), framing the reading space effectively.
3. **Interactive Components:** The Journey Navigators and Map Widget utilize `.reveal-scale`, giving interactive elements a distinct feel compared to static text.

### 4.2 Hierarchy Deficiencies & Uniformity
1. **Section Headings Lack Punch:** Currently, all `.section-header` blocks use the exact same `translateY(22px)` fade-up as secondary cards. Because section headers are the primary visual anchor for each section, they should feel crisper and lead the card reveals by a distinct temporal offset.
2. **Package Cards Lack Tier Distinction:** The **Premium Package** is the signature offering (featuring a gold border, badge, and dark contrast theme), yet it animates with the exact same physical transition as the Standard Package. Giving the Premium card a slightly deeper scale-in (`scale(0.95)` to `scale(1)`) or distinct timing would immediately convey its flagship status.
3. **Uniformity Across Distinct Content Types:** A 6-card feature grid, an informational quote card, a list of 5 conditions, and a 10-item FAQ accordion all use nearly identical transition durations and curves.

---

## 5. Design & Brand Fit Assessment

| Brand Criterion | Target Aesthetic | Current Motion Performance | Rating |
| :--- | :--- | :--- | :--- |
| **Spiritual Serenity & Dignity** | Calm, unhurried, respectful motion. No bouncy easings or flashy spring physics. | The quintic ease-out curve (`cubic-bezier(0.16, 1, 0.3, 1)`) decelerates smoothly into place without overshoot or bounce. | **Excellent** |
| **Trust & Authority** | Stable, robust, professional agency appearance. | The avoidance of aggressive 3D rotations, parallax shifts, or skew distortions reinforces institutional trust. | **Excellent** |
| **Elegance & Polish** | Feels bespoke and intentional, not like a template. | Directional slide-ins and scale reveals on key containers feel tailored to the layout. | **Good** |
| **Perceptual Liveliness** | Visitors consciously register that the page is responsive and modern. | Currently damped by early trigger points and fast initial curve speed; needs slight tuning to be consciously felt. | **Needs Refinement** |

---

## 6. Mobile Performance, Usability & Accessibility

### 6.1 Accessibility & `prefers-reduced-motion`

* **CSS Compliance:** Line 3541 of `/css/style.css` contains an explicit `@media (prefers-reduced-motion: reduce)` block resetting `opacity: 1 !important;`, `transform: none !important;`, `transition: none !important;`, and `animation: none !important;`.
* **JavaScript Compliance:** Line 1165 of `/js/script.js` checks `window.matchMedia('(prefers-reduced-motion: reduce)').matches` and aborts observer initialization immediately if enabled.
* **Failure Resilience (JS Disabled):** The CSS rule `.reveal-init` is **not hardcoded in the HTML markup**. Elements are born with `opacity: 1` in the static DOM. The JavaScript engine dynamically adds `.reveal-init` during observer registration. **If JavaScript fails, crashes, or is blocked by an ad-blocker, content remains 100% visible and accessible.** This is an optimal architecture.

### 6.2 Mobile Touch & Viewport Performance

* **Viewport Height Constraints:** Mobile screens have significantly less vertical real estate (typically 667px–844px).
* **Media Query Adjustments:** `/css/style.css` (lines 3524–3538) appropriately clamps mobile displacement:
  * Fade-up reduced to `14px`.
  * Slide-left and slide-right convert to vertical `14px` movement, avoiding awkward horizontal overflow on narrow mobile screens.
  * Duration reduced from `0.75s` to `0.60s` to account for rapid mobile flick-scrolling.
* **Layout Shifts (CLS):** Because all transitions use hardware-accelerated `transform` and `opacity` (compositor-only properties), they do not trigger browser reflow or cause Cumulative Layout Shift.

---

## 7. Recommended Changes (Prioritized)

### Priority 1 — Should Change (High-Impact Improvements)

#### 1. Adjust Observer Threshold & Root Margin for Direct Visibility
* **Page / Section:** All Pages
* **File:** `/js/script.js`
* **Function:** `initScrollAnimations()`
* **Current Behavior:** `rootMargin: '0px 0px -40px 0px'`, `threshold: 0.08`
* **Recommended Behavior:** Change to `rootMargin: '0px 0px -80px 0px'`, `threshold: 0.12`
* **Reason:** Delaying the trigger until the element is 80px into the viewport ensures the visitor's focal gaze is positioned on the element while the animation is actively underway, making motion noticeable without increasing displacement.

#### 2. Increase Transform Distance on Desktop Cards & Headers
* **Page / Section:** All Pages
* **File:** `/css/style.css`
* **Selector:** `.reveal-fade-up`
* **Current Behavior:** `transform: translateY(22px);`
* **Recommended Behavior:** `transform: translateY(32px);` (keep mobile at `16px`)
* **Reason:** `22px` is slightly too subtle on modern high-resolution displays. `32px` provides a graceful, perceptible rise while remaining refined and dignified.

#### 3. Distinct Reveal Treatment for the Premium Package Card
* **Page / Section:** Homepage (`#packages`)
* **File:** `/js/script.js` & `/css/style.css`
* **Selector:** `.card-premiumPkgCard`
* **Current Behavior:** Shared generic `reveal-fade-up` with `140ms` delay.
* **Recommended Behavior:** Apply `.reveal-scale` with `transform: scale(0.94) translateY(24px)` and `200ms` delay.
* **Reason:** As the flagship Hajj package with gold accents, an elevated scale entrance immediately highlights its prominence over the standard tier.

#### 4. Optimize Stagger Intervals for Multi-Item Grids
* **Page / Section:** Homepage (`.features-grid`), FAQ (`.faq-accordion-group`)
* **File:** `/js/script.js`
* **Function:** `initScrollAnimations()`
* **Current Behavior:** FAQ stagger step is `50ms`; Feature card stagger step is `75ms`.
* **Recommended Behavior:** Increase Feature card step to `100ms`; Increase FAQ step to `80ms`.
* **Reason:** A `100ms` cadence matches human visual perception, creating a clear, rhythmic cascade across cards rather than an indistinguishable blur.

---

### Priority 2 — Worth Improving (Refinements)

#### 5. Decouple Nested Contact Info Item Animations
* **Page / Section:** Homepage (`#contact`)
* **File:** `/js/script.js`
* **Current Behavior:** Both `.contact-info-block` (parent) and `.info-item` (children) animate simultaneously.
* **Recommended Behavior:** Animate `.contact-info-block` as a single unit or stagger `.info-item` only after the parent resting state is reached.
* **Reason:** Eliminates conflicting multi-axis motion trajectories between parent and child elements.

#### 6. Add Subtle Reveal Delay Between Section Headers and Section Grids
* **Page / Section:** All Pages
* **File:** `/js/script.js`
* **Current Behavior:** Section header and the first row of cards often trigger simultaneously.
* **Recommended Behavior:** Ensure section headers trigger immediately, and card grids initiate `120ms` afterward.
* **Reason:** Reinforces visual hierarchy: the eye reads the section title first, then follows the content wave below it.

#### 7. Refine Easing Curve from Quintic to Smooth Cubic
* **Page / Section:** All Pages
* **File:** `/css/style.css`
* **Selector:** `.reveal-init`
* **Current Behavior:** `cubic-bezier(0.16, 1, 0.3, 1)` (front-loaded, finishes movement quickly)
* **Recommended Behavior:** `cubic-bezier(0.22, 1, 0.36, 1)` with `0.80s` duration.
* **Reason:** Slightly distributes the velocity curve across the middle of the transition, making movement smoother and more perceptible during natural scrolling.

---

### Priority 3 — Leave Alone (Already Appropriate)

* **Hero Initial Entry Sequences:** The staggered hero keyframes (`heroFadeUp`, `heroImageReveal`) on both English and Bengali pages are timed well and create a serene introduction.
* **Two-Column Narrative Slides on About Page:** The slide-in effects on `#story` and `#vision` (`.reveal-slide-left` and `.reveal-slide-right`) are clean, well-balanced, and easy to appreciate.
* **Map Widget & Journey Navigators:** The `.reveal-scale` treatment on interactive elements works as intended.
* **Mobile Fallback Strategy:** Automatic reduction of horizontal slides to clean vertical fades on small viewports prevents horizontal page jitter.
* **Accessibility / Reduced Motion Engine:** Strict compliance with `prefers-reduced-motion` in both CSS and JavaScript.

---

## 8. Top 7 Ranked Recommendations

| Rank | Problem | Recommendation | Expected Visual Improvement |
| :---: | :--- | :--- | :--- |
| **1** | **Animations finish before user gaze arrives** due to low `40px` rootMargin and fast initial easing curve. | Adjust `rootMargin` to `'0px 0px -80px 0px'`, `threshold: 0.12`, and curve to `cubic-bezier(0.22, 1, 0.36, 1)`. | Visitors will see elements actively gliding into position as they scroll, rather than finding them already static. |
| **2** | **Desktop `22px` vertical displacement is too understated** on modern screens. | Increase `.reveal-fade-up` desktop transform to `translateY(32px)`. | A perceptible, elegant lift that feels intentional without being distracting. |
| **3** | **Premium Package Card feels identical to Standard Card** despite being the flagship offering. | Apply `.reveal-scale` (`scale(0.94) translateY(24px)`) with a `200ms` delay to the Premium Package. | Creates a clear visual hierarchy that draws the eye directly to the flagship package. |
| **4** | **Stagger steps (50ms–75ms) are too fast**, blurring into a single collective flash. | Increase card stagger step to `100ms` and FAQ stagger step to `80ms`. | Produces a clean, rhythmic ripple effect across cards and accordion rows. |
| **5** | **Section headers animate concurrently with content**, losing hierarchy. | Offset the content grid stagger start by `120ms` after the section header enters. | Directs the reader's eye naturally from header to body. |
| **6** | **Nested motion conflict in Contact section** (parent sliding horizontally while children slide vertically). | Remove child `.info-item` stagger and allow the parent `.contact-info-block` to enter cleanly as a single unit. | Crisp, unified entrance for the contact details without visual jitter. |
| **7** | **Learning Center Literature covers lack presence.** | Add a subtle scale reveal (`scale(0.95) translateY(20px)`) with `100ms` stagger for book cards. | Book covers feel tangible and inviting to click. |

---

## 9. Final Verdict

### What Is Already Good
* **Technical Integrity:** The implementation is lightweight, fast, zero-dependency, and adheres strictly to modern web standards.
* **Zero Layout Shifts:** By relying solely on `transform` and `opacity`, the animation engine delivers 60fps rendering without jank or layout jumping.
* **Accessibility & Resilience:** Perfect `prefers-reduced-motion` compliance and safe fallback for non-JS environments.
* **Tone & Reverence:** The motion style is respectful, calm, and well-aligned with the sacred nature of a Hajj pilgrimage service.

### Why Some Animations Are Hard to Notice
The existing animations are not broken; they are simply **tuned with excessive timidity**:
1. The trigger point (`40px` above viewport bottom) starts the transition before the user's eyes arrive.
2. The `cubic-bezier(0.16, 1, 0.3, 1)` curve executes the vast majority of its motion in the first 250ms.
3. The `22px` displacement is subtle on large monitors.
Together, these factors cause animations to complete in the visitor's peripheral vision before being directly observed.

### Recommendation: Refine, Do Not Replace
The underlying system architecture (Intersection Observer + CSS transition classes) is sound and should be retained. **A full rewrite or external animation library is completely unnecessary.** 

By tuning four key parameters—increasing rootMargin to `-80px`, increasing desktop vertical displacement to `32px`, adjusting the easing curve to `cubic-bezier(0.22, 1, 0.36, 1)`, and widening stagger intervals to `100ms`—the Hajj Gateway website will achieve the desired result:

> **A polished, serene, and responsive motion layer that visitors notice and appreciate, while maintaining the dignity, authenticity, and peace required of a sacred Hajj journey.**

---

## 10. Post-Refinement Notes (Second-Pass Implementation)

Following the audit findings, targeted refinements were implemented in `/css/style.css` and `/js/script.js` without modifying content, layouts, or branding:

### Summary of Parameter Changes

| Parameter | Pre-Refinement Value | Post-Refinement Value | Purpose & Visual Impact |
| :--- | :--- | :--- | :--- |
| **Desktop `.reveal-fade-up`** | `translateY(22px)` | `translateY(32px)` | Provides a clear, graceful lift perceptible on modern desktop viewports. |
| **Mobile `.reveal-fade-up`** | `translateY(14px)` | `translateY(16px)` | Remains light and responsive, avoiding mobile scrolling fatigue. |
| **Easing Function** | `cubic-bezier(0.16, 1, 0.3, 1)` | `cubic-bezier(0.22, 1, 0.36, 1)` | Extends perceived deceleration through the mid-transition without abrupt snapping. |
| **Transition Duration** | `0.75s` (Desktop) / `0.60s` (Mobile) | `0.78s` (Desktop) / `0.62s` (Mobile) | Smooths visual glide and reinforces a serene, unhurried pilgrimage aesthetic. |
| **Observer `rootMargin`** | `0px 0px -40px 0px` | `0px 0px -75px 0px` | Prevents premature triggers in peripheral vision; elements animate in direct view. |
| **Observer `threshold`** | `0.08` | `0.10` | Balances entry timing so motion is actively underway as reader's eye arrives. |
| **Section Hierarchy Offset** | Simultaneous (`0ms`) | `120ms` base offset | Section headers introduce the topic before content cards stagger beneath. |
| **Card Stagger Step** | `75ms` (Features) / `50ms` (FAQ) | `90ms` (Features) / `80ms` (FAQ) | Eliminates simultaneous flash, producing a rhythmic cascade. |
| **Contact Block Motion** | Dual Parent + Child Stagger | Unified Parent Block Slide | Removed conflicting child `.info-item` motion; parent slides cleanly. |
| **Flagship Premium Card** | Standard fade-up (`140ms`) | `.reveal-scale-card` (`220ms`) | Elegant subtle scale (`scale(0.96) translateY(24px)`) highlighting flagship tier. |
| **Literature Cards** | Basic fade-up | `.reveal-scale-card` (`90ms` step) | Gives book covers appealing depth and presence. |

### Preserved Elements
* **Hero Entrance Sequence**: Keyframes (`heroFadeUp` and `heroImageReveal`) left untouched as they already provide a dignified introduction on initial load.
* **Opposing Two-Column Narrative**: About Us `#story` and `#vision` slides (`.reveal-slide-left` and `.reveal-slide-right`) preserved.
* **Zero-Dependency Architecture**: Retained native IntersectionObserver with no external libraries.
* **Full Accessibility & Graceful Degradation**: 100% compliant with `prefers-reduced-motion` and complete content visibility if JavaScript is unavailable.

---

## 11. Third-Pass Refinements: Post-Hero Sequencing & Comprehensive Page Coverage

### Root Cause Analysis of "Missing or Too Subtle" Post-Hero Animations
1. **Initial Viewport Collision (Pre-Scroll Firing)**: When loading the page on desktop monitors (1080p/900p viewports), elements situated immediately below the hero (such as the Pre-Registration Banner, `#story` narrative block, or FAQ Introduction card) fall within the initial observer bounding box. With immediate unobserving, these elements animated instantly on initial page load at `t=0` while the user was still viewing the hero title. When the user began scrolling 2–3 seconds later, the section was already static, creating the perception that no animation existed.
2. **Missing & Incomplete Selectors**: Several sub-elements lacked explicit bindings:
   - **FAQ Page**: The Introduction Card (`.faq-intro-card`), FAQ Section Headers (`.faq-section-header`), and Quick Link Pills (`.faq-quick-links`) were omitted from selector queries.
   - **Guides & Resources Page**: Section 1.5 Ruling Cards (`#hajj-umrah-ruling`), the 5 Eligibility Criterion Boxes (`#eligibility`), and the Scholarly Guidance Callout (`#scholarly-guidance-callout`) were not registered.
   - **About Us Page**: `#vision` anchor and `#team` containers were missing explicit bindings.

### Solutions Implemented
- **Sequenced Initial-Load Cascade**: Elements intersecting at initial page load (`window.scrollY < 30`) receive a deliberate sequenced entry delay (`280ms–400ms`), allowing them to gracefully glide into place immediately *after* the hero headline finishes entering. Once the visitor initiates scrolling, all subsequent elements trigger immediately with their natural stagger offsets.
- **Tuned Trigger Threshold**: Set `rootMargin: '0px 0px -40px 0px'` and `threshold: 0.04` so elements initiate smooth deceleration as soon as their leading edge enters the viewport.
- **Universal Page Bindings**: Verified and wired every section, header, card group, callout, and navigation component across all 4 pages in both English and Bengali.


