import {
  PARTY_CONFIG,
  db,
  auth,
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "./firebase-config.js";

// DOM Elements — Auth & Views
const adminLoginView = document.getElementById("adminLoginView");
const adminDashboardView = document.getElementById("adminDashboardView");
const adminLoginForm = document.getElementById("adminLoginForm");
const adminEmailInput = document.getElementById("adminEmail");
const adminPasswordInput = document.getElementById("adminPassword");
const adminLoginBtn = document.getElementById("adminLoginBtn");
const logoutBtn = document.getElementById("logoutBtn");

// DOM Elements — Quick Actions
const openAddModalBtn = document.getElementById("openAddModalBtn");
const copyWaListBtn = document.getElementById("copyWaListBtn");
const exportCsvBtn = document.getElementById("exportCsvBtn");
const clearVisitorsBtn = document.getElementById("clearVisitorsBtn");

// DOM Elements — Stats & Tabs
const statCollected = document.getElementById("statCollected");
const statApproved = document.getElementById("statApproved");
const statPending = document.getElementById("statPending");
const statFailed = document.getElementById("statFailed");
const statVisitors = document.getElementById("statVisitors");

const tabPendingCount = document.getElementById("tabPendingCount");
const tabApprovedCount = document.getElementById("tabApprovedCount");
const tabFailedCount = document.getElementById("tabFailedCount");
const tabAllCount = document.getElementById("tabAllCount");
const tabVisitorsCount = document.getElementById("tabVisitorsCount");

const tabButtons = document.querySelectorAll(".tab-btn");
const adminSearch = document.getElementById("adminSearch");
const recordsList = document.getElementById("recordsList");

// DOM Elements — Add/Edit Modal
const memberModal = document.getElementById("memberModal");
const memberModalTitle = document.getElementById("memberModalTitle");
const closeMemberModalBtn = document.getElementById("closeMemberModalBtn");
const cancelMemberModalBtn = document.getElementById("cancelMemberModalBtn");
const memberModalForm = document.getElementById("memberModalForm");
const editDocIdInput = document.getElementById("editDocId");
const modalNameInput = document.getElementById("modalNameInput");
const modalAmountInput = document.getElementById("modalAmountInput");
const modalUtrInput = document.getElementById("modalUtrInput");
const modalStatusSelect = document.getElementById("modalStatusSelect");
const saveMemberBtn = document.getElementById("saveMemberBtn");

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
  return timestamp.toDate().toLocaleString("en-IN", {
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

async function copyText(text, successMsg = "Copied to clipboard.") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg, "success");
  } catch {
    const temp = document.createElement("textarea");
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
    showToast(successMsg, "success");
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
    if (
      err.code === "auth/invalid-credential" ||
      err.code === "auth/wrong-password" ||
      err.code === "auth/user-not-found"
    ) {
      showToast("Invalid admin email or password.", "error");
    } else if (err.code === "auth/too-many-requests") {
      showToast("Too many attempts. Wait a minute and retry.", "error");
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
    closeMemberModal();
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
        showToast("Access denied. Verify Admin Email in Firestore Rules.", "error");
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
  tabAllCount.textContent = allPayments.length;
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
    if (activeTab !== "all" && status !== activeTab) return false;

    if (!searchQuery) return true;
    const haystack = `${p.name || ""} ${p.utr || ""} ${p.amount || ""} ${status}`.toLowerCase();
    return haystack.includes(searchQuery);
  });

  if (filtered.length === 0) {
    const labelMap = {
      pending: "No pending payment requests right now.",
      approved: "No confirmed squad members yet.",
      failed: "No failed payments recorded.",
      all: "No payment records found."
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
          ? "Confirmed"
          : status === "failed"
          ? "Failed"
          : "Pending";

      let statusButtons = "";
      if (status === "pending") {
        statusButtons = `
          <button type="button" class="btn btn-sm btn-approve" data-action="approve" data-id="${safeId}">Approve</button>
          <button type="button" class="btn btn-sm btn-fail" data-action="fail" data-id="${safeId}">Mark Failed</button>
        `;
      } else if (status === "approved") {
        statusButtons = `
          <button type="button" class="btn btn-sm btn-ghost" data-action="pending" data-id="${safeId}">Move Pending</button>
          <button type="button" class="btn btn-sm btn-fail" data-action="fail" data-id="${safeId}">Mark Failed</button>
        `;
      } else {
        statusButtons = `
          <button type="button" class="btn btn-sm btn-approve" data-action="approve" data-id="${safeId}">Approve</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="pending" data-id="${safeId}">Move Pending</button>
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
            <button type="button" class="btn btn-sm btn-edit" data-action="edit-payment" data-id="${safeId}">Edit</button>
            ${statusButtons}
            <button type="button" class="btn btn-sm btn-fail" data-action="delete-payment" data-id="${safeId}">Delete</button>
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
            <button type="button" class="btn btn-sm btn-fail" data-action="delete-visitor" data-id="${safeId}">Delete</button>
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
    await copyText(btn.dataset.utr || "", "UTR copied to clipboard.");
    return;
  }

  if (action === "edit-payment") {
    const record = allPayments.find((p) => p.id === id);
    if (record) openEditModal(record);
    return;
  }

  if (action === "delete-payment") {
    const record = allPayments.find((p) => p.id === id);
    const label = record ? `${record.name} (₹${record.amount})` : "this payment";
    if (!window.confirm(`Permanently delete ${label}? It will also be removed from the public site.`)) {
      return;
    }

    btn.disabled = true;
    try {
      await deleteDoc(doc(db, "payments", id));
      showToast("Record deleted permanently.");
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
        ? "Approved! Member is now live on Confirmed Squad."
        : nextStatus === "failed"
        ? "Marked as Failed (hidden from public wall)."
        : "Moved back to Pending.";

    showToast(toastMsg, nextStatus === "approved" ? "success" : "");
  } catch (err) {
    console.error("Status update error:", err);
    showToast("Failed to update status.", "error");
    btn.disabled = false;
  }
});

// ===========================
// ADD / EDIT MEMBER MODAL
// ===========================
function openAddModal() {
  editDocIdInput.value = "";
  memberModalTitle.textContent = "Add Member Manually";
  saveMemberBtn.textContent = "Add Member";
  modalNameInput.value = "";
  modalAmountInput.value = PARTY_CONFIG.minAmount || 320;
  modalUtrInput.value = `CASH-${Math.floor(100000 + Math.random() * 900000)}`;
  modalStatusSelect.value = "approved";
  memberModal.classList.remove("hidden");
  setTimeout(() => modalNameInput.focus(), 80);
}

function openEditModal(record) {
  editDocIdInput.value = record.id;
  memberModalTitle.textContent = "Edit Member Record";
  saveMemberBtn.textContent = "Save Changes";
  modalNameInput.value = record.name || "";
  modalAmountInput.value = Number(record.amount) || 320;
  modalUtrInput.value = record.utr || "";
  modalStatusSelect.value = record.status || "pending";
  memberModal.classList.remove("hidden");
  setTimeout(() => modalNameInput.focus(), 80);
}

function closeMemberModal() {
  memberModal.classList.add("hidden");
}

openAddModalBtn.addEventListener("click", openAddModal);
closeMemberModalBtn.addEventListener("click", closeMemberModal);
cancelMemberModalBtn.addEventListener("click", closeMemberModal);

memberModal.addEventListener("click", (e) => {
  if (e.target === memberModal) closeMemberModal();
});

memberModalForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const docId = editDocIdInput.value.trim();
  const name = modalNameInput.value.trim();
  const amount = Number(modalAmountInput.value);
  const utr = modalUtrInput.value.trim().replace(/\s+/g, "");
  const desiredStatus = modalStatusSelect.value;
  const minAmt = PARTY_CONFIG.minAmount || 320;

  if (name.length < 2 || name.length > 50) {
    showToast("Enter a valid name (2–50 characters).", "error");
    return;
  }

  if (!Number.isFinite(amount) || amount < minAmt) {
    showToast(`Amount must be at least ₹${minAmt}.`, "error");
    return;
  }

  if (utr.length < 6 || utr.length > 30) {
    showToast("UTR / Note must be 6–30 characters.", "error");
    return;
  }

  saveMemberBtn.disabled = true;
  saveMemberBtn.textContent = "Saving...";

  try {
    if (docId) {
      const payload = {
        name,
        amount,
        utr,
        status: desiredStatus,
        updatedAt: serverTimestamp()
      };
      if (desiredStatus === "approved") {
        payload.approvedAt = serverTimestamp();
      }
      await updateDoc(doc(db, "payments", docId), payload);
      showToast("Member record updated.", "success");
    } else {
      // Create as pending first so existing Firestore create rules always pass, then apply status
      const newRef = await addDoc(collection(db, "payments"), {
        name,
        amount,
        utr,
        status: "pending",
        createdAt: serverTimestamp()
      });

      if (desiredStatus !== "pending") {
        const updatePayload = {
          status: desiredStatus,
          updatedAt: serverTimestamp()
        };
        if (desiredStatus === "approved") {
          updatePayload.approvedAt = serverTimestamp();
        }
        await updateDoc(newRef, updatePayload);
      }
      showToast("Member added successfully.", "success");
    }

    closeMemberModal();
  } catch (err) {
    console.error("Save member error:", err);
    showToast("Could not save record. Check rules or connection.", "error");
  } finally {
    saveMemberBtn.disabled = false;
    saveMemberBtn.textContent = docId ? "Save Changes" : "Add Member";
  }
});

// ===========================
// SUPER ADMIN QUICK TOOLS
// ===========================
copyWaListBtn.addEventListener("click", async () => {
  const approved = allPayments.filter((p) => p.status === "approved");
  if (approved.length === 0) {
    showToast("No confirmed squad members to copy yet.", "error");
    return;
  }

  const total = approved.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const lines = approved.map(
    (p, idx) => `${idx + 1}. ${p.name} — ₹${Number(p.amount) || 0} ✅`
  );

  const message = [
    `🎉 *${PARTY_CONFIG.gangName} — ${PARTY_CONFIG.eventTitle}* 🎉`,
    `Confirmed Squad List (${approved.length} Members):`,
    "",
    ...lines,
    "",
    `💰 Total Collected: ₹${total.toLocaleString("en-IN")}`,
    `🔗 Portal: https://sheikhtaj466-netizen.github.io/team08-2027/`
  ].join("\n");

  await copyText(message, "Confirmed Squad list copied for WhatsApp!");
});

exportCsvBtn.addEventListener("click", () => {
  if (allPayments.length === 0) {
    showToast("No payment records to export.", "error");
    return;
  }

  const headers = ["Name", "Amount (INR)", "UTR / Reference", "Status", "Time"];
  const rows = allPayments.map((p) => [
    p.name || "",
    Number(p.amount) || 0,
    p.utr || "",
    p.status || "pending",
    formatDateTime(p.createdAt)
  ]);

  const csvContent = [headers, ...rows]
    .map((row) =>
      row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "team08-2027-payments.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast("Payment report exported as CSV.", "success");
});

clearVisitorsBtn.addEventListener("click", async () => {
  if (allVisitors.length === 0) {
    showToast("Visitor log is already empty.");
    return;
  }

  if (!window.confirm(`Delete all ${allVisitors.length} visitor logs? This cannot be undone.`)) {
    return;
  }

  clearVisitorsBtn.disabled = true;
  clearVisitorsBtn.textContent = "Clearing...";

  try {
    await Promise.all(
      allVisitors.map((v) => deleteDoc(doc(db, "visitors", v.id)))
    );
    showToast("All visitor logs cleared.", "success");
  } catch (err) {
    console.error("Clear visitors error:", err);
    showToast("Failed to clear some visitor logs.", "error");
  } finally {
    clearVisitorsBtn.disabled = false;
    clearVisitorsBtn.textContent = "Clear Visitors";
  }
});