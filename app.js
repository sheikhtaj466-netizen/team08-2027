import {
  PARTY_CONFIG,
  db,
  collection,
  addDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "./firebase-config.js";

// DOM Elements
const entryGate = document.getElementById("entryGate");
const gateForm = document.getElementById("gateForm");
const gateNameInput = document.getElementById("gateNameInput");
const gateSubmitBtn = document.getElementById("gateSubmitBtn");
const navGuestName = document.getElementById("navGuestName");

const partyDateLabel = document.getElementById("partyDateLabel");
const partyVenueLabel = document.getElementById("partyVenueLabel");

const cdDays = document.getElementById("cdDays");
const cdHours = document.getElementById("cdHours");
const cdMinutes = document.getElementById("cdMinutes");
const cdSeconds = document.getElementById("cdSeconds");

const amountChips = document.querySelectorAll(".chip");
const amountInput = document.getElementById("amountInput");
const upiQrImg = document.getElementById("upiQrImg");
const upiIdDisplay = document.getElementById("upiIdDisplay");
const copyUpiBtn = document.getElementById("copyUpiBtn");
const upiPayLink = document.getElementById("upiPayLink");
const payBtnAmount = document.getElementById("payBtnAmount");

const paymentForm = document.getElementById("paymentForm");
const payerNameInput = document.getElementById("payerNameInput");
const confirmAmountInput = document.getElementById("confirmAmountInput");
const utrInput = document.getElementById("utrInput");
const submitPaymentBtn = document.getElementById("submitPaymentBtn");
const submissionBanner = document.getElementById("submissionBanner");
const submissionBannerText = document.getElementById("submissionBannerText");

const confirmedCount = document.getElementById("confirmedCount");
const squadSearch = document.getElementById("squadSearch");
const squadGrid = document.getElementById("squadGrid");
const toastEl = document.getElementById("toast");

let confirmedMembers = [];
let squadSearchQuery = "";
let toastTimer = null;
let qrTimer = null;

// ===========================
// PERSISTENT STORAGE HELPERS
// ===========================
function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage restriction errors in private webviews
  }
}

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

function getInitials(name) {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "08";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getDeviceLabel() {
  const ua = navigator.userAgent || "";
  if (/android/i.test(ua)) return "Android";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/windows/i.test(ua)) return "Windows";
  if (/macintosh/i.test(ua)) return "Mac";
  return "Web";
}

function unlockPortal(guestName, instant = false) {
  navGuestName.textContent = guestName;
  if (!payerNameInput.value.trim()) {
    payerNameInput.value = guestName;
  }
  if (instant) {
    entryGate.classList.add("hidden");
  } else {
    entryGate.classList.add("fade-out");
  }
  document.body.classList.remove("locked");
}

// ===========================
// INIT CONFIG & COUNTDOWN
// ===========================
function initPartyDetails() {
  partyDateLabel.textContent = PARTY_CONFIG.dateLabel;
  partyVenueLabel.textContent = PARTY_CONFIG.venueLabel;
  upiIdDisplay.textContent = PARTY_CONFIG.upiId;
  amountInput.min = PARTY_CONFIG.minAmount;
  confirmAmountInput.min = PARTY_CONFIG.minAmount;
}

function startCountdown() {
  const targetTime = new Date(PARTY_CONFIG.countdownISO).getTime();

  function tick() {
    const diff = targetTime - Date.now();
    if (diff <= 0) {
      cdDays.textContent = "00";
      cdHours.textContent = "00";
      cdMinutes.textContent = "00";
      cdSeconds.textContent = "00";
      return;
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    const seconds = Math.floor((diff / 1000) % 60);

    cdDays.textContent = String(days).padStart(2, "0");
    cdHours.textContent = String(hours).padStart(2, "0");
    cdMinutes.textContent = String(minutes).padStart(2, "0");
    cdSeconds.textContent = String(seconds).padStart(2, "0");
  }

  tick();
  setInterval(tick, 1000);
}

// ===========================
// ENTRY GATE & VISITOR LOG
// ===========================
function initEntryGate() {
  const savedName = storageGet("team08_guest_name");
  if (savedName) {
    unlockPortal(savedName, true);
    return;
  }

  setTimeout(() => gateNameInput.focus(), 150);

  gateForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawName = gateNameInput.value.trim();

    if (rawName.length < 2 || rawName.length > 50) {
      showToast("Please enter a valid name (2–50 characters).", "error");
      return;
    }

    gateSubmitBtn.disabled = true;
    gateSubmitBtn.textContent = "Entering...";

    try {
      await addDoc(collection(db, "visitors"), {
        name: rawName,
        device: getDeviceLabel(),
        visitedAt: serverTimestamp()
      });
    } catch (err) {
      console.error("Visitor log failed:", err);
    }

    storageSet("team08_guest_name", rawName);
    unlockPortal(rawName, false);
    showToast(`Welcome to ${PARTY_CONFIG.gangName}, ${rawName}!`, "success");
  });
}

// ===========================
// DYNAMIC UPI LINK & QR CODE
// ===========================
function buildUpiUri(amount) {
  const params = new URLSearchParams({
    pa: PARTY_CONFIG.upiId,
    pn: PARTY_CONFIG.payeeName,
    am: String(amount),
    cu: "INR",
    tn: `${PARTY_CONFIG.gangName} NYE 2027 Pass`
  });
  return `upi://pay?${params.toString()}`;
}

function updateUpiPayment(rawValue, syncConfirmField = true) {
  const numeric = Math.floor(Number(rawValue));
  const validAmount = Number.isFinite(numeric) && numeric >= PARTY_CONFIG.minAmount
    ? numeric
    : PARTY_CONFIG.minAmount;

  payBtnAmount.textContent = validAmount;
  const upiUri = buildUpiUri(validAmount);
  upiPayLink.href = upiUri;

  if (syncConfirmField && Number.isFinite(numeric) && numeric >= PARTY_CONFIG.minAmount) {
    confirmAmountInput.value = validAmount;
  }

  amountChips.forEach((chip) => {
    chip.classList.toggle("active", Number(chip.dataset.amount) === numeric);
  });

  clearTimeout(qrTimer);
  qrTimer = setTimeout(() => {
    upiQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(upiUri)}`;
  }, 180);
}

function initUpiControls() {
  amountChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const amt = Number(chip.dataset.amount);
      amountInput.value = amt;
      updateUpiPayment(amt, true);
    });
  });

  amountInput.addEventListener("input", () => {
    updateUpiPayment(amountInput.value, true);
  });

  amountInput.addEventListener("blur", () => {
    const val = Number(amountInput.value);
    if (!Number.isFinite(val) || val < PARTY_CONFIG.minAmount) {
      amountInput.value = PARTY_CONFIG.minAmount;
      updateUpiPayment(PARTY_CONFIG.minAmount, true);
      showToast(`Minimum contribution is ₹${PARTY_CONFIG.minAmount}.`, "error");
    }
  });

  upiPayLink.addEventListener("click", (e) => {
    const val = Number(amountInput.value);
    if (!Number.isFinite(val) || val < PARTY_CONFIG.minAmount) {
      e.preventDefault();
      amountInput.value = PARTY_CONFIG.minAmount;
      updateUpiPayment(PARTY_CONFIG.minAmount, true);
      showToast(`Minimum contribution is ₹${PARTY_CONFIG.minAmount}.`, "error");
    }
  });

  copyUpiBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(PARTY_CONFIG.upiId);
      showToast("UPI ID copied to clipboard.", "success");
    } catch {
      const temp = document.createElement("textarea");
      temp.value = PARTY_CONFIG.upiId;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
      showToast("UPI ID copied.", "success");
    }
  });

  updateUpiPayment(PARTY_CONFIG.minAmount, true);
}

// ===========================
// PAYMENT PROOF SUBMISSION
// ===========================
function syncSubmissionStatusBanner() {
  const lastUtr = storageGet("team08_last_utr");
  if (!lastUtr) return;

  const isApproved = confirmedMembers.some(
    (m) => String(m.utr || "").toLowerCase() === lastUtr.toLowerCase()
  );

  submissionBanner.classList.remove("hidden");

  if (isApproved) {
    submissionBanner.classList.add("verified");
    submissionBannerText.textContent =
      "Pass Confirmed! Your payment has been verified by Admin and your name is now live on the Confirmed Squad wall.";
  } else {
    submissionBanner.classList.remove("verified");
    submissionBannerText.textContent =
      "Submission received! Your payment is pending Admin approval. Once verified, your name will appear live on the Confirmed Squad wall.";
  }
}

function initPaymentForm() {
  if (storageGet("team08_last_utr")) {
    syncSubmissionStatusBanner();
  }

  paymentForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = payerNameInput.value.trim();
    const amount = Number(confirmAmountInput.value);
    const utr = utrInput.value.trim().replace(/\s+/g, "");

    if (name.length < 2 || name.length > 50) {
      showToast("Please enter a valid name.", "error");
      return;
    }

    if (!Number.isFinite(amount) || amount < PARTY_CONFIG.minAmount) {
      showToast(`Minimum contribution is ₹${PARTY_CONFIG.minAmount}.`, "error");
      return;
    }

    if (utr.length < 6 || utr.length > 30) {
      showToast("Enter a valid UTR / Transaction ID (6–30 chars).", "error");
      return;
    }

    submitPaymentBtn.disabled = true;
    submitPaymentBtn.textContent = "Submitting...";

    try {
      await addDoc(collection(db, "payments"), {
        name,
        amount,
        utr,
        status: "pending",
        createdAt: serverTimestamp()
      });

      storageSet("team08_last_utr", utr);
      utrInput.value = "";
      syncSubmissionStatusBanner();
      showToast("Payment submitted! Waiting for Admin approval.", "success");
    } catch (err) {
      console.error("Payment submit error:", err);
      showToast("Could not submit payment. Please check connection and retry.", "error");
    } finally {
      submitPaymentBtn.disabled = false;
      submitPaymentBtn.textContent = "Submit for Verification";
    }
  });
}

// ===========================
// REAL-TIME CONFIRMED SQUAD
// ===========================
function renderSquad() {
  confirmedCount.textContent = `${confirmedMembers.length} Confirmed`;

  if (confirmedMembers.length === 0) {
    squadGrid.innerHTML = `
      <div class="empty-state">
        No confirmed passes yet. Be the first from ${escapeHtml(PARTY_CONFIG.gangName)} to lock your spot.
      </div>
    `;
    return;
  }

  const filtered = confirmedMembers.filter((member) => {
    if (!squadSearchQuery) return true;
    return String(member.name || "").toLowerCase().includes(squadSearchQuery);
  });

  if (filtered.length === 0) {
    squadGrid.innerHTML = `
      <div class="empty-state">
        No confirmed member matches "${escapeHtml(squadSearchQuery)}".
      </div>
    `;
    return;
  }

  squadGrid.innerHTML = filtered
    .map((member) => {
      const safeName = escapeHtml(member.name);
      const initials = escapeHtml(getInitials(member.name));
      const amount = Number(member.amount) || PARTY_CONFIG.minAmount;

      return `
        <article class="squad-card">
          <div class="squad-avatar">${initials}</div>
          <div class="squad-info">
            <div class="squad-name">${safeName}</div>
            <div class="squad-meta">
              <span class="verified-tag">✓ Verified Pass</span>
            </div>
          </div>
          <span class="squad-amount">₹${amount}</span>
        </article>
      `;
    })
    .join("");
}

function listenConfirmedSquad() {
  if (squadSearch) {
    squadSearch.addEventListener("input", (e) => {
      squadSearchQuery = e.target.value.trim().toLowerCase();
      renderSquad();
    });
  }

  const q = query(
    collection(db, "payments"),
    where("status", "==", "approved")
  );

  onSnapshot(
    q,
    (snapshot) => {
      const members = [];
      snapshot.forEach((docSnap) => {
        members.push({ id: docSnap.id, ...docSnap.data() });
      });

      members.sort((a, b) => {
        const timeA = a.approvedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
        const timeB = b.approvedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
        return timeB - timeA;
      });

      confirmedMembers = members;
      renderSquad();
      syncSubmissionStatusBanner();
    },
    (err) => {
      console.error("Confirmed squad listener error:", err);
      squadGrid.innerHTML = `
        <div class="empty-state">
          Unable to load confirmed squad right now. Please refresh.
        </div>
      `;
    }
  );
}

// Start App
initPartyDetails();
startCountdown();
initEntryGate();
initUpiControls();
initPaymentForm();
listenConfirmedSquad();
