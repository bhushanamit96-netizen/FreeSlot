(() => {
  "use strict";

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;
  const trStatus = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateStatus(s) : s);
  const trSvc = (s) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateService(s) : s);
  const formatInr = (val) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(val || 0));

  document.addEventListener("DOMContentLoaded", async () => {
    const auth = window.FreeSlotAuth;
    const { escapeHtml, formatCountdown, attachLocalDeadline, remainingFromServer, showToast } = window.FreeSlotUI;

    const session = await auth.guardPage("WORKER");
    if (!session) return;

    const currentUser = session.user;
    const applySidebarMeta = () => {
      document.getElementById("worker-society-name").textContent = currentUser.society_name;
      document.getElementById("worker-sidebar-meta").textContent = `${currentUser.full_name} • ${tr("res_role_helper", {}, "Helper")}`;
    };
    applySidebarMeta();

    let effectiveStatus = "NOT_AVAILABLE";
    let selectedMinutes = 60;
    let remainingSeconds = 0;
    let activeBookingId = null;
    let incoming = [];
    let history = [];
    let latestRating = null;
    let earningsData = { total_demo_earnings: 0, successful_count: 0, failed_count: 0, transactions: [] };
    let availabilityTimerId = null;

    const card = document.getElementById("availability-card");
    const badge = document.getElementById("availability-badge");
    const timer = document.getElementById("availability-timer");
    const helper = document.getElementById("availability-helper-text");
    const toggleBtn = document.getElementById("one-tap-toggle");
    const durationPills = document.querySelectorAll(".duration-pill[data-minutes]");
    const customBtn = document.getElementById("custom-duration-btn");
    const durationPicker = document.querySelector(".duration-picker");
    const customDialog = document.getElementById("custom-duration-dialog");
    const customForm = document.getElementById("custom-duration-form");
    const incomingList = document.getElementById("incoming-requests-list");
    const bookingsList = document.getElementById("worker-bookings-list");
    const reqCountBadge = document.getElementById("worker-req-count");
    const profileForm = document.getElementById("worker-profile-form");
    const earningsBody = document.getElementById("worker-earnings-tbody");
    const audioToggleBtn = document.getElementById("audio-assist-toggle");
    const audioToggleText = document.getElementById("audio-assist-toggle-text");
    const audioStatusNote = document.getElementById("audio-assist-status-note");

    const AUDIO_STORAGE_KEY = `freeslot_audio_assist_user_${currentUser.id}`;
    const TTS_SUPPORTED =
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof window.SpeechSynthesisUtterance === "function";
    const HTML_AUDIO_SUPPORTED = typeof window !== "undefined" && typeof window.Audio === "function";
    const AUDIO_SUPPORTED = TTS_SUPPORTED || HTML_AUDIO_SUPPORTED;
    const SPEECH_LANG_MAP = { en: "en-IN", hi: "hi-IN", te: "te-IN" };

    const TELUGU_AUDIO_FILES = {
      accept: "../assets/audio/te-accept.mp3?v=20261229m",
      reject: "../assets/audio/te-reject.mp3?v=20261229m",
    };
    const AUDIO_FALLBACK_PHRASES = {
      en: {
        accept: "Accept this work request.",
        reject: "Reject this work request.",
      },
      hi: {
        accept: "इस काम के अनुरोध को स्वीकार करें।",
        reject: "इस काम के अनुरोध को अस्वीकार करें।",
      },
      te: {
        accept: "ఈ పని అభ్యర్థనను అంగీకరించండి।",
        reject: "ఈ పని అభ్యర్థనను తిరస్కరించండి।",
      },
    };
    const SPEAKER_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;

    let audioAssistEnabled = (() => {
      if (!AUDIO_SUPPORTED) return false;
      try {
        const stored = localStorage.getItem(AUDIO_STORAGE_KEY);
        return stored === null ? true : stored === "true";
      } catch {
        return true;
      }
    })();
    let activeSpeakBtn = null;
    let activeAudioEl = null;

    const getActiveAudioLang = () => {
      const fromI18n = window.FreeSlotI18n?.getLanguage?.();
      const fromUser = currentUser.preferred_language;
      const code = String(fromI18n || fromUser || "en").trim().toLowerCase().slice(0, 2);
      return Object.prototype.hasOwnProperty.call(SPEECH_LANG_MAP, code) ? code : "en";
    };

    const getAudioPhrase = (action) => {
      const lang = getActiveAudioLang();
      const key = action === "reject" ? "audio_speak_reject" : "audio_speak_accept";
      const fallback = AUDIO_FALLBACK_PHRASES[lang]?.[action] || AUDIO_FALLBACK_PHRASES.en[action];
      const translated = tr(key, {}, fallback);
      return translated === key ? fallback : translated;
    };

    let cachedVoices = [];
    let voicesLoaded = false;

    const refreshVoices = () => {
      if (!TTS_SUPPORTED || typeof window.speechSynthesis.getVoices !== "function") {
        cachedVoices = [];
        voicesLoaded = true;
        return cachedVoices;
      }
      try {
        const list = window.speechSynthesis.getVoices() || [];
        cachedVoices = Array.isArray(list) ? list : [];
        if (cachedVoices.length > 0) voicesLoaded = true;
      } catch {
        cachedVoices = [];
      }
      return cachedVoices;
    };

    const ensureVoicesLoaded = (timeoutMs = 500) => {
      if (!TTS_SUPPORTED) return Promise.resolve([]);
      const current = refreshVoices();
      if (current.length > 0) return Promise.resolve(current);

      return new Promise((resolve) => {
        let settled = false;
        let timerId = null;

        const finish = () => {
          if (settled) return;
          settled = true;
          if (timerId !== null) window.clearTimeout(timerId);
          if (typeof window.speechSynthesis.removeEventListener === "function") {
            window.speechSynthesis.removeEventListener("voiceschanged", onChanged);
          }
          voicesLoaded = true;
          resolve(refreshVoices());
        };

        const onChanged = () => {
          const list = refreshVoices();
          if (list.length > 0) finish();
        };

        if (typeof window.speechSynthesis.addEventListener === "function") {
          window.speechSynthesis.addEventListener("voiceschanged", onChanged);
        }
        timerId = window.setTimeout(finish, timeoutMs);
      });
    };

    const normalizeVoiceLang = (val) => String(val || "").trim().replace(/_/g, "-").toLowerCase();

    const pickBestVoice = (bcp47) => {
      const voices = cachedVoices.length ? cachedVoices : refreshVoices();
      if (!voices.length) return null;
      const target = normalizeVoiceLang(bcp47);
      const prefix = target.split("-")[0];
      return (
        voices.find((v) => normalizeVoiceLang(v.lang) === target) ||
        voices.find((v) => normalizeVoiceLang(v.lang).startsWith(`${prefix}-`)) ||
        voices.find((v) => normalizeVoiceLang(v.lang) === prefix) ||
        null
      );
    };

    const hasTeluguVoice = () => Boolean(pickBestVoice("te-IN"));

    const stopSpeech = () => {
      if (activeSpeakBtn) {
        activeSpeakBtn.classList.remove("is-speaking");
        activeSpeakBtn = null;
      }
      if (activeAudioEl) {
        try {
          activeAudioEl.pause();
          activeAudioEl.currentTime = 0;
        } catch {

        }
        activeAudioEl = null;
      }
      if (TTS_SUPPORTED) {
        try {
          window.speechSynthesis.cancel();
        } catch {

        }
      }
    };

    const playTeluguAudioFallback = (action, btnEl) => {
      const src = TELUGU_AUDIO_FILES[action];
      if (!HTML_AUDIO_SUPPORTED || !src) {
        showToast(
          tr(
            "audio_telugu_unavailable",
            {},
            "Telugu speech (te-IN) is not available on this device or browser. Install a Telugu voice in your device settings or try a browser with Telugu TTS support."
          ),
          "error"
        );
        return;
      }

      try {
        const audio = new window.Audio(src);
        audio.preload = "auto";
        activeAudioEl = audio;
        activeSpeakBtn = btnEl || null;
        if (activeSpeakBtn) activeSpeakBtn.classList.add("is-speaking");

        const clearPlayback = () => {
          if (btnEl) btnEl.classList.remove("is-speaking");
          if (activeSpeakBtn === btnEl) activeSpeakBtn = null;
          if (activeAudioEl === audio) activeAudioEl = null;
        };

        audio.addEventListener("ended", clearPlayback, { once: true });
        audio.addEventListener(
          "error",
          () => {
            clearPlayback();
            showToast(
              tr(
                "audio_telugu_unavailable",
                {},
                "Telugu speech (te-IN) is not available on this device or browser. Install a Telugu voice in your device settings or try a browser with Telugu TTS support."
              ),
              "error"
            );
          },
          { once: true }
        );

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            clearPlayback();
            showToast(tr("audio_playback_err", {}, "Could not play audio on this device."), "error");
          });
        }
      } catch {
        if (btnEl) btnEl.classList.remove("is-speaking");
        activeSpeakBtn = null;
        activeAudioEl = null;
        showToast(tr("audio_playback_err", {}, "Could not play audio on this device."), "error");
      }
    };

    const renderAudioAssistState = () => {
      if (!AUDIO_SUPPORTED) {
        if (audioToggleBtn) {
          audioToggleBtn.disabled = true;
          audioToggleBtn.setAttribute("aria-pressed", "false");
        }
        if (audioToggleText) audioToggleText.textContent = tr("audio_assist_off", {}, "Audio OFF");
        if (audioStatusNote) audioStatusNote.textContent = tr("audio_unsupported_msg", {}, "Voice playback is not supported on this browser or device.");
        return;
      }

      if (audioToggleBtn) {
        audioToggleBtn.disabled = false;
        audioToggleBtn.setAttribute("aria-pressed", String(audioAssistEnabled));
      }
      if (audioToggleText) {
        audioToggleText.textContent = audioAssistEnabled
          ? tr("audio_assist_on", {}, "Audio ON")
          : tr("audio_assist_off", {}, "Audio OFF");
      }
      if (audioStatusNote) {
        if (!audioAssistEnabled) {
          audioStatusNote.textContent = tr("audio_disabled_msg", {}, "Audio assistance is turned OFF. Turn it ON to listen.");
        } else if (getActiveAudioLang() === "te" && voicesLoaded && !hasTeluguVoice() && !HTML_AUDIO_SUPPORTED) {
          audioStatusNote.textContent = tr(
            "audio_telugu_unavailable_hint",
            {},
            "Telugu voice (te-IN) is not installed on this device/browser. English and Hindi audio remain available."
          );
        } else {
          audioStatusNote.textContent = tr("audio_assist_hint", {}, "Tap the speaker icon beside Accept or Reject to hear what it means.");
        }
      }
    };

    const speakAction = async (action, btnEl) => {
      stopSpeech();
      if (!AUDIO_SUPPORTED) {
        showToast(tr("audio_unsupported_msg", {}, "Voice playback is not supported on this browser or device."), "error");
        return;
      }
      if (!audioAssistEnabled) {
        showToast(tr("audio_disabled_msg", {}, "Audio assistance is turned OFF. Turn it ON to listen."), "info");
        return;
      }

      const langCode = getActiveAudioLang();
      const bcp47 = SPEECH_LANG_MAP[langCode] || "en-IN";
      const phrase = getAudioPhrase(action);

      let voice = pickBestVoice(bcp47);
      if (langCode === "te" && !voice && TTS_SUPPORTED) {
        await ensureVoicesLoaded(500);

        if (!audioAssistEnabled || getActiveAudioLang() !== "te") return;
        voice = pickBestVoice("te-IN");
        renderAudioAssistState();
      }

      if (langCode === "te" && !voice) {
        playTeluguAudioFallback(action, btnEl);
        return;
      }

      if (!TTS_SUPPORTED) {
        showToast(tr("audio_unsupported_msg", {}, "Voice playback is not supported on this browser or device."), "error");
        return;
      }

      try {
        const utterance = new window.SpeechSynthesisUtterance(phrase);
        utterance.lang = langCode === "te" ? "te-IN" : bcp47;
        utterance.rate = 0.95;
        utterance.pitch = 1;
        if (voice) utterance.voice = voice;

        activeSpeakBtn = btnEl || null;
        if (activeSpeakBtn) activeSpeakBtn.classList.add("is-speaking");

        const clearSpeaking = () => {
          if (btnEl) btnEl.classList.remove("is-speaking");
          if (activeSpeakBtn === btnEl) activeSpeakBtn = null;
        };
        utterance.onend = clearSpeaking;
        utterance.onerror = (ev) => {
          clearSpeaking();

          if (ev?.error && ev.error !== "canceled" && ev.error !== "interrupted") {
            showToast(tr("audio_playback_err", {}, "Could not play audio on this device."), "error");
          }
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        if (btnEl) btnEl.classList.remove("is-speaking");
        activeSpeakBtn = null;
        showToast(tr("audio_playback_err", {}, "Could not play audio on this device."), "error");
      }
    };

    if (TTS_SUPPORTED) {
      refreshVoices();
      if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener("voiceschanged", () => {
          refreshVoices();
          renderAudioAssistState();
        });
      }
    }

    audioToggleBtn?.addEventListener("click", () => {
      if (!AUDIO_SUPPORTED) {
        showToast(tr("audio_unsupported_msg", {}, "Voice playback is not supported on this browser or device."), "error");
        return;
      }
      audioAssistEnabled = !audioAssistEnabled;
      try {
        localStorage.setItem(AUDIO_STORAGE_KEY, String(audioAssistEnabled));
      } catch {

      }
      if (!audioAssistEnabled) stopSpeech();
      renderAudioAssistState();
      renderIncoming();
      showToast(
        audioAssistEnabled
          ? tr("audio_turned_on", {}, "Audio assistance turned ON.")
          : tr("audio_turned_off", {}, "Audio assistance turned OFF."),
        audioAssistEnabled ? "success" : "info"
      );
    });

    renderAudioAssistState();

    let activeJobBanner = document.getElementById("active-job-banner");
    if (!activeJobBanner && card) {
      activeJobBanner = document.createElement("section");
      activeJobBanner.id = "active-job-banner";
      activeJobBanner.className = "worker-request-card";
      activeJobBanner.style.marginBlockEnd = "var(--space-6)";
      activeJobBanner.hidden = true;
      card.insertAdjacentElement("afterend", activeJobBanner);
    }

    const renderSidebarRating = () => {
      const ratingEl = document.getElementById("worker-sidebar-rating");
      if (!ratingEl || !latestRating) return;
      ratingEl.textContent = latestRating.review_count > 0
        ? `★ ${latestRating.average_rating} (${latestRating.review_count === 1 ? tr("res_review_one", {}, "1 review") : tr("res_reviews", { count: latestRating.review_count }, `${latestRating.review_count} reviews`)})`
        : tr("res_no_reviews", {}, "No reviews yet");
    };

    const stopAvailabilityCountdown = () => {
      if (availabilityTimerId !== null) {
        window.clearInterval(availabilityTimerId);
        availabilityTimerId = null;
      }
      remainingSeconds = 0;
    };

    const startAvailabilityCountdown = () => {
      stopAvailabilityCountdown();
      if (effectiveStatus !== "AVAILABLE") return;
      const initialSecs = Number(remainingSeconds || 0);
      if (initialSecs <= 0) return;
      remainingSeconds = initialSecs;

      availabilityTimerId = window.setInterval(() => {
        if (effectiveStatus !== "AVAILABLE") {
          stopAvailabilityCountdown();
          return;
        }
        remainingSeconds = Math.max(0, remainingSeconds - 1);
        if (remainingSeconds === 0) {
          stopAvailabilityCountdown();
          loadDashboard(false).catch((err) => console.error("Worker expiry sync failed:", err));
          return;
        }
        timer.textContent = tr("wrk_available_for", { time: formatCountdown(remainingSeconds) }, `Available for ${formatCountdown(remainingSeconds)}`);
      }, 1000);
    };

    const renderAvailability = () => {
      card.classList.remove("is-available", "is-booked");

      if (effectiveStatus === "BOOKED") {
        stopAvailabilityCountdown();
        card.classList.add("is-booked");
        badge.innerHTML = `<span class="badge-dot" aria-hidden="true"></span><span>${escapeHtml(tr("wrk_booked_banner", {}, "BOOKED / OFFLINE"))}</span>`;
        timer.textContent = trStatus("BOOKED");
        helper.textContent = tr("wrk_booked_msg", {}, "You are currently booked. Availability will be enabled when you are free.");
        toggleBtn.textContent = tr("res_currently_booked", {}, "Currently Booked");
        toggleBtn.disabled = true;
        toggleBtn.setAttribute("aria-pressed", "false");
        if (durationPicker) durationPicker.hidden = true;
      } else if (effectiveStatus === "AVAILABLE") {
        card.classList.add("is-available");
        badge.innerHTML = `<span class="badge-dot pulse-dot" aria-hidden="true"></span><span>${escapeHtml(trStatus("AVAILABLE"))}</span>`;
        timer.textContent = tr("wrk_available_for", { time: formatCountdown(remainingSeconds) }, `Available for ${formatCountdown(remainingSeconds)}`);
        helper.textContent = tr("wrk_available_help", { society: currentUser.society_name }, `Residents in ${currentUser.society_name} can see you as AVAILABLE and send requests.`);
        toggleBtn.textContent = tr("wrk_go_offline", {}, "Go Offline");
        toggleBtn.disabled = false;
        toggleBtn.setAttribute("aria-pressed", "true");
        if (durationPicker) durationPicker.hidden = false;
      } else {
        stopAvailabilityCountdown();
        badge.innerHTML = `<span class="badge-dot" aria-hidden="true"></span><span>${escapeHtml(tr("wrk_status_offline", {}, "OFFLINE / NOT AVAILABLE"))}</span>`;
        timer.textContent = tr("dur_min_ready", { min: selectedMinutes }, `${selectedMinutes} min ready`);
        helper.textContent = tr("wrk_offline_help", {}, "Choose a duration and tap below when you are free to accept requests.");
        toggleBtn.textContent = tr("wrk_go_available", {}, "Go Available Now");
        toggleBtn.disabled = false;
        toggleBtn.setAttribute("aria-pressed", "false");
        if (durationPicker) durationPicker.hidden = false;
      }

      if (activeJobBanner) {
        const active = history.find((b) => b.id === activeBookingId && b.status === "ACCEPTED");
        if (effectiveStatus === "BOOKED" && active) {
          activeJobBanner.hidden = false;
          activeJobBanner.innerHTML = `
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-2);">
              <div>
                <h2 style="font-size: var(--text-lg);">${escapeHtml(tr("wrk_active_job", { id: active.id }, `Active Booking #${active.id}`))} — ${escapeHtml(trSvc(active.service_name))}</h2>
                <p style="font-size: var(--text-sm); color: var(--color-text-muted);">
                  ${escapeHtml(active.resident_name)} (${escapeHtml(active.resident_flat || currentUser.society_name)}) • ${escapeHtml(tr("dur_min_short", { min: active.duration_minutes }, `${active.duration_minutes} min`))}${active.resident_phone ? ` • ${escapeHtml(active.resident_phone)}` : ""}
                </p>
              </div>
              <span class="badge badge-danger">${escapeHtml(tr("wrk_booked_banner", {}, "BOOKED / OFFLINE"))}</span>
            </div>
            <div class="worker-request-actions">
              <button type="button" class="btn btn-success" data-complete-booking="${escapeHtml(active.id)}">${escapeHtml(tr("wrk_mark_completed", {}, "Mark as Completed"))}</button>
              <button type="button" class="btn btn-danger" data-cancel-booking="${escapeHtml(active.id)}">${escapeHtml(tr("wrk_cancel_booking", {}, "Cancel Booking"))}</button>
            </div>
          `;
        } else {
          activeJobBanner.hidden = true;
          activeJobBanner.innerHTML = "";
        }
      }
    };

    const formatRequestTime = (iso) => {
      if (!iso) return "";
      const ms = window.FreeSlotUI.parseUtcMs(iso);
      if (Number.isNaN(ms)) return "";
      return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    };

    const renderIncoming = () => {
      reqCountBadge.textContent = String(incoming.length);
      if (!incoming.length) {
        incomingList.innerHTML = `
          <div class="empty-state">
            <h3>${escapeHtml(tr("wrk_no_requests", {}, "No waiting requests"))}</h3>
            <p>${escapeHtml(effectiveStatus === "BOOKED"
              ? tr("wrk_no_requests_booked", {}, "Complete or cancel your active booking, then turn availability ON when you are free again.")
              : tr("wrk_no_requests_free", {}, "Turn availability ON and new requests from your society will appear here automatically."))}</p>
          </div>
        `;
        return;
      }

      incomingList.innerHTML = incoming
        .map((r) => {
          const timeoutSecs = remainingFromServer(r);
          return `
          <article class="worker-request-card" data-request-id="${escapeHtml(r.id)}">
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-2);">
              <div>
                <h3 style="font-size: var(--text-lg);">${escapeHtml(trSvc(r.service_name))} • ${escapeHtml(tr("dur_min_short", { min: r.duration_minutes }, `${r.duration_minutes} min`))}</h3>
                <p style="font-size: var(--text-sm); color: var(--color-text-muted);">
                  ${escapeHtml(r.resident_name)} (${escapeHtml(r.resident_flat || currentUser.society_name)}) • ${escapeHtml(tr("wrk_requested_at", { time: formatRequestTime(r.created_at) }, `Requested ${formatRequestTime(r.created_at)}`))}
                </p>
              </div>
              <span class="badge badge-pending" data-req-timeout="${escapeHtml(r.id)}">
                ${escapeHtml(trStatus("WAITING"))} • ${formatCountdown(timeoutSecs)}
              </span>
            </div>

            ${r.notes ? `<p style="font-size: var(--text-sm); color: var(--color-navy);">${escapeHtml(r.notes)}</p>` : ""}

            <div class="worker-request-actions">
              <div class="worker-action-pair">
                <button type="button" class="btn btn-success" data-accept-req="${escapeHtml(r.id)}" ${effectiveStatus === "BOOKED" ? "disabled" : ""}>${escapeHtml(tr("wrk_accept", {}, "Accept"))}</button>
                <button
                  type="button"
                  class="audio-speak-btn audio-speak-accept${!AUDIO_SUPPORTED || !audioAssistEnabled ? " is-off" : ""}"
                  data-speak-action="accept"
                  data-speak-req-id="${escapeHtml(r.id)}"
                  aria-label="${escapeHtml(tr("audio_btn_accept_aria", {}, "Listen to Accept button meaning"))}"
                  title="${escapeHtml(tr("audio_btn_title", {}, "Listen"))}"
                >${SPEAKER_SVG}</button>
              </div>
              <div class="worker-action-pair">
                <button type="button" class="btn btn-danger" data-reject-req="${escapeHtml(r.id)}">${escapeHtml(tr("wrk_reject", {}, "Reject"))}</button>
                <button
                  type="button"
                  class="audio-speak-btn audio-speak-reject${!AUDIO_SUPPORTED || !audioAssistEnabled ? " is-off" : ""}"
                  data-speak-action="reject"
                  data-speak-req-id="${escapeHtml(r.id)}"
                  aria-label="${escapeHtml(tr("audio_btn_reject_aria", {}, "Listen to Reject button meaning"))}"
                  title="${escapeHtml(tr("audio_btn_title", {}, "Listen"))}"
                >${SPEAKER_SVG}</button>
              </div>
            </div>
          </article>
        `;
        })
        .join("");
    };

    const renderBookings = () => {
      if (!history.length) {
        bookingsList.innerHTML = `
          <div class="empty-state">
            <h3>${escapeHtml(tr("wrk_no_bookings", {}, "No bookings yet"))}</h3>
            <p>${escapeHtml(tr("wrk_no_bookings_desc", {}, "Accepted and completed jobs will appear here."))}</p>
          </div>
        `;
        return;
      }
      const badgeFor = (status) => {
        const map = {
          ACCEPTED: "badge-danger",
          REJECTED: "badge-danger",
          TIMEOUT: "badge-neutral",
          CANCELLED: "badge-neutral",
          COMPLETED: "badge-info",
        };
        return map[status] || "badge-info";
      };
      bookingsList.innerHTML = history
        .map(
          (b) => `
          <article class="booking-card">
            <div class="booking-card-info">
              <h3>${escapeHtml(b.resident_name)} • ${escapeHtml(b.resident_flat || currentUser.society_name)}</h3>
              <p>#${escapeHtml(b.id)} • ${escapeHtml(trSvc(b.service_name))} (${escapeHtml(tr("dur_min_short", { min: b.duration_minutes }, `${b.duration_minutes} min`))})${b.resident_phone ? ` • ${escapeHtml(b.resident_phone)}` : ""}</p>
            </div>
            <div class="booking-card-side">
              <span class="badge ${badgeFor(b.status)}">${escapeHtml(b.status === "ACCEPTED" ? tr("wrk_booked_accepted", {}, "BOOKED / ACCEPTED") : trStatus(b.status))}</span>
              ${b.has_rating
                ? `<span class="badge badge-live">★ ${escapeHtml(b.rating_stars)}/5</span>`
                : ""}
              ${b.status === "ACCEPTED"
                ? `<button type="button" class="btn btn-success btn-sm" data-complete-booking="${escapeHtml(b.id)}">${escapeHtml(tr("wrk_mark_completed", {}, "Mark as Completed"))}</button>
                   <button type="button" class="btn btn-danger btn-sm" data-cancel-booking="${escapeHtml(b.id)}">${escapeHtml(tr("res_cancel", {}, "Cancel"))}</button>`
                : ""}
            </div>
          </article>
        `
        )
        .join("");
    };

    const hydrateProfile = (profile) => {
      const rateInput = document.getElementById("worker-rate");
      const phoneInput = document.getElementById("worker-phone");
      const bioInput = document.getElementById("worker-bio");
      if (rateInput && profile.hourly_rate) rateInput.value = String(profile.hourly_rate);
      if (phoneInput && profile.phone) phoneInput.value = profile.phone;
      if (bioInput) bioInput.value = profile.bio || "";
      const activeSet = new Set((profile.services || []).map((s) => s.toLowerCase()));
      profileForm.querySelectorAll('input[name="services"]').forEach((cb) => {
        cb.checked = activeSet.has(cb.value.toLowerCase());
      });
    };

    const applyAvailability = (avail) => {
      const nextStatus = avail.effective_status || (avail.is_booked ? "BOOKED" : avail.is_available ? "AVAILABLE" : "NOT_AVAILABLE");
      effectiveStatus = nextStatus;
      activeBookingId = avail.active_booking_id || null;

      if (effectiveStatus === "AVAILABLE") {
        remainingSeconds = Number(avail.remaining_seconds || 0);
        renderAvailability();
        startAvailabilityCountdown();
      } else {
        stopAvailabilityCountdown();
        renderAvailability();
      }
    };

    const renderEarnings = () => {
      const totalEl = document.getElementById("wrk-kpi-earnings");
      const paidEl = document.getElementById("wrk-kpi-paid-count");
      const failEl = document.getElementById("wrk-kpi-failed-count");
      if (totalEl) totalEl.textContent = formatInr(earningsData.total_demo_earnings);
      if (paidEl) paidEl.textContent = String(earningsData.successful_count || 0);
      if (failEl) failEl.textContent = String(earningsData.failed_count || 0);
      if (!earningsBody) return;

      const txs = earningsData.transactions || [];
      if (!txs.length) {
        earningsBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:var(--space-8);color:var(--color-text-muted);"><strong>${escapeHtml(tr("wrk_no_earnings", {}, "No demo earnings yet"))}</strong><br>${escapeHtml(tr("wrk_no_earnings_desc", {}, "Demo earnings will appear here after simulated payments."))}</td></tr>`;
        return;
      }

      const clsMap = { DEMO_SUCCESS: "badge-live", DEMO_FAILED: "badge-danger", DEMO_REFUNDED: "badge-pending" };
      const lang = window.FreeSlotI18n?.getLanguage() || "en";
      const localeMap = { en: "en-IN", hi: "hi-IN", te: "te-IN" };
      earningsBody.innerHTML = txs
        .map((t) => {
          const dt = new Date(window.FreeSlotUI.parseUtcMs(t.created_at));
          const dateTxt = Number.isNaN(dt.getTime()) ? "-" : dt.toLocaleString(localeMap[lang] || undefined, { dateStyle: "medium", timeStyle: "short" });
          return `
            <tr>
              <th scope="row">#${escapeHtml(t.booking_id)} • ${escapeHtml(trSvc(t.service_name))}</th>
              <td data-label="${escapeHtml(tr("adm_col_tx_id", {}, "Transaction ID"))}"><span class="mono-tx">${escapeHtml(t.transaction_id)}</span></td>
              <td data-label="${escapeHtml(tr("wrk_col_amount", {}, "Service Amount"))}"><strong>${escapeHtml(formatInr(t.service_amount))}</strong></td>
              <td data-label="${escapeHtml(tr("wrk_col_pay_status", {}, "Payment Status"))}"><span class="badge ${clsMap[t.status] || "badge-neutral"}">${escapeHtml(trStatus(t.status))}</span></td>
              <td data-label="${escapeHtml(tr("wrk_col_date", {}, "Transaction Date"))}">${escapeHtml(dateTxt)}</td>
            </tr>
          `;
        })
        .join("");
    };

    const loadEarnings = async () => {
      earningsData = await auth.apiFetch("/worker/earnings");
      renderEarnings();
    };

    const loadDashboard = async (notifyNew = false) => {
      const knownIds = new Set(incoming.map((r) => r.id));
      const data = await auth.apiFetch("/worker/dashboard");
      incoming = (data.incoming || []).map(attachLocalDeadline);
      history = data.bookings || [];
      if (data.profile) hydrateProfile(data.profile);
      if (data.rating) {
        latestRating = data.rating;
        renderSidebarRating();
      }
      applyAvailability(data.availability || {});

      if (notifyNew) {
        const brandNew = incoming.find((r) => !knownIds.has(r.id));
        if (brandNew) {
          showToast(
            tr("toast_new_request", { id: brandNew.id, name: brandNew.resident_name, service: trSvc(brandNew.service_name) }, `New request #${brandNew.id}!`),
            "success"
          );
        }
      }
      renderIncoming();
      renderBookings();
    };

    const setManualAvailability = async (nextAvailable, durationMinutes) => {
      try {
        const res = await auth.apiFetch("/worker/availability", {
          method: "PUT",
          body: JSON.stringify({ is_available: nextAvailable, duration_minutes: durationMinutes }),
        });
        applyAvailability(res);
        showToast(
          effectiveStatus === "AVAILABLE"
            ? tr("toast_worker_avail", { min: durationMinutes }, `You are now AVAILABLE for ${durationMinutes} minutes.`)
            : tr("toast_worker_offline", {}, "You are now OFFLINE."),
          effectiveStatus === "AVAILABLE" ? "success" : "info"
        );
      } catch (err) {
        showToast(err.message || tr("wrk_avail_err", {}, "Could not update availability."), "error");
        await loadDashboard(false).catch(() => {});
      }
    };

    toggleBtn.addEventListener("click", () => {
      if (effectiveStatus === "BOOKED") return;
      setManualAvailability(effectiveStatus !== "AVAILABLE", selectedMinutes);
    });

    durationPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        if (effectiveStatus === "BOOKED") return;
        durationPills.forEach((p) => p.classList.remove("is-selected"));
        customBtn.classList.remove("is-selected");
        pill.classList.add("is-selected");
        selectedMinutes = Number(pill.getAttribute("data-minutes") || 60);
        if (effectiveStatus === "AVAILABLE") setManualAvailability(true, selectedMinutes);
        else renderAvailability();
      });
    });

    customBtn.addEventListener("click", () => {
      if (effectiveStatus === "BOOKED") return;
      customDialog.showModal();
    });

    customForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const mins = Number(document.getElementById("custom-minutes").value || 90);
      if (mins < 15 || mins > 480) return;
      durationPills.forEach((p) => p.classList.remove("is-selected"));
      customBtn.classList.add("is-selected");
      selectedMinutes = mins;
      customDialog.close();
      setManualAvailability(true, mins);
    });

    const handleBookingAction = async (e) => {
      const completeBtn = e.target.closest("[data-complete-booking]");
      const cancelBtn = e.target.closest("[data-cancel-booking]");
      if (completeBtn) {
        const id = completeBtn.getAttribute("data-complete-booking");
        completeBtn.disabled = true;
        try {
          await auth.apiFetch(`/worker/bookings/${id}/complete`, { method: "POST" });
          stopAvailabilityCountdown();
          showToast(tr("toast_req_completed", { id }, `Booking #${id} completed.`), "success");
          await loadDashboard(false);
        } catch (err) {
          showToast(err.message || tr("wrk_complete_err", {}, "Could not complete booking."), "error");
          completeBtn.disabled = false;
        }
        return;
      }
      if (cancelBtn) {
        const id = cancelBtn.getAttribute("data-cancel-booking");
        cancelBtn.disabled = true;
        try {
          await auth.apiFetch(`/worker/bookings/${id}/cancel`, { method: "POST" });
          stopAvailabilityCountdown();
          showToast(tr("toast_req_cancelled_worker", { id }, `Booking #${id} cancelled.`), "info");
          await loadDashboard(false);
        } catch (err) {
          showToast(err.message || tr("wrk_cancel_err", {}, "Could not cancel booking."), "error");
          cancelBtn.disabled = false;
        }
      }
    };

    activeJobBanner?.addEventListener("click", handleBookingAction);
    bookingsList.addEventListener("click", handleBookingAction);

    incomingList.addEventListener("click", async (e) => {

      const speakBtn = e.target.closest("[data-speak-action]");
      if (speakBtn) {
        e.preventDefault();
        e.stopPropagation();
        const action = speakBtn.getAttribute("data-speak-action");
        if (action === "accept" || action === "reject") {
          speakAction(action, speakBtn);
        }
        return;
      }

      const acceptBtn = e.target.closest("[data-accept-req]");
      const rejectBtn = e.target.closest("[data-reject-req]");
      const id = acceptBtn?.getAttribute("data-accept-req") || rejectBtn?.getAttribute("data-reject-req");
      if (!id) return;

      stopSpeech();
      const decision = acceptBtn ? "ACCEPTED" : "REJECTED";
      if (acceptBtn) {
        acceptBtn.disabled = true;
        stopAvailabilityCountdown();
      }
      try {
        await auth.apiFetch(`/worker/bookings/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: decision }),
        });
        showToast(
          decision === "ACCEPTED"
            ? tr("toast_req_accepted", { id }, `Booking #${id} accepted.`)
            : tr("toast_req_rejected", { id }, `Booking #${id} rejected.`),
          decision === "ACCEPTED" ? "success" : "info"
        );
        await loadDashboard(false);
      } catch (err) {
        showToast(err.message || tr("wrk_update_err", {}, "Failed to update booking."), "error");
        await loadDashboard(false).catch(() => {});
      }
    });

    profileForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const services = Array.from(profileForm.querySelectorAll('input[name="services"]:checked')).map((cb) => cb.value);
      if (!services.length) {
        showToast(tr("toast_select_service", {}, "Please select at least one service."), "error");
        return;
      }
      try {
        await auth.apiFetch("/worker/profile", {
          method: "PUT",
          body: JSON.stringify({
            services,
            hourly_rate: Number(document.getElementById("worker-rate").value),
            phone: document.getElementById("worker-phone").value.trim(),
            bio: document.getElementById("worker-bio").value.trim(),
          }),
        });
        showToast(tr("toast_profile_saved", {}, "Services & charges updated."), "success");
      } catch (err) {
        showToast(err.message || tr("wrk_profile_err", {}, "Could not save profile."), "error");
      }
    });

    window.addEventListener("freeslot:languagechange", () => {
      stopSpeech();
      applySidebarMeta();
      renderSidebarRating();
      renderAudioAssistState();
      renderAvailability();
      renderIncoming();
      renderBookings();
      renderEarnings();
    });

    window.setInterval(() => {
      let anyTimedOut = false;
      incoming.forEach((r) => {
        if (!r.expires_at) return;
        const secs = remainingFromServer(r);
        const badgeEl = incomingList.querySelector(`[data-req-timeout="${r.id}"]`);
        if (badgeEl) badgeEl.textContent = `${trStatus("WAITING")} • ${formatCountdown(secs)}`;
        if (secs === 0) anyTimedOut = true;
      });
      if (anyTimedOut) {
        loadDashboard(false).catch((err) => console.error("Worker timeout sync failed:", err));
      }
    }, 1000);

    try {
      await Promise.all([loadDashboard(false), loadEarnings()]);
    } catch (err) {
      showToast(err.message || tr("wrk_load_err", {}, "Failed to load worker dashboard."), "error");
    }

    if (window.FreeSlotComplaints) {
      window.FreeSlotComplaints.mount({ containerId: "worker-complaints-panel", roleLabel: "WORKER" });
    }

    auth.connectWebSocket((eventName) => {
      if (eventName === "payment.updated") {
        loadEarnings().catch((err) => console.error("Worker earnings refresh failed:", err));
      } else if (eventName === "booking.created" || eventName === "booking.updated" || eventName === "availability.updated" || eventName === "rating.submitted") {
        loadDashboard(true).catch((err) => console.error("Worker WS refresh failed:", err));
      }
    });

    window.setInterval(() => {
      loadDashboard(true).catch((err) => console.error("Worker polling refresh failed:", err));
    }, 5000);

    window.addEventListener("pagehide", () => {
      stopAvailabilityCountdown();
      stopSpeech();
    });
  });
})();
