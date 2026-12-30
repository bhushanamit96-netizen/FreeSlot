(() => {
  "use strict";

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;

  const showFeedback = (el, message, isError = false) => {
    if (!el) return;
    el.setAttribute("role", isError ? "alert" : "status");
    el.textContent = message;
    el.hidden = false;
    el.style.background = isError ? "var(--color-danger-bg)" : "var(--color-info-bg)";
    el.style.borderColor = isError ? "var(--color-danger-border)" : "var(--color-info-border)";
    el.style.color = isError ? "var(--color-danger)" : "var(--color-navy)";
  };

  document.addEventListener("DOMContentLoaded", async () => {
    const auth = window.FreeSlotAuth;
    if (window.FreeSlotI18n) await window.FreeSlotI18n.ready();

    const loginForm = document.getElementById("login-form");
    if (loginForm) {
      const feedback = document.getElementById("auth-feedback");
      loginForm.querySelectorAll("input").forEach((input) => {
        input.addEventListener("input", () => {
          if (feedback && !feedback.hidden) feedback.hidden = true;
        });
      });

      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (feedback) feedback.hidden = true;
        if (!loginForm.checkValidity()) {
          loginForm.reportValidity();
          const firstInvalid = loginForm.querySelector(":invalid");
          if (firstInvalid) firstInvalid.focus();
          return;
        }

        const submitBtn = loginForm.querySelector('button[type="submit"]');
        const email = document.getElementById("login-email").value.trim();
        const password = document.getElementById("login-password").value;

        submitBtn.disabled = true;
        try {
          const data = await auth.apiFetch("/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password }),
          });
          auth.setToken(data.access_token);
          if (data.user && window.FreeSlotI18n) {
            await window.FreeSlotI18n.syncUserLanguage(data.user);
          }
          window.location.replace(auth.dashboardHref(data.redirect_to));
        } catch (err) {
          showFeedback(feedback, err.message || tr("auth_err_generic", {}, "Unable to sign in."), true);
        } finally {
          submitBtn.disabled = false;
        }
      });
    }

    const regForm = document.getElementById("register-form");
    if (regForm) {
      const residentFields = document.getElementById("resident-fields");
      const workerFields = document.getElementById("worker-fields");
      const towerInput = document.getElementById("reg-tower");
      const flatInput = document.getElementById("reg-flat");
      const societySelect = document.getElementById("reg-society");
      let societiesList = [];

      const renderSocietyOptions = () => {
        if (!societySelect) return;
        const prev = societySelect.value;
        const placeholder = tr("auth_society_placeholder", {}, "Select your residential society");
        if (societiesList.length) {
          societySelect.innerHTML = `<option value="">${window.FreeSlotUI.escapeHtml(placeholder)}</option>` +
            societiesList
              .map((s) => `<option value="${window.FreeSlotUI.escapeHtml(s.code)}">${window.FreeSlotUI.escapeHtml(s.name)}${s.city ? ` (${window.FreeSlotUI.escapeHtml(s.city)})` : ""}</option>`)
              .join("");
          societySelect.value = prev;
        } else {
          const firstOpt = societySelect.querySelector('option[value=""]');
          if (firstOpt) firstOpt.textContent = placeholder;
        }
      };

      try {
        const societies = await auth.apiFetch("/societies", { method: "GET" });
        if (Array.isArray(societies) && societies.length) {
          societiesList = societies;
          renderSocietyOptions();
        }
      } catch {

      }

      window.addEventListener("freeslot:languagechange", renderSocietyOptions);

      const syncRoleFields = () => {
        const selected = regForm.querySelector('input[name="role"]:checked')?.value || "RESIDENT";
        const isWorker = selected === "WORKER";
        if (residentFields) residentFields.hidden = isWorker;
        if (workerFields) workerFields.hidden = !isWorker;
        if (towerInput) towerInput.required = !isWorker;
        if (flatInput) flatInput.required = !isWorker;
      };

      regForm.querySelectorAll('input[name="role"]').forEach((radio) => {
        radio.addEventListener("change", syncRoleFields);
      });
      syncRoleFields();

      regForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!regForm.checkValidity()) {
          regForm.reportValidity();
          const firstInvalid = regForm.querySelector(":invalid");
          if (firstInvalid) firstInvalid.focus();
          return;
        }

        const role = regForm.querySelector('input[name="role"]:checked')?.value || "RESIDENT";
        const feedback = document.getElementById("register-feedback");
        const submitBtn = regForm.querySelector('button[type="submit"]');
        const payload = {
          role,
          full_name: document.getElementById("reg-name").value.trim(),
          email: document.getElementById("reg-email").value.trim(),
          phone: document.getElementById("reg-phone").value.trim(),
          password: document.getElementById("reg-password").value,
          society_code: societySelect.value,
        };

        if (role === "RESIDENT") {
          payload.tower = towerInput.value.trim();
          payload.flat_number = flatInput.value.trim();
        } else {
          payload.primary_service = document.getElementById("reg-primary-service").value;
          const rateVal = document.getElementById("reg-rate").value;
          if (rateVal) payload.hourly_rate = Number(rateVal);
        }

        submitBtn.disabled = true;
        try {
          const user = await auth.apiFetch("/auth/register", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          const roleTxt = window.FreeSlotI18n ? window.FreeSlotI18n.translateRole(user.role) : user.role;
          const statusTxt = window.FreeSlotI18n ? window.FreeSlotI18n.translateStatus(user.approval_status) : user.approval_status;
          showFeedback(
            feedback,
            tr(
              "auth_reg_success",
              { name: user.full_name, role: roleTxt, status: statusTxt },
              `Registration submitted for ${user.full_name} (${user.role}, ${user.approval_status}). You can sign in once your society administrator approves your account.`
            ),
            false
          );
          regForm.reset();
          syncRoleFields();
        } catch (err) {
          showFeedback(feedback, err.message || tr("auth_err_reg", {}, "Registration failed."), true);
        } finally {
          submitBtn.disabled = false;
        }
      });
    }
  });
})();
