(() => {
  "use strict";

  const SUPPORTED = ["en", "hi", "te"];
  const DEFAULT_LANG = "en";
  const STORAGE_KEY = "freeslot_lang";
  const USER_KEY_PREFIX = "freeslot_lang_user_";

  const isValidLang = (code) => SUPPORTED.includes(code);
  const normalizeLang = (code) => {
    const clean = String(code || "").trim().toLowerCase().slice(0, 2);
    return isValidLang(clean) ? clean : DEFAULT_LANG;
  };

  const localesBase = () => (window.location.pathname.includes("/pages/") ? "../locales" : "./locales");

  const cache = {};
  let currentLang = (() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return isValidLang(saved) ? saved : DEFAULT_LANG;
    } catch {
      return DEFAULT_LANG;
    }
  })();
  let activeUserId = null;

  document.documentElement.lang = currentLang;

  const loadLocale = async (lang) => {
    const code = normalizeLang(lang);
    if (cache[code]) return cache[code];
    try {
      const res = await fetch(`${localesBase()}/${code}.json?v=20261229o`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`Locale fetch failed: ${res.status}`);
      const dict = await res.json();
      cache[code] = dict;
      return dict;
    } catch (err) {
      console.error("Failed to load locale:", code, err);
      return cache[DEFAULT_LANG] || {};
    }
  };

  const readyPromise = Promise.all([
    loadLocale(DEFAULT_LANG),
    currentLang !== DEFAULT_LANG ? loadLocale(currentLang) : Promise.resolve(),
  ]).then(() => {
    applyDom(document);
    return currentLang;
  });

  const interpolate = (template, params = {}) =>
    String(template).replace(/\{(\w+)\}/g, (_, k) =>
      Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== null
        ? String(params[k])
        : `{${k}}`
    );

  const t = (key, params = {}) => {
    const active = cache[currentLang] || {};
    const fallback = cache[DEFAULT_LANG] || {};
    const raw = Object.prototype.hasOwnProperty.call(active, key)
      ? active[key]
      : Object.prototype.hasOwnProperty.call(fallback, key)
        ? fallback[key]
        : key;
    return interpolate(raw, params);
  };

  const translateStatus = (status) => {
    const key = `status_${status}`;
    const translated = t(key);
    return translated === key ? String(status || "") : translated;
  };

  const translateRole = (role) => {
    const key = `role_${role}`;
    const translated = t(key);
    return translated === key ? String(role || "") : translated;
  };

  const translateCategory = (cat) => {
    const key = `cat_${cat}`;
    const translated = t(key);
    return translated === key ? String(cat || "") : translated;
  };

  const translateService = (svc) => {
    const key = `svc_${svc}`;
    const translated = t(key);
    return translated === key ? String(svc || "") : translated;
  };

  const applyDom = (root = document) => {
    document.documentElement.lang = currentLang;

    root.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    });

    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (key) el.setAttribute("placeholder", t(key));
    });

    root.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
      const key = el.getAttribute("data-i18n-aria-label");
      if (key) el.setAttribute("aria-label", t(key));
    });

    root.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const key = el.getAttribute("data-i18n-title");
      if (key) el.setAttribute("title", t(key));
    });

    root.querySelectorAll("[data-i18n-doc-title]").forEach((el) => {
      const key = el.getAttribute("data-i18n-doc-title");
      if (key) document.title = `${t(key)} — FreeSlot`;
    });

    root.querySelectorAll("select[data-lang-select]").forEach((sel) => {
      if (sel.value !== currentLang) sel.value = currentLang;
      sel.setAttribute("aria-label", t("language_label"));
    });

    root.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      const pressed = btn.getAttribute("aria-pressed") === "true";
      btn.textContent = t(pressed ? "auth_hide" : "auth_show");
      btn.setAttribute("aria-label", t(pressed ? "auth_pw_hide_aria" : "auth_pw_show_aria"));
    });
  };

  const setLanguage = async (lang, { persistAccount = true, announce = false } = {}) => {
    const code = normalizeLang(lang);
    await loadLocale(DEFAULT_LANG);
    await loadLocale(code);
    currentLang = code;

    try {
      localStorage.setItem(STORAGE_KEY, code);
      if (activeUserId) localStorage.setItem(`${USER_KEY_PREFIX}${activeUserId}`, code);
    } catch {

    }

    applyDom(document);

    window.dispatchEvent(new CustomEvent("freeslot:languagechange", { detail: { lang: code } }));

    if (persistAccount && window.FreeSlotAuth && window.FreeSlotAuth.getToken()) {
      try {
        await window.FreeSlotAuth.apiFetch("/auth/language", {
          method: "PATCH",
          body: JSON.stringify({ language: code }),
        });
      } catch (err) {
        console.warn("Could not persist language to account:", err?.message || err);
      }
    }

    if (announce && window.FreeSlotUI?.showToast) {
      window.FreeSlotUI.showToast(t("toast_lang_saved"), "success");
    }
    return code;
  };

  const syncUserLanguage = async (user) => {
    if (!user) return currentLang;
    activeUserId = user.id || null;
    const serverPref = isValidLang(user.preferred_language) ? user.preferred_language : null;
    let localUserPref = null;
    try {
      if (activeUserId) {
        const stored = localStorage.getItem(`${USER_KEY_PREFIX}${activeUserId}`);
        if (isValidLang(stored)) localUserPref = stored;
      }
    } catch {
      localUserPref = null;
    }
    const target = serverPref || localUserPref || DEFAULT_LANG;
    await setLanguage(target, { persistAccount: false, announce: false });
    return target;
  };

  const bindSelectors = () => {
    document.querySelectorAll("select[data-lang-select]").forEach((sel) => {
      sel.value = currentLang;
      sel.addEventListener("change", (e) => {
        setLanguage(e.target.value, { persistAccount: true, announce: true });
      });
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      bindSelectors();
      readyPromise.then(() => applyDom(document));
    });
  } else {
    bindSelectors();
    readyPromise.then(() => applyDom(document));
  }

  window.FreeSlotI18n = {
    SUPPORTED,
    getLanguage: () => currentLang,
    ready: () => readyPromise,
    t,
    translateStatus,
    translateRole,
    translateCategory,
    translateService,
    applyDom,
    setLanguage,
    syncUserLanguage,
    bindSelectors,
  };
})();
