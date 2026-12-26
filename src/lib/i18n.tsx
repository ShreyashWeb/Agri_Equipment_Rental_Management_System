"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Language = "en" | "hi";

interface LanguageContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  toggleLang: () => void;
  t: (en: string, hi: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);
const LANG_STORAGE_KEY = "dharti_lang";

// Comprehensive UI phrase dictionary so toggling Hindi / English translates the entire screen.
const PHRASE_MAP: Record<string, string> = {
  // Brand & Roles
  "Dharti Agri Rentals": "धरती एग्री रेंटल्स",
  "Dharti Rentals": "धरती रेंटल्स",
  "Indore • 40 Villages": "इंदौर • 40 गांव",
  "Owner": "मालिक",
  "Manager": "मैनेजर",
  "Office staff": "ऑफिस स्टाफ",
  "Office Staff": "ऑफिस स्टाफ",
  "Operator": "ऑपरेटर",
  "Operators": "ऑपरेटर",
  "Farmer": "किसान",
  "Farmers": "किसान",
  "Full business overview": "पूरा व्यवसाय अवलोकन",
  "Operations & fleet": "संचालन व मशीनें",
  "Desk & billing": "ऑफिस व बिलिंग",
  "Field jobs": "खेत के काम",
  "Pending approval": "स्वीकृति लंबित",

  // Dashboard & KPIs
  "Today": "आज",
  "This Week": "इस सप्ताह",
  "Week": "सप्ताह",
  "Season": "सीज़न",
  "This Season": "इस सीज़न",
  "Export CSV": "CSV डाउनलोड",
  "Share Summary": "रिपोर्ट साझा करें",
  "Total Income": "कुल आय",
  "Income": "आय",
  "Running Cost": "संचालन खर्च",
  "Net Profit": "शुद्ध लाभ",
  "Net Margin": "शुद्ध मार्जिन",
  "Total Dues": "कुल बकाया",
  "Dues": "बकाया",
  "Money Owed": "कुल बकाया राशि",
  "Held Deposits": "जमा सुरक्षा राशि",
  "Active Machines": "सक्रिय मशीनें",
  "Fleet Utilisation": "मशीन उपयोग",
  "Avg Utilisation": "औसत उपयोग",
  "Income vs Running Cost per Machine": "प्रति मशीन आय बनाम खर्च",
  "Machine Drill-Down & Utilisation": "मशीन विवरण और उपयोग",
  "Tractor & Harvester Loan EMIs": "ट्रैक्टर व हार्वेस्टर लोन EMI",
  "Money Owed by Village (DuesTable)": "गांव के अनुसार बकाया राशि",
  "Money Owed by Village": "गांव के अनुसार बकाया राशि",
  "Pending Approvals": "लंबित स्वीकृतियाँ",
  "Pending Users": "लंबित उपयोगकर्ता",
  "Approve": "स्वीकृत करें",
  "Reject": "अस्वीकार करें",
  "Search machine...": "मशीन खोजें...",
  "Machine": "मशीन",
  "Work Done": "किया गया काम",
  "Income / Cost": "आय / खर्च",
  "Net Earned": "शुद्ध कमाई",
  "Busy %": "व्यस्त %",
  "Maintenance": "रखरखाव",
  "Service Due": "सर्विस बाकी",
  "All Good": "सब ठीक",
  "Healthy": "ठीक",
  "Attention": "ध्यान दें",
  "Needs Service": "सर्विस आवश्यक",
  "Subsidy Claims": "सब्सिडी दावे",
  "Loan EMIs": "लोन EMI",

  // Table headers & common labels
  "Bill #": "बिल #",
  "Farmer & Village": "किसान और गांव",
  "Village": "गांव",
  "Service": "सेवा",
  "Total": "कुल",
  "Paid": "भुगतान",
  "Due": "बकाया",
  "Status": "स्थिति",
  "Actions": "कार्रवाई",
  "Date": "तारीख",
  "Time": "समय",
  "Slot": "स्लॉट",
  "Field": "खेत",
  "Area": "क्षेत्रफल",
  "Crop": "फसल",
  "Phone": "फ़ोन",
  "Amount": "राशि",
  "Mode": "माध्यम",
  "Cash": "नकद",
  "UPI": "यूपीआई",
  "Deposit": "जमा राशि",
  "Refund": "वापसी",
  "Damage": "नुकसान",
  "Late Fee": "विलंब शुल्क",
  "Late Days": "देरी के दिन",
  "Condition": "स्थिति",
  "Notes": "नोट्स",
  "Reason": "कारण",
  "Priority": "प्राथमिकता",
  "Queue": "कतार",
  "All": "सभी",
  "Open": "खुला",
  "Done": "पूर्ण",
  "Close": "बंद करें",
  "Cancel": "रद्द करें",
  "Save": "सेव करें",
  "Submit": "जमा करें",
  "Confirm": "पुष्टि करें",
  "Search": "खोजें",
  "Retry": "पुनः प्रयास करें",
  "View": "देखें",
  "Edit": "संपादित करें",
  "Download": "डाउनलोड",
  "Print": "प्रिंट",
  "Back": "वापस",
  "Next": "आगे",
  "Loading...": "लोड हो रहा है...",

  // Status badges
  "Confirmed": "पक्की",
  "Pending": "लंबित",
  "In Progress": "चालू",
  "Completed": "पूर्ण",
  "Cancelled": "रद्द",
  "Unpaid": "अवैतनिक",
  "Part Paid": "आंशिक भुगतान",
  "Part-Paid": "आंशिक भुगतान",
  "Available": "उपलब्ध",
  "Breakdown": "खराब",
  "Busy": "व्यस्त",
  "Overdue": "अतिदेय",
  "Checked Out": "जारी किया गया",
  "Returned": "वापस आया",
  "Held": "जमा है",
  "Settled": "निपटाया गया",

  // Services
  "Tractor + Rotavator": "ट्रैक्टर + रोटावेटर",
  "Rotavator": "रोटावेटर",
  "Seed Drill": "सीड ड्रिल",
  "Combine Harvester": "कम्बाइन हार्वेस्टर",
  "Harvester": "हार्वेस्टर",
  "Straw Reaper": "स्ट्रॉ रीपर",
  "Small Tool": "छोटा उपकरण",
  "Small Tools": "छोटे उपकरण",
  "Sprayer": "स्प्रेयर",
  "Water Pump": "वॉटर पंप",

  // Bookings & Schedule
  "Booking Rules": "बुकिंग नियम",
  "Check Availability": "उपलब्धता जांचें",
  "Confirm Booking": "बुकिंग पक्की करें",
  "Add to Waitlist": "प्रतीक्षा सूची में जोड़ें",
  "Select Farmer": "किसान चुनें",
  "Select Field": "खेत चुनें",
  "Select Service": "सेवा चुनें",
  "Free Slots": "खाली स्लॉट",
  "Estimated Cost": "अनुमानित खर्च",
  "Operators Today": "आज के ऑपरेटर",
  "Change Queue Priority": "कतार प्राथमिकता बदलें",
  "Waiting Queue": "प्रतीक्षा कतार",
  "Fair Queue": "निष्पक्ष कतार",

  // Farmers & Fields
  "Add Farmer": "नया किसान जोड़ें",
  "Add New Farmer": "नया किसान जोड़ें",
  "Add Field": "नया खेत जोड़ें",
  "No farmers found": "कोई किसान नहीं मिला",
  "Search by farmer name, phone number, or village...": "किसान के नाम, फ़ोन नंबर या गांव से खोजें...",
  "Save farmer details once for WhatsApp confirmations and billing.": "व्हाट्सएप पुष्टि और बिलिंग के लिए किसान का विवरण एक बार सेव करें।",

  // Operator & Jobs
  "My Field Jobs": "मेरे खेत के काम",
  "Start Job": "काम शुरू करें",
  "Complete Job": "काम पूरा करें",
  "Farmer Confirm": "किसान पुष्टि",
  "Log Diesel": "डीज़ल दर्ज करें",
  "Report Breakdown": "खराबी दर्ज करें",
  "Record start & end hour meter, acres, stuck time, photo, farmer confirmation, diesel & breakdowns.": "शुरुआती व अंतिम मीटर, एकड़, फँसा समय, फोटो, किसान पुष्टि, डीज़ल और खराबी दर्ज करें।",

  // Bills & Payments
  "Record Payment": "भुगतान दर्ज करें",
  "Send Reminder": "रिमाइंडर भेजें",
  "No bills match this filter": "इस फ़िल्टर से कोई बिल नहीं मिला",
  "View Bill": "बिल देखें",
  "Reverse Payment": "भुगतान वापस करें",

  // Tools
  "Check Out": "उपकरण जारी करें",
  "Check In": "उपकरण वापस लें",
  "Record condition and deposit before handing over the tool.": "उपकरण देने से पहले स्थिति और जमा राशि दर्ज करें।",
  "Send Hindi WhatsApp reminder": "हिंदी व्हाट्सएप रिमाइंडर भेजें",

  // Maintenance & Inbox & Requests
  "Spare Parts Stock": "स्पेयर पार्ट्स स्टॉक",
  "Operator Hours & Pay": "ऑपरेटर घंटे और वेतन",
  "No requests match this stage": "इस चरण में कोई अनुरोध नहीं है",
  "Search ticket ID (BK-1001), farmer, village, or crop...": "टिकट आईडी, किसान, गांव या फसल खोजें...",
  "Loading bills...": "बिल लोड हो रहे हैं...",
  "Loading farmers & services...": "किसान और सेवाएं लोड हो रही हैं...",
  "Loading booking screen...": "बुकिंग स्क्रीन लोड हो रही है...",
  "Loading dashboard widgets...": "डैशबोर्ड लोड हो रहा है...",
  "Loading farmers...": "किसान लोड हो रहे हैं...",
  "Loading farmer requests...": "किसान अनुरोध लोड हो रहे हैं...",
  "Loading fleet health...": "मशीन स्थिति लोड हो रही है...",
  "Loading CRM ticket queue...": "अनुरोध कतार लोड हो रही है...",
  "Loading machine schedule...": "मशीन शेड्यूल लोड हो रहा है...",
  "Loading small tools...": "छोटे उपकरण लोड हो रहे हैं...",
  "Grow Smarter • Checking account...": "खाता जांचा जा रहा है...",
  "Grow Smarter • Indore": "धरती एग्री रेंटल्स • इंदौर",
};

// Case-insensitive lookup for exact trimmed phrases
const LOWER_PHRASE_MAP = new Map<string, string>(
  Object.entries(PHRASE_MAP).map(([en, hi]) => [en.toLowerCase(), hi])
);

const ORIGINAL_TEXT = new WeakMap<Text, string>();
const ORIGINAL_PLACEHOLDER = new WeakMap<Element, string>();

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "SVG", "TEXTAREA"]);

function translateText(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const exact = PHRASE_MAP[trimmed] ?? LOWER_PHRASE_MAP.get(trimmed.toLowerCase());
  if (!exact) return null;
  const lead = raw.slice(0, raw.indexOf(trimmed));
  const trail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
  return `${lead}${exact}${trail}`;
}

function applyDomLanguage(root: Node, lang: Language) {
  if (typeof document === "undefined") return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    const parent = node.parentElement;
    if (parent && !SKIP_TAGS.has(parent.tagName)) {
      if (lang === "hi") {
        const cur = node.nodeValue ?? "";
        const translated = translateText(cur);
        if (translated && translated !== cur) {
          if (!ORIGINAL_TEXT.has(node)) {
            ORIGINAL_TEXT.set(node, cur);
          }
          node.nodeValue = translated;
        }
      } else {
        const orig = ORIGINAL_TEXT.get(node);
        if (orig !== undefined && node.nodeValue !== orig) {
          node.nodeValue = orig;
        }
      }
    }
    node = walker.nextNode() as Text | null;
  }

  if (root instanceof Element || root instanceof Document) {
    const inputs = root.querySelectorAll("input[placeholder], textarea[placeholder]");
    inputs.forEach((el) => {
      const ph = el.getAttribute("placeholder") ?? "";
      if (lang === "hi") {
        const translated = translateText(ph);
        if (translated && translated !== ph) {
          if (!ORIGINAL_PLACEHOLDER.has(el)) {
            ORIGINAL_PLACEHOLDER.set(el, ph);
          }
          el.setAttribute("placeholder", translated);
        }
      } else {
        const orig = ORIGINAL_PLACEHOLDER.get(el);
        if (orig !== undefined && ph !== orig) {
          el.setAttribute("placeholder", orig);
        }
      }
    });
  }
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>("en");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "hi" || saved === "en") {
      setLangState(saved);
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = lang;

    // Apply immediately and keep newly rendered/fetched elements translated when in Hindi mode.
    applyDomLanguage(document.body, lang);

    if (lang !== "hi") return;

    let rafId = 0;
    const observer = new MutationObserver(() => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        applyDomLanguage(document.body, "hi");
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [lang]);

  const setLang = (next: Language) => {
    setLangState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    }
  };

  const value: LanguageContextValue = {
    lang,
    setLang,
    toggleLang: () => setLang(lang === "en" ? "hi" : "en"),
    t: (en, hi) => (lang === "hi" ? hi : en),
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside LanguageProvider");
  }
  return ctx;
}
