import React from "react";
import { Link } from "react-router-dom";
import { usePreferences } from "./preferences";

export default function SiteLinks() {
  usePreferences();
  return (
    <nav className="a11y-site-links" aria-label="Policies">
      <Link to="/policies/privacy">Privacy Policy</Link>
      <Link to="/policies/terms">Terms and Conditions</Link>
      <Link to="/policies/copyright">Copyright Policy</Link>
      <Link to="/policies/accessibility">Accessibility Statement</Link>
      <Link to="/policies/sitemap">Sitemap</Link>
    </nav>
  );
}
