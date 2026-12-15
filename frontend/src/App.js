import "./App.css";
import Layout from "./Layout";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import AccessibilityBar from "./a11y/AccessibilityBar";
import PageTitle from "./a11y/PageTitle";
import SiteLinks from "./a11y/SiteLinks";
import { usePreferences } from "./a11y/preferences";
import { initializeTokenRefresh } from "./utils/tokenRefresh";
import "sweetalert2/dist/sweetalert2.min.css";
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";

const PolicyPage = lazy(() => import("./a11y/PolicyPage"));

function App() {
  usePreferences(); // a change of language re-renders every screen

  useEffect(() => {
    // Initialize auto token refresh on app load
    initializeTokenRefresh();
  }, []);

  return (
    <BrowserRouter>
      <PageTitle />
      <AccessibilityBar />
      <div id="main-content">
        <Routes>
          <Route
            path="/policies/:page"
            element={
              <Suspense fallback={null}>
                <PolicyPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Layout />} />
        </Routes>
      </div>
      <SiteLinks />
    </BrowserRouter>
  );
}

export default App;
