(() => {
  "use strict";

  const AUTO_SLIDE_MS = 2000;

  const PROMO_ITEMS = [
    {
      id: "freshmart",
      image: "../assets/images/promotions/promo-freshmart.jpg?v=20261229p",
      nameKey: "promo_shop1_name",
      catKey: "promo_shop1_cat",
      offerKey: "promo_shop1_offer",
      descKey: "promo_shop1_desc",
      ctaKey: "promo_shop1_cta",
      termsKey: "promo_shop1_terms",
    },
    {
      id: "citycare",
      image: "../assets/images/promotions/promo-citycare.jpg?v=20261229p",
      nameKey: "promo_shop2_name",
      catKey: "promo_shop2_cat",
      offerKey: "promo_shop2_offer",
      descKey: "promo_shop2_desc",
      ctaKey: "promo_shop2_cta",
      termsKey: "promo_shop2_terms",
    },
    {
      id: "sweetcorner",
      image: "../assets/images/promotions/promo-sweetcorner.jpg?v=20261229p",
      nameKey: "promo_shop3_name",
      catKey: "promo_shop3_cat",
      offerKey: "promo_shop3_offer",
      descKey: "promo_shop3_desc",
      ctaKey: "promo_shop3_cta",
      termsKey: "promo_shop3_terms",
    },
    {
      id: "smarttech",
      image: "../assets/images/promotions/promo-smarttech.jpg?v=20261229p",
      nameKey: "promo_shop4_name",
      catKey: "promo_shop4_cat",
      offerKey: "promo_shop4_offer",
      descKey: "promo_shop4_desc",
      ctaKey: "promo_shop4_cta",
      termsKey: "promo_shop4_terms",
    },
    {
      id: "dailyfresh",
      image: "../assets/images/promotions/promo-dailyfresh.jpg?v=20261229p",
      nameKey: "promo_shop5_name",
      catKey: "promo_shop5_cat",
      offerKey: "promo_shop5_offer",
      descKey: "promo_shop5_desc",
      ctaKey: "promo_shop5_cta",
      termsKey: "promo_shop5_terms",
    },
    {
      id: "quickfix",
      image: "../assets/images/promotions/promo-quickfix.jpg?v=20261229p",
      nameKey: "promo_shop6_name",
      catKey: "promo_shop6_cat",
      offerKey: "promo_shop6_offer",
      descKey: "promo_shop6_desc",
      ctaKey: "promo_shop6_cta",
      termsKey: "promo_shop6_terms",
    },
  ];

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;

  const esc = (v) =>
    window.FreeSlotUI ? window.FreeSlotUI.escapeHtml(v) : String(v ?? "");

  const mount = () => {
    const host = document.getElementById("resident-promotions-slot");
    if (!host) return;

    const totalSlides = PROMO_ITEMS.length;
    let currentIndex = 0;
    let autoTimer = null;
    let isPaused = false;
    let pointerStartX = null;

    let dialog = document.getElementById("promo-detail-dialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "promo-detail-dialog";
      dialog.setAttribute("closedby", "any");
      dialog.setAttribute("aria-labelledby", "promo-modal-title");
      document.body.appendChild(dialog);
    }

    const stopAuto = () => {
      if (autoTimer !== null) {
        window.clearInterval(autoTimer);
        autoTimer = null;
      }
    };

    const startAuto = () => {

      stopAuto();
      if (isPaused || dialog.open || document.hidden || totalSlides <= 1) return;
      autoTimer = window.setInterval(() => {
        if (!document.hidden && !dialog.open && !isPaused) {
          goTo(currentIndex + 1);
        }
      }, AUTO_SLIDE_MS);
    };

    const pauseAuto = () => {
      isPaused = true;
      stopAuto();
    };

    const resumeAuto = () => {
      isPaused = false;
      startAuto();
    };

    const updateSlidePosition = () => {
      const track = host.querySelector(".promo-track");
      const cards = host.querySelectorAll(".promo-card");
      const dots = host.querySelectorAll(".promo-dot");

      if (track) {
        track.style.transform = `translate3d(-${currentIndex * 100}%, 0, 0)`;
      }

      cards.forEach((card, idx) => {
        const isActive = idx === currentIndex;
        card.setAttribute("aria-hidden", String(!isActive));
        card.setAttribute("tabindex", isActive ? "0" : "-1");
        const cta = card.querySelector("[data-promo-open]");
        if (cta) cta.setAttribute("tabindex", isActive ? "0" : "-1");
      });

      dots.forEach((dot, idx) => {
        const isActive = idx === currentIndex;
        dot.classList.toggle("is-active", isActive);
        dot.setAttribute("aria-current", isActive ? "true" : "false");
      });
    };

    const goTo = (idx) => {
      currentIndex = ((idx % totalSlides) + totalSlides) % totalSlides;
      updateSlidePosition();
    };

    const openDetails = (item) => {
      pauseAuto();
      dialog.innerHTML = `
        <div class="dialog-inner">
          <div class="dialog-header">
            <div>
              <div style="display:flex;flex-wrap:wrap;gap:var(--space-2);margin-block-end:var(--space-2);">
                <span class="badge badge-neutral">${esc(tr("promo_sponsored", {}, "Sponsored"))}</span>
                <span class="badge badge-purple">${esc(tr(item.catKey))}</span>
                <span class="badge badge-live">${esc(tr(item.offerKey))}</span>
              </div>
              <h1 id="promo-modal-title">${esc(tr(item.nameKey))}</h1>
            </div>
            <button type="button" class="dialog-close" data-close-promo-dialog aria-label="${esc(tr("nav_close_dialog", {}, "Close dialog"))}">×</button>
          </div>

          <img class="promo-modal-img" src="${esc(item.image)}" alt="${esc(tr(item.nameKey))}">
          <p style="font-size: var(--text-base); color: var(--color-navy); margin-block-end: var(--space-3);">${esc(tr(item.descKey))}</p>

          <div class="demo-banner" role="note" style="margin-block-end: 0;">
            ${esc(tr("promo_modal_disclaimer"))}
          </div>

          <div class="promo-modal-meta">
            <div>
              <small>${esc(tr("promo_modal_terms"))}</small>
              <span>${esc(tr(item.termsKey))}</span>
            </div>
            <div>
              <small>${esc(tr("promo_modal_contact"))}</small>
              <strong>${esc(tr("promo_sample_contact_value"))}</strong>
            </div>
          </div>

          <div class="dialog-actions">
            <button type="button" class="btn btn-primary" data-close-promo-dialog autofocus>${esc(tr("res_close", {}, "Close"))}</button>
          </div>
        </div>
      `;
      dialog.querySelectorAll("[data-close-promo-dialog]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (dialog.open) dialog.close();
        });
      });
      dialog.addEventListener("close", resumeAuto, { once: true });
      dialog.showModal();
    };

    const render = () => {
      host.innerHTML = `
        <section class="promo-section" aria-roledescription="carousel" aria-label="${esc(tr("promo_carousel_aria", {}, "Local shop promotions carousel"))}">
          <div class="promo-header">
            <div>
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);margin-block-end:0.15rem;">
                <h2>${esc(tr("promo_heading", {}, "Offers Near Your Society"))}</h2>
                <span class="badge badge-pending">${esc(tr("promo_sample_badge", {}, "Sample Promotions"))}</span>
              </div>
              <p>${esc(tr("promo_subtitle", {}, "Discover exclusive local deals and offers."))}</p>
            </div>
            <div class="promo-controls">
              <button type="button" class="promo-nav-btn" data-promo-prev aria-label="${esc(tr("promo_prev", {}, "Previous offer"))}">‹</button>
              <button type="button" class="promo-nav-btn" data-promo-next aria-label="${esc(tr("promo_next", {}, "Next offer"))}">›</button>
            </div>
          </div>

          <p class="promo-disclaimer" role="note">${esc(tr("promo_sample_notice"))}</p>

          <div class="promo-viewport">
            <div class="promo-track" data-slide-index="${currentIndex}">
              ${PROMO_ITEMS.map(
                (item, idx) => `
                <article
                  class="promo-card"
                  role="group"
                  aria-roledescription="slide"
                  aria-label="${idx + 1} / ${totalSlides}: ${esc(tr(item.nameKey))} — ${esc(tr(item.offerKey))}"
                  aria-hidden="${idx === currentIndex ? "false" : "true"}"
                  tabindex="${idx === currentIndex ? "0" : "-1"}"
                  data-promo-id="${esc(item.id)}"
                >
                  <div class="promo-media">
                    <img src="${esc(item.image)}" alt="${esc(tr(item.nameKey))}">
                    <div class="promo-badges">
                      <span class="promo-sponsored">${esc(tr("promo_sponsored", {}, "Sponsored"))}</span>
                      <span class="promo-offer-pill">${esc(tr(item.offerKey))}</span>
                    </div>
                  </div>
                  <div class="promo-body">
                    <div>
                      <div class="promo-category">${esc(tr(item.catKey))}</div>
                      <h3>${esc(tr(item.nameKey))}</h3>
                      <span class="promo-offer-inline">${esc(tr(item.offerKey))}</span>
                      <p>${esc(tr(item.descKey))}</p>
                    </div>
                    <div class="promo-cta-row">
                      <button type="button" class="btn btn-primary" data-promo-open="${esc(item.id)}" tabindex="${idx === currentIndex ? "0" : "-1"}">
                        ${esc(tr(item.ctaKey))}
                      </button>
                    </div>
                  </div>
                </article>
              `
              ).join("")}
            </div>
          </div>

          <div class="promo-dots" role="tablist" aria-label="${esc(tr("promo_carousel_aria", {}, "Local shop promotions carousel"))}">
            ${PROMO_ITEMS.map(
              (_, i) => `
              <button
                type="button"
                class="promo-dot${i === currentIndex ? " is-active" : ""}"
                data-promo-dot="${i}"
                aria-label="${esc(tr("promo_go_slide", { n: i + 1 }, `Go to slide ${i + 1}`))}"
                aria-current="${i === currentIndex ? "true" : "false"}"
              ></button>
            `
            ).join("")}
          </div>
        </section>
      `;

      const section = host.querySelector(".promo-section");
      const viewport = host.querySelector(".promo-viewport");

      host.querySelector("[data-promo-prev]")?.addEventListener("click", () => {
        goTo(currentIndex - 1);
        startAuto();
      });
      host.querySelector("[data-promo-next]")?.addEventListener("click", () => {
        goTo(currentIndex + 1);
        startAuto();
      });
      host.querySelectorAll("[data-promo-dot]").forEach((dot) => {
        dot.addEventListener("click", () => {
          goTo(Number(dot.getAttribute("data-promo-dot") || 0));
          startAuto();
        });
      });

      host.querySelectorAll("[data-promo-id]").forEach((card) => {
        const id = card.getAttribute("data-promo-id");
        const item = PROMO_ITEMS.find((p) => p.id === id);
        if (!item) return;
        card.addEventListener("click", () => openDetails(item));
        card.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openDetails(item);
          } else if (e.key === "ArrowRight") {
            goTo(currentIndex + 1);
            startAuto();
          } else if (e.key === "ArrowLeft") {
            goTo(currentIndex - 1);
            startAuto();
          }
        });
      });

      section?.addEventListener("pointerenter", pauseAuto);
      section?.addEventListener("pointerleave", resumeAuto);
      section?.addEventListener("focusin", pauseAuto);
      section?.addEventListener("focusout", resumeAuto);

      viewport?.addEventListener("pointerdown", (e) => {
        pointerStartX = e.clientX;
      });
      viewport?.addEventListener("pointerup", (e) => {
        if (pointerStartX === null) return;
        const delta = e.clientX - pointerStartX;
        pointerStartX = null;
        if (Math.abs(delta) > 45) {
          goTo(delta < 0 ? currentIndex + 1 : currentIndex - 1);
          startAuto();
        }
      });

      updateSlidePosition();
    };

    const onLanguageChange = () => render();
    const onVisibilityChange = () => {
      if (document.hidden) stopAuto();
      else startAuto();
    };
    const cleanup = () => {
      stopAuto();
      window.removeEventListener("freeslot:languagechange", onLanguageChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };

    window.addEventListener("freeslot:languagechange", onLanguageChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", cleanup);
    window.addEventListener("beforeunload", cleanup);

    const init = async () => {
      if (window.FreeSlotI18n) await window.FreeSlotI18n.ready();
      render();
      startAuto();
    };
    init();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
