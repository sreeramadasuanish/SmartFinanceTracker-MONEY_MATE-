"use strict";

/* ==========================================================================
   CONFIGURATION
   ========================================================================== */

const API_BASE_URL = "/api";

const storedFontSize = Number(
  localStorage.getItem("sft-font-size")
);

const state = {
  screen: "home",
  categories: [],
  file: null,
  files: [],
  uploadBusy: false,
  insightsMonth: "",
  homeMonth: "",
  authUser: null,
  csrfHeaderName: "",
  csrfToken: "",
  csrfPromise: null,
  authMode: "login",
  language: ["en", "hi", "mr", "kn", "te"].includes(
    localStorage.getItem("sft-language")
  )
    ? localStorage.getItem("sft-language")
    : "en",
  isSimpleMode: localStorage.getItem("sft-simple-mode") === "true",
  isHighContrast: localStorage.getItem("sft-high-contrast") === "true",
  fontSize: Number.isFinite(storedFontSize) && storedFontSize >= 100 && storedFontSize <= 150
    ? storedFontSize
    : 100,
  isReading: false
};

const $ = (selector, parent = document) =>
  parent.querySelector(selector);

const $$ = (selector, parent = document) =>
  Array.from(parent.querySelectorAll(selector));

/* ==========================================================================
   FORMATTING AND UTILITIES
   ========================================================================== */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function money(value) {
  return new Intl.NumberFormat(locale(), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function readableDate(value) {
  if (!value) return "—";

  const parts = String(value).split("-");

  if (parts.length === 3) {
    return new Date(
      Number(parts[0]),
      Number(parts[1]) - 1,
      Number(parts[2])
    ).toLocaleDateString(locale(), {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  return String(value);
}

function formatMonth(value) {
  if (!value) return t("no-transaction-month");

  const [year, month] = value.split("-").map(Number);

  return new Date(year, month - 1).toLocaleDateString(locale(), {
    month: "long",
    year: "numeric"
  });
}

function announce(message, isError = false) {
  const notice = $("#notice");

  if (!notice) return;

  notice.textContent = message;
  notice.classList.toggle("is-error", isError);
  notice.hidden = !message;

  if (message) {
    window.setTimeout(() => {
      if (notice.textContent === message) {
        notice.hidden = true;
      }
    }, 6000);
  }
}

function showEmptyMessage(container, message) {
  if (!container) return;

  const paragraph = document.createElement("p");
  paragraph.className = "empty-state";
  paragraph.textContent = message;

  container.replaceChildren(paragraph);
}

/* ==========================================================================
   ACCESSIBILITY
   ========================================================================== */

function toggleSimpleMode() {
  state.isSimpleMode = !state.isSimpleMode;
  localStorage.setItem("sft-simple-mode", String(state.isSimpleMode));

  document.body.classList.toggle(
    "mode-simple",
    state.isSimpleMode
  );

  const button = $("#btn-simple-mode");

  if (button) {
    button.setAttribute(
      "aria-pressed",
      String(state.isSimpleMode)
    );

    button.textContent = state.isSimpleMode
      ? "✨ Simple Mode: ON"
      : "✨ Simple Mode: OFF";
  }

  const toggle = $("#simple-toggle");
  if (toggle) toggle.checked = state.isSimpleMode;
}

function toggleHighContrast() {
  state.isHighContrast = !state.isHighContrast;
  localStorage.setItem(
    "sft-high-contrast",
    String(state.isHighContrast)
  );

  document.body.classList.toggle(
    "theme-high-contrast",
    state.isHighContrast
  );

  const button = $("#btn-contrast");

  if (button) {
    button.setAttribute(
      "aria-pressed",
      String(state.isHighContrast)
    );
  }

  const toggle = $("#contrast-toggle");
  if (toggle) toggle.checked = state.isHighContrast;
}

function adjustFontSize(delta) {
  state.fontSize = Math.min(
    150,
    Math.max(100, state.fontSize + delta)
  );
  localStorage.setItem("sft-font-size", String(state.fontSize));

  document.documentElement.style.fontSize = `${state.fontSize}%`;

  const label = $("#font-size-label");

  if (label) {
    label.textContent = `${state.fontSize}%`;
  }
}

function toggleReadAloud() {
  if (!("speechSynthesis" in window)) {
    state.isReading = false;
    const readAloudToggle = $("#read-aloud-toggle");
    if (readAloudToggle) readAloudToggle.checked = false;
    announce(
      t("read-aloud-unsupported"),
      true
    );
    return;
  }

  state.isReading = !state.isReading;
  const toggle = $("#read-aloud-toggle");
  if (toggle) toggle.checked = state.isReading;

  const button = $("#btn-read-aloud");

  if (!state.isReading) {
    window.speechSynthesis.cancel();
    document.removeEventListener("click", readElementOnClick);

    if (button) {
      button.textContent = "🔊 Read Aloud";
    }

    announce("Read aloud turned off.");
  } else {
    if (button) {
      button.textContent = "⏹️ Tap item to read";
    }

    announce(
      "Tap or click any text, transaction, or card to read it aloud."
    );

    document.addEventListener("click", readElementOnClick);
  }
}

function readElementOnClick(event) {
  if (!state.isReading) return;

  if (event.target.closest(".a11y-toolbar")) {
    return;
  }

  const text =
    event.target.innerText ||
    event.target.textContent;

  if (text && text.trim()) {
    window.speechSynthesis.cancel();

    const utterance =
      new SpeechSynthesisUtterance(text.trim());

    window.speechSynthesis.speak(utterance);
  }
}

/* ==========================================================================
   LANGUAGE SUPPORT
   ========================================================================== */

const i18n = {
  en: {
    "spent-this-month": "Spent this month", "income": "Income",
    "income-this-month": "Received this month", "saved": "Saved",
    "percent-of-income": "of income", "no-income-this-month": "No income recorded this month",
    "set-a-budget": "Set a budget",
    "of": "of", "low-confidence": "Low confidence", "transaction-reason": "Transaction categorization reason",
    "nav-caption": "FINANCES",
    "nav-home": "Home", "nav-upload": "Upload", "nav-review": "Review",
    "nav-history": "Transactions", "nav-insights": "Insights", "nav-budgets": "Budgets",
    "privacy": "Private by design", "settings": "Settings", "demo-user": "Demo user",
    "home-title": "Home", "home-subtitle": "A summary of your spending, budgets and recent transactions.",
    "upload-transactions": "Upload transactions", "total-spent": "Total spent",
    "latest-month": "For the latest month with transactions", "transactions": "Transactions",
    "across-history": "Across your history", "needs-review": "Needs review",
    "awaiting-confirmation": "Transactions awaiting confirmation", "latest-activity": "LATEST ACTIVITY",
    "recent-transactions": "Recent transactions", "view-all": "View all", "budget-status": "Budgets",
    "based-on-transactions": "Based on available transactions", "recommendations": "Recommendations",
    "recommendation-disclaimer": "Based on your recorded spending and saved budgets. These are planning suggestions, not guarantees.",
    "upload-title": "Upload transactions", "upload-subtitle": "Upload a CSV, Excel workbook, or text-based PDF bank statement. Review and correct categories any time.",
    "drop-csv": "Drop your CSV here", "or-choose-file": "or choose a file from your device", "choose-csv": "Choose CSV",
    "csv-limit": "CSV only · up to 5 MB · 1,000 transactions", "match-columns": "Match your columns",
    "choose-columns": "Choose the columns that contain your transaction details.", "data-stays-yours": "Your data stays yours.",
    "upload-privacy": "Only date, description, and amount are stored. Other columns in the statement are ignored.",
    "download-sample": "Download a sample bank CSV", "review-title": "Review queue",
    "review-subtitle": "Check suggested categories and correct any that are wrong.",
    "transactions-to-review": "Transactions to review", "loading-queue": "Loading your review queue…",
    "clear-all-reviews": "Clear all reviews",
    "clear-reviews-confirm": "Accept the suggested categories and clear all review items? Items without a category will be assigned Other.",
    "reviews-cleared": "Cleared {count} review items.",
    "history-title": "Transaction history", "history-subtitle": "All imported transactions, in date order.",
    "upload-csv": "Upload statement", "all-transactions": "All transactions", "loading-transactions": "Loading your transactions…",
    "insights-title": "Spending insights", "insights-subtitle": "Explore category shares, exact amounts, and month-by-month spending trends.",
    "month": "Month", "spending-category": "Spending by category",
    "category-share-note": "Each slice shows this category’s share of monthly spending.",
    "loading-category-totals": "Loading category totals…", "monthly-spending": "Monthly spending",
    "monthly-trend-note": "Compare saved transaction totals across available months.",
    "loading-monthly-totals": "Loading monthly totals…", "budgets-title": "Budgets",
    "budgets-subtitle": "Set a category limit and check spending against it.", "create-budget": "Create or update a budget",
    "footer-accessibility": "Clear, text-first access. No sound is required. This demo has no paid features.",
    "demo-workspace": "Demo workspace", "settings-title": "Accessibility and language",
    "settings-description": "Choose how SmartFinanceTracker looks and reads in this browser.",
    "close": "Close", "close-settings": "Close settings", "language": "Language", "display-options": "Display options",
    "high-contrast": "High contrast", "high-contrast-help": "Use stronger colors and borders for readability.",
    "simple-mode": "Simple mode", "simple-mode-help": "Reduce visual decoration and emphasize key information.",
    "text-size": "Text size", "decrease-text": "Decrease text size", "increase-text": "Increase text size",
    "reset": "Reset", "read-aloud": "Read aloud", "read-aloud-help": "Select page text to hear it spoken.",
    "settings-local-note": "Your choices are saved only in this browser.",
    "category": "Category", "amount": "Amount", "share": "Share", "month-heading": "Month", "total": "Total",
    "no-transaction-data": "No transaction data yet", "period-spend": "Monthly spending",
    "budget-limit": "Budget limit", "over-budget": "Over budget", "within-budget": "Within budget",
    "save-goal": "Suggested 10% reduction",     "based-on-category": "Based on your highest non-transfer spending category.",
    "no-transaction-month": "No transaction month",
    "weekly-only-note": "Only weekly budgets are saved. Monthly spending totals cannot be compared accurately with a weekly limit.",
    "no-budgets-note": "No budgets yet. Create one to track category spending against a limit.",
    "category-spend-was": "Recorded spending this month:",
    "ten-percent-example": "A 10% reduction would be about",
    "monthly-budget-exceeded": "Recorded spending is above the monthly limit by",
    "no-recommendations": "Your saved budgets are within their limits, and there is no category with enough spending data for another suggestion.",
    "no-recommendations-data": "Upload transactions to get spending-based recommendations.",
    "recommendation-method": "Estimates use saved transactions only. They are examples for planning, not a financial forecast.",
    "category-breakdown-caption": "Monthly spending by category, with amount and share of total.",
    "monthly-breakdown-caption": "Total recorded spending for each available month.",
    "date-column": "Date column", "description-column": "Description / payee column", "amount-column": "Amount column",
    "debit-column": "Debit column", "credit-column": "Credit column",
    "direction-column": "Transaction type column (optional)",
    "mapping-hint": "Date and description are required. Use Amount, or select Debit and/or Credit. Map Credit/Debit type if your statement has one.",
    "retry-mapping": "Retry with these columns", "limit": "Limit", "inr": "(INR)",
    "reset-period": "Reset period", "monthly": "Monthly", "weekly": "Weekly", "save-budget": "Save budget",
    "budget-progress": "Budget progress", "loading-budgets": "Loading your budgets…",
    "items": "items", "budgets-count": "budgets", "budget-period-limit": "limit",
    "budget-delete-label": "Delete budget",     "your-finances": "Your finances",
    "category-food": "Food & Dining", "category-transport": "Transport", "category-shopping": "Shopping",
    "category-bills": "Bills", "category-entertainment": "Entertainment", "category-transfer": "Transfer",
    "category-health": "Health",     "category-other": "Other", "choose-category": "Choose a category",
    "confirm-transfer-category": "Possible transfer — confirm Transfer or choose the correct category.",
    "uncategorized": "Uncategorized", "save": "Save", "your-choice": "Your choice",
    "status": "Status", "description": "Description", "date": "Date", "confidence": "Confidence",
    "all-caught-up": "You’re all caught up. New suggestions will appear here.",
    "no-transactions-upload": "No transactions yet. Upload a bank CSV to get started.",
    "history-empty": "Your history is ready when you are. Upload a CSV to add transactions.",
    "budget-empty": "No budgets yet. Create one to give your goals a little structure.",
    "save-category": "Category saved. Thanks for helping SmartFinanceTracker learn.",
    "budget-saved": "Your budget is saved.", "budget-removed": "Budget removed.",
    "no-recorded-spend": "No spending recorded", "upload-to-see-spending": "Upload transactions to see spending.",
    "app-title": "SmartFinanceTracker — financial clarity",
    "brand-home": "SmartFinanceTracker home", "main-navigation": "Main navigation",
    "your-profile": "Your profile", "choose-or-drop-csv": "Choose a CSV file or drop it here",
    "choose-bank-csv": "Choose bank CSV file", "choose-insights-month": "Choose insights month",
    "profile-description": "Change the name shown in this browser. No account or payment is needed for this demo.",
    "name": "Name", "cancel": "Cancel", "save-name": "Save name",
    "profile-local-note": "Your name is saved only in this browser.",
    "profile-saved": "Your name is saved on this device.",
    "read-aloud-unsupported": "Text-to-speech is not supported in this browser.",
    "loading-activity": "Loading your activity…", "preparing-recommendations": "Preparing recommendations…",
    "preparing-file": "Preparing your file…", "upload-progress": "CSV upload progress",
    "pie-description": "A donut chart of category spending. The adjacent table lists exact values and percentages.",
    "monthly-chart-title": "Monthly transaction totals",
    "bar-description": "A bar chart of monthly saved transaction totals; a table beside it provides exact values.",
    "correct-category-for": "Correct category for", "unknown": "Unknown",
    "no-transaction-months": "No transaction months",
    "status-auto": "Auto", "status-soft": "Suggested", "status-unverified": "Unverified"
  },

  hi: {
    "spent-this-month": "इस महीने का खर्च", "income": "आय",
    "income-this-month": "इस महीने प्राप्त", "saved": "बचत",
    "percent-of-income": "आय का", "no-income-this-month": "इस महीने कोई आय दर्ज नहीं है",
    "set-a-budget": "बजट तय करें",
    "of": "में से", "low-confidence": "कम विश्वास", "transaction-reason": "लेन-देन वर्गीकरण का कारण",
    "nav-caption": "वित्त", "nav-home": "होम", "nav-upload": "अपलोड",
    "nav-review": "समीक्षा", "nav-history": "लेन-देन", "nav-insights": "खर्च विश्लेषण",
    "nav-budgets": "बजट", "privacy": "गोपनीयता प्राथमिकता", "settings": "सेटिंग्स", "demo-user": "डेमो उपयोगकर्ता",
    "home-title": "होम", "home-subtitle": "आपके खर्च, बजट और हाल के लेन-देन का सारांश।",
    "upload-transactions": "लेन-देन अपलोड करें", "total-spent": "कुल खर्च", "latest-month": "नवीनतम लेन-देन वाले महीने के लिए",
    "transactions": "लेन-देन", "across-history": "आपके पूरे इतिहास में", "needs-review": "समीक्षा आवश्यक",
    "awaiting-confirmation": "पुष्टि की प्रतीक्षा में लेन-देन", "latest-activity": "हाल की गतिविधि",
    "recent-transactions": "हाल के लेन-देन", "view-all": "सभी देखें", "budget-status": "बजट",
    "based-on-transactions": "उपलब्ध लेन-देन पर आधारित", "recommendations": "सुझाव",
    "recommendation-disclaimer": "आपके दर्ज खर्च और सहेजे गए बजट पर आधारित। ये योजना संबंधी सुझाव हैं, गारंटी नहीं।",
    "upload-title": "लेन-देन अपलोड करें", "upload-subtitle": "CSV, Excel workbook या text-based PDF bank statement अपलोड करें। Categories की समीक्षा और सुधार कभी भी करें।",
    "drop-csv": "अपनी CSV यहां छोड़ें", "or-choose-file": "या अपने डिवाइस से फ़ाइल चुनें", "choose-csv": "CSV चुनें",
    "csv-limit": "केवल CSV · अधिकतम 5 MB · 1,000 लेन-देन", "match-columns": "कॉलम मिलाएं",
    "choose-columns": "अपने लेन-देन वाले कॉलम चुनें।", "data-stays-yours": "आपका डेटा आपका ही रहता है।",
    "upload-privacy": "केवल तारीख, विवरण और राशि सहेजे जाते हैं। विवरण के अन्य कॉलम अनदेखे रहते हैं।",
    "download-sample": "नमूना बैंक CSV डाउनलोड करें", "review-title": "समीक्षा सूची",
    "review-subtitle": "सुझाई गई श्रेणियां जांचें और गलत होने पर सुधारें।", "transactions-to-review": "समीक्षा के लिए लेन-देन",
    "loading-queue": "समीक्षा सूची लोड हो रही है…", "history-title": "लेन-देन इतिहास",
    "history-subtitle": "सभी आयातित लेन-देन, तारीख के क्रम में।", "upload-csv": "स्टेटमेंट अपलोड करें",
    "all-transactions": "सभी लेन-देन", "loading-transactions": "लेन-देन लोड हो रहे हैं…",
    "insights-title": "खर्च विश्लेषण", "insights-subtitle": "श्रेणी के हिस्से, सटीक राशि और मासिक खर्च का रुझान देखें।",
    "month": "महीना", "spending-category": "श्रेणी के अनुसार खर्च", "category-share-note": "हर खंड मासिक खर्च में इस श्रेणी का हिस्सा दिखाता है।",
    "loading-category-totals": "श्रेणी का कुल लोड हो रहा है…", "monthly-spending": "मासिक खर्च",
    "monthly-trend-note": "उपलब्ध महीनों के कुल लेन-देन की तुलना करें।", "loading-monthly-totals": "मासिक कुल लोड हो रहा है…",
    "budgets-title": "बजट", "budgets-subtitle": "श्रेणी की सीमा तय करें और खर्च जांचें।", "create-budget": "बजट बनाएं या बदलें",
    "footer-accessibility": "स्पष्ट, पाठ-आधारित सुविधा। ध्वनि आवश्यक नहीं। इस डेमो में कोई भुगतान सुविधा नहीं है।",
    "demo-workspace": "डेमो कार्यक्षेत्र", "settings-title": "सुलभता और भाषा",
    "settings-description": "इस ब्राउज़र में SmartFinanceTracker का रूप और आवाज़ चुनें।", "close": "बंद करें",
    "close-settings": "सेटिंग्स बंद करें", "language": "भाषा", "display-options": "दिखावट के विकल्प",
    "high-contrast": "उच्च कंट्रास्ट", "high-contrast-help": "पढ़ने में आसानी के लिए अधिक स्पष्ट रंग और किनारे।",
    "simple-mode": "सरल मोड", "simple-mode-help": "कम सजावट और मुख्य जानकारी पर अधिक जोर।", "text-size": "पाठ का आकार",
    "decrease-text": "पाठ छोटा करें", "increase-text": "पाठ बड़ा करें", "reset": "रीसेट",
    "read-aloud": "पाठ सुनें", "read-aloud-help": "पृष्ठ का पाठ सुनने के लिए उसे चुनें।",
    "settings-local-note": "आपकी पसंद केवल इसी ब्राउज़र में सहेजी जाती है।",
    "category": "श्रेणी", "amount": "राशि", "share": "हिस्सा", "month-heading": "महीना", "total": "कुल",
    "no-transaction-data": "अभी लेन-देन का डेटा नहीं है", "period-spend": "मासिक खर्च", "budget-limit": "बजट सीमा",
    "over-budget": "बजट से अधिक", "within-budget": "बजट के भीतर", "save-goal": "10% खर्च घटाने का सुझाव",
    "based-on-category": "सबसे अधिक गैर-ट्रांसफर खर्च वाली श्रेणी पर आधारित।",
    "no-transaction-month": "लेन-देन का कोई महीना नहीं",
    "weekly-only-note": "केवल साप्ताहिक बजट सहेजे गए हैं। मासिक खर्च की तुलना साप्ताहिक सीमा से सही ढंग से नहीं की जा सकती।",
    "no-budgets-note": "अभी कोई बजट नहीं है। श्रेणी के खर्च को सीमा के अनुसार देखने के लिए बजट बनाएं।",
    "category-spend-was": "इस महीने दर्ज खर्च:",
    "ten-percent-example": "10% की कमी लगभग होगी",
    "monthly-budget-exceeded": "दर्ज खर्च मासिक सीमा से अधिक है:",
    "no-recommendations": "आपके सहेजे गए बजट सीमा के भीतर हैं और अतिरिक्त सुझाव के लिए पर्याप्त श्रेणी डेटा नहीं है।",
    "no-recommendations-data": "खर्च पर आधारित सुझाव पाने के लिए लेन-देन अपलोड करें।",
    "recommendation-method": "अनुमान केवल सहेजे गए लेन-देन पर आधारित हैं। ये योजना के उदाहरण हैं, वित्तीय पूर्वानुमान नहीं।",
    "category-breakdown-caption": "मासिक श्रेणीगत खर्च, कुल राशि और कुल में हिस्से सहित।",
    "monthly-breakdown-caption": "हर उपलब्ध महीने का दर्ज कुल खर्च।",
    "date-column": "तारीख कॉलम", "description-column": "विवरण कॉलम", "amount-column": "राशि कॉलम",
    "debit-column": "डेबिट कॉलम", "credit-column": "क्रेडिट कॉलम",
    "mapping-hint": "तारीख और विवरण आवश्यक हैं। राशि कॉलम चुनें या डेबिट और/या क्रेडिट चुनें।",
    "retry-mapping": "इन कॉलम के साथ फिर से प्रयास करें", "limit": "सीमा", "inr": "(INR)",
    "reset-period": "रीसेट अवधि", "monthly": "मासिक", "weekly": "साप्ताहिक", "save-budget": "बजट सहेजें",
    "budget-progress": "बजट प्रगति", "loading-budgets": "आपके बजट लोड हो रहे हैं…",
    "items": "आइटम", "budgets-count": "बजट", "budget-period-limit": "सीमा", "budget-delete-label": "बजट हटाएं",
    "your-finances": "आपका वित्त", "category-food": "खाना और भोजन", "category-transport": "यातायात",
    "category-shopping": "खरीदारी", "category-bills": "बिल", "category-entertainment": "मनोरंजन",
    "category-transfer": "स्थानांतरण", "category-health": "स्वास्थ्य", "category-other": "अन्य",
    "choose-category": "श्रेणी चुनें",
    "confirm-transfer-category": "संभावित ट्रांसफर — ट्रांसफर की पुष्टि करें या सही श्रेणी चुनें।",
    "uncategorized": "बिना श्रेणी", "save": "सहेजें",
    "your-choice": "आपकी पसंद", "status": "स्थिति", "description": "विवरण", "date": "तारीख",
    "confidence": "विश्वास", "all-caught-up": "सभी लेन-देन की समीक्षा हो गई। नए सुझाव यहां दिखाई देंगे।",
    "no-transactions-upload": "अभी कोई लेन-देन नहीं है। शुरुआत के लिए बैंक CSV अपलोड करें।",
    "history-empty": "आपका इतिहास तैयार है। लेन-देन जोड़ने के लिए CSV अपलोड करें।",
    "budget-empty": "अभी कोई बजट नहीं है। अपने लक्ष्यों को व्यवस्थित करने के लिए बजट बनाएं।",
    "save-category": "श्रेणी सहेजी गई। SmartFinanceTracker को बेहतर बनाने में मदद के लिए धन्यवाद।",
    "budget-saved": "आपका बजट सहेजा गया।", "budget-removed": "बजट हटा दिया गया।",
    "no-recorded-spend": "कोई खर्च दर्ज नहीं है", "upload-to-see-spending": "खर्च देखने के लिए लेन-देन अपलोड करें।",
    "app-title": "SmartFinanceTracker — वित्तीय स्पष्टता",
    "brand-home": "SmartFinanceTracker होम", "main-navigation": "मुख्य नेविगेशन",
    "your-profile": "आपकी प्रोफ़ाइल", "choose-or-drop-csv": "CSV फ़ाइल चुनें या यहां छोड़ें",
    "choose-bank-csv": "बैंक CSV फ़ाइल चुनें", "choose-insights-month": "विश्लेषण का महीना चुनें",
    "profile-description": "इस ब्राउज़र में दिखने वाला नाम बदलें। इस डेमो के लिए खाता या भुगतान आवश्यक नहीं है।",
    "name": "नाम", "cancel": "रद्द करें", "save-name": "नाम सहेजें",
    "profile-local-note": "आपका नाम केवल इसी ब्राउज़र में सहेजा जाता है।",
    "profile-saved": "आपका नाम इस डिवाइस पर सहेज लिया गया है।",
    "read-aloud-unsupported": "यह ब्राउज़र पाठ को आवाज़ में पढ़ने का समर्थन नहीं करता।",
    "loading-activity": "आपकी गतिविधि लोड हो रही है…", "preparing-recommendations": "सुझाव तैयार हो रहे हैं…",
    "preparing-file": "फ़ाइल तैयार हो रही है…", "upload-progress": "CSV अपलोड प्रगति",
    "pie-description": "श्रेणी के खर्च का डोनट चार्ट। पास की तालिका सटीक राशि और प्रतिशत दिखाती है।",
    "monthly-chart-title": "मासिक लेन-देन का कुल",
    "bar-description": "मासिक सहेजे गए लेन-देन के कुल का बार चार्ट; पास की तालिका सटीक राशि देती है।",
    "correct-category-for": "इसके लिए श्रेणी सुधारें", "unknown": "अज्ञात",
    "no-transaction-months": "लेन-देन वाले महीने नहीं हैं",
    "status-auto": "स्वचालित", "status-soft": "सुझाया गया", "status-unverified": "असत्यापित"
  },

  mr: {
    "spent-this-month": "या महिन्यातील खर्च", "income": "उत्पन्न",
    "income-this-month": "या महिन्यात मिळाले", "saved": "बचत",
    "percent-of-income": "उत्पन्नाच्या", "no-income-this-month": "या महिन्यात उत्पन्न नोंदलेले नाही",
    "set-a-budget": "अंदाजपत्रक ठरवा",
    "of": "पैकी", "low-confidence": "कमी विश्वास", "transaction-reason": "व्यवहार वर्गीकरणाचे कारण",
    "nav-caption": "आर्थिक माहिती", "nav-home": "मुख्यपृष्ठ", "nav-upload": "अपलोड",
    "nav-review": "पुनरावलोकन", "nav-history": "व्यवहार", "nav-insights": "खर्च विश्लेषण",
    "nav-budgets": "अंदाजपत्रके", "privacy": "गोपनीयतेला प्राधान्य", "settings": "सेटिंग्ज", "demo-user": "डेमो वापरकर्ता",
    "home-title": "मुख्यपृष्ठ", "home-subtitle": "तुमचा खर्च, अंदाजपत्रके आणि अलीकडील व्यवहारांचा सारांश.",
    "upload-transactions": "व्यवहार अपलोड करा", "total-spent": "एकूण खर्च", "latest-month": "व्यवहार असलेल्या अलीकडील महिन्यासाठी",
    "transactions": "व्यवहार", "across-history": "तुमच्या संपूर्ण इतिहासात", "needs-review": "पुनरावलोकन आवश्यक",
    "awaiting-confirmation": "पुष्टीची प्रतीक्षा असलेले व्यवहार", "latest-activity": "अलीकडील हालचाली",
    "recent-transactions": "अलीकडील व्यवहार", "view-all": "सर्व पहा", "budget-status": "अंदाजपत्रके",
    "based-on-transactions": "उपलब्ध व्यवहारांवर आधारित", "recommendations": "सूचना",
    "recommendation-disclaimer": "नोंदवलेल्या खर्च आणि जतन केलेल्या अंदाजपत्रकांवर आधारित. हे नियोजनासाठीचे संकेत आहेत, हमी नाही.",
    "upload-title": "व्यवहार अपलोड करा", "upload-subtitle": "CSV, Excel workbook किंवा text-based PDF bank statement अपलोड करा. Categories तपासा आणि कधीही दुरुस्त करा.",
    "drop-csv": "तुमची CSV येथे टाका", "or-choose-file": "किंवा डिव्हाइसवरून फाइल निवडा", "choose-csv": "CSV निवडा",
    "csv-limit": "फक्त CSV · कमाल 5 MB · 1,000 व्यवहार", "match-columns": "स्तंभ जुळवा",
    "choose-columns": "व्यवहाराची माहिती असलेले स्तंभ निवडा.", "data-stays-yours": "तुमचा डेटा तुमचाच राहतो.",
    "upload-privacy": "फक्त तारीख, वर्णन आणि रक्कम जतन होतात. विवरणातील इतर स्तंभ दुर्लक्षित राहतात.",
    "download-sample": "नमुना बँक CSV डाउनलोड करा", "review-title": "पुनरावलोकन यादी",
    "review-subtitle": "सुचवलेल्या श्रेणी तपासा आणि चुकीच्या असल्यास दुरुस्त करा.", "transactions-to-review": "पुनरावलोकनासाठी व्यवहार",
    "loading-queue": "पुनरावलोकन यादी लोड होत आहे…", "history-title": "व्यवहार इतिहास",
    "history-subtitle": "तारीख क्रमानुसार सर्व आयात केलेले व्यवहार.", "upload-csv": "स्टेटमेंट अपलोड करा",
    "all-transactions": "सर्व व्यवहार", "loading-transactions": "व्यवहार लोड होत आहेत…",
    "insights-title": "खर्च विश्लेषण", "insights-subtitle": "श्रेणीतील हिस्सा, अचूक रक्कम आणि महिन्यानुसार खर्चाचा कल पाहा.",
    "month": "महिना", "spending-category": "श्रेणीनुसार खर्च", "category-share-note": "प्रत्येक भाग मासिक खर्चातील त्या श्रेणीचा हिस्सा दाखवतो.",
    "loading-category-totals": "श्रेणीची एकूण रक्कम लोड होत आहे…", "monthly-spending": "मासिक खर्च",
    "monthly-trend-note": "उपलब्ध महिन्यांतील एकूण व्यवहारांची तुलना करा.", "loading-monthly-totals": "मासिक एकूण रक्कम लोड होत आहे…",
    "budgets-title": "अंदाजपत्रके", "budgets-subtitle": "श्रेणीची मर्यादा ठरवा आणि खर्च तपासा.", "create-budget": "अंदाजपत्रक तयार करा किंवा बदला",
    "footer-accessibility": "स्पष्ट, मजकूर-केंद्रित सुविधा. ध्वनी आवश्यक नाही. या डेमोमध्ये सशुल्क वैशिष्ट्ये नाहीत.",
    "demo-workspace": "डेमो कार्यक्षेत्र", "settings-title": "सुलभता आणि भाषा",
    "settings-description": "या ब्राउझरमध्ये SmartFinanceTracker कसे दिसेल आणि ऐकू येईल ते निवडा.", "close": "बंद करा",
    "close-settings": "सेटिंग्ज बंद करा", "language": "भाषा", "display-options": "दृश्य पर्याय",
    "high-contrast": "उच्च कॉन्ट्रास्ट", "high-contrast-help": "वाचनीयतेसाठी ठळक रंग आणि सीमा वापरा.",
    "simple-mode": "सुलभ मोड", "simple-mode-help": "दृश्य सजावट कमी करून महत्त्वाच्या माहितीवर भर द्या.", "text-size": "मजकूर आकार",
    "decrease-text": "मजकूर लहान करा", "increase-text": "मजकूर मोठा करा", "reset": "पुन्हा सेट करा",
    "read-aloud": "मोठ्याने वाचा", "read-aloud-help": "ऐकण्यासाठी पृष्ठावरील मजकूर निवडा.",
    "settings-local-note": "तुमच्या निवडी फक्त या ब्राउझरमध्ये जतन होतात.",
    "category": "श्रेणी", "amount": "रक्कम", "share": "हिस्सा", "month-heading": "महिना", "total": "एकूण",
    "no-transaction-data": "व्यवहाराची माहिती उपलब्ध नाही", "period-spend": "मासिक खर्च", "budget-limit": "अंदाजपत्रक मर्यादा",
    "over-budget": "मर्यादेपेक्षा जास्त", "within-budget": "मर्यादेत", "save-goal": "10% खर्च कपातीची सूचना",
    "based-on-category": "सर्वाधिक बिगर-हस्तांतरण खर्चाच्या श्रेणीवर आधारित.",
    "no-transaction-month": "व्यवहारांचा महिना उपलब्ध नाही",
    "weekly-only-note": "फक्त साप्ताहिक अंदाजपत्रके जतन केली आहेत. मासिक खर्चाची साप्ताहिक मर्यादेशी अचूक तुलना करता येत नाही.",
    "no-budgets-note": "अंदाजपत्रक नाही. श्रेणीचा खर्च मर्यादेत ठेवण्यासाठी एक तयार करा.",
    "category-spend-was": "या महिन्यात नोंदवलेला खर्च:",
    "ten-percent-example": "10% कपात केल्यास अंदाजे",
    "monthly-budget-exceeded": "नोंदवलेला खर्च मासिक मर्यादेपेक्षा जास्त आहे:",
    "no-recommendations": "तुमची जतन केलेली अंदाजपत्रके मर्यादेत आहेत आणि इतर सूचनेसाठी पुरेसा श्रेणी डेटा नाही.",
    "no-recommendations-data": "खर्चावर आधारित सूचना मिळवण्यासाठी व्यवहार अपलोड करा.",
    "recommendation-method": "अंदाज फक्त जतन केलेल्या व्यवहारांवर आधारित आहेत. हे नियोजनाचे उदाहरण आहे, आर्थिक अंदाज नाही.",
    "category-breakdown-caption": "रक्कम आणि एकूणातील हिस्सा असलेला मासिक श्रेणीनुसार खर्च.",
    "monthly-breakdown-caption": "प्रत्येक उपलब्ध महिन्यातील नोंदवलेला एकूण खर्च.",
    "date-column": "तारीख स्तंभ", "description-column": "वर्णन स्तंभ", "amount-column": "रक्कम स्तंभ",
    "debit-column": "डेबिट स्तंभ", "credit-column": "क्रेडिट स्तंभ",
    "mapping-hint": "तारीख आणि वर्णन आवश्यक आहेत. रक्कम निवडा किंवा डेबिट आणि/किंवा क्रेडिट निवडा.",
    "retry-mapping": "या स्तंभांसह पुन्हा प्रयत्न करा", "limit": "मर्यादा", "inr": "(INR)",
    "reset-period": "रीसेट कालावधी", "monthly": "मासिक", "weekly": "साप्ताहिक", "save-budget": "अंदाजपत्रक जतन करा",
    "budget-progress": "अंदाजपत्रक प्रगती", "loading-budgets": "तुमची अंदाजपत्रके लोड होत आहेत…",
    "items": "घटक", "budgets-count": "अंदाजपत्रके", "budget-period-limit": "मर्यादा", "budget-delete-label": "अंदाजपत्रक हटवा",
    "your-finances": "तुमचे वित्त", "category-food": "अन्न आणि जेवण", "category-transport": "वाहतूक",
    "category-shopping": "खरेदी", "category-bills": "बिले", "category-entertainment": "मनोरंजन",
    "category-transfer": "हस्तांतरण",     "category-health": "आरोग्य", "category-other": "इतर",
    "choose-category": "श्रेणी निवडा",
    "confirm-transfer-category": "संभाव्य हस्तांतरण — हस्तांतरणाची पुष्टी करा किंवा योग्य श्रेणी निवडा.",
    "uncategorized": "श्रेणी नाही", "save": "जतन करा",
    "your-choice": "तुमची निवड", "status": "स्थिती", "description": "वर्णन", "date": "तारीख",
    "confidence": "विश्वास", "all-caught-up": "सर्व व्यवहारांचे पुनरावलोकन झाले. नवीन सूचना येथे दिसतील.",
    "no-transactions-upload": "अद्याप व्यवहार नाहीत. सुरुवात करण्यासाठी बँक CSV अपलोड करा.",
    "history-empty": "तुमचा इतिहास तयार आहे. व्यवहार जोडण्यासाठी CSV अपलोड करा.",
    "budget-empty": "अंदाजपत्रक नाही. उद्दिष्टांना आकार देण्यासाठी एक तयार करा.",
    "save-category": "श्रेणी जतन केली. SmartFinanceTracker ला शिकण्यास मदत केल्याबद्दल धन्यवाद.",
    "budget-saved": "तुमचे अंदाजपत्रक जतन केले.", "budget-removed": "अंदाजपत्रक काढले.",
    "no-recorded-spend": "खर्च नोंदवलेला नाही", "upload-to-see-spending": "खर्च पाहण्यासाठी व्यवहार अपलोड करा.",
    "app-title": "SmartFinanceTracker — आर्थिक स्पष्टता",
    "brand-home": "SmartFinanceTracker मुख्यपृष्ठ", "main-navigation": "मुख्य नेव्हिगेशन",
    "your-profile": "तुमची प्रोफाइल", "choose-or-drop-csv": "CSV फाइल निवडा किंवा येथे टाका",
    "choose-bank-csv": "बँक CSV फाइल निवडा", "choose-insights-month": "विश्लेषणाचा महिना निवडा",
    "profile-description": "या ब्राउझरमध्ये दिसणारे नाव बदला. या डेमोसाठी खाते किंवा पेमेंट आवश्यक नाही.",
    "name": "नाव", "cancel": "रद्द करा", "save-name": "नाव जतन करा",
    "profile-local-note": "तुमचे नाव फक्त या ब्राउझरमध्ये जतन केले जाते.",
    "profile-saved": "तुमचे नाव या डिव्हाइसवर जतन केले आहे.",
    "read-aloud-unsupported": "हा ब्राउझर मजकूर मोठ्याने वाचण्यास समर्थन देत नाही.",
    "loading-activity": "अलीकडील हालचाली लोड होत आहेत…", "preparing-recommendations": "सूचना तयार होत आहेत…",
    "preparing-file": "फाइल तयार होत आहे…", "upload-progress": "CSV अपलोड प्रगती",
    "pie-description": "श्रेणीनुसार खर्चाचा डोनट चार्ट. बाजूच्या तक्त्यात अचूक रक्कम आणि टक्केवारी आहे.",
    "monthly-chart-title": "मासिक व्यवहारांची एकूण रक्कम",
    "bar-description": "मासिक जतन केलेल्या व्यवहारांचा बार चार्ट; बाजूच्या तक्त्यात अचूक रक्कम आहे.",
    "correct-category-for": "इसके लिए श्रेणी दुरुस्त करा", "unknown": "अज्ञात",
    "no-transaction-months": "व्यवहारांचे महिने नाहीत",
    "status-auto": "स्वयंचलित", "status-soft": "सुचवलेले", "status-unverified": "पडताळणी बाकी"
  },

  kn: {
    "spent-this-month": "ಈ ತಿಂಗಳ ಖರ್ಚು", "income": "ಆದಾಯ",
    "income-this-month": "ಈ ತಿಂಗಳು ಸ್ವೀಕರಿಸಲಾಗಿದೆ", "saved": "ಉಳಿತಾಯ",
    "percent-of-income": "ಆದಾಯದ", "no-income-this-month": "ಈ ತಿಂಗಳು ಆದಾಯ ದಾಖಲಾಗಿಲ್ಲ",
    "set-a-budget": "ಬಜೆಟ್ ಹೊಂದಿಸಿ",
    "of": "ನಲ್ಲಿ", "low-confidence": "ಕಡಿಮೆ ವಿಶ್ವಾಸ", "transaction-reason": "ವಹಿವಾಟು ವರ್ಗೀಕರಣದ ಕಾರಣ",
    "nav-caption": "ಹಣಕಾಸು", "nav-home": "ಮುಖಪುಟ", "nav-upload": "ಅಪ್‌ಲೋಡ್",
    "nav-review": "ಪರಿಶೀಲನೆ", "nav-history": "ವಹಿವಾಟುಗಳು", "nav-insights": "ಖರ್ಚಿನ ವಿಶ್ಲೇಷಣೆ",
    "nav-budgets": "ಬಜೆಟ್‌ಗಳು", "privacy": "ಗೌಪ್ಯತೆಗೆ ಆದ್ಯತೆ", "settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು", "demo-user": "ಡೆಮೊ ಬಳಕೆದಾರ",
    "home-title": "ಮುಖಪುಟ", "home-subtitle": "ನಿಮ್ಮ ಖರ್ಚು, ಬಜೆಟ್ ಮತ್ತು ಇತ್ತೀಚಿನ ವಹಿವಾಟುಗಳ ಸಾರಾಂಶ.",
    "upload-transactions": "ವಹಿವಾಟುಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ", "total-spent": "ಒಟ್ಟು ಖರ್ಚು", "latest-month": "ವಹಿವಾಟುಗಳಿರುವ ಇತ್ತೀಚಿನ ತಿಂಗಳಿಗಾಗಿ",
    "transactions": "ವಹಿವಾಟುಗಳು", "across-history": "ನಿಮ್ಮ ಸಂಪೂರ್ಣ ಇತಿಹಾಸದಲ್ಲಿ", "needs-review": "ಪರಿಶೀಲನೆ ಅಗತ್ಯ",
    "awaiting-confirmation": "ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿರುವ ವಹಿವಾಟುಗಳು", "latest-activity": "ಇತ್ತೀಚಿನ ಚಟುವಟಿಕೆ",
    "recent-transactions": "ಇತ್ತೀಚಿನ ವಹಿವಾಟುಗಳು", "view-all": "ಎಲ್ಲವನ್ನೂ ನೋಡಿ", "budget-status": "ಬಜೆಟ್‌ಗಳು",
    "based-on-transactions": "ಲಭ್ಯವಿರುವ ವಹಿವಾಟುಗಳನ್ನು ಆಧರಿಸಿದೆ", "recommendations": "ಸಲಹೆಗಳು",
    "recommendation-disclaimer": "ನಿಮ್ಮ ದಾಖಲಿಸಿದ ಖರ್ಚು ಮತ್ತು ಉಳಿಸಿದ ಬಜೆಟ್‌ಗಳನ್ನು ಆಧರಿಸಿದೆ. ಇವು ಯೋಜನಾ ಸಲಹೆಗಳು, ಖಾತರಿಯಲ್ಲ.",
    "upload-title": "ವಹಿವಾಟುಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ", "upload-subtitle": "CSV, Excel workbook ಅಥವಾ text-based PDF bank statement ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ವರ್ಗಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಸರಿಪಡಿಸಿ.",
    "drop-csv": "ನಿಮ್ಮ CSV ಅನ್ನು ಇಲ್ಲಿ ಬಿಡಿ", "or-choose-file": "ಅಥವಾ ನಿಮ್ಮ ಸಾಧನದಿಂದ ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ", "choose-csv": "CSV ಆಯ್ಕೆಮಾಡಿ",
    "csv-limit": "CSV ಮಾತ್ರ · ಗರಿಷ್ಠ 5 MB · 1,000 ವಹಿವಾಟುಗಳು", "match-columns": "ಕಾಲಮ್‌ಗಳನ್ನು ಹೊಂದಿಸಿ",
    "choose-columns": "ವಹಿವಾಟಿನ ವಿವರಗಳಿರುವ ಕಾಲಮ್‌ಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.", "data-stays-yours": "ನಿಮ್ಮ ಡೇಟಾ ನಿಮ್ಮದೇ.",
    "upload-privacy": "ದಿನಾಂಕ, ವಿವರಣೆ ಮತ್ತು ಮೊತ್ತ ಮಾತ್ರ ಉಳಿಸಲಾಗುತ್ತದೆ. ಹೇಳಿಕೆಯ ಇತರ ಕಾಲಮ್‌ಗಳನ್ನು ನಿರ್ಲಕ್ಷಿಸಲಾಗುತ್ತದೆ.",
    "download-sample": "ಮಾದರಿ ಬ್ಯಾಂಕ್ CSV ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ", "review-title": "ಪರಿಶೀಲನೆ ಪಟ್ಟಿ",
    "review-subtitle": "ಸೂಚಿಸಿದ ವರ್ಗಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ತಪ್ಪಿದ್ದರೆ ಸರಿಪಡಿಸಿ.", "transactions-to-review": "ಪರಿಶೀಲಿಸಬೇಕಾದ ವಹಿವಾಟುಗಳು",
    "loading-queue": "ಪರಿಶೀಲನೆ ಪಟ್ಟಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ…", "history-title": "ವಹಿವಾಟಿನ ಇತಿಹಾಸ",
    "history-subtitle": "ದಿನಾಂಕದ ಕ್ರಮದಲ್ಲಿರುವ ಎಲ್ಲಾ ಆಮದು ಮಾಡಿದ ವಹಿವಾಟುಗಳು.", "upload-csv": "ಸ್ಟೇಟ್‌ಮೆಂಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    "all-transactions": "ಎಲ್ಲಾ ವಹಿವಾಟುಗಳು", "loading-transactions": "ವಹಿವಾಟುಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…",
    "insights-title": "ಖರ್ಚಿನ ವಿಶ್ಲೇಷಣೆ", "insights-subtitle": "ವರ್ಗದ ಪಾಲು, ನಿಖರ ಮೊತ್ತ ಮತ್ತು ತಿಂಗಳ ಖರ್ಚಿನ ಪ್ರವೃತ್ತಿಗಳನ್ನು ನೋಡಿ.",
    "month": "ತಿಂಗಳು", "spending-category": "ವರ್ಗದ ಪ್ರಕಾರ ಖರ್ಚು", "category-share-note": "ಪ್ರತಿ ತುಂಡು ಮಾಸಿಕ ಖರ್ಚಿನಲ್ಲಿ ಈ ವರ್ಗದ ಪಾಲನ್ನು ತೋರಿಸುತ್ತದೆ.",
    "loading-category-totals": "ವರ್ಗದ ಮೊತ್ತಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…", "monthly-spending": "ಮಾಸಿಕ ಖರ್ಚು",
    "monthly-trend-note": "ಲಭ್ಯವಿರುವ ತಿಂಗಳ ಒಟ್ಟು ವಹಿವಾಟುಗಳನ್ನು ಹೋಲಿಸಿ.", "loading-monthly-totals": "ಮಾಸಿಕ ಮೊತ್ತಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…",
    "budgets-title": "ಬಜೆಟ್‌ಗಳು", "budgets-subtitle": "ವರ್ಗದ ಮಿತಿಯನ್ನು ಹೊಂದಿಸಿ ಮತ್ತು ಖರ್ಚನ್ನು ಪರಿಶೀಲಿಸಿ.", "create-budget": "ಬಜೆಟ್ ರಚಿಸಿ ಅಥವಾ ನವೀಕರಿಸಿ",
    "footer-accessibility": "ಸ್ಪಷ್ಟ, ಪಠ್ಯ-ಆಧಾರಿತ ಬಳಕೆ. ಧ್ವನಿ ಅಗತ್ಯವಿಲ್ಲ. ಈ ಡೆಮೊದಲ್ಲಿ ಪಾವತಿಸಿದ ವೈಶಿಷ್ಟ್ಯಗಳಿಲ್ಲ.",
    "demo-workspace": "ಡೆಮೊ ಕಾರ್ಯಕ್ಷೇತ್ರ", "settings-title": "ಪ್ರವೇಶಸಾಧ್ಯತೆ ಮತ್ತು ಭಾಷೆ",
    "settings-description": "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ SmartFinanceTracker ಹೇಗೆ ಕಾಣಬೇಕು ಮತ್ತು ಓದಬೇಕು ಎಂದು ಆಯ್ಕೆಮಾಡಿ.", "close": "ಮುಚ್ಚಿ",
    "close-settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಮುಚ್ಚಿ", "language": "ಭಾಷೆ", "display-options": "ಪ್ರದರ್ಶನ ಆಯ್ಕೆಗಳು",
    "high-contrast": "ಹೆಚ್ಚಿನ ಕಾಂಟ್ರಾಸ್ಟ್", "high-contrast-help": "ಓದಲು ಸ್ಪಷ್ಟವಾದ ಬಣ್ಣಗಳು ಮತ್ತು ಅಂಚುಗಳನ್ನು ಬಳಸಿ.",
    "simple-mode": "ಸರಳ ಮೋಡ್", "simple-mode-help": "ಅಲಂಕಾರವನ್ನು ಕಡಿಮೆ ಮಾಡಿ ಪ್ರಮುಖ ಮಾಹಿತಿಗೆ ಒತ್ತು ನೀಡಿ.", "text-size": "ಪಠ್ಯದ ಗಾತ್ರ",
    "decrease-text": "ಪಠ್ಯವನ್ನು ಚಿಕ್ಕದಾಗಿಸಿ", "increase-text": "ಪಠ್ಯವನ್ನು ದೊಡ್ಡದಾಗಿಸಿ", "reset": "ಮರುಹೊಂದಿಸಿ",
    "read-aloud": "ಗಟ್ಟಿಯಾಗಿ ಓದಿ", "read-aloud-help": "ಕೇಳಲು ಪುಟದ ಪಠ್ಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
    "settings-local-note": "ನಿಮ್ಮ ಆಯ್ಕೆಗಳು ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಮಾತ್ರ ಉಳಿಯುತ್ತವೆ.",
    "category": "ವರ್ಗ", "amount": "ಮೊತ್ತ", "share": "ಪಾಲು", "month-heading": "ತಿಂಗಳು", "total": "ಒಟ್ಟು",
    "no-transaction-data": "ಇನ್ನೂ ವಹಿವಾಟಿನ ಡೇಟಾ ಇಲ್ಲ", "period-spend": "ಮಾಸಿಕ ಖರ್ಚು", "budget-limit": "ಬಜೆಟ್ ಮಿತಿ",
    "over-budget": "ಬಜೆಟ್ ಮೀರಿದೆ", "within-budget": "ಬಜೆಟ್ ಮಿತಿಯೊಳಗೆ", "save-goal": "10% ಖರ್ಚು ಕಡಿತದ ಸಲಹೆ",
    "based-on-category": "ಹೆಚ್ಚಿನ ವರ್ಗಾವಣೆ-ಅಲ್ಲದ ಖರ್ಚಿನ ವರ್ಗವನ್ನು ಆಧರಿಸಿದೆ.",
    "no-transaction-month": "ವಹಿವಾಟಿನ ತಿಂಗಳು ಲಭ್ಯವಿಲ್ಲ",
    "weekly-only-note": "ಸಾಪ್ತಾಹಿಕ ಬಜೆಟ್‌ಗಳು ಮಾತ್ರ ಉಳಿಸಲಾಗಿದೆ. ಮಾಸಿಕ ಖರ್ಚನ್ನು ಸಾಪ್ತಾಹಿಕ ಮಿತಿಯೊಂದಿಗೆ ನಿಖರವಾಗಿ ಹೋಲಿಸಲಾಗುವುದಿಲ್ಲ.",
    "no-budgets-note": "ಇನ್ನೂ ಬಜೆಟ್ ಇಲ್ಲ. ವರ್ಗದ ಖರ್ಚಿಗೆ ಮಿತಿ ಹೊಂದಿಸಲು ಒಂದನ್ನು ರಚಿಸಿ.",
    "category-spend-was": "ಈ ತಿಂಗಳ ದಾಖಲಿಸಿದ ಖರ್ಚು:",
    "ten-percent-example": "10% ಕಡಿತವು ಸುಮಾರು",
    "monthly-budget-exceeded": "ದಾಖಲಿಸಿದ ಖರ್ಚು ಮಾಸಿಕ ಮಿತಿಗಿಂತ ಹೆಚ್ಚಾಗಿದೆ:",
    "no-recommendations": "ಉಳಿಸಿದ ಬಜೆಟ್‌ಗಳು ಮಿತಿಯೊಳಗಿವೆ ಮತ್ತು ಇನ್ನೊಂದು ಸಲಹೆಗೆ ಸಾಕಷ್ಟು ವರ್ಗದ ಡೇಟಾ ಇಲ್ಲ.",
    "no-recommendations-data": "ಖರ್ಚಿನ ಆಧಾರದ ಸಲಹೆ ಪಡೆಯಲು ವಹಿವಾಟುಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    "recommendation-method": "ಅಂದಾಜುಗಳು ಉಳಿಸಿದ ವಹಿವಾಟುಗಳನ್ನು ಮಾತ್ರ ಬಳಸುತ್ತವೆ. ಇವು ಯೋಜನಾ ಉದಾಹರಣೆಗಳು, ಹಣಕಾಸು ಮುನ್ಸೂಚನೆಗಳಲ್ಲ.",
    "category-breakdown-caption": "ಮೊತ್ತ ಮತ್ತು ಒಟ್ಟು ಪಾಲಿನೊಂದಿಗೆ ಮಾಸಿಕ ವರ್ಗವಾರು ಖರ್ಚು.",
    "monthly-breakdown-caption": "ಲಭ್ಯವಿರುವ ಪ್ರತಿ ತಿಂಗಳ ದಾಖಲಿಸಿದ ಒಟ್ಟು ಖರ್ಚು.",
    "date-column": "ದಿನಾಂಕ ಕಾಲಮ್", "description-column": "ವಿವರಣೆ ಕಾಲಮ್", "amount-column": "ಮೊತ್ತದ ಕಾಲಮ್",
    "debit-column": "ಡೆಬಿಟ್ ಕಾಲಮ್", "credit-column": "ಕ್ರೆಡಿಟ್ ಕಾಲಮ್",
    "mapping-hint": "ದಿನಾಂಕ ಮತ್ತು ವಿವರಣೆ ಅಗತ್ಯ. ಮೊತ್ತ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಡೆಬಿಟ್ ಮತ್ತು/ಅಥವಾ ಕ್ರೆಡಿಟ್ ಆಯ್ಕೆಮಾಡಿ.",
    "retry-mapping": "ಈ ಕಾಲಮ್‌ಗಳೊಂದಿಗೆ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "limit": "ಮಿತಿ", "inr": "(INR)",
    "reset-period": "ಮರುಹೊಂದಿಸುವ ಅವಧಿ", "monthly": "ತಿಂಗಳಿಗೆ", "weekly": "ವಾರಕ್ಕೆ", "save-budget": "ಬಜೆಟ್ ಉಳಿಸಿ",
    "budget-progress": "ಬಜೆಟ್ ಪ್ರಗತಿ", "loading-budgets": "ನಿಮ್ಮ ಬಜೆಟ್‌ಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…",
    "items": "ಐಟಂಗಳು", "budgets-count": "ಬಜೆಟ್‌ಗಳು", "budget-period-limit": "ಮಿತಿ", "budget-delete-label": "ಬಜೆಟ್ ಅಳಿಸಿ",
    "your-finances": "ನಿಮ್ಮ ಹಣಕಾಸು", "category-food": "ಆಹಾರ ಮತ್ತು ಊಟ", "category-transport": "ಸಾರಿಗೆ",
    "category-shopping": "ಖರೀದಿ", "category-bills": "ಬಿಲ್‌ಗಳು", "category-entertainment": "ಮನರಂಜನೆ",
    "category-transfer": "ವರ್ಗಾವಣೆ",     "category-health": "ಆರೋಗ್ಯ", "category-other": "ಇತರೆ",
    "choose-category": "ವರ್ಗ ಆಯ್ಕೆಮಾಡಿ",
    "confirm-transfer-category": "ಸಂಭಾವ್ಯ ವರ್ಗಾವಣೆ — ವರ್ಗಾವಣೆಯನ್ನು ದೃಢೀಕರಿಸಿ ಅಥವಾ ಸರಿಯಾದ ವರ್ಗವನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
    "uncategorized": "ವರ್ಗೀಕರಿಸದ", "save": "ಉಳಿಸಿ",
    "your-choice": "ನಿಮ್ಮ ಆಯ್ಕೆ", "status": "ಸ್ಥಿತಿ", "description": "ವಿವರಣೆ", "date": "ದಿನಾಂಕ",
    "confidence": "ವಿಶ್ವಾಸ", "all-caught-up": "ಎಲ್ಲಾ ವಹಿವಾಟುಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ಹೊಸ ಸಲಹೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
    "no-transactions-upload": "ಇನ್ನೂ ವಹಿವಾಟುಗಳಿಲ್ಲ. ಪ್ರಾರಂಭಿಸಲು ಬ್ಯಾಂಕ್ CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    "history-empty": "ನಿಮ್ಮ ಇತಿಹಾಸ ಸಿದ್ಧವಾಗಿದೆ. ವಹಿವಾಟು ಸೇರಿಸಲು CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    "budget-empty": "ಇನ್ನೂ ಬಜೆಟ್ ಇಲ್ಲ. ನಿಮ್ಮ ಗುರಿಗಳಿಗೆ ರೂಪ ನೀಡಲು ಒಂದನ್ನು ರಚಿಸಿ.",
    "save-category": "ವರ್ಗ ಉಳಿಸಲಾಗಿದೆ. SmartFinanceTracker ಕಲಿಯಲು ಸಹಾಯ ಮಾಡಿದ್ದಕ್ಕಾಗಿ ಧನ್ಯವಾದಗಳು.",
    "budget-saved": "ನಿಮ್ಮ ಬಜೆಟ್ ಉಳಿಸಲಾಗಿದೆ.", "budget-removed": "ಬಜೆಟ್ ತೆಗೆದುಹಾಕಲಾಗಿದೆ.",
    "no-recorded-spend": "ಖರ್ಚು ದಾಖಲಾಗಿಲ್ಲ", "upload-to-see-spending": "ಖರ್ಚು ನೋಡಲು ವಹಿವಾಟುಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    "app-title": "SmartFinanceTracker — ಹಣಕಾಸಿನ ಸ್ಪಷ್ಟತೆ",
    "brand-home": "SmartFinanceTracker ಮುಖಪುಟ", "main-navigation": "ಮುಖ್ಯ ನ್ಯಾವಿಗೇಶನ್",
    "your-profile": "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್", "choose-or-drop-csv": "CSV ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಇಲ್ಲಿ ಬಿಡಿ",
    "choose-bank-csv": "ಬ್ಯಾಂಕ್ CSV ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ", "choose-insights-month": "ವಿಶ್ಲೇಷಣೆಯ ತಿಂಗಳು ಆಯ್ಕೆಮಾಡಿ",
    "profile-description": "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ತೋರಿಸುವ ಹೆಸರನ್ನು ಬದಲಾಯಿಸಿ. ಈ ಡೆಮೊಗೆ ಖಾತೆ ಅಥವಾ ಪಾವತಿ ಅಗತ್ಯವಿಲ್ಲ.",
    "name": "ಹೆಸರು", "cancel": "ರದ್ದುಮಾಡಿ", "save-name": "ಹೆಸರನ್ನು ಉಳಿಸಿ",
    "profile-local-note": "ನಿಮ್ಮ ಹೆಸರು ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಮಾತ್ರ ಉಳಿಸಲಾಗುತ್ತದೆ.",
    "profile-saved": "ನಿಮ್ಮ ಹೆಸರನ್ನು ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.",
    "read-aloud-unsupported": "ಈ ಬ್ರೌಸರ್ ಪಠ್ಯದಿಂದ ಧ್ವನಿ ಸೌಲಭ್ಯವನ್ನು ಬೆಂಬಲಿಸುವುದಿಲ್ಲ.",
    "loading-activity": "ಚಟುವಟಿಕೆ ಲೋಡ್ ಆಗುತ್ತಿದೆ…", "preparing-recommendations": "ಸಲಹೆಗಳು ಸಿದ್ಧವಾಗುತ್ತಿವೆ…",
    "preparing-file": "ಫೈಲ್ ಸಿದ್ಧವಾಗುತ್ತಿದೆ…", "upload-progress": "CSV ಅಪ್‌ಲೋಡ್ ಪ್ರಗತಿ",
    "pie-description": "ವರ್ಗದ ಖರ್ಚಿನ ಡೋನಟ್ ಚಾರ್ಟ್. ಪಕ್ಕದ ಪಟ್ಟಿಯಲ್ಲಿ ನಿಖರ ಮೊತ್ತ ಮತ್ತು ಶೇಕಡಾವಾರುಗಳಿವೆ.",
    "monthly-chart-title": "ಮಾಸಿಕ ವಹಿವಾಟಿನ ಮೊತ್ತಗಳು",
    "bar-description": "ಮಾಸಿಕ ಉಳಿಸಿದ ವಹಿವಾಟಿನ ಬಾರ್ ಚಾರ್ಟ್; ಪಕ್ಕದ ಪಟ್ಟಿಯಲ್ಲಿ ನಿಖರ ಮೊತ್ತಗಳಿವೆ.",
    "correct-category-for": "ಇದಕ್ಕೆ ವರ್ಗವನ್ನು ಸರಿಪಡಿಸಿ", "unknown": "ಅಜ್ಞಾತ",
    "no-transaction-months": "ವಹಿವಾಟಿನ ತಿಂಗಳುಗಳಿಲ್ಲ",
    "status-auto": "ಸ್ವಯಂಚಾಲಿತ", "status-soft": "ಸೂಚಿಸಿದ", "status-unverified": "ಪರಿಶೀಲಿಸದ"
  },

  te: {
    "spent-this-month": "ఈ నెల ఖర్చు", "income": "ఆదాయం",
    "income-this-month": "ఈ నెల అందినది", "saved": "మిగులు",
    "percent-of-income": "ఆదాయంలో", "no-income-this-month": "ఈ నెల ఆదాయం నమోదు కాలేదు",
    "set-a-budget": "బడ్జెట్ సెట్ చేయండి",
    "of": "లో", "low-confidence": "తక్కువ విశ్వాసం", "transaction-reason": "లావాదేవీ వర్గీకరణ కారణం",
    "nav-caption": "ఆర్థికాలు", "nav-home": "హోమ్", "nav-upload": "అప్‌లోడ్",
    "nav-review": "సమీక్ష", "nav-history": "లావాదేవీలు", "nav-insights": "ఖర్చుల విశ్లేషణ",
    "nav-budgets": "బడ్జెట్లు", "privacy": "గోప్యతకు ప్రాధాన్యం", "settings": "సెట్టింగ్‌లు", "demo-user": "డెమో వినియోగదారు",
    "home-title": "హోమ్", "home-subtitle": "మీ ఖర్చులు, బడ్జెట్లు మరియు ఇటీవలి లావాదేవీల సారాంశం.",
    "upload-transactions": "లావాదేవీలను అప్‌లోడ్ చేయండి", "total-spent": "మొత్తం ఖర్చు", "latest-month": "లావాదేవీలు ఉన్న తాజా నెలకు",
    "transactions": "లావాదేవీలు", "across-history": "మీ మొత్తం చరిత్రలో", "needs-review": "సమీక్ష అవసరం",
    "awaiting-confirmation": "నిర్ధారణ కోసం వేచి ఉన్న లావాదేవీలు", "latest-activity": "ఇటీవలి కార్యకలాపాలు",
    "recent-transactions": "ఇటీవలి లావాదేవీలు", "view-all": "అన్నీ చూడండి", "budget-status": "బడ్జెట్లు",
    "based-on-transactions": "అందుబాటులో ఉన్న లావాదేవీల ఆధారంగా", "recommendations": "సిఫార్సులు",
    "recommendation-disclaimer": "మీరు నమోదు చేసిన ఖర్చులు, సేవ్ చేసిన బడ్జెట్ల ఆధారంగా. ఇవి ప్రణాళిక సూచనలు మాత్రమే, హామీలు కావు.",
    "upload-title": "లావాదేవీలను అప్‌లోడ్ చేయండి", "upload-subtitle": "CSV, Excel workbook లేదా text-based PDF bank statement అప్‌లోడ్ చేయండి. Categories తనిఖీ చేసి సరిచేయండి.",
    "drop-csv": "మీ CSVని ఇక్కడ వదలండి", "or-choose-file": "లేదా మీ పరికరం నుంచి ఫైల్ ఎంచుకోండి", "choose-csv": "CSV ఎంచుకోండి",
    "csv-limit": "CSV మాత్రమే · గరిష్టంగా 5 MB · 1,000 లావాదేవీలు", "match-columns": "కాలమ్‌లను సరిపోల్చండి",
    "choose-columns": "మీ లావాదేవీ వివరాలున్న కాలమ్‌లను ఎంచుకోండి.", "data-stays-yours": "మీ డేటా మీ వద్దే ఉంటుంది.",
    "upload-privacy": "తేదీ, వివరణ, మొత్తం మాత్రమే సేవ్ అవుతాయి. స్టేట్‌మెంట్‌లోని ఇతర కాలమ్‌లు పట్టించుకోబడవు.",
    "download-sample": "నమూనా బ్యాంక్ CSVని డౌన్‌లోడ్ చేయండి", "review-title": "సమీక్ష జాబితా",
    "review-subtitle": "సూచించిన వర్గాలను తనిఖీ చేసి తప్పుగా ఉంటే సరిచేయండి.", "transactions-to-review": "సమీక్షించాల్సిన లావాదేవీలు",
    "loading-queue": "సమీక్ష జాబితా లోడ్ అవుతోంది…", "history-title": "లావాదేవీల చరిత్ర",
    "history-subtitle": "తేదీ క్రమంలో దిగుమతి చేసిన అన్ని లావాదేవీలు.", "upload-csv": "స్టేట్‌మెంట్ అప్‌లోడ్ చేయండి",
    "all-transactions": "అన్ని లావాదేవీలు", "loading-transactions": "లావాదేవీలు లోడ్ అవుతున్నాయి…",
    "insights-title": "ఖర్చుల విశ్లేషణ", "insights-subtitle": "వర్గాల వాటాలు, ఖచ్చితమైన మొత్తాలు, నెలవారీ ఖర్చు ధోరణులను చూడండి.",
    "month": "నెల", "spending-category": "వర్గం వారీగా ఖర్చు", "category-share-note": "ప్రతి భాగం నెలవారీ ఖర్చులో ఈ వర్గం వాటాను చూపుతుంది.",
    "loading-category-totals": "వర్గాల మొత్తాలు లోడ్ అవుతున్నాయి…", "monthly-spending": "నెలవారీ ఖర్చు",
    "monthly-trend-note": "అందుబాటులో ఉన్న నెలల మొత్తం లావాదేవీలను పోల్చండి.", "loading-monthly-totals": "నెలవారీ మొత్తాలు లోడ్ అవుతున్నాయి…",
    "budgets-title": "బడ్జెట్లు", "budgets-subtitle": "వర్గానికి పరిమితి సెట్ చేసి ఖర్చును తనిఖీ చేయండి.", "create-budget": "బడ్జెట్ సృష్టించండి లేదా నవీకరించండి",
    "footer-accessibility": "స్పష్టమైన, పాఠ్య-ఆధారిత వినియోగం. ధ్వని అవసరం లేదు. ఈ డెమోలో చెల్లింపు ఫీచర్లు లేవు.",
    "demo-workspace": "డెమో వర్క్‌స్పేస్", "settings-title": "అందుబాటు మరియు భాష",
    "settings-description": "ఈ బ్రౌజర్‌లో SmartFinanceTracker రూపం, పఠన విధానాన్ని ఎంచుకోండి.", "close": "మూసివేయి",
    "close-settings": "సెట్టింగ్‌లను మూసివేయి", "language": "భాష", "display-options": "ప్రదర్శన ఎంపికలు",
    "high-contrast": "అధిక కాంట్రాస్ట్", "high-contrast-help": "చదవడానికి స్పష్టమైన రంగులు, అంచులను ఉపయోగించండి.",
    "simple-mode": "సరళ మోడ్", "simple-mode-help": "అలంకారాన్ని తగ్గించి ముఖ్యమైన సమాచారానికి ప్రాధాన్యం ఇవ్వండి.", "text-size": "పాఠ్య పరిమాణం",
    "decrease-text": "పాఠ్యాన్ని చిన్నదిగా చేయండి", "increase-text": "పాఠ్యాన్ని పెద్దదిగా చేయండి", "reset": "రీసెట్",
    "read-aloud": "చదివి వినిపించు", "read-aloud-help": "వినడానికి పేజీలోని పాఠ్యాన్ని ఎంచుకోండి.",
    "settings-local-note": "మీ ఎంపికలు ఈ బ్రౌజర్‌లో మాత్రమే సేవ్ అవుతాయి.",
    "category": "వర్గం", "amount": "మొత్తం", "share": "వాటా", "month-heading": "నెల", "total": "మొత్తం",
    "no-transaction-data": "ఇంకా లావాదేవీ డేటా లేదు", "period-spend": "నెలవారీ ఖర్చు", "budget-limit": "బడ్జెట్ పరిమితి",
    "over-budget": "బడ్జెట్ మించిపోయింది", "within-budget": "బడ్జెట్ పరిధిలో", "save-goal": "10% ఖర్చు తగ్గింపు సూచన",
    "based-on-category": "అత్యధిక బదిలీయేతర ఖర్చు వర్గం ఆధారంగా.",
    "no-transaction-month": "లావాదేవీల నెల అందుబాటులో లేదు",
    "weekly-only-note": "వారపు బడ్జెట్లు మాత్రమే సేవ్ అయ్యాయి. నెలవారీ ఖర్చును వారపు పరిమితితో ఖచ్చితంగా పోల్చలేము.",
    "no-budgets-note": "ఇంకా బడ్జెట్లు లేవు. వర్గపు ఖర్చుకు పరిమితి పెట్టడానికి ఒకటి సృష్టించండి.",
    "category-spend-was": "ఈ నెలలో నమోదైన ఖర్చు:",
    "ten-percent-example": "10% తగ్గింపు సుమారుగా",
    "monthly-budget-exceeded": "నమోదైన ఖర్చు నెలవారీ పరిమితిని మించింది:",
    "no-recommendations": "మీ సేవ్ చేసిన బడ్జెట్లు పరిమితుల్లో ఉన్నాయి; మరొక సూచనకు సరిపడా వర్గ డేటా లేదు.",
    "no-recommendations-data": "ఖర్చు ఆధారిత సిఫార్సుల కోసం లావాదేవీలను అప్‌లోడ్ చేయండి.",
    "recommendation-method": "అంచనాలు సేవ్ చేసిన లావాదేవీలను మాత్రమే ఉపయోగిస్తాయి. ఇవి ప్రణాళిక ఉదాహరణలు, ఆర్థిక అంచనాలు కావు.",
    "category-breakdown-caption": "నెలవారీ వర్గాల ఖర్చు, మొత్తం మరియు వాటాతో.",
    "monthly-breakdown-caption": "అందుబాటులో ఉన్న ప్రతి నెలలో నమోదైన మొత్తం ఖర్చు.",
    "date-column": "తేదీ కాలమ్", "description-column": "వివరణ కాలమ్", "amount-column": "మొత్తం కాలమ్",
    "debit-column": "డెబిట్ కాలమ్", "credit-column": "క్రెడిట్ కాలమ్",
    "mapping-hint": "తేదీ, వివరణ అవసరం. మొత్తం ఎంచుకోండి లేదా డెబిట్ మరియు/లేదా క్రెడిట్ ఎంచుకోండి.",
    "retry-mapping": "ఈ కాలమ్‌లతో మళ్లీ ప్రయత్నించండి", "limit": "పరిమితి", "inr": "(INR)",
    "reset-period": "రీసెట్ వ్యవధి", "monthly": "నెలవారీ", "weekly": "వారపు", "save-budget": "బడ్జెట్ సేవ్ చేయండి",
    "budget-progress": "బడ్జెట్ పురోగతి", "loading-budgets": "మీ బడ్జెట్లు లోడ్ అవుతున్నాయి…",
    "items": "అంశాలు", "budgets-count": "బడ్జెట్లు", "budget-period-limit": "పరిమితి", "budget-delete-label": "బడ్జెట్ తొలగించండి",
    "your-finances": "మీ ఆర్థికాలు", "category-food": "ఆహారం మరియు భోజనం", "category-transport": "రవాణా",
    "category-shopping": "షాపింగ్", "category-bills": "బిల్లులు", "category-entertainment": "వినోదం",
    "category-transfer": "బదిలీ",     "category-health": "ఆరోగ్యం", "category-other": "ఇతర",
    "choose-category": "వర్గాన్ని ఎంచుకోండి",
    "confirm-transfer-category": "బదిలీ అయ్యి ఉండవచ్చు — బదిలీని నిర్ధారించండి లేదా సరైన వర్గాన్ని ఎంచుకోండి.",
    "uncategorized": "వర్గీకరించనిది", "save": "సేవ్ చేయండి",
    "your-choice": "మీ ఎంపిక", "status": "స్థితి", "description": "వివరణ", "date": "తేదీ",
    "confidence": "నమ్మకం", "all-caught-up": "అన్ని లావాదేవీలు సమీక్షించబడ్డాయి. కొత్త సూచనలు ఇక్కడ కనిపిస్తాయి.",
    "no-transactions-upload": "ఇంకా లావాదేవీలు లేవు. ప్రారంభించడానికి బ్యాంక్ CSV అప్‌లోడ్ చేయండి.",
    "history-empty": "మీ చరిత్ర సిద్ధంగా ఉంది. లావాదేవీలు జోడించడానికి CSV అప్‌లోడ్ చేయండి.",
    "budget-empty": "ఇంకా బడ్జెట్లు లేవు. మీ లక్ష్యాలకు రూపం ఇవ్వడానికి ఒకటి సృష్టించండి.",
    "save-category": "వర్గం సేవ్ చేయబడింది. SmartFinanceTracker నేర్చుకోవడంలో సహాయానికి ధన్యవాదాలు.",
    "budget-saved": "మీ బడ్జెట్ సేవ్ చేయబడింది.", "budget-removed": "బడ్జెట్ తొలగించబడింది.",
    "no-recorded-spend": "ఖర్చు నమోదు కాలేదు", "upload-to-see-spending": "ఖర్చు చూడటానికి లావాదేవీలను అప్‌లోడ్ చేయండి.",
    "app-title": "SmartFinanceTracker — ఆర్థిక స్పష్టత",
    "brand-home": "SmartFinanceTracker హోమ్", "main-navigation": "ప్రధాన నావిగేషన్",
    "your-profile": "మీ ప్రొఫైల్", "choose-or-drop-csv": "CSV ఫైల్ ఎంచుకోండి లేదా ఇక్కడ వదలండి",
    "choose-bank-csv": "బ్యాంక్ CSV ఫైల్ ఎంచుకోండి", "choose-insights-month": "విశ్లేషణ నెలను ఎంచుకోండి",
    "profile-description": "ఈ బ్రౌజర్‌లో చూపే పేరును మార్చండి. ఈ డెమోకు ఖాతా లేదా చెల్లింపు అవసరం లేదు.",
    "name": "పేరు", "cancel": "రద్దు చేయండి", "save-name": "పేరును సేవ్ చేయండి",
    "profile-local-note": "మీ పేరు ఈ బ్రౌజర్‌లో మాత్రమే సేవ్ అవుతుంది.",
    "profile-saved": "మీ పేరు ఈ పరికరంలో సేవ్ చేయబడింది.",
    "read-aloud-unsupported": "ఈ బ్రౌజర్ పాఠ్యాన్ని చదివి వినిపించడాన్ని మద్దతు ఇవ్వదు.",
    "loading-activity": "మీ కార్యకలాపం లోడ్ అవుతోంది…", "preparing-recommendations": "సిఫార్సులు సిద్ధమవుతున్నాయి…",
    "preparing-file": "ఫైల్ సిద్ధమవుతోంది…", "upload-progress": "CSV అప్‌లోడ్ పురోగతి",
    "pie-description": "వర్గాల ఖర్చు డోనట్ చార్ట్. పక్కనున్న పట్టికలో ఖచ్చితమైన మొత్తాలు, శాతాలు ఉన్నాయి.",
    "monthly-chart-title": "నెలవారీ లావాదేవీల మొత్తాలు",
    "bar-description": "నెలవారీ సేవ్ చేసిన లావాదేవీల బార్ చార్ట్; పక్క పట్టికలో ఖచ్చితమైన మొత్తాలు ఉన్నాయి.",
    "correct-category-for": "దీని వర్గాన్ని సరిచేయండి", "unknown": "తెలియదు",
    "no-transaction-months": "లావాదేవీల నెలలు లేవు",
    "status-auto": "ఆటో", "status-soft": "సూచించినది", "status-unverified": "ధృవీకరించనిది"
  }
};

function i18nLanguage(langCode) {
  return Object.hasOwn(i18n, langCode) ? langCode : "en";
}

function t(key) {
  return i18n[state.language]?.[key] ?? i18n.en[key] ?? key;
}

function localizedCategoryName(name) {
  const keys = {
    "food & dining": "category-food",
    transport: "category-transport",
    shopping: "category-shopping",
    bills: "category-bills",
    entertainment: "category-entertainment",
    transfer: "category-transfer",
    health: "category-health",
    other: "category-other",
    income: "income"
  };
  return t(keys[String(name || "").toLowerCase()] || "") || name;
}

function localizedStatus(status) {
  const normalized = String(status || "").toLowerCase();
  const key = `status-${normalized}`;
  return Object.hasOwn(i18n.en, key) ? t(key) : t("unknown");
}

function locale() {
  return {
    en: "en-IN",
    hi: "hi-IN",
    mr: "mr-IN",
    kn: "kn-IN",
    te: "te-IN"
  }[state.language];
}

function changeLanguage(langCode) {
  state.language = i18nLanguage(langCode);
  localStorage.setItem("sft-language", state.language);
  document.documentElement.lang = state.language;

  $$("[data-i18n]").forEach(element => {
    element.textContent = t(element.dataset.i18n);
  });

  $$("[data-i18n-aria]").forEach(element => {
    element.setAttribute("aria-label", t(element.dataset.i18nAria));
  });

  document.title = t("app-title");
  const selector = $("#language-select");
  if (selector) selector.value = state.language;

  const currentSection = $("#current-section");
  const activeNav = $(`.nav-link[data-screen="${state.screen}"] [data-i18n]`);
  if (currentSection && activeNav) currentSection.textContent = activeNav.textContent;

  announce(state.language === "en" ? "Language set to English." : "Language updated.");
}

function applySavedPreferences() {
  document.body.classList.toggle("mode-simple", state.isSimpleMode);
  document.body.classList.toggle("theme-high-contrast", state.isHighContrast);
  document.documentElement.style.fontSize = `${state.fontSize}%`;
  $("#contrast-toggle").checked = state.isHighContrast;
  $("#simple-toggle").checked = state.isSimpleMode;
  $("#font-size-label").textContent = `${state.fontSize}%`;
  changeLanguage(state.language);
}

/* ==========================================================================
   REST API
   ========================================================================== */

async function request(path, options = {}) {
  let response;
  let raw;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);
  const method = String(options.method || "GET").toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method)
      && (!state.csrfHeaderName || !state.csrfToken)) {
    await loadCsrfToken(true);
  }
  const headers = {
    ...(options.body instanceof FormData
      ? {}
      : { Accept: "application/json" }),
    ...options.headers
  };

  if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method) &&
      state.csrfHeaderName && state.csrfToken) {
    headers[state.csrfHeaderName] = state.csrfToken;
  }

  try {
    response = await fetch(
      `${API_BASE_URL}${path}`,
      {
        ...options,
        credentials: "same-origin",
        signal: options.signal || controller.signal,
        headers
      }
    );
    raw = await response.text();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("The request timed out. Check that SmartFinanceTracker is running, then try again.");
    }
    throw new Error(
      "Cannot connect to SmartFinanceTracker. Refresh the page and make sure the app is running."
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  let body = null;

  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      body = { message: raw };
    }
  }

  if (!response.ok) {
    if (response.status === 403 && !options._csrfRetried
        && /verification failed|csrf|token/i.test(body?.message || "")) {
      state.csrfHeaderName = "";
      state.csrfToken = "";
      await loadCsrfToken(true);
      const retryOptions = { ...options, _csrfRetried: true };
      delete retryOptions.signal;
      return request(path, retryOptions);
    }
    if (response.status === 401 && state.authUser) {
      window.location.reload();
    }
    throw new Error(
      body?.message ||
      body?.error ||
      `Request failed with HTTP ${response.status}`
    );
  }

  return body;
}

function loadCsrfToken(refresh = false) {
  if (state.csrfPromise) return state.csrfPromise;
  if (!refresh && state.csrfToken) return Promise.resolve();
  state.csrfPromise = request("/auth/csrf")
    .then(token => {
      state.csrfHeaderName = token.headerName;
      state.csrfToken = token.token;
    })
    .finally(() => {
      state.csrfPromise = null;
    });
  return state.csrfPromise;
}

function setAuthMode(mode) {
  state.authMode = mode;
  const registering = mode === "register";
  $("#auth-name-label").hidden = !registering;
  $("#auth-name").hidden = !registering;
  $("#auth-name").required = registering;
  $("#auth-password-hint").hidden = !registering;
  $("#auth-password").autocomplete = registering ? "new-password" : "current-password";
  $("#auth-password").minLength = registering ? 8 : 0;
  $("#auth-title").textContent = registering ? "Create your account" : "Welcome back";
  $("#auth-description").textContent = registering
    ? "Create an account to track your transactions and budgets."
    : "Sign in to your private finance workspace.";
  $("#auth-submit").textContent = registering ? "Create account" : "Sign in";
  $("#auth-switch-copy").textContent = registering ? "Already have an account?" : "New to SmartFinanceTracker?";
  $("#auth-mode-toggle").textContent = registering ? "Sign in" : "Create account";
  $("#auth-error").hidden = true;
  $("#auth-error").textContent = "";
}

function showAuthenticatedApp(user) {
  state.authUser = user;
  $("#profile-name").textContent = user.name;
  $("#sidebar-name").textContent = user.name;
  $("#sidebar-avatar").textContent = user.name.trim().charAt(0).toUpperCase() || "?";
  $("#profile-avatar").textContent = user.name.trim().charAt(0).toUpperCase() || "?";
  $("#profile-name-input").value = user.name;
  $("#profile-email").value = user.email;
  $("#auth-screen").hidden = true;
  $("#app-shell").hidden = false;
  setScreen("home");
}

async function initializeAuthentication() {
  setAuthMode("login");
  $("#auth-mode-toggle").addEventListener("click", () => {
    setAuthMode(state.authMode === "login" ? "register" : "login");
  });
  $("#auth-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const name = $("#auth-name").value.trim();
    const email = $("#auth-email").value.trim();
    const password = $("#auth-password").value;
    const errorBox = $("#auth-error");
    const submitButton = $("#auth-submit");
    errorBox.hidden = true;
    submitButton.disabled = true;

    try {
      await loadCsrfToken();
      const payload = { email, password };
      if (state.authMode === "register") payload.name = name;
      const user = await request(`/auth/${state.authMode === "register" ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      state.csrfHeaderName = "";
      state.csrfToken = "";
      await loadCsrfToken();
      showAuthenticatedApp(user);
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      submitButton.disabled = false;
    }
  });

  $("#profile-form").addEventListener("submit", event => event.preventDefault());
  $("#profile-open").addEventListener("click", () => $("#profile-dialog").showModal());
  $("#profile-cancel").addEventListener("click", () => $("#profile-dialog").close());
  $("#logout-button").addEventListener("click", async () => {
    const logoutButton = $("#logout-button");
    logoutButton.disabled = true;
    try {
      await request("/auth/logout", { method: "POST" });
      window.location.reload();
    } catch (error) {
      announce(`Sign out failed: ${error.message}`, true);
    } finally {
      logoutButton.disabled = false;
    }
  });

  try {
    await loadCsrfToken();
    const user = await request("/auth/me");
    showAuthenticatedApp(user);
  } catch (error) {
    if (!/HTTP 401|Sign in to continue/i.test(error.message)) {
      $("#auth-error").textContent = error.message;
      $("#auth-error").hidden = false;
    }
  }
}

/* ==========================================================================
   NAVIGATION
   ========================================================================== */

function setScreen(screen) {
  const validScreens = [
    "home",
    "upload",
    "review",
    "history",
    "insights",
    "budgets"
  ];

  if (!validScreens.includes(screen)) return;

  state.screen = screen;

  $$(".screen").forEach(section => {
    const visible =
      section.id === `${screen}-screen`;

    section.hidden = !visible;
    section.classList.toggle(
      "is-visible",
      visible
    );
  });

  $$(".nav-link").forEach(button => {
    const active =
      button.dataset.screen === screen;

    button.classList.toggle(
      "is-active",
      active
    );

    if (active) {
      button.setAttribute(
        "aria-current",
        "page"
      );
    } else {
      button.removeAttribute(
        "aria-current"
      );
    }
  });

  const currentSection =
    $("#current-section");

  if (currentSection) {
    currentSection.textContent = ({
      home: t("nav-home"),
      upload: t("nav-upload"),
      review: t("nav-review"),
      history: t("nav-history"),
      insights: t("nav-insights"),
      budgets: t("nav-budgets")
    })[screen];
  }

  announce("");
  loadScreen(screen);
}

async function loadScreen(screen) {
  try {
    if (screen === "home") {
      await loadHome();
    }

    if (screen === "review") {
      await loadReview();
    }

    if (screen === "history") {
      await loadHistory();
    }

    if (screen === "insights") {
      await loadInsights(state.insightsMonth);
    }

    if (screen === "budgets") {
      await loadBudgets();
    }
  } catch (error) {
    announce(error.message, true);
  }
}

/* ==========================================================================
   HOME AND TRANSACTIONS
   ========================================================================== */

async function quickAddTransaction(
  categoryName,
  amount
) {
  try {
    const categories =
      await ensureCategories();

    const target = categories.find(
      category =>
        String(category.name)
          .toLowerCase()
          .includes(
            categoryName.toLowerCase()
          )
    );

    if (!target) {
      throw new Error(
        `No matching category found for "${categoryName}". Create or select a matching category first.`
      );
    }

    await request("/transactions", {
      method: "POST",
      headers: {
        "Content-Type":
          "application/json"
      },
      body: JSON.stringify({
        rawDescription:
          `Quick Entry: ${categoryName}`,
        amount,
        categoryId: Number(target.id),
        txnDate:
          new Date()
            .toISOString()
            .split("T")[0]
      })
    });

    announce(
      `Added ${money(amount)} for ${categoryName}.`
    );

    if (state.screen === "home") {
      await loadHome();
    }
  } catch (error) {
    announce(
      `Quick entry failed: ${error.message}`,
      true
    );
  }
}

function getHumanAiReason(item) {
  const description =
    String(
      item.rawDescription || ""
    ).toLowerCase();

  if (
    description.includes("swiggy") ||
    description.includes("zomato")
  ) {
    return "Recognized a food-delivery merchant in the transaction description.";
  }

  if (
    description.includes("upi") ||
    description.includes("transfer")
  ) {
    return "Matched a UPI transfer narration pattern.";
  }

  if (
    description.includes("amazon") ||
    description.includes("flipkart")
  ) {
    return "Matched an online shopping vendor keyword.";
  }

  if (
    item.confidenceScore &&
    Number(item.confidenceScore) > 0.8
  ) {
    return `High-confidence prediction (${Math.round(
      Number(item.confidenceScore) * 100
    )}%) based on the categorization model.`;
  }

  return "Categorized using available transaction patterns. You can correct it in the review queue.";
}

function isIncomeTransaction(item) {
  if (String(item.direction || "").toLowerCase() === "income") return true;
  if (String(item.direction || "").toLowerCase() === "expense") return false;
  const amount = Number(item.amount || 0);
  if (amount <= 0) return false;

  const category = String(item.categoryName || "").toLowerCase();
  const description = String(item.rawDescription || "");
  const creditCardDescription = /\bcredit[-_\s]+card\b/i.test(description);
  return category === "income" || (!creditCardDescription &&
    /\b(?:salary|payroll|income|refund|cashback|dividend|interest|stipend|pension|deposit|credit|credited)\b|\bcredit[-_\s]+in\b/i.test(description));
}

function categoryStyleClass(name, isIncome = false) {
  if (isIncome || String(name || "").toLowerCase() === "income") return "category-income";
  const category = String(name || "").toLowerCase();
  if (category.includes("shop")) return "category-shopping";
  if (category.includes("food") || category.includes("dining")) return "category-food";
  if (category.includes("bill")) return "category-bills";
  if (category.includes("transport") || category.includes("travel")) return "category-travel";
  if (category.includes("entertain")) return "category-entertainment";
  return "category-other";
}

function categoryColorValue(name, isIncome = false) {
  const colorByClass = {
    "category-shopping": "var(--category-shopping)",
    "category-income": "var(--category-income)",
    "category-food": "var(--category-food)",
    "category-bills": "var(--category-bills)",
    "category-travel": "var(--category-travel)",
    "category-entertainment": "var(--category-entertainment)",
    "category-other": "var(--category-other)"
  };
  return colorByClass[categoryStyleClass(name, isIncome)];
}

function spendingForBudget(budget, transactions, month) {
  const periodTransactions = budgetPeriodTransactions(transactions, budget.period, month);
  return periodTransactions
    .filter(item => !isIncomeTransaction(item) &&
      String(item.categoryName).toLowerCase() === String(budget.categoryName).toLowerCase())
    .reduce((total, item) => total + Math.abs(Number(item.amount || 0)), 0);
}

function merchantDisplayName(item) {
  const rawDescription = String(item.rawDescription || "");
  if (/salary/i.test(rawDescription)) {
    const company = rawDescription.match(/salary(?:[-_\s]+credit)?[-_\s]+([a-z]+)/i)?.[1];
    return company ? `Salary · ${company[0].toUpperCase()}${company.slice(1).toLowerCase()}` : "Salary";
  }

  const aliases = [
    [/\bflipkart\b/i, "Flipkart"],
    [/\bamazon\b/i, "Amazon"],
    [/\bcafe[-_\s]*coffee\b/i, "Cafe Coffee"],
    [/\bswiggy\b/i, "Swiggy"],
    [/\bzomato\b/i, "Zomato"],
    [/\bnetflix\b/i, "Netflix"]
  ];
  const alias = aliases.find(([pattern]) => pattern.test(rawDescription));
  if (alias) return alias[1];

  const clean = rawDescription
    .replace(/@[\w.-]+/g, " ")
    .replace(/\d+/g, " ")
    .replace(/\b(?:upi|paytm|oksbi|ybl|order|payment|txn|transaction)\b/gi, " ")
    .replace(/[^a-z\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 3)
    .map(word => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
  return clean || t("uncategorized");
}

function latestTransactionMonth(transactions) {
  return transactions
    .map(item => String(item.txnDate || "").slice(0, 7))
    .filter(month => /^\d{4}-\d{2}$/.test(month))
    .sort()
    .pop() || "";
}

function sumCategoryExpenses(transactions, month) {
  const totals = new Map();
  transactions.forEach(item => {
    if (String(item.txnDate || "").slice(0, 7) !== month || isIncomeTransaction(item)) return;
    const category = String(item.categoryName || t("uncategorized"));
    totals.set(category, (totals.get(category) || 0) + Math.abs(Number(item.amount || 0)));
  });
  return Array.from(totals, ([category, amount]) => ({ category, amount }));
}

function budgetPeriodTransactions(transactions, period, month) {
  if (!month) return transactions;
  if (String(period).toLowerCase() !== "weekly") {
    return transactions.filter(item => String(item.txnDate || "").slice(0, 7) === month);
  }

  const today = new Date();
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const startDate = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, "0")}-${String(weekStart.getDate()).padStart(2, "0")}`;
  const endDate = `${weekEnd.getFullYear()}-${String(weekEnd.getMonth() + 1).padStart(2, "0")}-${String(weekEnd.getDate()).padStart(2, "0")}`;
  return transactions.filter(item => String(item.txnDate || "") >= startDate && String(item.txnDate || "") < endDate);
}

async function loadHome() {
  const [
    transactionsResult,
    queueResult,
    insightsResult,
    budgetsResult
  ] = await Promise.allSettled([
    request("/transactions"),
    request("/review-queue"),
    request(state.homeMonth && state.homeMonth !== "all" ? `/insights?month=${encodeURIComponent(state.homeMonth)}` : "/insights"),
    request("/budgets")
  ]);

  if (transactionsResult.status === "rejected") {
    $("#home-recent").innerHTML = `<p class="empty-state">${escapeHtml(transactionsResult.reason.message)}</p>`;
    $("#home-budget-summary").innerHTML = `<p class="empty-state">${escapeHtml(transactionsResult.reason.message)}</p>`;
    $("#home-savings").innerHTML = `<p class="empty-state">${escapeHtml(transactionsResult.reason.message)}</p>`;
    throw transactionsResult.reason;
  }

  const transactions = transactionsResult.value;
  const queue = queueResult.status === "fulfilled" ? queueResult.value : [];
  const insights = insightsResult.status === "fulfilled" ? insightsResult.value : {};
  const availableMonths = insights.availableMonths || [];
  const currentMonth = new Date().toISOString().slice(0, 7);
  if (!state.homeMonth) state.homeMonth = availableMonths.includes(currentMonth) ? currentMonth : (insights.month || availableMonths[0] || "");
  const monthPicker = $("#home-month");
  if (monthPicker) {
    monthPicker.innerHTML = `<option value="all">All time</option>${availableMonths.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(formatMonth(value))}</option>`).join("")}`;
    monthPicker.value = state.homeMonth || "all";
  }
  const month = state.homeMonth === "all" ? "" : state.homeMonth;
  const monthTransactions = month ? transactions.filter(item => String(item.txnDate || "").slice(0, 7) === month) : transactions;
  const expenses = monthTransactions
    .filter(item => !isIncomeTransaction(item))
    .reduce((total, item) => total + Math.abs(Number(item.amount || 0)), 0);
  const income = monthTransactions
    .filter(isIncomeTransaction)
    .reduce((total, item) => total + Math.abs(Number(item.amount || 0)), 0);
  const saved = income - expenses;

  $("#home-spend").textContent = money(expenses);
  $("#home-spend-month").textContent = month ? `· ${formatMonth(month)}` : "· All time";
  $("#home-income").textContent = `+${money(income)}`;
  $("#home-saved").textContent = `${saved < 0 ? "−" : ""}${money(Math.abs(saved))}`;
  $("#home-saved").closest(".stat-card").classList.toggle("is-negative", saved < 0);
  $("#home-saved-rate").textContent = income > 0
    ? `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format((saved / income) * 100)}% ${t("percent-of-income")}`
    : t("no-income-this-month");

  $("#home-transactions").textContent =
    transactions.length.toLocaleString(
      locale()
    );

  $("#home-review").textContent =
    queue.length.toLocaleString(
      locale()
    );

  const reviewCount =
    $("#review-count");

  if (reviewCount) {
    reviewCount.textContent = queue.length > 0
      ? queue.length.toLocaleString(locale())
      : "";
    reviewCount.hidden = queue.length === 0;
  }

  let recommendationsResult = { status: "fulfilled", value: null };
  if (transactions.length > 0) {
    const query = month ? `?month=${encodeURIComponent(month)}` : "";
    recommendationsResult = await Promise.allSettled([
      request(`/advisor/suggestions${query}`)
    ]).then(([result]) => result);
  }
  if (budgetsResult.status === "fulfilled") {
    renderHomeBudgetSummary(budgetsResult.value, transactions, month);
  } else {
    $("#home-budget-summary").innerHTML = `<p class="empty-state">${escapeHtml(budgetsResult.reason.message)}</p>`;
  }
  renderHomeRecommendations(
    recommendationsResult.status === "fulfilled" ? recommendationsResult.value : null,
    monthTransactions.length > 0,
    recommendationsResult.status === "rejected" ? recommendationsResult.reason : null
  );

  $("#home-recent").innerHTML =
    monthTransactions.length
      ? monthTransactions
          .slice(0, 5)
          .map(transactionRow)
          .join("")
      : `<p class="empty-state">
           ${escapeHtml(t("no-transactions-upload"))}
         </p>`;

  if (queueResult.status === "rejected") throw queueResult.reason;
  if (insightsResult.status === "rejected") throw insightsResult.reason;
  if (budgetsResult.status === "rejected") throw budgetsResult.reason;
}

function renderHomeBudgetSummary(budgets, transactions, month) {
  const container = $("#home-budget-summary");
  const period = $("#home-budget-period");

  if (period) {
    period.textContent = month ? formatMonth(month) : t("based-on-transactions");
  }

  if (!container) return;
  if (budgets.length === 0) {
    container.innerHTML = `<div class="budget-empty"><p>${escapeHtml(t("no-budgets-note"))}</p><button class="button button-primary" type="button" data-go="budgets">${escapeHtml(t("set-a-budget"))}</button></div>`;
    return;
  }

  container.innerHTML = budgets
    .map(budget => {
      const spent = spendingForBudget(budget, transactions, month);
      const limit = Number(budget.limit || 0);
      const ratio = limit > 0 ? spent / limit : 0;
      const percentage = Math.max(0, Math.round(ratio * 100));
      const progress = Math.min(100, percentage);
      const isOver = ratio >= 1;
      const isNear = ratio >= 0.8 && !isOver;

      return `
        <article class="home-budget-item">
          <div class="home-budget-head">
            <strong>${escapeHtml(localizedCategoryName(budget.categoryName))}</strong>
            <span class="soft-pill">${escapeHtml(t(String(budget.period).toLowerCase() === "weekly" ? "weekly" : "monthly"))}</span>
          </div>
          <div class="home-budget-copy"><span>${escapeHtml(money(spent))} ${escapeHtml(t("of"))} ${escapeHtml(money(limit))}</span><strong>${percentage}%</strong></div>
          <div class="budget-meter ${isOver ? "is-over" : isNear ? "is-near" : ""}" role="progressbar"
            aria-label="${escapeHtml(budget.categoryName)} ${escapeHtml(t("period-spend"))}"
            aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}">
            <span style="--progress:${progress}%"></span>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderHomeRecommendations(data, hasTransactions, error = null) {
  const container = $("#home-savings");
  if (!container) return;
  if (!hasTransactions) {
    container.innerHTML = `<p class="empty-state">${escapeHtml(t("no-recommendations-data"))}</p>`;
    return;
  }
  if (error) {
    container.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    return;
  }
  const advice = Array.isArray(data?.adviceList) ? data.adviceList : [];
  if (advice.length === 0) {
    container.innerHTML = `<p class="empty-state">${escapeHtml(t("no-recommendations"))}</p>`;
    return;
  }

  container.innerHTML = `
    <ul class="recommendation-list">${advice.map(item =>
      `<li>${escapeHtml(item)}</li>`
    ).join("")}</ul>
    <p class="recommendation-footnote">Rules-based analysis of your uploaded transactions, saved budgets and goals. This is not generative AI or a financial forecast.</p>`;
}

function transactionRow(item) {
  const reason = getHumanAiReason(item);
  const income = isIncomeTransaction(item);
  const category = income ? "Income" : item.categoryName === "Transfer" ? "Other" : item.categoryName;
  const categoryClass = categoryStyleClass(category, income);
  const merchant = merchantDisplayName(item);
  const confidence = Number(item.confidenceScore);
  const lowConfidence = Number.isFinite(confidence) && confidence < 0.7;
  const reasonId = `transaction-reason-${Number(item.id)}`;
  const amount = `${income ? "+" : "−"}${money(Math.abs(Number(item.amount || 0)))}`;
  const status = String(item.status || "").toLowerCase();

  return `
    <article class="transaction-row transaction-row-card">
      <span class="transaction-avatar ${categoryClass}" aria-hidden="true">${escapeHtml(merchant.charAt(0).toUpperCase())}</span>
      <div class="transaction-main">
        <p class="transaction-description">${escapeHtml(merchant)}</p>
        <p class="transaction-raw">${escapeHtml(item.rawDescription || "")}</p>
      </div>
      <div class="transaction-side">
        <strong class="transaction-amount ${income ? "is-income" : ""}">${escapeHtml(amount)}</strong>
        <div class="transaction-meta">
          <span class="category-chip ${categoryClass}">${escapeHtml(localizedCategoryName(category))}</span>
          ${status === "auto" ? `<span class="auto-pill">auto</span>` : `<span class="status-pill status-${escapeHtml(status)}">${escapeHtml(localizedStatus(status))}</span>`}
          ${lowConfidence ? `<span class="soft-pill confidence-low">${escapeHtml(t("low-confidence"))}</span>` : ""}
          <span>${escapeHtml(readableDate(item.txnDate))}</span>
          <span class="reason-tip">
            <button class="reason-tip-button" type="button" aria-label="${escapeHtml(t("transaction-reason"))}" aria-describedby="${reasonId}">i</button>
            <span class="reason-tooltip" id="${reasonId}" role="tooltip">${escapeHtml(reason)}</span>
          </span>
        </div>
      </div>
    </article>
  `;
}

async function loadHistory() {
  const [transactions] = await Promise.all([request("/transactions"), ensureCategories()]);

  $("#history-total").textContent =
    `${transactions.length.toLocaleString(
      locale()
    )} ${t("items")}`;

  $("#history-list").innerHTML =
    transactions.length
      ? transactionTable(
          transactions,
          false
        )
      : `         <p class="empty-state">${escapeHtml(t("history-empty"))}</p>`;
  const learned = transactions.filter(item => String(item.categorizationSource || "").toLowerCase() === "remembered");
  const historyContainer = $("#reviewed-history-list");
  if (historyContainer) historyContainer.innerHTML = learned.length
    ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Learned category</th><th>Preference</th></tr></thead><tbody>${learned.map(item => `<tr><td>${escapeHtml(readableDate(item.txnDate))}</td><td>${escapeHtml(item.rawDescription)}</td><td>${escapeHtml(localizedCategoryName(item.categoryName))}</td><td>Learned for future matching transactions</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="empty-state">No reviewed transactions yet.</p>`;
  bindCategoryCorrectionForms();
  bindTransactionDeletes();
}

function transactionTable(
  items,
  review
) {
  const header = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">${escapeHtml(t("date"))}</th>
            <th scope="col">${escapeHtml(t("description"))}</th>
            <th scope="col">${escapeHtml(t("category"))}</th>
            <th scope="col">${escapeHtml(t("amount"))}</th>
            <th scope="col">${escapeHtml(t("confidence"))}</th>
            <th scope="col">
              ${escapeHtml(review ? t("your-choice") : "Edit category")}
            </th>
            <th scope="col">Delete</th>
          </tr>
        </thead>
        <tbody>
  `;

  const rows = items.map(item => {
    const confidence =
      Math.round(
        Number(
          item.confidenceScore || 0
        ) * 100
      );
    const isTransferSuggestion =
      String(item.categoryName || "").trim().toLowerCase() === "transfer";
    const source = String(item.categorizationSource || "model").toLowerCase();
    const sourceLabel = source === "remembered" ? "Remembered"
      : source === "suggested" ? "Suggested" : "Model";
    const sourceBadge = `<span class="payee-memory-badge payee-memory-${escapeHtml(source)}">${sourceLabel}</span>`;

    return `
      <tr>
        <td>
          ${escapeHtml(
            readableDate(item.txnDate)
          )}
        </td>

        <td>
          ${escapeHtml(
            item.rawDescription
          )}
        </td>

        <td>
          ${escapeHtml(
            localizedCategoryName(item.categoryName) ||
            t("uncategorized")
          )}
          ${sourceBadge}
          ${review && source === "suggested" ? `<small class="payee-memory-note">Suggested from your earlier choice</small>` : ""}
        </td>

        <td>
          ${escapeHtml(
            money(item.amount)
          )}
        </td>

        <td>
          ${confidence}%
        </td>

        <td>
          ${
            review
              ? `
                <form
                  class="review-controls"
                  data-id="${Number(item.id)}">

                  <label
                    class="sr-only"
                    for="category-${Number(item.id)}">
                    ${escapeHtml(t("correct-category-for"))}
                    ${escapeHtml(
                      item.rawDescription
                    )}
                  </label>

                  <select
                    id="category-${Number(item.id)}"
                    name="categoryId"
                    required>
                    ${categoryOptions(
                      item.categoryId,
                      isTransferSuggestion
                    )}
                  </select>
                  ${isTransferSuggestion
                    ? `<small>${escapeHtml(t("confirm-transfer-category"))}</small>`
                    : ""}

                  <button
                    class="button button-secondary"
                    type="submit">
                    ${escapeHtml(t("save"))}
                  </button>

                </form>
              `
          : `
                <form class="review-controls" data-id="${Number(item.id)}">
                  <label class="sr-only" for="category-${Number(item.id)}">${escapeHtml(t("correct-category-for"))} ${escapeHtml(item.rawDescription)}</label>
                  <select id="category-${Number(item.id)}" name="categoryId" required>${categoryOptions(item.categoryId)}</select>
                  <button class="button button-secondary" type="submit">${escapeHtml(t("save"))}</button>
                </form>
              `
          }
        </td>
        <td><button class="button button-secondary transaction-delete" type="button" data-id="${Number(item.id)}">Delete</button></td>
      </tr>
    `;
  }).join("");

  return `
    ${header}
      ${rows}
      </tbody>
      </table>
    </div>
  `;
}

/* ==========================================================================
   CATEGORIES AND REVIEW QUEUE
   ========================================================================== */

async function ensureCategories() {
  if (!state.categories.length) {
    state.categories =
      await request("/categories");
  }

  return state.categories;
}

function categoryOptions(
  selectedId,
  requireChoice = false
) {
  const options = state.categories
    .map(
      category => `
        <option
          value="${Number(category.id)}"
          ${
            !requireChoice &&
            Number(category.id) ===
            Number(selectedId)
              ? "selected"
              : ""
          }>
          ${escapeHtml(
            localizedCategoryName(category.name)
          )}
        </option>
      `
    )
    .join("");
  const placeholder = requireChoice
    ? `<option value="" selected disabled>${escapeHtml(t("choose-category"))}</option>`
    : "";
  return `${placeholder}${options}`;
}

async function loadReview() {
  const [, items] =
    await Promise.all([
      ensureCategories(),
      request("/review-queue")
    ]);

  $("#queue-total").textContent =
    `${items.length.toLocaleString(
      locale()
    )} ${t("items")}`;

  const reviewCount =
    $("#review-count");

  if (reviewCount) {
    reviewCount.textContent = items.length > 0
      ? items.length.toLocaleString(locale())
      : "";
    reviewCount.hidden = items.length === 0;
  }

  const clearButton = $("#clear-review-button");
  if (clearButton) {
    clearButton.hidden = items.length === 0;
    if (!clearButton.dataset.bound) {
      clearButton.dataset.bound = "true";
      clearButton.addEventListener("click", async () => {
        if (!window.confirm(t("clear-reviews-confirm"))) return;
        clearButton.disabled = true;
        try {
          const result = await request("/review-queue/clear", { method: "POST" });
          announce(t("reviews-cleared").replace("{count}", Number(result?.cleared || 0).toLocaleString(locale())));
          await Promise.all([loadReview(), loadHistory(), loadHome()]);
        } catch (error) {
          announce(error.message, true);
        } finally {
          clearButton.disabled = false;
        }
      });
    }
  }

  $("#review-list").innerHTML =
    items.length
      ? transactionTable(
          items,
          true
        )
      : `<p class="empty-state">
           ${escapeHtml(t("all-caught-up"))}
         </p>`;

  bindCategoryCorrectionForms();
  bindTransactionDeletes();
  await loadHistory();
}

function bindTransactionDeletes() {
  $$(".transaction-delete").forEach(button => button.addEventListener("click", async () => {
    if (!window.confirm("Delete this transaction? This cannot be undone.")) return;
    button.disabled = true;
    try {
      await request(`/transactions/${Number(button.dataset.id)}`, { method: "DELETE" });
      await Promise.all([loadReview(), loadHistory(), loadHome()]);
      announce("Transaction deleted.");
    } catch (error) { announce(error.message, true); button.disabled = false; }
  }));
}

function bindCategoryCorrectionForms() {
  $$(".review-controls")
    .forEach(form => {
      form.addEventListener(
        "submit",
        async event => {
          event.preventDefault();

          const categoryId =
            Number(
              new FormData(form)
                .get("categoryId")
            );

          const submitButton =
            form.querySelector(
              'button[type="submit"]'
            );

          if (submitButton) {
            submitButton.disabled = true;
          }

          try {
            await request(
              `/transactions/${Number(
                form.dataset.id
              )}`,
              {
                method: "PUT",
                headers: {
                  "Content-Type":
                    "application/json"
                },
                body: JSON.stringify({
                  categoryId
                })
              }
            );

            announce(t("save-category"));

            await Promise.all([loadReview(), loadHistory(), loadHome()]);
          } catch (error) {
            announce(
              error.message,
              true
            );
          } finally {
            if (submitButton) {
              submitButton.disabled =
                false;
            }
          }
        }
      );
    });
}

/* ==========================================================================
   INSIGHTS CHARTS
   ========================================================================== */

function drawPie(categories) {
  const svg = $("#pie-chart");
  const legend = $("#pie-legend");

  if (!svg || !legend) return;

  const data =
    categories.filter(
      item => Number(item.amount) > 0
    );

  const total =
    data.reduce(
      (sum, item) =>
        sum + Number(item.amount),
      0
    );

  if (!data.length || total <= 0) {
    svg.innerHTML = `
      <title>
        ${escapeHtml(t("no-transaction-data"))}
      </title>

      <text
        x="130"
        y="110"
        text-anchor="middle"
        class="chart-axis">
        ${escapeHtml(t("no-transaction-data"))}
      </text>
    `;

    legend.replaceChildren();
    return;
  }

  let angle = -Math.PI / 2;

  const paths =
    data.map((item, index) => {
      const next =
        angle +
        (Number(item.amount) / total) *
        Math.PI *
        2;

      const x1 =
        130 + 83 * Math.cos(angle);

      const y1 =
        110 + 83 * Math.sin(angle);

      const x2 =
        130 + 83 * Math.cos(next);

      const y2 =
        110 + 83 * Math.sin(next);

      const largeArc =
        next - angle > Math.PI
          ? 1
          : 0;

      const color = categoryColorValue(item.category);
      const share = Number(item.amount) / total * 100;

      const path = `
        <path
          d="M 130 110
             L ${x1.toFixed(2)}
               ${y1.toFixed(2)}
             A 83 83 0
               ${largeArc} 1
               ${x2.toFixed(2)}
               ${y2.toFixed(2)}
             Z"
          fill="${color}">

          <title>
            ${escapeHtml(
              localizedCategoryName(item.category)
            )}:
            ${escapeHtml(
              money(item.amount)
            )} · ${share.toFixed(1)}%
          </title>

        </path>
      `;

      angle = next;
      return path;
    })
    .join("");

  svg.innerHTML = `
    ${paths}

    <circle
      cx="130"
      cy="110"
      r="48"
      fill="var(--card)">
    </circle>

    <text
      x="130"
      y="106"
      text-anchor="middle"
      class="chart-axis">
      ${escapeHtml(t("total"))}
    </text>

    <text
      x="130"
      y="124"
      text-anchor="middle"
      class="chart-axis">
      ${escapeHtml(
        money(total)
      )}
    </text>
  `;

  legend.innerHTML =
    data.map(
      (item, index) => `
        <span class="legend-item">
          <i
            class="legend-swatch"
            style="background:${categoryColorValue(item.category)}"
            aria-hidden="true">
          </i>

          ${escapeHtml(
            localizedCategoryName(item.category)
          )}:
          ${escapeHtml(money(item.amount))} ·
          ${sharePercent(item.amount, total)}
        </span>
      `
    ).join("");
}

function drawBars(months) {
  const svg = $("#bar-chart");

  if (!svg) return;

  const data = months || [];

  if (!data.length) {
    svg.innerHTML = `
      <title>
        ${escapeHtml(t("no-transaction-data"))}
      </title>

      <text
        x="260"
        y="125"
        text-anchor="middle"
        class="chart-axis">
        ${escapeHtml(t("no-transaction-data"))}
      </text>
    `;

    return;
  }

  const max = Math.max(
    ...data.map(
      item => Number(item.amount)
    ),
    1
  );

  const left = 45;
  const right = 505;
  const top = 22;
  const bottom = 205;
  const chartHeight =
    bottom - top;

  const step =
    (right - left) /
    data.length;

  const barWidth =
    Math.min(
      35,
      step * 0.54
    );

  let output = "";

  [0, 0.5, 1].forEach(
    fraction => {
      const y =
        bottom -
        chartHeight * fraction;

      output += `
        <line
          x1="${left}"
          y1="${y}"
          x2="${right}"
          y2="${y}"
          class="chart-grid-line">
        </line>

        <text
          x="${left - 7}"
          y="${y + 4}"
          text-anchor="end"
          class="chart-axis">
          ${escapeHtml(
            money(max * fraction)
          )}
        </text>
      `;
    }
  );

  data.forEach(
    (item, index) => {
      const amount =
        Number(item.amount);

      const height =
        chartHeight *
        amount /
        max;

      const x =
        left +
        step * index +
        (step - barWidth) / 2;

      const [year, month] =
        String(item.month)
          .split("-");

      const label =
        new Date(
          Number(year),
          Number(month) - 1
        ).toLocaleDateString(
          locale(),
          { month: "short" }
        );

      output += `
        <rect
          x="${x}"
          y="${bottom - height}"
          width="${barWidth}"
          height="${height}"
          rx="4"
          fill="var(--accent)">

          <title>
            ${escapeHtml(
              item.month
            )}:
            ${escapeHtml(
              money(amount)
            )}
          </title>

        </rect>

        <text
          x="${x + barWidth / 2}"
          y="${bottom + 20}"
          text-anchor="middle"
          class="chart-axis">
          ${escapeHtml(label)}
        </text>
      `;
    }
  );

  svg.innerHTML = output;
}

async function loadInsights(
  month = ""
) {
  const query = month
    ? `?month=${encodeURIComponent(
        month
      )}`
    : "";

  const [data, transactions] = await Promise.all([
    request(`/insights${query}`),
    request("/transactions")
  ]);
  const selectedMonth = data.month || latestTransactionMonth(transactions);
  const selectedTransactions = transactions.filter(item =>
    String(item.txnDate || "").slice(0, 7) === selectedMonth
  );
  const monthlyTotals = new Map();

  transactions.forEach(item => {
    if (isIncomeTransaction(item)) return;
    const transactionMonth = String(item.txnDate || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(transactionMonth)) return;
    monthlyTotals.set(
      transactionMonth,
      (monthlyTotals.get(transactionMonth) || 0) + Math.abs(Number(item.amount || 0))
    );
  });

  data.month = selectedMonth;
  data.categoryTotals = sumCategoryExpenses(selectedTransactions, selectedMonth);
  data.monthlyTrend = Array.from(monthlyTotals, ([month, amount]) => ({ month, amount }))
    .sort((a, b) => a.month.localeCompare(b.month));

  state.insightsMonth =
    data.month || "";

  const monthSelect =
    $("#insights-month");

  if (monthSelect) {
    const months =
      data.availableMonths || [];

    monthSelect.innerHTML =
      months.length
        ? months
            .map(
              value => `
                <option
                  value="${escapeHtml(
                    value
                  )}">
                  ${escapeHtml(
                    formatMonth(value)
                  )}
                </option>
              `
            )
            .join("")
        : `
          <option value="">
            ${escapeHtml(t("no-transaction-months"))}
          </option>
        `;

    monthSelect.value =
      data.month || "";

    monthSelect.disabled =
      months.length === 0;
  }

  drawPie(
    data.categoryTotals || []
  );

  drawBars(
    data.monthlyTrend || []
  );

  const categoryRows =
    (data.categoryTotals || [])
      .filter(item => Number(item.amount) > 0)
      .map(item => {
        const total = (data.categoryTotals || [])
          .reduce((sum, category) => sum + Number(category.amount || 0), 0);
        return `
          <tr>
            <td>${escapeHtml(localizedCategoryName(item.category))}</td>
            <td class="money-cell">${escapeHtml(money(item.amount))}</td>
            <td class="percent-cell">${sharePercent(item.amount, total)}</td>
          </tr>
        `;
      }).join("");

  const monthRows =
    (data.monthlyTrend || [])
      .map(
        item => `
          <tr>
            <td>
              ${escapeHtml(
                formatMonth(
                  item.month
                )
              )}
            </td>

            <td>
              ${escapeHtml(
                money(item.amount)
              )}
            </td>
          </tr>
        `
      )
      .join("");

  const categoryTable = $("#category-table");
  if (categoryTable) {
    const categoryTotal = (data.categoryTotals || [])
      .reduce((sum, category) => sum + Number(category.amount || 0), 0);
    categoryTable.innerHTML = `
      <div class="table-wrap">
        <table>
          <caption class="sr-only">${escapeHtml(t("category-breakdown-caption"))}</caption>
          <thead><tr>
            <th scope="col">${escapeHtml(t("category"))}</th>
            <th scope="col" class="money-heading">${escapeHtml(t("amount"))}</th>
            <th scope="col">${escapeHtml(t("share"))}</th>
          </tr></thead>
          <tbody>${categoryRows || `<tr><td colspan="3">${escapeHtml(t("no-transaction-data"))}</td></tr>`}</tbody>
          <tfoot><tr>
            <th scope="row">${escapeHtml(t("total"))}</th>
            <td class="money-cell">${escapeHtml(money(categoryTotal))}</td>
            <td class="percent-cell">${categoryTotal > 0 ? "100%" : "—"}</td>
          </tr></tfoot>
        </table>
      </div>
    `;
  }

  const trendTable = $("#trend-table");
  if (trendTable) {
    trendTable.innerHTML = `
      <div class="table-wrap">
        <table>
          <caption class="sr-only">${escapeHtml(t("monthly-breakdown-caption"))}</caption>
          <thead><tr>
            <th scope="col">${escapeHtml(t("month-heading"))}</th>
            <th scope="col" class="money-heading">${escapeHtml(t("total"))}</th>
          </tr></thead>
          <tbody>${monthRows || `<tr><td colspan="2">${escapeHtml(t("no-transaction-data"))}</td></tr>`}</tbody>
        </table>
      </div>
    `;
  }
}

function sharePercent(amount, total) {
  if (!(Number(total) > 0)) return "0%";
  return `${((Number(amount) / Number(total)) * 100).toFixed(1)}%`;
}

/* ==========================================================================
   BUDGETS
   ========================================================================== */

async function loadBudgets() {
  const list = $("#budget-list");
  try {
    const [budgets, , transactions] =
      await Promise.all([
        request("/budgets"),
        ensureCategories(),
        request("/transactions")
      ]);
    const month = latestTransactionMonth(transactions);

    $("#budget-category").innerHTML =
      `<option value="">
        ${escapeHtml(t("choose-category"))}
      </option>` +
      categoryOptions("");

    $("#budget-total").textContent =
      `${budgets.length.toLocaleString(
        locale()
      )} ${t("budgets-count")}`;
    $("#budget-period-note").textContent = month
      ? formatMonth(month)
      : t("based-on-transactions");

    list.innerHTML =
      budgets.length
        ? budgets.map(budget => {
        const limit = Number(budget.limit || 0);
        const spent = spendingForBudget(budget, transactions, month);
        const ratio = limit > 0 ? spent / limit : 0;
        const percentage = Math.max(0, Math.round(ratio * 100));
        const progress = Math.min(100, percentage);
        const isOver = ratio >= 1;
        const isNear = ratio >= 0.8 && !isOver;
        const statusClass = isOver ? "is-over" : isNear ? "is-near" : "";

        return `
          <article class="budget-item">
            <div class="budget-item-head">
              <div class="budget-item-info">
                <span class="budget-color-dot ${categoryStyleClass(budget.categoryName)}" aria-hidden="true"></span>
                <div>
                  <p class="budget-item-name">${escapeHtml(localizedCategoryName(budget.categoryName))}</p>
                  <span class="budget-item-period">${escapeHtml(t(budget.period === "weekly" ? "weekly" : "monthly"))} ${escapeHtml(t("budget-period-limit"))}</span>
                </div>
              </div>
              <div class="budget-actions">
                <strong class="budget-limit">${escapeHtml(money(limit))}</strong>
                <button class="icon-button delete-budget" type="button" data-category="${Number(budget.categoryId)}" aria-label="${escapeHtml(t("budget-delete-label"))} ${escapeHtml(localizedCategoryName(budget.categoryName))}">×</button>
              </div>
            </div>
            <div class="budget-detail"><span>${escapeHtml(money(spent))} ${escapeHtml(t("of"))} ${escapeHtml(money(limit))}</span><strong>${percentage}%</strong></div>
            <div class="budget-meter ${statusClass}" role="progressbar"
              aria-label="${escapeHtml(localizedCategoryName(budget.categoryName))} ${escapeHtml(t("period-spend"))}"
              aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}">
              <span style="--progress:${progress}%"></span>
            </div>
          </article>
        `;
        }).join("")
        : `<p class="empty-state">${escapeHtml(t("budget-empty"))}</p>`;

    $$(".delete-budget").forEach(button => {
      button.addEventListener("click", async () => {
        try {
          await request(`/budgets/${Number(button.dataset.category)}`, { method: "DELETE" });
          announce(t("budget-removed"));
          await loadBudgets();
        } catch (error) {
          announce(error.message, true);
        }
      });
    });
  } catch (error) {
    if (list) {
      list.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    }
    throw error;
  }
}

/* ==========================================================================
   CSV UPLOAD
   ========================================================================== */

function parseCsvHeader(line) {
  const values = [];
  let value = "";
  let quoted = false;

  for (
    let index = 0;
    index < line.length;
    index++
  ) {
    const character =
      line[index];

    if (
      character === '"' &&
      quoted &&
      line[index + 1] === '"'
    ) {
      value += '"';
      index++;
    } else if (
      character === '"'
    ) {
      quoted = !quoted;
    } else if (
      character === "," &&
      !quoted
    ) {
      values.push(
        value.trim()
      );
      value = "";
    } else {
      value += character;
    }
  }

  values.push(
    value.trim()
  );

  return values.map(
    (header, index) =>
      header.replace(
        /^\uFEFF/,
        ""
      ) ||
      `Column ${index + 1}`
  );
}

function populateMapping(
  headers
) {
  const selectors = [
    ["#map-date", true],
    ["#map-description", true],
    ["#map-amount", false],
    ["#map-debit", false],
    ["#map-credit", false],
    ["#map-direction", false]
  ];

  selectors.forEach(
    ([selector, required]) => {
      const select = $(selector);

      if (!select) return;

      select.innerHTML =
        `${
          required
            ? ""
            : `<option value="">
                 Not used
               </option>`
        }` +
        headers
          .map(
            header => `
              <option
                value="${escapeHtml(
                  header
                )}">
                ${escapeHtml(
                  header
                )}
              </option>
            `
          )
          .join("");
    }
  );

  const find =
    names =>
      headers.find(
        header =>
          names.includes(
            header
              .toLowerCase()
              .replace(
                /[\_-]+/g,
                " "
              )
              .trim()
          )
      );

  $("#map-date").value =
    find([
      "date",
      "transaction date",
      "txn date",
      "value date",
      "posting date",
      "posted date",
      "date of transaction"
    ]) ||
    headers[0] ||
    "";

  $("#map-description").value =
    find([
      "description",
      "narration",
      "particulars",
      "details",
      "transaction details",
      "transaction name",
      "merchant name",
      "merchant",
      "payee",
      "recipient",
      "beneficiary",
      "party",
      "party name",
      "counterparty",
      "name",
      "transaction remarks",
      "remarks"
    ]) ||
    headers[1] ||
    "";

  $("#map-amount").value =
    find([
      "amount",
      "transaction amount",
      "total amount",
      "transaction value",
      "amount (inr)"
    ]) || "";

  $("#map-debit").value =
    find([
      "debit",
      "withdrawal",
      "debit amount",
      "withdrawal amount"
    ]) || "";

  $("#map-credit").value =
    find([
      "credit",
      "deposit",
      "credit amount",
      "deposit amount"
    ]) || "";

  $("#map-direction").value =
    find([
      "transaction type",
      "transaction direction",
      "direction",
      "debit credit",
      "credit debit",
      "dr cr",
      "cr dr"
    ]) || "";

  $("#mapping-panel").hidden =
    false;
}

async function uploadSingleFile(
  mapping = null
) {
  if (
    !state.file ||
    state.uploadBusy
  ) {
    return;
  }

  if (!/\.(csv|xls|xlsx|pdf)$/i.test(state.file.name)) {
    announce("Choose a CSV, Excel (.xls/.xlsx), or PDF statement.", true);
    return;
  }

  if (
    state.file.size >
    5 * 1024 * 1024
  ) {
    announce(
      "This file is larger than the 5 MB limit.",
      true
    );
    return;
  }

  state.uploadBusy = true;

  $("#mapping-panel").hidden =
    true;

  $("#upload-result").hidden =
    true;

  $("#upload-progress").hidden =
    false;

  $("#progress-label").textContent =
    "Sending your statement…";

  const progress =
    $(".progress-track");

  let percent = 9;

  $("#progress-fill").style.width =
    `${percent}%`;

  $("#progress-percent").textContent =
    `${percent}%`;

  progress.setAttribute(
    "aria-valuenow",
    String(percent)
  );

  const timer =
    window.setInterval(() => {
      percent =
        Math.min(
          percent + 7,
          88
        );

      $("#progress-fill")
        .style.width =
        `${percent}%`;

      $("#progress-percent")
        .textContent =
        `${percent}%`;

      progress.setAttribute(
        "aria-valuenow",
        String(percent)
      );
    }, 220);

  const form =
    new FormData();

  form.append(
    "file",
    state.file
  );
  if ($("#allow-duplicates")?.checked) form.append("allowDuplicates", "true");

  if (mapping) {
    Object.entries(
      mapping
    ).forEach(
      ([key, value]) => {
        if (value) {
          form.append(
            key,
            value
          );
        }
      }
    );
  }

  try {
    const result =
      await request(
        "/upload",
        {
          method: "POST",
          body: form
        }
      );

    $("#progress-fill")
      .style.width =
      "100%";

    $("#progress-percent")
      .textContent =
      "100%";

    progress.setAttribute(
      "aria-valuenow",
      "100"
    );

    $("#progress-label")
      .textContent =
      "All done";

    const imported =
      Number(
        result?.imported ?? 0
      );

    const skipped =
      Number(
        result?.skippedDuplicates ??
        0
      );

    $("#upload-result")
      .textContent =
      `${imported} transactions added.` +
      (
        skipped > 0
          ? ` ${skipped} duplicate rows skipped.`
          : ""
      );

    $("#upload-result")
      .hidden = false;

    announce(
      `${imported} transactions imported.`
    );

    await loadHome();
    return { ok: true, imported, skipped };
  } catch (error) {
    $("#upload-progress")
      .hidden = true;

    $("#upload-result")
      .textContent =
      error.message;

    $("#upload-result")
      .hidden = false;

    announce(
      error.message,
      true
    );

    if (
      /column|detect|header/i
        .test(error.message) &&
      state.file
    ) {
      if (/\.csv$/i.test(state.file.name)) {
        const text = await state.file.text();
        populateMapping(parseCsvHeader(text.split(/\r?\n/, 1)[0] || ""));
      }
    }
    return { ok: false, message: error.message };
  } finally {
    window.clearInterval(
      timer
    );

    state.uploadBusy = false;
  }
}

async function sendUpload(mapping = null) {
  if (state.uploadBusy) return;
  const files = mapping && state.file ? [state.file] : state.files;
  if (!files.length) return;
  const invalid = files.find(file => !/\.(csv|xls|xlsx|pdf)$/i.test(file.name));
  if (invalid) { announce(`${invalid.name}: choose a CSV, Excel, or PDF statement.`, true); return; }
  const tooLarge = files.find(file => file.size > 5 * 1024 * 1024);
  if (tooLarge) { announce(`${tooLarge.name} is larger than the 5 MB limit.`, true); return; }
  let imported = 0, skipped = 0, completed = 0, failure = "";
  for (const file of files) {
    state.file = file;
    const result = await uploadSingleFile(mapping && files.length === 1 ? mapping : null);
    if (!result?.ok) { failure = `${file.name}: ${result?.message || "upload failed"}`; break; }
    imported += result.imported; skipped += result.skipped; completed++;
  }
  if (!failure) state.files = [];
  const summary = failure && completed === 0
    ? `No transactions were added. ${failure}`
    : `${imported} transactions added from ${completed} file(s).${skipped ? ` ${skipped} duplicate rows skipped.` : ""}${failure ? ` ${failure}` : ""}`;
  $("#upload-result").textContent = summary;
  $("#upload-result").hidden = false;
  announce(summary, Boolean(failure));
}

function selectFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  state.files = files;
  state.file = files[0];

  $("#upload-result")
    .hidden = true;

  $("#upload-result")
    .textContent = "";

  $("#mapping-panel")
    .hidden = true;

  $("#drop-zone")
    .querySelector("h2")
    .textContent =
    files.length === 1 ? files[0].name : `${files.length} statement files selected`;

  $("#drop-zone")
    .querySelector("p")
    .textContent =
    `${(files.reduce((total, file) => total + file.size, 0) / 1024).toFixed(1)} KB total · uploads add to existing transactions`;

  sendUpload();
}

function setupUpload() {
  const input =
    $("#csv-file");

  const zone =
    $("#drop-zone");

  const chooseFile =
    $("#choose-file");

  if (
    !input ||
    !zone ||
    !chooseFile
  ) {
    return;
  }

  chooseFile.addEventListener(
    "click",
    () => input.click()
  );

  input.addEventListener(
    "change",
    () => {
      selectFiles(input.files);
      input.value = "";
    }
  );

  zone.addEventListener(
    "click",
    event => {
      if (
        !event.target.closest(
          "#choose-file"
        )
      ) {
        input.click();
      }
    }
  );

  zone.addEventListener(
    "keydown",
    event => {
      if (
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        input.click();
      }
    }
  );

  ["dragenter", "dragover"]
    .forEach(type => {
      zone.addEventListener(
        type,
        event => {
          event.preventDefault();

          zone.classList.add(
            "is-dragging"
          );
        }
      );
    });

  ["dragleave", "drop"]
    .forEach(type => {
      zone.addEventListener(
        type,
        event => {
          event.preventDefault();

          zone.classList.remove(
            "is-dragging"
          );
        }
      );
    });

  zone.addEventListener(
    "drop",
    event => {
      selectFiles(event.dataTransfer.files);
    }
  );

  const mappingForm =
    $("#mapping-form");

  if (mappingForm) {
    mappingForm.addEventListener(
      "submit",
      event => {
        event.preventDefault();

        sendUpload({
          dateColumn:
            $("#map-date").value,

          descriptionColumn:
            $("#map-description")
              .value,

          amountColumn:
            $("#map-amount").value,

          debitColumn:
            $("#map-debit").value,

          creditColumn:
            $("#map-credit")
              .value,

          directionColumn:
            $("#map-direction").value
        });
      }
    );
  }

  const insightsMonth =
    $("#insights-month");

  if (insightsMonth) {
    insightsMonth.addEventListener(
      "change",
      event => {
        loadInsights(
          event.target.value
        ).catch(error => {
          announce(
            error.message,
            true
          );
        });
      }
    );
  }

  const homeMonth = $("#home-month");
  if (homeMonth && !homeMonth.dataset.bound) {
    homeMonth.dataset.bound = "true";
    homeMonth.addEventListener("change", event => {
      state.homeMonth = event.target.value;
      loadHome().catch(error => announce(error.message, true));
    });
  }

  const budgetForm =
    $("#budget-form");

  if (budgetForm) {
    budgetForm.addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        const categoryId =
          Number(
            $("#budget-category")
              .value
          );

        const limit =
          Number(
            $("#budget-limit")
              .value
          );

        if (
          !categoryId ||
          !Number.isFinite(limit) ||
          limit <= 0
        ) {
          announce(
            "Choose a category and enter a positive limit.",
            true
          );
          return;
        }

        try {
          await request(
            "/budgets",
            {
              method: "POST",
              headers: {
                "Content-Type":
                  "application/json"
              },
              body: JSON.stringify({
                categoryId,
                limit,
                period:
                  $("#budget-period")
                    .value
              })
            }
          );

          budgetForm.reset();

          announce(t("budget-saved"));

          await loadBudgets();
        } catch (error) {
          announce(
            error.message,
            true
          );
        }
      }
    );
  }
}

/* ==========================================================================
   APP INITIALIZATION
   ========================================================================== */

document.addEventListener(
  "sft-ready",
  () => {
    const todayLabel =
      $("#today-label");

    if (todayLabel) {
      todayLabel.textContent =
        new Date().toLocaleDateString(
            locale(),
          {
            weekday: "short",
            day: "numeric",
            month: "short"
          }
        );
    }

    $$(".nav-link")
      .forEach(button => {
        button.addEventListener(
          "click",
          () => {
            setScreen(
              button.dataset.screen
            );
          }
        );
      });

    $$("[data-go]")
      .forEach(button => {
        button.addEventListener(
          "click",
          () => {
            setScreen(
              button.dataset.go
            );
          }
        );
      });

    const brand =
      $(".brand");

    if (brand) {
      brand.addEventListener(
        "click",
        event => {
          event.preventDefault();
          setScreen("home");
        }
      );
    }

    setupUpload();
    applySavedPreferences();

    const settingsDialog = $("#settings-dialog");
    $("#settings-open").addEventListener("click", () => {
      settingsDialog.showModal();
    });

    $("#language-select").addEventListener("change", event => {
      changeLanguage(event.target.value);
      loadScreen(state.screen);
    });

    $("#contrast-toggle").addEventListener("change", toggleHighContrast);
    $("#simple-toggle").addEventListener("change", toggleSimpleMode);
    $("#font-size-down").addEventListener("click", () => adjustFontSize(-10));
    $("#font-size-up").addEventListener("click", () => adjustFontSize(10));
    $("#font-size-reset").addEventListener("click", () => {
      state.fontSize = 110;
      adjustFontSize(-10);
    });
    $("#read-aloud-toggle").addEventListener("change", toggleReadAloud);

    initializeAuthentication();
  }
);
