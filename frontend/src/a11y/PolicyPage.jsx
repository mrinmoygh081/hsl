import React from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { USER_VENDOR } from "../constants/userConstants";
import { usePreferences } from "./preferences";
import { POLICIES, POLICIES_APPROVED } from "./policies";

const POLICY_LINKS = [
  ["/policies/privacy", "Privacy Policy"],
  ["/policies/terms", "Terms and Conditions"],
  ["/policies/copyright", "Copyright Policy"],
  ["/policies/accessibility", "Accessibility Statement"],
];

function Sitemap() {
  const { isLoggedIn, user } = useSelector((state) => state.auth);
  const pages = !isLoggedIn
    ? [
        ["/", "LOGIN"],
        ["/registration", "REGISTER"],
        ["/forget-password", "Forgot Password"],
      ]
    : [
        ["/dashboard/task-list", "My Task"],
        ["/po", "Purchase Orders"],
        ["/non-po", "Non-PO Bills"],
        ["/notifications", "Notifications"],
        ["/holiday-calendar", "Holiday Calendar"],
        ["/support", "Support Team"],
        ...(user?.user_type !== USER_VENDOR
          ? [
              ["/dashboard/btn", "BTN Dashboard"],
              ["/dashboard/dispatch", "Dispatch Documents"],
              ["/dashboard/ilms", "ILMS"],
            ]
          : []),
      ];
  const list = (links) => (
    <ul>
      {links.map(([to, label]) => (
        <li key={to}>
          <Link to={to}>{label}</Link>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <h1>Sitemap</h1>
      <h2>Pages</h2>
      {list(pages)}
      <h2>Policies</h2>
      {list(POLICY_LINKS)}
    </>
  );
}

export default function PolicyPage() {
  const { page } = useParams();
  const { lang } = usePreferences();
  const policy = Object.hasOwn(POLICIES, page) ? POLICIES[page][lang] : null;

  if (!policy && page !== "sitemap") return <Navigate to="/policies/sitemap" replace />;

  return (
    <main className="a11y-policy">
      <p>
        <Link to="/">Home</Link>
      </p>
      {page === "sitemap" ? (
        <Sitemap />
      ) : (
        <>
          <h1>{policy.title}</h1>
          {!POLICIES_APPROVED && <p className="alert alert-warning">Draft - not yet approved by HSL</p>}
          {policy.sections.map(([heading, text]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              <p>{text}</p>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
