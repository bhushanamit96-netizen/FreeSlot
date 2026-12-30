(() => {
  "use strict";

  const formatCountdown = (totalSeconds) => {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const secs = clamped % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  };

  const parseUtcMs = (iso) => {
    if (!iso) return NaN;
    const str = String(iso).trim();
    const hasTz = /[zZ]$|[+-]\d{2}:\d{2}$/.test(str);
    return new Date(hasTz ? str : `${str.replace(" ", "T")}Z`).getTime();
  };

  const remainingFromServer = (item, fallbackField = "expires_at") => {
    if (!item) return 0;
    if (item._deadlineLocalMs) {
      return Math.max(0, Math.round((item._deadlineLocalMs - Date.now()) / 1000));
    }
    const expMs = parseUtcMs(item[fallbackField]);
    if (Number.isNaN(expMs)) return Number(item.waiting_remaining_seconds || 0);
    const serverMs = item.server_time ? parseUtcMs(item.server_time) : Date.now();
    const baseMs = Number.isNaN(serverMs) ? Date.now() : serverMs;
    return Math.max(0, Math.round((expMs - baseMs) / 1000));
  };

  const attachLocalDeadline = (item) => {
    if (!item || item.status !== "WAITING") return item;
    if (typeof item.waiting_remaining_seconds === "number") {
      item._deadlineLocalMs = Date.now() + Math.max(0, item.waiting_remaining_seconds) * 1000;
    } else if (item.expires_at) {
      const expMs = parseUtcMs(item.expires_at);
      const serverMs = item.server_time ? parseUtcMs(item.server_time) : Date.now();
      const remMs = Math.max(0, expMs - (Number.isNaN(serverMs) ? Date.now() : serverMs));
      item._deadlineLocalMs = Date.now() + remMs;
    }
    return item;
  };

  const showToast = (message, type = "info") => {
    const region = document.getElementById("toast-region");
    if (!region) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type === "success" ? "toast-success" : type === "error" ? "toast-error" : ""}`;
    toast.setAttribute("role", "status");
    toast.textContent = message;
    region.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 3600);
  };

  const escapeHtml = (value) => {
    const div = document.createElement("div");
    div.textContent = String(value ?? "");
    return div.innerHTML;
  };

  const initPasswordToggles = () => {
    const tr = (k, fallback) => (window.FreeSlotI18n ? window.FreeSlotI18n.t(k) : fallback);
    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-password");
        const input = document.getElementById(targetId);
        if (!input) return;
        const isHidden = input.type === "password";
        input.type = isHidden ? "text" : "password";
        btn.setAttribute("aria-pressed", String(isHidden));
        btn.setAttribute("aria-label", tr(isHidden ? "auth_pw_hide_aria" : "auth_pw_show_aria", isHidden ? "Hide password" : "Show password"));
        btn.textContent = tr(isHidden ? "auth_hide" : "auth_show", isHidden ? "Hide" : "Show");
      });
    });
  };

  const initDialogs = () => {
    document.querySelectorAll("[data-open-drawer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-open-drawer");
        const dialog = document.getElementById(id);
        if (dialog && typeof dialog.showModal === "function") dialog.showModal();
      });
    });

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-close-dialog");
        const dialog = document.getElementById(id);
        if (dialog && dialog.open) dialog.close();
      });
    });

    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.addEventListener("close", () => {
        dialog.returnValue = "";
      });
    });

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener("pointerup", (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      });
    }
  };

  const initViewSwitcher = () => {
    const triggers = document.querySelectorAll("[data-view-target]");
    const panels = document.querySelectorAll("[data-view]");
    if (!triggers.length || !panels.length) return;

    const switchView = (target) => {
      panels.forEach((panel) => {
        panel.hidden = panel.getAttribute("data-view") !== target;
      });
      triggers.forEach((btn) => {
        const isActive = btn.getAttribute("data-view-target") === target;
        btn.classList.toggle("is-active", isActive);
        if (isActive) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    };

    triggers.forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView(btn.getAttribute("data-view-target"));
      });
    });
  };

  const initAriaValidation = () => {
    const fields = document.querySelectorAll("input, select, textarea");
    if (!fields.length) return;

    const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
    const dirtyState = new WeakMap();
    const flagged = new WeakSet();
    const announced = new WeakSet();

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.classList.add("visually-hidden");
    document.body.appendChild(announcer);
    let announceTimer;

    const linkError = (el, shown) => {
      const errorId = el.dataset?.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const announceError = (el) => {
      const errorEl = el.dataset?.error ? document.getElementById(el.dataset.error) : null;
      if (!errorEl) return;
      const label = el.labels?.[0]?.textContent?.trim() || "";
      clearTimeout(announceTimer);
      announcer.textContent = "";
      announceTimer = setTimeout(() => {
        announcer.textContent = `${label ? `${label}: ` : ""}${errorEl.textContent.trim()}`;
      }, 450);
    };

    const syncField = (el, announce = false) => {
      if (!el.matches?.("input, select, textarea")) return;
      const invalid = supportsUserInvalid
        ? el.matches(":user-invalid")
        : Boolean(dirtyState.get(el)?.hasBlurred && !el.validity.valid);

      if (!supportsUserInvalid && dirtyState.get(el)?.hasBlurred) {
        el.classList.toggle("user-invalid-fallback", !el.validity.valid);
        el.classList.toggle("user-valid-fallback", el.validity.valid);
      }

      if (invalid) {
        if (announce && !announced.has(el)) {
          announceError(el);
          announced.add(el);
        }
        el.setAttribute("aria-invalid", "true");
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
      }
    };

    fields.forEach((el) => syncField(el));

    document.addEventListener("blur", (e) => {
      const st = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
      st.hasBlurred = true;
      dirtyState.set(e.target, st);
      syncField(e.target, true);
    }, true);

    document.addEventListener("input", (e) => {
      const st = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyState.set(e.target, st);
      syncField(e.target, false);
    });

    document.addEventListener("change", (e) => {
      syncField(e.target, true);
    }, true);

    document.addEventListener("invalid", (e) => {
      dirtyState.set(e.target, { hasInteracted: true, hasBlurred: true });
      announced.add(e.target);
      syncField(e.target, false);
    }, true);
  };

  const initSiteHeader = () => {
    const header = document.getElementById("site-header");
    const menu = document.getElementById("site-menu");
    const inner = header?.querySelector(".header-inner");
    if (!header || !menu || !inner) return;

    let lastWidth = 0;
    const syncLayout = () => {
      const wasWide = header.classList.contains("is-wide");
      const currentWidth = header.clientWidth;
      if (!wasWide && currentWidth <= lastWidth && lastWidth > 0) return;
      lastWidth = currentWidth;

      const wasOpen = !wasWide && menu.matches?.(":popover-open");
      header.classList.add("is-measuring", "is-wide");
      menu.removeAttribute("popover");

      const fits = inner.scrollWidth <= inner.clientWidth + 1;
      if (!fits) {
        header.classList.remove("is-wide");
        menu.setAttribute("popover", "auto");
        if (wasOpen && typeof menu.showPopover === "function") {
          try { menu.showPopover(); } catch {  }
        }
      }
      requestAnimationFrame(() => header.classList.remove("is-measuring"));
    };

    const ro = new ResizeObserver(syncLayout);
    ro.observe(header);
    window.addEventListener("load", syncLayout);
    syncLayout();
  };

  document.addEventListener("DOMContentLoaded", () => {
    initPasswordToggles();
    initDialogs();
    initViewSwitcher();
    initAriaValidation();
    initSiteHeader();
  });

  window.FreeSlotUI = {
    formatCountdown,
    parseUtcMs,
    remainingFromServer,
    attachLocalDeadline,
    showToast,
    escapeHtml,
  };
})();
