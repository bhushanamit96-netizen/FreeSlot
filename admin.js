(() => {
  "use strict";

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;
  const trStatus = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateStatus(s) : s);
  const trRole = (r) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateRole(r) : r);
  const trCat = (c) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateCategory(c) : c);
  const trSvc = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateService(s) : s);
  const formatInr = (val) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(val || 0));

  const roleBadge = (role) => {
    const cls = role === "WORKER" ? "badge-live" : role === "ADMIN" ? "badge-purple" : "badge-info";
    return `<span class="badge ${cls}">${window.FreeSlotUI.escapeHtml(trRole(role))}</span>`;
  };

  const approvalBadge = (status) => {
    const cls = status === "APPROVED" ? "badge-live" : status === "REJECTED" ? "badge-danger" : "badge-pending";
    return `<span class="badge ${cls}">${window.FreeSlotUI.escapeHtml(trStatus(status))}</span>`;
  };

  document.addEventListener("DOMContentLoaded", async () => {
    const auth = window.FreeSlotAuth;
    const { escapeHtml, showToast } = window.FreeSlotUI;

    const session = await auth.guardPage("ADMIN");
    if (!session) return;

    const currentAdmin = session.user;
    const applyAdminSocietyLabels = () => {
      document.getElementById("admin-society-name").textContent = currentAdmin.society_name;
      document.getElementById("admin-topbar-society").textContent = currentAdmin.society_name;
      document.getElementById("admin-banner-society").textContent =
        tr("adm_society_only", { society: currentAdmin.society_name }, `${currentAdmin.society_name} Only`);
      const kpiSub = document.getElementById("admin-kpi-workers-sub");
      if (kpiSub) kpiSub.textContent = tr("res_kpi_in_society", { society: currentAdmin.society_name }, `In ${currentAdmin.society_name}`);
      const appSub = document.getElementById("approvals-sub-text");
      if (appSub) appSub.textContent = tr("adm_approvals_sub_society", { society: currentAdmin.society_name }, `Review pending accounts inside ${currentAdmin.society_name}.`);
      const usrSub = document.getElementById("users-sub-text");
      if (usrSub) usrSub.textContent = tr("adm_users_sub_society", { society: currentAdmin.society_name }, `All accounts scoped to ${currentAdmin.society_name}.`);
      const usrCap = document.getElementById("users-table-caption");
      if (usrCap) usrCap.textContent = tr("adm_users_caption", { society: currentAdmin.society_name }, `${currentAdmin.society_name} members`);
    };
    applyAdminSocietyLabels();

    let approvals = [];
    let users = [];
    let bookings = [];
    let categories = [];
    let complaints = [];
    let logs = [];
    let revenueData = { total_demo_revenue: 0, total_service_volume: 0, successful_count: 0, failed_count: 0, transactions: [] };

    const approvalsBody = document.getElementById("approvals-tbody");
    const usersBody = document.getElementById("users-tbody");
    const bookingsBody = document.getElementById("admin-bookings-tbody");
    const categoriesGrid = document.getElementById("categories-grid");
    const addCategoryForm = document.getElementById("add-category-form");
    const complaintsList = document.getElementById("complaints-list");
    const logsBody = document.getElementById("activity-logs-tbody");
    const revenueBody = document.getElementById("admin-revenue-tbody");
    const filterForm = document.getElementById("admin-complaint-filters");
    const cmpDialog = document.getElementById("admin-complaint-dialog");
    const cmpForm = document.getElementById("admin-complaint-form");
    const cmpModalTitle = document.getElementById("adm-cmp-modal-title");
    const cmpModalSub = document.getElementById("adm-cmp-modal-sub");
    const cmpModalDetails = document.getElementById("adm-cmp-modal-details");
    const cmpHelpers = window.FreeSlotComplaints;

    const memberDetail = (u) => {
      if (u.role === "RESIDENT") return `${u.tower || ""} ${u.flat_number || ""}`.trim() || u.email;
      if (u.role === "WORKER") {
        const svcList = (u.services || []).map(trSvc).join(", ") || tr("res_role_helper", {}, "Helper");
        return `${svcList}${u.hourly_rate ? ` • ${tr("res_per_hr", { rate: u.hourly_rate }, `₹${u.hourly_rate}/hr`)}` : ""}`;
      }
      return u.email;
    };

    const updateKpis = () => {
      const verifiedWorkers = users.filter((u) => u.role === "WORKER" && u.approval_status === "APPROVED").length;
      const openComplaints = complaints.filter((c) => c.status !== "RESOLVED" && c.status !== "REJECTED").length;

      document.getElementById("admin-pending-count").textContent = String(approvals.length);
      document.getElementById("admin-kpi-pending").textContent = String(approvals.length);
      document.getElementById("admin-kpi-workers").textContent = String(verifiedWorkers);
      document.getElementById("admin-kpi-bookings").textContent = String(bookings.length);
      document.getElementById("admin-kpi-complaints").textContent = String(openComplaints);
      const cmpBadge = document.getElementById("admin-complaint-count");
      if (cmpBadge) cmpBadge.textContent = String(openComplaints);
    };

    const renderApprovals = () => {
      if (!approvals.length) {
        approvalsBody.innerHTML = `
          <tr>
            <td colspan="5" style="text-align: center; padding: var(--space-8); color: var(--color-text-muted);">
              ${escapeHtml(tr("adm_all_reviewed", { society: currentAdmin.society_name }, `All ${currentAdmin.society_name} members have been reviewed.`))}
            </td>
          </tr>
        `;
        return;
      }

      approvalsBody.innerHTML = approvals
        .map(
          (u) => `
          <tr>
            <th scope="row">${escapeHtml(u.full_name)}</th>
            <td data-label="${escapeHtml(tr("adm_col_role", {}, "Role"))}">${roleBadge(u.role)}</td>
            <td data-label="${escapeHtml(tr("adm_col_details", {}, "Details"))}">${escapeHtml(memberDetail(u))}</td>
            <td data-label="${escapeHtml(tr("adm_col_approval", {}, "Approval Status"))}">${approvalBadge(u.approval_status)}</td>
            <td data-label="${escapeHtml(tr("adm_col_action", {}, "Action"))}">
              <div class="table-actions">
                <button type="button" class="btn btn-success btn-sm" data-approve-user="${escapeHtml(u.id)}">${escapeHtml(tr("adm_approve", {}, "Approve"))}</button>
                <button type="button" class="btn btn-danger btn-sm" data-reject-user="${escapeHtml(u.id)}">${escapeHtml(tr("adm_reject", {}, "Reject"))}</button>
              </div>
            </td>
          </tr>
        `
        )
        .join("");
    };

    const renderUsers = () => {
      usersBody.innerHTML = users
        .map(
          (u) => `
          <tr>
            <th scope="row">${escapeHtml(u.full_name)}</th>
            <td data-label="${escapeHtml(tr("adm_col_role", {}, "Role"))}">${roleBadge(u.role)}</td>
            <td data-label="${escapeHtml(tr("adm_col_approval", {}, "Approval Status"))}">${approvalBadge(u.approval_status)}</td>
            <td data-label="${escapeHtml(tr("adm_col_details", {}, "Details"))}">${escapeHtml(memberDetail(u))}</td>
          </tr>
        `
        )
        .join("");
    };

    const renderBookings = () => {
      const clsMap = {
        ACCEPTED: "badge-live",
        WAITING: "badge-pending",
        COMPLETED: "badge-info",
        TIMEOUT: "badge-neutral",
        CANCELLED: "badge-neutral",
        REJECTED: "badge-danger",
      };
      if (!bookings.length) {
        bookingsBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:var(--space-6);color:var(--color-text-muted);">${escapeHtml(tr("adm_no_bookings", {}, "No bookings recorded yet."))}</td></tr>`;
        return;
      }
      bookingsBody.innerHTML = bookings
        .map(
          (b) => `
          <tr>
            <th scope="row">#${escapeHtml(b.id)}</th>
            <td data-label="${escapeHtml(tr("adm_col_resident", {}, "Resident"))}">${escapeHtml(b.resident_name)} ${b.resident_flat ? `(${escapeHtml(b.resident_flat)})` : ""}</td>
            <td data-label="${escapeHtml(tr("adm_col_worker", {}, "Worker"))}">${escapeHtml(b.worker_name)}</td>
            <td data-label="${escapeHtml(tr("adm_col_service", {}, "Service"))}">${escapeHtml(trSvc(b.service_name))}</td>
            <td data-label="${escapeHtml(tr("adm_col_status", {}, "Status"))}"><span class="badge ${clsMap[b.status] || "badge-neutral"}">${escapeHtml(trStatus(b.status))}</span></td>
          </tr>
        `
        )
        .join("");
    };

    const renderCategories = () => {
      categoriesGrid.innerHTML = categories
        .map(
          (c) => `
          <div class="category-card">
            <div>
              <strong>${escapeHtml(trSvc(c.name))}</strong>
              <div><span class="badge ${c.is_active ? "badge-live" : "badge-neutral"}" style="margin-top: 0.25rem;">${escapeHtml(trStatus(c.is_active ? "ACTIVE" : "PAUSED"))}</span></div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-toggle-cat="${escapeHtml(c.id)}">
              ${escapeHtml(c.is_active ? tr("adm_pause", {}, "Pause") : tr("adm_enable", {}, "Enable"))}
            </button>
          </div>
        `
        )
        .join("");
    };

    const renderComplaints = () => {
      if (!complaints.length) {
        complaintsList.innerHTML = `<div class="empty-state"><h3>${escapeHtml(tr("adm_cmp_no_match", {}, "No matching complaints"))}</h3><p>${escapeHtml(tr("adm_cmp_no_match_desc", {}, "Adjust your filters or check back when new disputes arrive."))}</p></div>`;
        return;
      }
      complaintsList.innerHTML = complaints
        .map(
          (c) => `
          <article class="booking-card">
            <div class="booking-card-info">
              <h3>#${escapeHtml(c.id)} — ${escapeHtml(c.title)}</h3>
              <p>
                <strong>${escapeHtml(c.complainant_name)}</strong> (${escapeHtml(trRole(c.complainant_role))})
                ${c.reported_user_name ? `→ <strong>${escapeHtml(c.reported_user_name)}</strong> (${escapeHtml(trRole(c.reported_user_role))})` : ""}
                • ${escapeHtml(trCat(c.category))}
                ${c.booking_id ? `• ${escapeHtml(tr("res_booking_id", { id: c.booking_id }, `Booking #${c.booking_id}`))}` : ""}
              </p>
              <p style="margin-top:0.25rem; color: var(--color-navy); font-size: var(--text-sm);">${escapeHtml(c.description)}</p>
              <p style="margin-top:0.2rem; font-size: var(--text-xs);">${escapeHtml(cmpHelpers ? cmpHelpers.formatDateTime(c.created_at) : c.created_at)}</p>
            </div>
            <div class="booking-card-side">
              ${cmpHelpers ? cmpHelpers.statusBadge(c.status) : `<span class="badge badge-neutral">${escapeHtml(trStatus(c.status))}</span>`}
              <button type="button" class="btn btn-primary btn-sm" data-manage-complaint="${escapeHtml(c.id)}">${escapeHtml(tr("adm_cmp_manage", {}, "Manage"))}</button>
            </div>
          </article>
        `
        )
        .join("");
    };

    const loadComplaints = async () => {
      const params = new URLSearchParams();
      const q = document.getElementById("adm-cmp-q")?.value.trim();
      const st = document.getElementById("adm-cmp-status")?.value;
      const role = document.getElementById("adm-cmp-role")?.value;
      const cat = document.getElementById("adm-cmp-category")?.value;
      const from = document.getElementById("adm-cmp-from")?.value;
      const to = document.getElementById("adm-cmp-to")?.value;
      if (q) params.set("q", q);
      if (st) params.set("status", st);
      if (role) params.set("complainant_role", role);
      if (cat) params.set("category", cat);
      if (from) params.set("date_from", from);
      if (to) params.set("date_to", to);
      const qs = params.toString();
      complaints = await auth.apiFetch(`/admin/complaints${qs ? `?${qs}` : ""}`);
      updateKpis();
      renderComplaints();
    };

    const renderLogs = () => {
      logsBody.innerHTML = logs
        .map(
          (l) => `
          <tr>
            <th scope="row">${escapeHtml(new Date(l.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}</th>
            <td data-label="${escapeHtml(tr("adm_col_actor", {}, "Actor"))}">${l.actor_user_id ? escapeHtml(tr("adm_user_num", { id: l.actor_user_id }, `User #${l.actor_user_id}`)) : escapeHtml(tr("adm_system", {}, "System"))}</td>
            <td data-label="${escapeHtml(tr("adm_col_action", {}, "Action"))}"><span class="badge badge-purple">${escapeHtml(l.action)}</span></td>
            <td data-label="${escapeHtml(tr("adm_col_summary", {}, "Summary"))}">${escapeHtml(l.summary)}</td>
          </tr>
        `
        )
        .join("");
    };

    const renderRevenue = () => {
      const revEl = document.getElementById("adm-kpi-revenue");
      const okEl = document.getElementById("adm-kpi-tx-success");
      const failEl = document.getElementById("adm-kpi-tx-failed");
      const volEl = document.getElementById("adm-kpi-service-vol");
      if (revEl) revEl.textContent = formatInr(revenueData.total_demo_revenue);
      if (okEl) okEl.textContent = String(revenueData.successful_count || 0);
      if (failEl) failEl.textContent = String(revenueData.failed_count || 0);
      if (volEl) volEl.textContent = formatInr(revenueData.total_service_volume);
      if (!revenueBody) return;

      const txs = revenueData.transactions || [];
      if (!txs.length) {
        revenueBody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:var(--space-6);color:var(--color-text-muted);">${escapeHtml(tr("adm_no_tx", {}, "No demo transactions recorded yet."))}</td></tr>`;
        return;
      }

      const clsMap = { DEMO_SUCCESS: "badge-live", DEMO_FAILED: "badge-danger", DEMO_REFUNDED: "badge-pending" };
      revenueBody.innerHTML = txs
        .map(
          (t) => `
          <tr>
            <th scope="row"><span class="mono-tx">${escapeHtml(t.transaction_id)}</span></th>
            <td data-label="${escapeHtml(tr("wrk_col_booking", {}, "Booking Ref"))}">#${escapeHtml(t.booking_id)} • ${escapeHtml(trSvc(t.service_name))}</td>
            <td data-label="${escapeHtml(tr("adm_col_resident", {}, "Resident"))}">${escapeHtml(t.resident_name)}${t.resident_flat ? ` (${escapeHtml(t.resident_flat)})` : ""}</td>
            <td data-label="${escapeHtml(tr("adm_col_worker", {}, "Worker"))}">${escapeHtml(t.worker_name)}</td>
            <td data-label="${escapeHtml(tr("adm_col_society", {}, "Society"))}">${escapeHtml(t.society_name)}</td>
            <td data-label="${escapeHtml(tr("adm_col_service_amt", {}, "Service Amount"))}">${escapeHtml(formatInr(t.service_amount))}</td>
            <td data-label="${escapeHtml(tr("adm_col_fee", {}, "Platform Fee (5%)"))}"><strong>${escapeHtml(formatInr(t.platform_fee))}</strong></td>
            <td data-label="${escapeHtml(tr("adm_col_total", {}, "Total"))}">${escapeHtml(formatInr(t.total_amount))}</td>
            <td data-label="${escapeHtml(tr("adm_col_status", {}, "Status"))}"><span class="badge ${clsMap[t.status] || "badge-neutral"}">${escapeHtml(trStatus(t.status))}</span></td>
          </tr>
        `
        )
        .join("");
    };

    const loadAll = async () => {
      [approvals, users, bookings, categories, complaints, logs, revenueData] = await Promise.all([
        auth.apiFetch("/admin/approvals"),
        auth.apiFetch("/admin/users"),
        auth.apiFetch("/admin/bookings"),
        auth.apiFetch("/admin/categories"),
        auth.apiFetch("/admin/complaints"),
        auth.apiFetch("/admin/activity-logs"),
        auth.apiFetch("/admin/demo-revenue"),
      ]);
      updateKpis();
      renderApprovals();
      renderUsers();
      renderBookings();
      renderCategories();
      renderComplaints();
      renderLogs();
      renderRevenue();
    };

    approvalsBody.addEventListener("click", async (e) => {
      const approveBtn = e.target.closest("[data-approve-user]");
      const rejectBtn = e.target.closest("[data-reject-user]");
      const userId = approveBtn?.getAttribute("data-approve-user") || rejectBtn?.getAttribute("data-reject-user");
      if (!userId) return;

      const decision = approveBtn ? "APPROVED" : "REJECTED";
      try {
        const updated = await auth.apiFetch(`/admin/users/${userId}/approval`, {
          method: "PATCH",
          body: JSON.stringify({ approval_status: decision }),
        });
        showToast(
          tr("toast_approval_updated", { name: updated.full_name, status: trStatus(updated.approval_status), role: trRole(updated.role) }, `${updated.full_name} marked ${updated.approval_status}.`),
          approveBtn ? "success" : "info"
        );
        await loadAll();
      } catch (err) {
        showToast(err.message || tr("adm_approval_err", {}, "Failed to update approval status."), "error");
      }
    });

    addCategoryForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("new-category-name");
      const name = input.value.trim();
      if (!name) return;
      try {
        await auth.apiFetch("/admin/categories", {
          method: "POST",
          body: JSON.stringify({ name }),
        });
        input.value = "";
        showToast(tr("toast_cat_added", { name }, `Category "${name}" added.`), "success");
        await loadAll();
      } catch (err) {
        showToast(err.message || tr("adm_cat_err", {}, "Could not add category."), "error");
      }
    });

    categoriesGrid.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-toggle-cat]");
      if (!btn) return;
      try {
        await auth.apiFetch(`/admin/categories/${btn.getAttribute("data-toggle-cat")}/toggle`, {
          method: "PATCH",
        });
        await loadAll();
      } catch (err) {
        showToast(err.message || tr("adm_cat_toggle_err", {}, "Could not toggle category."), "error");
      }
    });

    complaintsList.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-manage-complaint]");
      if (!btn) return;
      try {
        const detail = await auth.apiFetch(`/complaints/${btn.getAttribute("data-manage-complaint")}`);
        document.getElementById("adm-cmp-id").value = String(detail.id);
        cmpModalTitle.textContent = tr("adm_cmp_num", { id: detail.id }, `Complaint #${detail.id}`);
        cmpModalSub.textContent = detail.title;
        cmpModalDetails.innerHTML = `
          <div class="complaint-meta-grid">
            <div><small>${escapeHtml(tr("cmp_lbl_complainant", {}, "Complainant"))}</small><strong>${escapeHtml(detail.complainant_name)} (${escapeHtml(trRole(detail.complainant_role))})</strong></div>
            <div><small>${escapeHtml(tr("cmp_lbl_reported", {}, "Reported User"))}</small><strong>${escapeHtml(detail.reported_user_name || "-")}</strong></div>
            <div><small>${escapeHtml(tr("adm_cmp_category", {}, "Category"))}</small><strong>${escapeHtml(trCat(detail.category))}</strong></div>
            <div><small>${escapeHtml(tr("cmp_lbl_booking", {}, "Booking"))}</small><strong>${detail.booking ? `#${escapeHtml(detail.booking.id)} • ${escapeHtml(trSvc(detail.booking.service_name))} (${escapeHtml(trStatus(detail.booking.status))})` : escapeHtml(tr("cmp_none_val", {}, "None"))}</strong></div>
          </div>
          <p style="font-size: var(--text-sm); margin-block-end: var(--space-3);">${escapeHtml(detail.description)}</p>
          ${detail.has_evidence
            ? `<div style="margin-block-end: var(--space-4);"><button type="button" class="btn btn-outline btn-sm" id="adm-view-evidence-btn">${escapeHtml(tr("cmp_view_evidence", {}, "View Uploaded Evidence"))}</button></div>`
            : ""}
          <h2 style="font-size: var(--text-sm); text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-text-muted);">${escapeHtml(tr("adm_status_history", {}, "Status History"))}</h2>
          <ol class="complaint-timeline">
            ${(detail.status_history || [])
              .map(
                (h) => `
                <li>
                  <strong>${escapeHtml(trStatus(h.new_status))}</strong>${h.note ? ` — ${escapeHtml(h.note)}` : ""}
                  <time>${escapeHtml(cmpHelpers ? cmpHelpers.formatDateTime(h.created_at) : h.created_at)}</time>
                </li>
              `
              )
              .join("")}
          </ol>
        `;
        document.getElementById("adm-view-evidence-btn")?.addEventListener("click", () => {
          cmpHelpers?.openEvidenceAuthenticated(detail.id);
        });
        document.getElementById("adm-cmp-new-status").value = detail.status;
        document.getElementById("adm-cmp-response").value = detail.admin_response || "";
        document.getElementById("adm-cmp-reason").value = detail.resolution_reason || "";
        document.getElementById("adm-cmp-internal").value = detail.internal_admin_notes || "";
        cmpDialog.showModal();
      } catch (err) {
        showToast(err.message || tr("adm_cmp_load_err", {}, "Could not load complaint details."), "error");
      }
    });

    cmpForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("adm-cmp-id").value;
      const newStatus = document.getElementById("adm-cmp-new-status").value;
      try {
        await auth.apiFetch(`/admin/complaints/${id}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: newStatus,
            admin_response: document.getElementById("adm-cmp-response").value.trim() || null,
            resolution_reason: document.getElementById("adm-cmp-reason").value.trim() || null,
            internal_admin_notes: document.getElementById("adm-cmp-internal").value.trim() || null,
          }),
        });
        cmpDialog.close();
        showToast(tr("toast_cmp_updated", { id, status: trStatus(newStatus) }, `Complaint #${id} updated.`), "success");
        await loadAll();
      } catch (err) {
        showToast(err.message || tr("adm_cmp_update_err", {}, "Could not update complaint."), "error");
      }
    });

    filterForm?.querySelectorAll("input, select").forEach((el) => {
      el.addEventListener(el.type === "search" ? "input" : "change", () => {
        loadComplaints().catch((err) => showToast(err.message, "error"));
      });
    });
    filterForm?.addEventListener("reset", () => {
      window.setTimeout(() => loadComplaints().catch(() => {}), 0);
    });

    window.addEventListener("freeslot:languagechange", () => {
      applyAdminSocietyLabels();
      renderApprovals();
      renderUsers();
      renderBookings();
      renderCategories();
      renderComplaints();
      renderLogs();
      renderRevenue();
    });

    try {
      await loadAll();
    } catch (err) {
      showToast(err.message || tr("adm_load_err", {}, "Failed to load admin console data."), "error");
    }

    auth.connectWebSocket((eventName, payload) => {
      if (eventName === "booking.created" || eventName === "booking.updated" || eventName === "complaint.created" || eventName === "complaint.updated" || eventName === "payment.updated") {
        loadAll().catch(() => {});
        if (eventName === "complaint.created" && payload?.id) {
          showToast(
            tr("toast_cmp_new_admin", { id: payload.id, role: trRole(payload.complainant_role), title: payload.title }, `New complaint #${payload.id}`),
            "info"
          );
        }
      }
    });

    window.setInterval(() => {
      loadComplaints().catch((err) => console.error("Admin complaint polling failed:", err));
    }, 8000);
  });
})();
