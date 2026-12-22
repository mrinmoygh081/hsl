import React, { Fragment, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { logoutHandler } from "../redux/slices/loginSlice";
import { Link, useLocation } from "react-router-dom";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa";
import { sidebarData, sidebarHSLData, sidebarServicePOData } from "../data/sidebarData";
import { poRemoveHandler } from "../redux/slices/poSlice";
import { reConfirm } from "../utils/reConfirm";

const EXTRA_ROUTE_MATCHES = {
  "/dispatch-clearance": ["/inspection-release-note"],
  "/demand-management": ["/mrs", "/mir", "/wmc", "/demand-delivery-lead-time", "/raise-demand"],
  "/invoice-and-payment-process": ["/checklist"],
};

export default function SideBar({ id }) {
  const dispatch = useDispatch();
  const { pathname } = useLocation();
  const { po, poType } = useSelector((state) => state.selectedPO);
  const [collapsed, setCollapsed] = useState(() => sessionStorage.getItem("hsl_sidebar_collapsed") === "true");

  const isMenuActive = (link) => {
    if (!link) return false;
    if (pathname === link || pathname.startsWith(`${link}/`)) return true;
    const extras = EXTRA_ROUTE_MATCHES[link] || [];
    return extras.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  };

  useEffect(() => {
    document.body.classList.toggle("hsl-sidebar-collapsed", collapsed);
    sessionStorage.setItem("hsl_sidebar_collapsed", String(collapsed));
    return () => {
      document.body.classList.remove("hsl-sidebar-collapsed");
    };
  }, [collapsed]);

  const logOutFun = () => {
    dispatch(logoutHandler());
    dispatch(poRemoveHandler());
  };

  return (
    <>
      <div id="kt_aside" className="aside aside-dark aside-hoverable">
        <div className="aside-logo flex-column-auto" onClick={() => dispatch(poRemoveHandler())}>
          <Link to="/po" className="logo_link">
            <img src={require("../images/image001.jpg")} alt="HSL Logo" className="img-fluid" style={{ width: "80px" }} />
          </Link>
        </div>
        {/* Aside menu */}
        <div className="aside-menu flex-column-fluid">
          <div className="hover-scroll-overlay-y mt-lg-3" style={{ height: "calc(100vh - 100px)", paddingBottom: "40px" }}>
            <div className="menu menu-column menu-title-gray-800 menu-state-title-primary menu-state-icon-primary menu-state-bullet-primary menu-arrow-gray-500">
              {sidebarData &&
                sidebarData.map((item, i) => {
                  const active = isMenuActive(item?.link);
                  return (
                    <div className="menu-item" key={i}>
                      <Link to={`${item?.link}/${po}`} className={`menu-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined}>
                        <span className="menu-icon">
                          <span className="svg-icon svg-icon-2">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
                              <rect x="2" y="2" width="9" height="9" rx="2" fill="currentColor" />
                              <rect opacity="0.3" x="13" y="2" width="9" height="9" rx="2" fill="currentColor" />
                              <rect opacity="0.3" x="13" y="13" width="9" height="9" rx="2" fill="currentColor" />
                              <rect opacity="0.3" x="2" y="13" width="9" height="9" rx="2" fill="currentColor" />
                            </svg>
                          </span>
                        </span>
                        <span className="menu-title">{item?.title}</span>
                      </Link>
                    </div>
                  );
                })}

              <div className="menu-item">
                <div className="menu-content pt-8 pb-2">
                  <span className="menu-section text-muted text-uppercase fs-8 ls-1">LogOut</span>
                </div>
              </div>
              <div data-kt-menu-trigger="click" className="menu-item">
                <Link href={"#"} onClick={() => reConfirm({ file: true }, logOutFun, "You're going to Logout!")} className="menu-link">
                  <span className="menu-icon">
                    <span className="svg-icon svg-icon-2">
                      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
                        <rect x="2" y="2" width="9" height="9" rx="2" fill="currentColor" />
                        <rect opacity="0.3" x="13" y="2" width="9" height="9" rx="2" fill="currentColor" />
                        <rect opacity="0.3" x="13" y="13" width="9" height="9" rx="2" fill="currentColor" />
                        <rect opacity="0.3" x="2" y="13" width="9" height="9" rx="2" fill="currentColor" />
                      </svg>
                    </span>
                  </span>
                  <span className="menu-title">Log Out</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* /Aside menu */}
      </div>
      <button
        type="button"
        className="hsl-sidebar-toggle"
        onClick={() => setCollapsed((prev) => !prev)}
        title={collapsed ? "Show Sidebar" : "Hide Sidebar"}
        aria-label={collapsed ? "Show Sidebar" : "Hide Sidebar"}
        aria-expanded={!collapsed}
      >
        {collapsed ? <FaChevronRight size={13} /> : <FaChevronLeft size={13} />}
      </button>
    </>
  );
}
