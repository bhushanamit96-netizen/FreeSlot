(() => {
  "use strict";

  const renderTimers = (timers) => {
    const leftLabel = window.FreeSlotI18n ? window.FreeSlotI18n.t("landing_board_left") : "left";
    const expiredLabel = window.FreeSlotI18n ? window.FreeSlotI18n.t("landing_board_expired") : "Expired";
    timers.forEach((el) => {
      const current = Number(el.getAttribute("data-countdown") || "0");
      el.textContent = current > 0 ? `${window.FreeSlotUI.formatCountdown(current)} ${leftLabel}` : expiredLabel;
    });
  };

  document.addEventListener("DOMContentLoaded", () => {
    const timers = Array.from(document.querySelectorAll("[data-countdown]"));
    if (!timers.length) return;

    if (window.FreeSlotI18n) {
      window.FreeSlotI18n.ready().then(() => renderTimers(timers));
    } else {
      renderTimers(timers);
    }

    const tick = () => {
      timers.forEach((el) => {
        const current = Number(el.getAttribute("data-countdown") || "0");
        const next = current > 0 ? current - 1 : 0;
        el.setAttribute("data-countdown", String(next));
      });
      renderTimers(timers);
    };

    window.addEventListener("freeslot:languagechange", () => renderTimers(timers));
    window.setInterval(tick, 1000);
  });
})();
