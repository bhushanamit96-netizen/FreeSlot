(() => {
  "use strict";

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;
  const trStatus = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateStatus(s) : s);
  const trRole = (r) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateRole(r) : r);
  const trCat = (c) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateCategory(c) : c);
  const trSvc = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateService(s) : s);

  const statusBadge = (status) => {
    const map = {
      SUBMITTED: "badge-info",
      UNDER_REVIEW: "badge-purple",
      WAITING_FOR_RESPONSE: "badge-pending",
      RESOLVED: "badge-live",
      REJECTED: "badge-danger",
    };
    const cls = map[status] || "badge-neutral";
    return `<span class="badge ${cls}">${window.FreeSlotUI.escapeHtml(trStatus(status))}</span>`;
  };

  const formatDateTime = (iso) => {
    if (!iso) return "-";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const lang = window.FreeSlotI18n?.getLanguage() || "en";
    const localeMap = { en: "en-IN", hi: "hi-IN", te: "te-IN" };
    return d.toLocaleString(localeMap[lang] || undefined, { dateStyle: "medium", timeStyle: "short" });
  };

  const openEvidenceAuthenticated = async (complaintId) => {
    const auth = window.FreeSlotAuth;
    const { showToast } = window.FreeSlotUI;
    try {
      const res = await fetch(`${auth.API_BASE}/complaints/${complaintId}/evidence`, {
        headers: { Authorization: `Bearer ${auth.getToken()}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || tr("cmp_evidence_err", {}, "Unable to open evidence file."));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      showToast(err.message || tr("cmp_evidence_err", {}, "Could not load evidence."), "error");
    }
  };

  const mount = async ({ containerId, roleLabel }) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    const auth = window.FreeSlotAuth;
    const { escapeHtml, showToast } = window.FreeSlotUI;

    let options = { categories: [], counterpart_role: "", users: [], bookings: [] };
    let items = [];

    let raiseDialog = document.getElementById("raise-complaint-dialog");
    if (!raiseDialog) {
      raiseDialog = document.createElement("dialog");
      raiseDialog.id = "raise-complaint-dialog";
      raiseDialog.className = "dialog-wide";
      raiseDialog.setAttribute("closedby", "any");
      raiseDialog.setAttribute("aria-labelledby", "raise-complaint-title");
      raiseDialog.innerHTML = `
        <div class="dialog-inner">
          <div class="dialog-header">
            <div>
              <h1 id="raise-complaint-title" data-i18n="raise_complaint_admin">Raise Complaint to Admin</h1>
              <p style="font-size: var(--text-sm); color: var(--color-text-muted); margin-block-start: 0.2rem;" data-i18n="cmp_modal_sub">
                Routed automatically inside FreeSlot to your society administrator.
              </p>
            </div>
            <button type="button" class="dialog-close" data-close-complaint-dialog="raise-complaint-dialog" data-i18n-aria-label="nav_close_dialog" aria-label="Close dialog">×</button>
          </div>

          <form id="raise-complaint-form">
            <div class="form-row form-row-2">
              <div class="field">
                <label for="cmp-booking" data-i18n="cmp_related_booking">Related booking (optional)</label>
                <select id="cmp-booking" name="booking_id">
                  <option value="">No specific booking</option>
                </select>
              </div>
              <div class="field">
                <label for="cmp-reported-user"><span data-i18n="cmp_against">Complaint against</span> <span aria-hidden="true">*</span></label>
                <select id="cmp-reported-user" name="reported_user_id" required></select>
              </div>
            </div>

            <div class="field">
              <label for="cmp-category"><span data-i18n="adm_cmp_category">Category</span> <span aria-hidden="true">*</span></label>
              <select id="cmp-category" name="category" required></select>
            </div>

            <div class="field">
              <label for="cmp-title"><span data-i18n="cmp_title">Complaint title</span> <span aria-hidden="true">*</span></label>
              <input type="text" id="cmp-title" name="title" minlength="3" maxlength="160" required data-i18n-placeholder="cmp_title_ph" placeholder="Brief summary of the issue">
            </div>

            <div class="field">
              <label for="cmp-description"><span data-i18n="cmp_desc">Detailed description</span> <span aria-hidden="true">*</span></label>
              <textarea id="cmp-description" name="description" minlength="10" maxlength="2000" required data-i18n-placeholder="cmp_desc_ph" placeholder="Describe what happened clearly (dates, times, or details)..."></textarea>
            </div>

            <div class="field">
              <label for="cmp-evidence" data-i18n="cmp_evidence">Supporting evidence (optional)</label>
              <span class="field-hint" data-i18n="cmp_evidence_hint">PNG, JPG, WEBP, or PDF — maximum 5 MB.</span>
              <input type="file" id="cmp-evidence" name="evidence" accept=".png,.jpg,.jpeg,.webp,.pdf">
            </div>

            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" data-close-complaint-dialog="raise-complaint-dialog" data-i18n="res_cancel">Cancel</button>
              <button type="submit" class="btn btn-primary" data-i18n="cmp_submit">Submit Complaint</button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(raiseDialog);
      if (window.FreeSlotI18n) window.FreeSlotI18n.applyDom(raiseDialog);
    }

    let detailDialog = document.getElementById("complaint-detail-dialog");
    if (!detailDialog) {
      detailDialog = document.createElement("dialog");
      detailDialog.id = "complaint-detail-dialog";
      detailDialog.className = "dialog-wide";
      detailDialog.setAttribute("closedby", "any");
      detailDialog.setAttribute("aria-labelledby", "cmp-detail-heading");
      detailDialog.innerHTML = `
        <div class="dialog-inner">
          <div class="dialog-header">
            <div>
              <h1 id="cmp-detail-heading" data-i18n="cmp_details_title">Complaint Details</h1>
              <p id="cmp-detail-sub" style="font-size: var(--text-sm); color: var(--color-text-muted); margin-block-start: 0.2rem;"></p>
            </div>
            <button type="button" class="dialog-close" data-close-complaint-dialog="complaint-detail-dialog" data-i18n-aria-label="nav_close_dialog" aria-label="Close dialog">×</button>
          </div>
          <div id="cmp-detail-body"></div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-primary" data-close-complaint-dialog="complaint-detail-dialog" data-i18n="res_close">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(detailDialog);
      if (window.FreeSlotI18n) window.FreeSlotI18n.applyDom(detailDialog);
    }

    document.querySelectorAll("[data-close-complaint-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = document.getElementById(btn.getAttribute("data-close-complaint-dialog"));
        if (d?.open) d.close();
      });
    });

    const form = document.getElementById("raise-complaint-form");
    const bookingSelect = document.getElementById("cmp-booking");
    const reportedSelect = document.getElementById("cmp-reported-user");
    const categorySelect = document.getElementById("cmp-category");
    const detailBody = document.getElementById("cmp-detail-body");
    const detailHeading = document.getElementById("cmp-detail-heading");
    const detailSub = document.getElementById("cmp-detail-sub");

    const renderOptionsMarkup = () => {
      categorySelect.innerHTML =
        `<option value="">${escapeHtml(tr("cmp_select_cat", {}, "Select category"))}</option>` +
        options.categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(trCat(c))}</option>`).join("");

      const roleWord = trRole(options.counterpart_role || (roleLabel === "RESIDENT" ? "WORKER" : "RESIDENT"));
      reportedSelect.innerHTML =
        `<option value="">${escapeHtml(tr("cmp_select_role", { role: roleWord }, `Select ${roleWord}`))}</option>` +
        options.users
          .map(
            (u) =>
              `<option value="${escapeHtml(u.id)}">${escapeHtml(u.full_name)}${u.detail ? ` (${escapeHtml(u.detail)})` : ""}</option>`
          )
          .join("");

      bookingSelect.innerHTML =
        `<option value="">${escapeHtml(tr("cmp_no_booking", {}, "No specific booking"))}</option>` +
        options.bookings
          .map(
            (b) =>
              `<option value="${escapeHtml(b.id)}" data-counterpart-id="${escapeHtml(b.counterpart_id)}">#${escapeHtml(b.id)} • ${escapeHtml(trSvc(b.service_name))} — ${escapeHtml(b.counterpart_name)} (${escapeHtml(trStatus(b.status))})</option>`
          )
          .join("");
    };

    const populateOptions = async () => {
      options = await auth.apiFetch("/complaints/options");
      renderOptionsMarkup();
    };

    bookingSelect.addEventListener("change", () => {
      const opt = bookingSelect.selectedOptions[0];
      const counterpartId = opt?.getAttribute("data-counterpart-id");
      if (counterpartId) reportedSelect.value = counterpartId;
    });

    const renderList = () => {
      const subKey = roleLabel === "RESIDENT" ? "cmp_sub_resident" : "cmp_sub_worker";
      container.innerHTML = `
        <div class="page-intro">
          <div>
            <h1>${escapeHtml(tr("my_complaints", {}, "My Complaints"))}</h1>
            <p>${escapeHtml(tr(subKey, {}, "Submit disputes directly to your society admin and track updates."))}</p>
          </div>
          <button type="button" class="btn btn-primary" id="open-raise-complaint-btn">${escapeHtml(tr("raise_complaint_admin", {}, "Raise Complaint to Admin"))}</button>
        </div>
        <div class="stack-list" id="my-complaints-list"></div>
      `;

      const listEl = document.getElementById("my-complaints-list");
      const openRaiseModal = async () => {
        try {
          await populateOptions();
          form.reset();
          raiseDialog.showModal();
        } catch (err) {
          showToast(err.message || tr("cmp_options_err", {}, "Could not load complaint options."), "error");
        }
      };
      document.getElementById("open-raise-complaint-btn").addEventListener("click", openRaiseModal);
      document.querySelectorAll("[data-open-raise-complaint]").forEach((quickBtn) => {
        quickBtn.onclick = openRaiseModal;
      });

      if (!items.length) {
        listEl.innerHTML = `
          <div class="empty-state">
            <h3>${escapeHtml(tr("cmp_none", {}, "No complaints submitted"))}</h3>
            <p>${escapeHtml(tr("cmp_none_desc", {}, "If you experience an issue with a booking or member, use Raise Complaint to Admin."))}</p>
          </div>
        `;
        return;
      }

      listEl.innerHTML = items
        .map(
          (c) => `
          <article class="booking-card">
            <div class="booking-card-info">
              <h3>#${escapeHtml(c.id)} — ${escapeHtml(c.title)}</h3>
              <p>${escapeHtml(trCat(c.category))} • ${escapeHtml(tr("cmp_against_name", { name: c.reported_user_name || tr("cmp_member", {}, "Member") }, `Against ${c.reported_user_name || "Member"}`))}${c.booking_id ? ` • ${escapeHtml(tr("res_booking_id", { id: c.booking_id }, `Booking #${c.booking_id}`))}` : ""} • ${escapeHtml(formatDateTime(c.created_at))}</p>
              ${c.admin_response ? `<p style="margin-top:0.25rem; color: var(--color-navy);"><strong>${escapeHtml(tr("cmp_admin_reply_short", {}, "Admin reply"))}:</strong> ${escapeHtml(c.admin_response)}</p>` : ""}
            </div>
            <div class="booking-card-side">
              ${statusBadge(c.status)}
              <button type="button" class="btn btn-outline btn-sm" data-open-complaint="${escapeHtml(c.id)}">${escapeHtml(tr("cmp_view_details", {}, "View Details"))}</button>
            </div>
          </article>
        `
        )
        .join("");

      listEl.querySelectorAll("[data-open-complaint]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            const detail = await auth.apiFetch(`/complaints/${btn.getAttribute("data-open-complaint")}`);
            detailHeading.textContent = tr("adm_cmp_num", { id: detail.id }, `Complaint #${detail.id}`);
            detailSub.textContent = detail.title;
            detailBody.innerHTML = `
              <div class="complaint-meta-grid">
                <div><small>${escapeHtml(tr("res_lbl_status", {}, "Status"))}</small>${statusBadge(detail.status)}</div>
                <div><small>${escapeHtml(tr("adm_cmp_category", {}, "Category"))}</small><strong>${escapeHtml(trCat(detail.category))}</strong></div>
                <div><small>${escapeHtml(tr("cmp_against_short", {}, "Against"))}</small><strong>${escapeHtml(detail.reported_user_name || "-")}</strong></div>
                <div><small>${escapeHtml(tr("cmp_routed_to", {}, "Routed To"))}</small><strong>${escapeHtml(detail.assigned_admin_name || tr("cmp_society_admin", {}, "Society Admin"))}</strong></div>
                <div><small>${escapeHtml(tr("cmp_lbl_booking", {}, "Booking"))}</small><strong>${detail.booking ? `#${escapeHtml(detail.booking.id)} (${escapeHtml(trSvc(detail.booking.service_name))})` : escapeHtml(tr("cmp_none_val", {}, "None"))}</strong></div>
              </div>
              <p style="font-size: var(--text-sm); margin-block-end: var(--space-4);">${escapeHtml(detail.description)}</p>
              ${detail.has_evidence
                ? `<div style="margin-block-end: var(--space-4);"><button type="button" class="btn btn-outline btn-sm" id="view-own-evidence-btn">${escapeHtml(tr("cmp_view_evidence", {}, "View Uploaded Evidence"))}</button></div>`
                : ""}
              ${detail.admin_response
                ? `<div class="notice-box" style="margin-block: 0 var(--space-4);"><strong>${escapeHtml(tr("cmp_admin_response", {}, "Admin Response"))}:</strong> ${escapeHtml(detail.admin_response)}</div>`
                : ""}
              ${detail.resolution_reason
                ? `<div class="notice-box" style="margin-block: 0 var(--space-4);"><strong>${escapeHtml(tr("cmp_resolution_reason", {}, "Resolution / Reason"))}:</strong> ${escapeHtml(detail.resolution_reason)}</div>`
                : ""}
              <h2 style="font-size: var(--text-base);">${escapeHtml(tr("cmp_timeline", {}, "Status Timeline"))}</h2>
              <ol class="complaint-timeline">
                ${(detail.status_history || [])
                  .map(
                    (h) => `
                    <li>
                      <strong>${escapeHtml(trStatus(h.new_status))}</strong>${h.note ? ` — ${escapeHtml(h.note)}` : ""}
                      <time>${escapeHtml(formatDateTime(h.created_at))}</time>
                    </li>
                  `
                  )
                  .join("")}
              </ol>
            `;
            document.getElementById("view-own-evidence-btn")?.addEventListener("click", () => {
              openEvidenceAuthenticated(detail.id);
            });
            detailDialog.showModal();
          } catch (err) {
            showToast(err.message || tr("adm_cmp_load_err", {}, "Could not load complaint details."), "error");
          }
        });
      });
    };

    const loadMine = async () => {
      items = await auth.apiFetch("/complaints/mine");
      renderList();
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const fd = new FormData();
        fd.append("reported_user_id", reportedSelect.value);
        fd.append("category", categorySelect.value);
        fd.append("title", document.getElementById("cmp-title").value.trim());
        fd.append("description", document.getElementById("cmp-description").value.trim());
        if (bookingSelect.value) fd.append("booking_id", bookingSelect.value);
        const fileInput = document.getElementById("cmp-evidence");
        if (fileInput?.files?.[0]) fd.append("evidence", fileInput.files[0]);

        const res = await fetch(`${auth.API_BASE}/complaints`, {
          method: "POST",
          headers: { Authorization: `Bearer ${auth.getToken()}` },
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || tr("cmp_submit_err", {}, "Failed to submit complaint."));

        raiseDialog.close();
        form.reset();
        await loadMine();
        showToast(
          tr(
            "toast_cmp_submitted",
            { id: data.id, admin: data.assigned_admin_name || tr("cmp_society_admin", {}, "your society admin") },
            `Complaint #${data.id} submitted successfully.`
          ),
          "success"
        );
      } catch (err) {
        showToast(err.message || tr("cmp_submit_err", {}, "Could not submit complaint."), "error");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    window.addEventListener("freeslot:languagechange", () => {
      renderList();
      if (options.categories?.length) renderOptionsMarkup();
      if (window.FreeSlotI18n) {
        window.FreeSlotI18n.applyDom(raiseDialog);
        window.FreeSlotI18n.applyDom(detailDialog);
      }
    });

    await loadMine().catch((err) => showToast(err.message || tr("cmp_load_err", {}, "Failed to load complaints."), "error"));

    auth.connectWebSocket((eventName, payload) => {
      if (eventName === "complaint.updated") {
        loadMine().catch(() => {});
        if (payload?.id && payload?.status) {
          showToast(
            tr("toast_cmp_updated", { id: payload.id, status: trStatus(payload.status) }, `Complaint #${payload.id} updated to ${payload.status}.`),
            payload.status === "RESOLVED" ? "success" : "info"
          );
        }
      }
    });
  };

  window.FreeSlotComplaints = {
    mount,
    statusBadge,
    formatDateTime,
    openEvidenceAuthenticated,
  };
})();
