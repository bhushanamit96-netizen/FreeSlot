(() => {
  "use strict";

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;
  const trStatus = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateStatus(s) : s);
  const trRole = (r) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateRole(r) : r);
  const trSvc = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateService(s) : s);

  const formatInr = (val) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(val || 0));

  const statusBadge = (status) => {
    const map = {
      ACCEPTED: "badge-live",
      WAITING: "badge-pending",
      REJECTED: "badge-danger",
      TIMEOUT: "badge-danger",
      CANCELLED: "badge-neutral",
      COMPLETED: "badge-info",
    };
    const cls = map[status] || "badge-neutral";
    return `<span class="badge ${cls}">${window.FreeSlotUI.escapeHtml(trStatus(status))}</span>`;
  };

  const initials = (name) =>
    String(name || "?")
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

  document.addEventListener("DOMContentLoaded", async () => {
    const auth = window.FreeSlotAuth;
    const { escapeHtml, formatCountdown, attachLocalDeadline, remainingFromServer, showToast } = window.FreeSlotUI;

    const session = await auth.guardPage("RESIDENT");
    if (!session) return;

    const currentUser = session.user;
    const applyProfileLabels = () => {
      document.getElementById("resident-society-name").textContent = currentUser.society_name;
      const flatPart = currentUser.flat_number ? `${tr("res_lbl_flat", {}, "Flat")} ${currentUser.flat_number} • ` : "";
      document.getElementById("resident-sidebar-meta").textContent = `${flatPart}${tr("auth_role_resident", {}, "Resident")}`;
      const kpiSocietySub = document.getElementById("kpi-society-sub");
      if (kpiSocietySub) kpiSocietySub.textContent = tr("res_kpi_in_society", { society: currentUser.society_name }, `In ${currentUser.society_name}`);
      document.getElementById("resident-avatar").textContent = initials(currentUser.full_name);
      document.getElementById("resident-profile-name").textContent = currentUser.full_name;
      document.getElementById("resident-profile-email").textContent = currentUser.email;
      const roleBadge = document.getElementById("resident-profile-role-badge");
      if (roleBadge) roleBadge.textContent = tr("role_label_prefix", { role: trRole(currentUser.role) }, `Role: ${currentUser.role}`);
      document.getElementById("resident-profile-status").textContent =
        tr("status_label_prefix", { status: trStatus(currentUser.approval_status) }, `Status: ${currentUser.approval_status}`);
      document.getElementById("resident-profile-society").textContent = currentUser.society_name;
      document.getElementById("resident-profile-tower").textContent = currentUser.tower || "-";
      document.getElementById("resident-profile-flat").textContent = currentUser.flat_number || "-";
      document.getElementById("resident-profile-phone").textContent = currentUser.phone;
    };
    applyProfileLabels();

    let workers = [];
    let bookings = [];

    const workerGrid = document.getElementById("worker-grid");
    const bookingsList = document.getElementById("resident-bookings-list");
    const searchInput = document.getElementById("worker-search");
    const serviceFilter = document.getElementById("service-filter");
    const availableOnly = document.getElementById("available-only");
    const filterForm = document.getElementById("filter-form");

    const bookingDialog = document.getElementById("booking-dialog");
    const bookingForm = document.getElementById("booking-form");
    const bookingWorkerId = document.getElementById("booking-worker-id");
    const bookingWorkerSummary = document.getElementById("booking-worker-summary");
    const bookingServiceSelect = document.getElementById("booking-service");

    const contactDialog = document.getElementById("contact-dialog");
    const contactBody = document.getElementById("contact-details-body");

    const ratingDialog = document.getElementById("rating-dialog");
    const ratingForm = document.getElementById("rating-form");
    const ratingBookingId = document.getElementById("rating-booking-id");
    const ratingWorkerSummary = document.getElementById("rating-worker-summary");

    const demoPayDialog = document.getElementById("demo-payment-dialog");
    const demoPaySummary = document.getElementById("demo-pay-summary");
    const demoPayService = document.getElementById("demo-pay-service-amt");
    const demoPayFee = document.getElementById("demo-pay-fee-amt");
    const demoPayTotal = document.getElementById("demo-pay-total-amt");
    const demoPayResult = document.getElementById("demo-pay-result");
    const demoPayActions = document.getElementById("demo-pay-actions");
    const demoSimSuccessBtn = document.getElementById("demo-sim-success-btn");
    const demoSimFailBtn = document.getElementById("demo-sim-fail-btn");
    let activePayBookingId = null;

    const updateKpis = () => {
      const freeNow = workers.filter((w) => w.effective_status === "AVAILABLE").length;
      const activeBookings = bookings.filter((b) => b.status === "WAITING" || b.status === "ACCEPTED").length;
      document.getElementById("kpi-free-now").textContent = String(freeNow);
      document.getElementById("kpi-total-workers").textContent = String(workers.length);
      document.getElementById("kpi-active-bookings").textContent = String(activeBookings);
      document.getElementById("sidebar-live-count").textContent = String(freeNow);
      document.getElementById("sidebar-booking-count").textContent = String(activeBookings);
    };

    const renderWorkers = () => {
      if (!workers.length) {
        workerGrid.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <h3>${escapeHtml(tr("res_no_helpers", {}, "No helpers match your filter"))}</h3>
            <p>${escapeHtml(tr("res_no_helpers_desc", {}, 'Try clearing the service filter or turning off "Available Now only".'))}</p>
          </div>
        `;
        return;
      }

      workerGrid.innerHTML = workers
        .map((w) => {
          const isFree = w.effective_status === "AVAILABLE";
          const isBooked = w.effective_status === "BOOKED";
          const services = Array.isArray(w.services) && w.services.length ? w.services : [tr("res_role_helper", {}, "Helper")];
          const badgeHtml = isFree
            ? `<span class="badge badge-live"><span class="badge-dot pulse-dot" aria-hidden="true"></span>${escapeHtml(trStatus("FREE"))}</span>`
            : isBooked
              ? `<span class="badge badge-purple"><span class="badge-dot" aria-hidden="true"></span>${escapeHtml(trStatus("BOOKED"))}</span>`
              : `<span class="badge badge-neutral">${escapeHtml(trStatus("OFFLINE"))}</span>`;
          const timerText = isFree
            ? tr("res_time_left", { time: formatCountdown(w.remaining_seconds) }, `${formatCountdown(w.remaining_seconds)} left`)
            : isBooked
              ? tr("res_booked_left", { time: formatCountdown(w.booking_remaining_seconds) }, `Booked • ${formatCountdown(w.booking_remaining_seconds)} left`)
              : tr("res_currently_offline", {}, "Currently offline");
          const btnLabel = isFree
            ? tr("res_send_request", {}, "Send Booking Request")
            : isBooked
              ? tr("res_currently_booked", {}, "Currently Booked")
              : tr("res_unavailable_now", {}, "Unavailable Right Now");
          const reviewTxt = w.review_count > 0
            ? `<span class="worker-rating-star">★ ${escapeHtml(w.average_rating)}</span> (${escapeHtml(w.review_count === 1 ? tr("res_review_one", {}, "1 review") : tr("res_reviews", { count: w.review_count }, `${w.review_count} reviews`))})`
            : escapeHtml(tr("res_no_reviews", {}, "No reviews yet"));
          return `
            <article class="worker-card">
              <div>
                <div class="worker-card-top">
                  <div class="worker-identity">
                    <span class="avatar" aria-hidden="true">${escapeHtml(initials(w.full_name))}</span>
                    <div>
                      <h3>${escapeHtml(w.full_name)}</h3>
                      <p>${escapeHtml(tr("res_verified", {}, "Verified"))} • ${reviewTxt}</p>
                    </div>
                  </div>
                  ${badgeHtml}
                </div>

                <div class="worker-services" style="margin-block: var(--space-4);">
                  ${services.map((s) => `<span class="badge badge-purple">${escapeHtml(trSvc(s))}</span>`).join("")}
                </div>

                <div class="worker-meta-row">
                  <span class="worker-price">${w.hourly_rate ? escapeHtml(tr("res_per_hr", { rate: w.hourly_rate }, `₹${w.hourly_rate}/hr`)) : escapeHtml(tr("res_rate_on_request", {}, "Rate on request"))}</span>
                  <span class="worker-timer ${isFree ? "" : "is-offline"}" data-worker-timer="${escapeHtml(w.id)}">
                    ${escapeHtml(timerText)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                class="btn ${isFree ? "btn-primary" : "btn-outline"} btn-block"
                data-book-worker="${escapeHtml(w.id)}"
                ${isFree ? "" : "disabled"}
              >
                ${escapeHtml(btnLabel)}
              </button>
            </article>
          `;
        })
        .join("");
    };

    const renderBookings = () => {
      if (!bookings.length) {
        bookingsList.innerHTML = `
          <div class="empty-state">
            <h3>${escapeHtml(tr("res_no_bookings", {}, "No booking requests yet"))}</h3>
            <p>${escapeHtml(tr("res_no_bookings_desc", {}, "Discover a free helper and send your first request."))}</p>
          </div>
        `;
        return;
      }

      bookingsList.innerHTML = bookings
        .map((b) => {
          const waitSecs = b.status === "WAITING" ? remainingFromServer(b) : 0;
          const timeoutPart = b.status === "TIMEOUT" ? ` • ${escapeHtml(tr("res_timeout_msg", {}, "Your request expired because the worker did not respond within 5 minutes."))}` : "";
          return `
          <article class="booking-card">
            <div class="booking-card-info">
              <h3>${escapeHtml(b.worker_name)} • ${escapeHtml(trSvc(b.service_name))} (${escapeHtml(tr("dur_min_short", { min: b.duration_minutes }, `${b.duration_minutes} min`))})</h3>
              <p>${escapeHtml(tr("res_booking_id", { id: b.id }, `Booking #${b.id}`))} • ${escapeHtml(b.resident_flat || currentUser.society_name)}${timeoutPart}</p>
              ${b.notes ? `<p style="margin-top: 0.25rem;">${escapeHtml(tr("res_note_prefix", { note: b.notes }, `Note: ${b.notes}`))}</p>` : ""}
            </div>
            <div class="booking-card-side">
              ${b.status === "WAITING"
                ? `<span class="badge badge-pending" data-res-wait-timer="${escapeHtml(b.id)}">${escapeHtml(trStatus("WAITING"))} • ${formatCountdown(waitSecs)}</span>`
                : statusBadge(b.status)}
              ${b.has_paid
                ? `<span class="badge badge-live">${escapeHtml(tr("pay_paid_badge", {}, "DEMO PAID"))} • ${escapeHtml(formatInr(b.total_amount))}</span>
                   <span class="mono-tx" style="color: var(--color-text-subtle);">${escapeHtml(b.payment_transaction_id || "")}</span>`
                : (b.status === "ACCEPTED" || b.status === "COMPLETED")
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-pay-booking="${escapeHtml(b.id)}">${escapeHtml(b.payment_status === "DEMO_FAILED" ? tr("pay_retry", {}, "Retry Demo Payment") : tr("pay_now", {}, "Pay Now"))}</button>`
                  : ""}
              ${b.status === "COMPLETED" && !b.has_rating
                ? `<button type="button" class="btn btn-primary btn-sm" data-rate-booking="${escapeHtml(b.id)}">${escapeHtml(tr("res_rate_worker", {}, "Rate Worker"))}</button>`
                : b.status === "COMPLETED" && b.has_rating
                  ? `<span class="badge badge-live">${escapeHtml(tr("res_rating_submitted", { stars: b.rating_stars }, `Rating Submitted (★ ${b.rating_stars}/5)`))}</span>`
                  : ""}
              ${b.worker_phone
                ? `<button type="button" class="btn btn-success btn-sm" data-view-contact="${escapeHtml(b.id)}">${escapeHtml(tr("res_view_contact", {}, "View Contact"))}</button>`
                : b.status === "WAITING"
                  ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-booking="${escapeHtml(b.id)}">${escapeHtml(tr("res_cancel", {}, "Cancel"))}</button>`
                  : `<span style="font-size: var(--text-xs); color: var(--color-text-subtle);">${escapeHtml(tr("res_contact_locked", {}, "Contact locked"))}</span>`}
            </div>
          </article>
        `;
        })
        .join("");
    };

    const loadWorkers = async () => {
      const params = new URLSearchParams();
      if (searchInput?.value.trim()) params.set("q", searchInput.value.trim());
      if (serviceFilter?.value) params.set("service", serviceFilter.value);
      if (availableOnly?.checked) params.set("available_only", "true");
      workers = await auth.apiFetch(`/resident/workers?${params.toString()}`);
      renderWorkers();
      updateKpis();
    };

    const loadBookings = async () => {
      const list = await auth.apiFetch("/resident/bookings");
      bookings = list.map(attachLocalDeadline);
      renderBookings();
      updateKpis();
    };

    workerGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-book-worker]");
      if (!btn) return;
      const worker = workers.find((w) => String(w.id) === btn.getAttribute("data-book-worker"));
      if (!worker) return;

      const services = Array.isArray(worker.services) && worker.services.length ? worker.services : ["Housekeeping"];
      bookingWorkerId.value = String(worker.id);
      bookingWorkerSummary.textContent = `${worker.full_name} • ${tr("res_free_for", { time: formatCountdown(worker.remaining_seconds) }, `Free for ${formatCountdown(worker.remaining_seconds)}`)}`;
      bookingServiceSelect.innerHTML = services
        .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(trSvc(s))}</option>`)
        .join("");
      bookingDialog.showModal();
    });

    bookingForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = bookingForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const created = await auth.apiFetch("/resident/bookings", {
          method: "POST",
          body: JSON.stringify({
            worker_id: Number(bookingWorkerId.value),
            service_name: bookingServiceSelect.value,
            duration_minutes: Number(document.getElementById("booking-duration").value || 60),
            notes: document.getElementById("booking-notes").value.trim() || null,
          }),
        });
        bookingForm.reset();
        bookingDialog.close();
        await loadBookings();
        showToast(
          tr("toast_req_sent", { id: created.id, status: trStatus(created.status), name: created.worker_name }, `Booking request #${created.id} sent to ${created.worker_name}.`),
          "success"
        );
      } catch (err) {
        showToast(err.message || tr("res_send_err", {}, "Failed to send booking request."), "error");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    bookingsList.addEventListener("click", async (e) => {
      const payBtn = e.target.closest("[data-pay-booking]");
      if (payBtn && demoPayDialog) {
        const id = payBtn.getAttribute("data-pay-booking");
        payBtn.disabled = true;
        try {
          const quote = await auth.apiFetch(`/resident/payments/quote/${id}`);
          activePayBookingId = quote.booking_id;
          if (demoPaySummary) {
            demoPaySummary.textContent = `${tr("res_booking_id", { id: quote.booking_id }, `Booking #${quote.booking_id}`)} • ${quote.worker_name} • ${trSvc(quote.service_name)} (${tr("dur_min_short", { min: quote.duration_minutes }, `${quote.duration_minutes} min`)})`;
          }
          if (demoPayService) demoPayService.textContent = formatInr(quote.service_amount);
          if (demoPayFee) demoPayFee.textContent = formatInr(quote.platform_fee);
          if (demoPayTotal) demoPayTotal.textContent = formatInr(quote.total_amount);

          if (quote.already_paid) {
            if (demoPayActions) demoPayActions.hidden = true;
            if (demoPayResult) {
              demoPayResult.hidden = false;
              demoPayResult.style.background = "var(--color-success-bg)";
              demoPayResult.style.borderColor = "var(--color-success-border)";
              demoPayResult.style.color = "var(--color-success)";
              demoPayResult.innerHTML = `<strong>${escapeHtml(tr("pay_already_paid_msg", {}, "Already paid"))}</strong><br><span class="mono-tx">${escapeHtml(tr("pay_tx_id", {}, "Transaction ID"))}: ${escapeHtml(quote.latest_transaction_id || "")}</span>`;
            }
          } else {
            if (demoPayActions) demoPayActions.hidden = false;
            if (demoPayResult) {
              demoPayResult.hidden = true;
              demoPayResult.innerHTML = "";
            }
          }
          demoPayDialog.showModal();
        } catch (err) {
          showToast(err.message || tr("pay_load_err", {}, "Could not load payment summary."), "error");
        } finally {
          payBtn.disabled = false;
        }
        return;
      }

      const rateBtn = e.target.closest("[data-rate-booking]");
      if (rateBtn) {
        const id = rateBtn.getAttribute("data-rate-booking");
        const booking = bookings.find((b) => String(b.id) === id);
        if (!booking || booking.status !== "COMPLETED" || booking.has_rating) return;
        ratingForm.reset();
        ratingBookingId.value = String(booking.id);
        ratingWorkerSummary.textContent = `${booking.worker_name} • ${trSvc(booking.service_name)} (${tr("res_booking_id", { id: booking.id }, `Booking #${booking.id}`)})`;
        ratingDialog.showModal();
        return;
      }

      const cancelBtn = e.target.closest("[data-cancel-booking]");
      if (cancelBtn) {
        const id = cancelBtn.getAttribute("data-cancel-booking");
        cancelBtn.disabled = true;
        try {
          await auth.apiFetch(`/resident/bookings/${id}/cancel`, { method: "POST" });
          showToast(tr("toast_req_cancelled", { id }, `Booking #${id} cancelled.`), "info");
          await loadBookings();
        } catch (err) {
          showToast(err.message || tr("res_cancel_err", {}, "Could not cancel booking."), "error");
          cancelBtn.disabled = false;
        }
        return;
      }

      const btn = e.target.closest("[data-view-contact]");
      if (!btn) return;
      const booking = bookings.find((b) => String(b.id) === btn.getAttribute("data-view-contact"));
      if (!booking || !booking.worker_phone) return;

      contactBody.innerHTML = `
        <div class="contact-row"><span>${escapeHtml(tr("res_lbl_helper", {}, "Helper"))}</span><strong>${escapeHtml(booking.worker_name)}</strong></div>
        <div class="contact-row"><span>${escapeHtml(tr("res_lbl_booking_id", {}, "Booking ID"))}</span><strong>#${escapeHtml(booking.id)}</strong></div>
        <div class="contact-row"><span>${escapeHtml(tr("res_lbl_service", {}, "Service"))}</span><strong>${escapeHtml(trSvc(booking.service_name))}</strong></div>
        <div class="contact-row"><span>${escapeHtml(tr("res_lbl_phone", {}, "Phone"))}</span><strong>${escapeHtml(booking.worker_phone)}</strong></div>
      `;
      contactDialog.showModal();
    });

    const runDemoPayment = async (outcome) => {
      if (!activePayBookingId) return;
      if (demoSimSuccessBtn) demoSimSuccessBtn.disabled = true;
      if (demoSimFailBtn) demoSimFailBtn.disabled = true;
      try {

        const tx = await auth.apiFetch("/resident/payments/simulate", {
          method: "POST",
          body: JSON.stringify({ booking_id: Number(activePayBookingId), outcome }),
        });
        const isOk = tx.status === "DEMO_SUCCESS";
        if (demoPayResult) {
          demoPayResult.hidden = false;
          demoPayResult.style.background = isOk ? "var(--color-success-bg)" : "var(--color-danger-bg)";
          demoPayResult.style.borderColor = isOk ? "var(--color-success-border)" : "var(--color-danger-border)";
          demoPayResult.style.color = isOk ? "var(--color-success)" : "var(--color-danger)";
          demoPayResult.innerHTML = `<strong>${escapeHtml(tr(isOk ? "pay_tx_confirmed" : "pay_tx_failed", {}, tx.status))}</strong> (${escapeHtml(trStatus(tx.status))})<br><span class="mono-tx">${escapeHtml(tr("pay_tx_id", {}, "Transaction ID"))}: ${escapeHtml(tx.transaction_id)}</span>`;
        }
        if (isOk && demoPayActions) demoPayActions.hidden = true;
        await loadBookings();
        showToast(
          tr(
            isOk ? "toast_demo_pay_success" : "toast_demo_pay_failed",
            { tx: tx.transaction_id },
            `Demo payment ${tx.status}: ${tx.transaction_id}`
          ),
          isOk ? "success" : "error"
        );
      } catch (err) {
        showToast(err.message || tr("pay_sim_err", {}, "Could not process demo payment simulation."), "error");
        await loadBookings().catch(() => {});
      } finally {
        if (demoSimSuccessBtn) demoSimSuccessBtn.disabled = false;
        if (demoSimFailBtn) demoSimFailBtn.disabled = false;
      }
    };

    demoSimSuccessBtn?.addEventListener("click", () => runDemoPayment("SUCCESS"));
    demoSimFailBtn?.addEventListener("click", () => runDemoPayment("FAILED"));

    ratingForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const selectedStar = ratingForm.querySelector('input[name="stars"]:checked');
      if (!selectedStar) {
        showToast(tr("toast_select_stars", {}, "Please select a star rating (1–5)."), "error");
        return;
      }
      const submitBtn = ratingForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const id = ratingBookingId.value;
        const result = await auth.apiFetch(`/resident/bookings/${id}/rating`, {
          method: "POST",
          body: JSON.stringify({
            stars: Number(selectedStar.value),
            review: document.getElementById("rating-review").value.trim() || null,
          }),
        });
        ratingDialog.close();
        ratingForm.reset();
        await Promise.all([loadBookings(), loadWorkers()]);
        showToast(tr("toast_rating_saved", { stars: result.stars }, `Rating submitted (${result.stars}/5 stars).`), "success");
      } catch (err) {
        showToast(err.message || tr("res_rate_err", {}, "Could not submit rating."), "error");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    searchInput?.addEventListener("input", () => loadWorkers().catch((err) => showToast(err.message, "error")));
    serviceFilter?.addEventListener("change", () => loadWorkers().catch((err) => showToast(err.message, "error")));
    availableOnly?.addEventListener("change", () => loadWorkers().catch((err) => showToast(err.message, "error")));
    filterForm?.addEventListener("reset", () => {
      window.setTimeout(() => loadWorkers().catch((err) => showToast(err.message, "error")), 0);
    });

    window.addEventListener("freeslot:languagechange", () => {
      applyProfileLabels();
      renderWorkers();
      renderBookings();
    });

    window.setInterval(() => {
      let expiredAny = false;
      workers.forEach((w) => {
        if (w.effective_status === "AVAILABLE" && w.remaining_seconds > 0) {
          w.remaining_seconds -= 1;
          if (w.remaining_seconds === 0) expiredAny = true;
          const el = workerGrid.querySelector(`[data-worker-timer="${w.id}"]`);
          if (el) {
            el.textContent = w.remaining_seconds > 0
              ? tr("res_time_left", { time: formatCountdown(w.remaining_seconds) }, `${formatCountdown(w.remaining_seconds)} left`)
              : tr("res_currently_offline", {}, "Currently offline");
          }
        } else if (w.effective_status === "BOOKED" && w.booking_remaining_seconds > 0) {
          w.booking_remaining_seconds -= 1;
          if (w.booking_remaining_seconds === 0) expiredAny = true;
          const el = workerGrid.querySelector(`[data-worker-timer="${w.id}"]`);
          if (el) {
            el.textContent = w.booking_remaining_seconds > 0
              ? tr("res_booked_left", { time: formatCountdown(w.booking_remaining_seconds) }, `Booked • ${formatCountdown(w.booking_remaining_seconds)} left`)
              : tr("res_refreshing", {}, "Refreshing...");
          }
        }
      });
      if (expiredAny) loadWorkers().catch(() => {});

      let waitExpired = false;
      bookings.forEach((b) => {
        if (b.status !== "WAITING") return;
        const secs = remainingFromServer(b);
        const timerEl = bookingsList.querySelector(`[data-res-wait-timer="${b.id}"]`);
        if (timerEl) timerEl.textContent = `${trStatus("WAITING")} • ${formatCountdown(secs)}`;
        if (secs === 0) waitExpired = true;
      });
      if (waitExpired) loadBookings().catch(() => {});
    }, 1000);

    try {
      await Promise.all([loadWorkers(), loadBookings()]);
    } catch (err) {
      showToast(err.message || tr("res_load_err", {}, "Failed to load resident dashboard data."), "error");
    }

    if (window.FreeSlotComplaints) {
      window.FreeSlotComplaints.mount({ containerId: "resident-complaints-panel", roleLabel: "RESIDENT" });
    }

    auth.connectWebSocket(async (eventName, payload) => {
      if (eventName === "booking.updated") {
        await Promise.all([loadBookings(), loadWorkers()]).catch(() => {});
        if (payload?.status) {
          const msg = payload.status === "TIMEOUT"
            ? tr("toast_req_timeout", { id: payload.id }, `Booking #${payload.id} timed out.`)
            : tr("toast_booking_status", { id: payload.id, status: trStatus(payload.status) }, `Booking #${payload.id} is now ${payload.status}.`);
          showToast(msg, payload.status === "ACCEPTED" ? "success" : payload.status === "TIMEOUT" ? "error" : "info");
        }
      } else if (eventName === "availability.updated" || eventName === "rating.submitted" || eventName === "payment.updated") {
        await Promise.all([loadWorkers(), loadBookings()]).catch(() => {});
      }
    });

    window.setInterval(() => {
      Promise.all([loadBookings(), loadWorkers()]).catch(() => {});
    }, 5000);
  });
})();
