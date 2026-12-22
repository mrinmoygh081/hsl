import React from "react";
import { useSelector } from "react-redux";
import Footer from "../components/Footer";
import MainHeader from "../components/MainHeader";
import BGRequests from "../components/BGRequests";
import { DEPT_FI } from "../constants/userConstants";

// Pending BG extension / release requests of the logged-in Dealing Officer or Finance user
const BGExtensionSub = () => {
  const { user } = useSelector((state) => state.auth);
  const isFinance = user?.department_id === DEPT_FI;

  return (
    <div className="d-flex flex-column flex-root">
      <div className="page d-flex flex-row flex-column-fluid">
        <div className="d-flex flex-column flex-row-fluid">
          <MainHeader title={"BG Extension/Release"} />
          <div className="content d-flex flex-column flex-column-fluid">
            <div className="post d-flex flex-column-fluid">
              <div className="container">
                <div className="row g-5 g-xl-8">
                  <div className="col-12">
                    <div className="card-body p-3">
                      <p className="text-muted">
                        {isFinance
                          ? "Extension/Release requests forwarded by the Dealing Officer, pending Finance action."
                          : "Extension/Release requests submitted by vendors against an accepted Bank Guarantee, pending your review."}
                      </p>
                      <BGRequests />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <Footer />
        </div>
      </div>
    </div>
  );
};

export default BGExtensionSub;
