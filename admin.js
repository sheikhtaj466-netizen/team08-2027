import {
  db,
  auth,
  collection,
  doc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "./firebase-config.js";

// DOM Elements
const adminLoginView = document.getElementById("adminLoginView");
const adminDashboardView = document.getElementById("adminDashboardView");
const adminLoginForm = document.getElementById("adminLoginForm");
const adminEmailInput = document.getElementById("adminEmail");
const adminPasswordInput = document.getElementById("adminPassword");
const adminLoginBtn = document.getElementById("adminLoginBtn");
const logoutBtn = document.getElementById("logoutBtn");

const statCollected = document.getElementById("statCollected");
const statApproved = document.getElementById("statApproved");
const statPending = document.getElementById("statPending");
const statFailed = document.getElementById("statFailed");
const statVisitors = document.getElementById("statVisitors");

const tabPendingCount = document.getElementById("tabPendingCount");
const tabApprovedCount = document.getElementById("tabApprovedCount");
const tabFailedCount = document.getElementById("tabFailedCount");
const tabVisitorsCount = document.getElementById("tabVisitorsCount");

const tabButtons = document.querySelectorAll(".tab-btn");
const adminSearch = document.getElementById("adminSearch");
const recordsList = document.getElementById("recordsList");
const toastEl = document.getElementById("toast");

// State
let allPayments = [];
let allVisitors = [];
let activeTab = "pending";
let searchQuery = "";
let unsubPayments = null;
let unsubVisitors = null;
let toastTimer = null;

// ===========================
// UTILITIES
// ===========================
function showToast(message, type = "") {
  toastEl.textContent = message;
  toastEl.className = `toast show ${type}`.trim();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = "toast";
  }, 3200);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTime(timestamp) {
  if (!timestamp || typeof timestamp.toDate !== "function") {
    return "Just now";
  }
  const date = timestamp.toDate();
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function getTimestampMs(timestamp) {
  if (!timestamp || typeof timestamp.toMillis !== "function") {
    return Date.now();
  }
  return timestamp.toMillis();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast("UTR copied to clipboard.", "success");
  } catch {
    const temp = document.createElement("textarea");
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
    showToast("UTR copied.", "success");
  }
}

// ===========================
// AUTHENTICATION
// ===========================
adminLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = adminEmailInput.value.trim();
  const password = adminPasswordInput.value;

  if (!email || !password) {
    showToast("Enter both email and password.", "error");
    return;
  }

  adminLoginBtn.disabled = true;
  adminLoginBtn.textContent = "Signing in...";

  try {
    await signInWithEmailAndPassword(auth, email, password);
    adminPasswordInput.value = "";
    showToast("Welcome back, Admin.", "success");
  } catch (err) {
    console.error("Admin login error:", err);
    if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found") {
      showToast("Invalid admin email or password.", "error");
    } else if (err.code === "auth/too-many-requests") {
      showToast("Too many attempts. Please wait a minute.", "error");
    } else {
      showToast("Login failed. Check Firebase config & authorized domains.", "error");
    }
  } finally {
    adminLoginBtn.disabled = false;
    adminLoginBtn.textContent = "Sign In";
  }
});

logoutBtn.addEventListener("click", async () => {
  try {
    await signOut(auth);
    showToast("Signed out.");
  } catch (err) {
    console.error("Logout error:", err);
    showToast("Could not sign out.", "error");
  }
});

onAuthStateChanged(auth, (user) => {
  if (user) {
    adminLoginView.classList.add("hidden");
    adminDashboardView.classList.remove("hidden");
    startRealtimeListeners();
  } else {
    stopRealtimeListeners();
    allPayments = [];
    allVisitors = [];
    adminDashboardView.classList.add("hidden");
    adminLoginView.classList.remove("hidden");
  }
});

// ===========================
// REAL-TIME LISTENERS
// ===========================
function stopRealtimeListeners() {
  if (typeof unsubPayments === "function") {
    unsubPayments();
    unsubPayments = null;
  }
  if (typeof unsubVisitors === "function") {
    unsubVisitors();
    unsubVisitors = null;
  }
}

function startRealtimeListeners() {
  stopRealtimeListeners();

  unsubPayments = onSnapshot(
    collection(db, "payments"),
    (snapshot) => {
      const items = [];
      snapshot.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...docSnap.data() });
      });

      items.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
      allPayments = items;
      updateStats();
      renderRecords();
    },
    (err) => {
      console.error("Payments listener error:", err);
      if (err.code === "permission-denied") {
        showToast("Access denied. Check your Admin Email in Firestore Rules.", "error");
      } else {
        showToast("Failed to sync payments.", "error");
      }
    }
  );

  unsubVisitors = onSnapshot(
    collection(db, "visitors"),
    (snapshot) => {
      const items = [];
      snapshot.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...docSnap.data() });
      });

      items.sort((a, b) => getTimestampMs(b.visitedAt) - getTimestampMs(a.visitedAt));
      allVisitors = items;
      updateStats();
      renderRecords();
    },
    (err) => {
      console.error("Visitors listener error:", err);
    }
  );
}

// ===========================
// STATS & TABS
// ===========================
function updateStats() {
  let collected = 0;
  let approvedCount = 0;
  let pendingCount = 0;
  let failedCount = 0;

  allPayments.forEach((p) => {
    if (p.status === "approved") {
      approvedCount += 1;
      collected += Number(p.amount) || 0;
    } else if (p.status === "failed") {
      failedCount += 1;
    } else {
      pendingCount += 1;
    }
  });

  statCollected.textContent = `₹${collected.toLocaleString("en-IN")}`;
  statApproved.textContent = approvedCount;
  statPending.textContent = pendingCount;
  statFailed.textContent = failedCount;
  statVisitors.textContent = allVisitors.length;

  tabPendingCount.textContent = pendingCount;
  tabApprovedCount.textContent = approvedCount;
  tabFailedCount.textContent = failedCount;
  tabVisitorsCount.textContent = allVisitors.length;
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab;
    tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
    renderRecords();
  });
});

adminSearch.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim().toLowerCase();
  renderRecords();
});

// ===========================
// RENDER RECORDS
// ===========================
function renderRecords() {
  if (activeTab === "visitors") {
    renderVisitors();
    return;
  }

  const filtered = allPayments.filter((p) => {
    const status = p.status || "pending";
    if (status !== activeTab) return false;

    if (!searchQuery) return true;
    const haystack = `${p.name || ""} ${p.utr || ""} ${p.amount || ""}`.toLowerCase();
    return haystack.includes(searchQuery);
  });

  if (filtered.length === 0) {
    const labelMap = {
      pending: "No pending payment requests right now.",
      approved: "No approved payments yet.",
      failed: "No failed payments recorded."
    };
    recordsList.innerHTML = `<div class="empty-state">${labelMap[activeTab]}</div>`;
    return;
  }

  recordsList.innerHTML = filtered
    .map((p) => {
      const safeId = escapeHtml(p.id);
      const safeName = escapeHtml(p.name || "Unknown");
      const safeUtr = escapeHtml(p.utr || "—");
      const amount = Number(p.amount) || 0;
      const status = p.status || "pending";
      const timeStr = escapeHtml(formatDateTime(p.createdAt));

      const badgeClass =
        status === "approved"
          ? "badge-approved"
          : status === "failed"
          ? "badge-failed"
          : "badge-pending";

      const badgeLabel =
        status === "approved"
          ? "Successful"
          : status === "failed"
          ? "Failed"
          : "Pending";

      let actionsHtml = "";
      if (status === "pending") {
        actionsHtml = `
          <button type="button" class="btn btn-sm btn-approve" data-action="approve" data-id="${safeId}">Approve</button>
          <button type="button" class="btn btn-sm btn-fail" data-action="fail" data-id="${safeId}">Mark Failed</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="delete-payment" data-id="${safeId}">Delete</button>
        `;
      } else if (status === "approved") {
        actionsHtml = `
          <button type="button" class="btn btn-sm btn-fail" data-action="fail" data-id="${safeId}">Mark Failed</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="pending" data-id="${safeId}">Pending</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="delete-payment" data-id="${safeId}">Delete</button>
        `;
      } else {
        actionsHtml = `
          <button type="button" class="btn btn-sm btn-approve" data-action="approve" data-id="${safeId}">Approve</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="pending" data-id="${safeId}">Pending</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="delete-payment" data-id="${safeId}">Delete</button>
        `;
      }

      return `
        <article class="record-card">
          <div class="record-main">
            <div class="record-top">
              <span class="record-name">${safeName}</span>
              <span class="record-amount">₹${amount}</span>
              <span class="badge ${badgeClass}">${badgeLabel}</span>
            </div>
            <div class="record-details">
              <span class="mono">UTR: ${safeUtr}</span>
              <span>${timeStr}</span>
            </div>
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-sm btn-ghost" data-action="copy-utr" data-utr="${safeUtr}">Copy UTR</button>
            ${actionsHtml}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderVisitors() {
  const filtered = allVisitors.filter((v) => {
    if (!searchQuery) return true;
    const haystack = `${v.name || ""} ${v.device || ""}`.toLowerCase();
    return haystack.includes(searchQuery);
  });

  if (filtered.length === 0) {
    recordsList.innerHTML = `<div class="empty-state">No visitors recorded yet.</div>`;
    return;
  }

  recordsList.innerHTML = filtered
    .map((v) => {
      const safeId = escapeHtml(v.id);
      const safeName = escapeHtml(v.name || "Guest");
      const safeDevice = escapeHtml(v.device || "Web");
      const timeStr = escapeHtml(formatDateTime(v.visitedAt));

      return `
        <article class="record-card">
          <div class="record-main">
            <div class="record-top">
              <span class="record-name">${safeName}</span>
              <span class="badge badge-approved">${safeDevice}</span>
            </div>
            <div class="record-details">
              <span>Opened portal on ${timeStr}</span>
            </div>
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-sm btn-ghost" data-action="delete-visitor" data-id="${safeId}">Remove</button>
          </div>
        </article>
      `;
    })
    .join("");
}

// ===========================
// RECORD ACTIONS
// ===========================
recordsList.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;

  const action = btn.dataset.action;
  const id = btn.dataset.id;

  if (action === "copy-utr") {
    await copyText(btn.dataset.utr || "");
    return;
  }

  if (action === "delete-payment") {
    if (!window.confirm("Permanently delete this payment record?")) return;
    btn.disabled = true;
    try {
      await deleteDoc(doc(db, "payments", id));
      showToast("Payment record deleted.");
    } catch (err) {
      console.error("Delete payment error:", err);
      showToast("Could not delete record.", "error");
      btn.disabled = false;
    }
    return;
  }

  if (action === "delete-visitor") {
    if (!window.confirm("Remove this visitor entry?")) return;
    btn.disabled = true;
    try {
      await deleteDoc(doc(db, "visitors", id));
      showToast("Visitor entry removed.");
    } catch (err) {
      console.error("Delete visitor error:", err);
      showToast("Could not remove visitor.", "error");
      btn.disabled = false;
    }
    return;
  }

  const statusMap = {
    approve: "approved",
    fail: "failed",
    pending: "pending"
  };

  const nextStatus = statusMap[action];
  if (!nextStatus) return;

  btn.disabled = true;
  try {
    const updatePayload = {
      status: nextStatus,
      updatedAt: serverTimestamp()
    };
    if (nextStatus === "approved") {
      updatePayload.approvedAt = serverTimestamp();
    }

    await updateDoc(doc(db, "payments", id), updatePayload);

    const toastMsg =
      nextStatus === "approved"
        ? "Payment approved! Member is now live on Confirmed Squad."
        : nextStatus === "failed"
        ? "Payment marked as Failed (hidden from public site)."
        : "Payment moved back to Pending.";

    showToast(toastMsg, nextStatus === "approved" ? "success" : "");
  } catch (err) {
    console.error("Update status error:", err);
    showToast("Failed to update status.", "error");
    btn.disabled = false;
  }
});
