import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { translate } from "../i18n/translate";
import { usePreferences } from "./preferences";

// Longest matching path wins.
const TITLES = {
  "/po": "Purchase Orders",
  "/po/": "Purchase Order Details",
  "/poarchive": "PO Archived",
  "/non-po": "Non-PO Bills",
  "/user-status": "USER STATUS",
  "/gst-upload": "GST Upload",
  "/notifications": "Missed Milestone Notifications",
  "/missed-milestones": "Missed Milestone Notifications",
  "/wcc": "WCC",
  "/sdbg": "Security Deposits Status",
  "/drawing": "Drawing Submission",
  "/qap": "QAP Submission",
  "/ilms": "ILMS Submission",
  "/inspection": "Inspection Call Letter",
  "/inspection-status": "Inspection Status",
  "/dispatch-clearance": "Dispatch Clearance",
  "/shipping-documents": "Shipping Documents",
  "/dispatch-qr": "QR / Bar Code Release",
  "/jri": "JRI Intimation",
  "/gate-in": "Gate In Entry",
  "/demand-management": "Demand Management",
  "/display-store-actions": "Display Store Actions",
  "/manage-vendor-activities": "Manage Vendor Activities",
  "/invoice-and-payment-process": "Invoice And Payment Process",
  "/checklist": "Checklist",
  "/bill-registration-number": "Bill Registration Number",
  "/payment-advise": "Payment Advice",
  "/pbg-upload": "PBG Upload",
  "/bg-extension": "BG Extension",
  "/holiday-calendar": "Holiday Calendar",
  "/support": "Support Team",
  "/contract-cell": "HR Compliance",
  "/claim-letter": "Claim Letter",
  "/raise-demand": "Raise Demand",
  "/mrs": "Material Reconciliation Statement",
  "/mir": "Material Issue Requisition",
  "/wmc": "Weight Measurement Certificate",
  "/authorisation": "Authorisation",
  "/dashboard/task-list": "My Task",
  "/dashboard/qa": "QA Dashboard",
  "/dashboard/bg": "BG Dashboard",
  "/dashboard/btn": "BTN Dashboard",
  "/dashboard/wdc": "WDC Dashboard",
  "/dashboard/drawing": "Drawings",
  "/dashboard/dispatch": "Dispatch Documents",
  "/dashboard/ilms": "ILMS",
  "/registration": "Registration Request for OVMS Portal",
  "/forget-password": "Reset Your Password",
  "/policies/privacy": "Privacy Policy",
  "/policies/terms": "Terms and Conditions",
  "/policies/copyright": "Copyright Policy",
  "/policies/accessibility": "Accessibility Statement",
  "/policies/sitemap": "Sitemap",
};
const PATHS = Object.keys(TITLES).sort((a, b) => b.length - a.length);

export default function PageTitle() {
  const { pathname } = useLocation();
  const { lang } = usePreferences();
  const isLoggedIn = useSelector((state) => state.auth.isLoggedIn);

  useEffect(() => {
    const path = PATHS.find((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));
    const title = path ? TITLES[path] : isLoggedIn ? "" : "Login to OVMS Portal";
    document.title = [translate(title), translate("HSL OVMS Portal")].filter(Boolean).join(" | ");
  }, [pathname, lang, isLoggedIn]);

  return null;
}
