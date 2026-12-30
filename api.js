(() => {
  "use strict";

  const TOKEN_KEY = "freeslot_access_token";
  const defaultHost = window.location.hostname === "localhost" ? "localhost" : "127.0.0.1";
  const API_BASE = window.FREESLOT_API_BASE || `http://${defaultHost}:8000/api/v1`;

  const tr = (key, params = {}, fallback = key) =>
    window.FreeSlotI18n ? window.FreeSlotI18n.t(key, params) : fallback;
  const trRole = (role) => (window.FreeSlotI18n ? window.FreeSlotI18n.translateRole(role) : role);

  const dashboardHref = (redirectTo) => {
    if (!redirectTo) return "./login.html";
    const fileName = redirectTo.split("/").filter(Boolean).pop();
    return fileName ? `./${fileName}` : "./login.html";
  };

  const getToken = () => sessionStorage.getItem(TOKEN_KEY) || "";
  const setToken = (token) => {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem("role");
    localStorage.removeItem("user_role");
    localStorage.removeItem("freeslot_role");
  };
  const clearToken = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem("role");
    localStorage.removeItem("user_role");
    localStorage.removeItem("freeslot_role");
  };

  const apiFetch = async (path, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
      });
    } catch {
      const err = new Error(
        tr(
          "auth_err_network",
          { api: API_BASE },
          `Cannot connect to the FreeSlot backend server (${API_BASE}). Make sure FastAPI is running on port 8000.`
        )
      );
      err.status = 0;
      err.isNetworkError = true;
      throw err;
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const err = new Error(data?.detail || `Request failed with status ${response.status}`);
      err.status = response.status;
      err.data = data;
      throw err;
    }
    return data;
  };

  const renderGateScreen = ({ badgeText, badgeClass, title, message, primaryHref, primaryLabel, showSignOut = true }) => {
    document.body.classList.add("auth-locked");
    let gate = document.getElementById("auth-gate-screen");
    if (!gate) {
      gate = document.createElement("main");
      gate.id = "auth-gate-screen";
      gate.className = "auth-gate-screen";
      document.body.prepend(gate);
    }

    gate.innerHTML = "";
    const card = document.createElement("div");
    card.className = "auth-gate-card";

    const badge = document.createElement("span");
    badge.className = `badge ${badgeClass}`;
    badge.textContent = badgeText;

    const h1 = document.createElement("h1");
    h1.textContent = title;

    const p = document.createElement("p");
    p.textContent = message;

    const actions = document.createElement("div");
    actions.className = "auth-gate-actions";

    if (primaryHref && primaryLabel) {
      const link = document.createElement("a");
      link.className = "btn btn-primary";
      link.href = primaryHref;
      link.textContent = primaryLabel;
      actions.appendChild(link);
    }

    if (showSignOut) {
      const outBtn = document.createElement("button");
      outBtn.type = "button";
      outBtn.className = "btn btn-outline";
      outBtn.textContent = tr("nav_sign_out", {}, "Sign Out");
      outBtn.addEventListener("click", logout);
      actions.appendChild(outBtn);
    }

    card.append(badge, h1, p, actions);
    gate.appendChild(card);
  };

  const logout = () => {
    clearToken();
    window.location.replace("./login.html");
  };

  const bindLogoutButtons = () => {
    document.querySelectorAll("[data-logout]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        logout();
      });
    });
  };

  const guardPage = async (expectedRole) => {
    document.body.classList.add("auth-locked");
    bindLogoutButtons();
    if (window.FreeSlotI18n) {
      await window.FreeSlotI18n.ready();
    }

    const token = getToken();
    if (!token) {
      renderGateScreen({
        badgeText: tr("auth_gate_401_badge", {}, "401 UNAUTHORIZED"),
        badgeClass: "badge-pending",
        title: tr("auth_gate_401_title", {}, "Sign in required"),
        message: tr("auth_gate_401_msg", {}, "Please sign in with your verified FreeSlot account to access your dashboard."),
        primaryHref: "./login.html",
        primaryLabel: tr("auth_gate_401_btn", {}, "Go to Sign In"),
        showSignOut: false,
      });
      return null;
    }

    try {
      const session = await apiFetch("/auth/me", { method: "GET" });
      const user = session.user;

      if (user && window.FreeSlotI18n) {
        await window.FreeSlotI18n.syncUserLanguage(user);
      }

      if (!user || user.approval_status !== "APPROVED") {
        clearToken();
        renderGateScreen({
          badgeText: tr("auth_gate_403_access_badge", {}, "403 ACCESS DENIED"),
          badgeClass: "badge-danger",
          title: tr("auth_gate_not_approved_title", {}, "Account not approved"),
          message: tr("auth_gate_not_approved_msg", {}, "Pending or rejected accounts cannot access protected dashboards."),
          primaryHref: "./login.html",
          primaryLabel: tr("auth_gate_back_signin", {}, "Back to Sign In"),
          showSignOut: false,
        });
        return null;
      }

      if (user.role !== expectedRole) {
        const ownHref = dashboardHref(session.redirect_to);
        const roleTxt = trRole(user.role);
        const expectedTxt = trRole(expectedRole);
        renderGateScreen({
          badgeText: tr("auth_gate_403_badge", {}, "403 FORBIDDEN"),
          badgeClass: "badge-danger",
          title: tr("auth_gate_403_title", {}, "Access denied"),
          message: tr(
            "auth_gate_403_role_msg",
            { role: roleTxt, expected: expectedTxt },
            `You are signed in as ${user.role}. You do not have permission to open the ${expectedRole} dashboard.`
          ),
          primaryHref: ownHref,
          primaryLabel: tr("auth_gate_403_own_btn", { role: roleTxt }, `Open My ${user.role} Dashboard`),
          showSignOut: true,
        });
        return null;
      }

      const existingGate = document.getElementById("auth-gate-screen");
      if (existingGate) existingGate.remove();
      document.body.classList.remove("auth-locked");
      return session;
    } catch (err) {
      if (err.status === 401) {
        clearToken();
        renderGateScreen({
          badgeText: tr("auth_gate_invalid_badge", {}, "401 INVALID TOKEN"),
          badgeClass: "badge-danger",
          title: tr("auth_gate_invalid_title", {}, "Session expired or invalid"),
          message: tr("auth_gate_invalid_msg", {}, "Your authentication token could not be verified. Please sign in again."),
          primaryHref: "./login.html",
          primaryLabel: tr("auth_gate_sign_in_again", {}, "Sign In Again"),
          showSignOut: false,
        });
        return null;
      }
      if (err.status === 403) {
        clearToken();
        renderGateScreen({
          badgeText: tr("auth_gate_403_badge", {}, "403 FORBIDDEN"),
          badgeClass: "badge-danger",
          title: tr("auth_gate_403_title", {}, "Access denied"),
          message: err.message || tr("auth_gate_not_approved_msg", {}, "Your account is not permitted to access this dashboard."),
          primaryHref: "./login.html",
          primaryLabel: tr("auth_gate_back_signin", {}, "Back to Sign In"),
          showSignOut: false,
        });
        return null;
      }
      renderGateScreen({
        badgeText: tr("auth_gate_offline_badge", {}, "BACKEND UNREACHABLE"),
        badgeClass: "badge-warning",
        title: tr("auth_gate_offline_title", {}, "Cannot verify session"),
        message: tr("auth_gate_offline_msg", {}, "The FreeSlot API server is not reachable. Start the backend to access protected dashboards."),
        primaryHref: "./login.html",
        primaryLabel: tr("auth_gate_back_signin", {}, "Back to Sign In"),
        showSignOut: false,
      });
      return null;
    }
  };

  const connectWebSocket = (onEvent) => {
    const token = getToken();
    if (!token || typeof WebSocket === "undefined") return () => {};

    let closedByClient = false;
    let socket = null;
    let reconnectTimer = null;
    let pingTimer = null;

    const wsBase = API_BASE.replace(/^http/i, "ws");

    const openSocket = () => {
      if (closedByClient) return;
      try {
        socket = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(getToken())}`);
      } catch {
        return;
      }

      socket.addEventListener("open", () => {
        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 25000);
      });

      socket.addEventListener("message", (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg && msg.event && msg.event !== "pong" && typeof onEvent === "function") {
            onEvent(msg.event, msg.data);
          }
        } catch {

        }
      });

      socket.addEventListener("close", (event) => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByClient && event.code !== 1008) {
          reconnectTimer = window.setTimeout(openSocket, 4000);
        }
      });
    };

    openSocket();

    return () => {
      closedByClient = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (socket) socket.close();
    };
  };

  window.FreeSlotAuth = {
    API_BASE,
    dashboardHref,
    getToken,
    setToken,
    clearToken,
    apiFetch,
    guardPage,
    connectWebSocket,
    logout,
    bindLogoutButtons,
  };
})();
