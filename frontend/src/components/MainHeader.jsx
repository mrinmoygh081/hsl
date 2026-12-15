import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import logoheader from "../images/image001.jpg";
import { useDispatch, useSelector } from "react-redux";
import { reConfirm } from "../utils/reConfirm";
import { logoutHandler } from "../redux/slices/loginSlice";
import { poRemoveHandler } from "../redux/slices/poSlice";
import { ASSIGNER, DEPT_DESIGN, DEPT_FI, DEPT_IT, DEPT_QAP, USER_HSL_CONTRACT, USER_HSL_HR, USER_HSL_PURCHASE, USER_VENDOR } from "../constants/userConstants";
import { toast } from "react-toastify";
import { apiCallBack } from "../utils/fetchAPIs";
import {
  FaCog,
  FaFileAlt,
  FaKey,
  FaUserTie,
  FaEye,
  FaEyeSlash,
  FaTimes,
  FaChartLine,
  FaBuilding,
  FaPaintBrush,
  FaCheckCircle,
  FaTasks,
  FaFileContract,
  FaSignOutAlt,
  FaChevronDown,
  FaHeadset,
  FaCalendarAlt,
  FaFileInvoice,
  FaFileExcel,
  FaBell,
  FaUsersCog,
} from "react-icons/fa";
import { MdDashboard } from "react-icons/md";
import { checkPasswordStrength, validatePassword } from "../utils/registrationUtils";
import { getEncryptedPasswordForAPI } from "../utils/encryptionUtils";
import "../cssgrse/mainheader.css";

const MainHeader = ({ title }) => {
  const dispatch = useDispatch();
  const { user, isLoggedIn, token, refreshToken } = useSelector((state) => state.auth);
  const [ischangepasswordPopup, setIschangepasswordPopup] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ old_pw: "", new_pw: "", confirm_pw: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordStrength, setPasswordStrength] = useState({ score: 0, message: "", color: "text-secondary" });
  const [settingOpen, setSettingOpen] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const fetchNotifications = async () => {
      if (!token) return;
      try {
        const res = await apiCallBack("GET", "missed-milestone/notifications", null, token);
        if (!isMounted) return;
        if (res?.success || res?.status) {
          const count =
            res?.details?.unread_count !== undefined
              ? Number(res.details.unread_count)
              : res?.unread_count !== undefined
                ? Number(res.unread_count)
                : Array.isArray(res?.details?.notifications)
                  ? res.details.notifications.filter((n) => !n.is_read).length
                  : Array.isArray(res?.data)
                    ? res.data.length
                    : 0;
          setNotificationCount(count || 0);
        }
      } catch (err) {
        console.error("Error fetching missed milestone notifications:", err);
      }
    };

    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [token]);
  console.log(user, "user name");

  const logOutFun = async () => {
    try {
      if (refreshToken) await apiCallBack("POST", "auth2/logout", { refreshToken }, token);
    } catch (error) {
      console.error("Logout API error:", error);
    } finally {
      dispatch(logoutHandler());
      dispatch(poRemoveHandler());
    }
  };

  useEffect(() => {
    if (passwordChanged) {
      const timer = setTimeout(() => handleAutoLogout(), 3000);
      return () => clearTimeout(timer);
    }
  }, [passwordChanged]);

  const handleAutoLogout = async () => {
    try {
      toast.info("Logging out after password change... Please login again.");
      if (refreshToken) await apiCallBack("POST", "auth2/logout", { refreshToken }, token);
    } catch (error) {
      console.error("Auto logout API error:", error);
    } finally {
      dispatch(logoutHandler());
      dispatch(poRemoveHandler());
      setPasswordChanged(false);
      setTimeout(() => toast.success("Password changed successfully! Please login with your new password."), 500);
    }
  };

  useEffect(() => {
    if (!isLoggedIn) toast.warning("This user does not have permission to access the dashboard!");
  }, [isLoggedIn]);

  useEffect(() => {
    if (passwordForm.new_pw) {
      setPasswordStrength(checkPasswordStrength(passwordForm.new_pw, user?.vendor_code));
    } else {
      setPasswordStrength({ score: 0, message: "", color: "text-secondary" });
    }
  }, [passwordForm.new_pw, user?.vendor_code]);

  const handleInputChange = (e) => setPasswordForm({ ...passwordForm, [e.target.name]: e.target.value });

  const PasswordchangeBtn = async () => {
    setIsSubmitting(true);
    if (passwordForm.new_pw !== passwordForm.confirm_pw) {
      toast.warn("New Password and Confirm Password do not match.");
      setIsSubmitting(false);
      return;
    }
    if (!validatePassword(passwordForm.new_pw, user?.vendor_code, toast)) {
      setIsSubmitting(false);
      return;
    }
    if (passwordStrength.score < 3) {
      toast.warn("Password is too weak. Please choose a stronger password.");
      setIsSubmitting(false);
      return;
    }
    try {
      const oldPasswordEncrypted = getEncryptedPasswordForAPI(passwordForm.old_pw, "AES_CBC");
      const newPasswordEncrypted = getEncryptedPasswordForAPI(passwordForm.new_pw, "AES_CBC");
      const payload = { user_code: user?.vendor_code, old_pw: oldPasswordEncrypted, new_pw: newPasswordEncrypted, encryption_type: "aes_cbc_pkcs7" };
      const res = await apiCallBack("POST", `auth2/updatePassword`, payload, token);
      if (res?.status) {
        setIschangepasswordPopup(false);
        setPasswordForm({ old_pw: "", new_pw: "", confirm_pw: "" });
        toast.success(
          <div>
            <div className="fw-bold">✅ Password Changed Successfully!</div>
            <small>You will be logged out automatically in 3 seconds...</small>
          </div>,
          { autoClose: 3000, closeButton: false },
        );
        setPasswordChanged(true);
      } else {
        toast.warn(res?.message || "Failed to change password.");
        setIsSubmitting(false);
      }
    } catch (error) {
      console.error("❌ Change Password Error:", error);
      toast.error("An error occurred while changing the password.");
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => reConfirm({ file: true }, logOutFun, "You're going to Logout!");

  const closePasswordPopup = () => {
    setIschangepasswordPopup(false);
    setPasswordForm({ old_pw: "", new_pw: "", confirm_pw: "" });
    setShowOldPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  };

  const renderPasswordStrength = () =>
    passwordForm.new_pw && (
      <div className="mt-2">
        <div className="d-flex justify-content-between align-items-center mb-1">
          <small className="text-muted">Password Strength:</small>
          <small className={`fw-bold ${passwordStrength.color}`}>
            {passwordStrength.score <= 2 ? "Weak" : passwordStrength.score <= 3 ? "Fair" : passwordStrength.score <= 4 ? "Good" : "Strong"}
          </small>
        </div>
        <div className="progress" style={{ height: "8px", borderRadius: "4px" }}>
          <div
            className={`progress-bar ${passwordStrength.color.replace("text-", "bg-")}`}
            role="progressbar"
            style={{ width: `${(passwordStrength.score / 5) * 100}%`, transition: "width 0.3s ease" }}
          ></div>
        </div>
        {passwordStrength.message && (
          <small className={`mt-1 d-block ${passwordStrength.color}`}>
            <i className={`fas fa-${passwordStrength.score <= 2 ? "exclamation-triangle" : "check-circle"} me-1`}></i>
            {passwordStrength.message}
          </small>
        )}
      </div>
    );

  const renderPasswordRequirements = () => (
    <div className="mt-3">
      <small className="text-muted fw-semibold d-block mb-2">Password Requirements:</small>
      <div className="row">
        <div className="col-6">
          {[
            { test: passwordForm.new_pw.length >= 8, label: "Min. 8 characters" },
            { test: /[A-Z]/.test(passwordForm.new_pw), label: "One uppercase (A-Z)" },
            { test: /[a-z]/.test(passwordForm.new_pw), label: "One lowercase (a-z)" },
          ].map(({ test, label }) => (
            <small key={label} className="d-flex align-items-center mb-1">
              <span className={`me-2 ${test ? "text-success" : "text-muted"}`}>
                <i className={`fas fa-${test ? "check-circle" : "circle"} fa-xs`}></i>
              </span>
              <span>{label}</span>
            </small>
          ))}
        </div>
        <div className="col-6">
          {[
            { test: /[0-9]/.test(passwordForm.new_pw), label: "One number (0-9)" },
            { test: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(passwordForm.new_pw), label: "Special character" },
          ].map(({ test, label }) => (
            <small key={label} className="d-flex align-items-center mb-1">
              <span className={`me-2 ${test ? "text-success" : "text-muted"}`}>
                <i className={`fas fa-${test ? "check-circle" : "circle"} fa-xs`}></i>
              </span>
              <span>{label}</span>
            </small>
          ))}
        </div>
      </div>
    </div>
  );

  const showQAP =
    user?.department_id === DEPT_IT ||
    user?.department_id === DEPT_QAP ||
    user?.department_id === DEPT_DESIGN ||
    user?.vendor_code === "601824" ||
    user?.vendor_code === "600233" ||
    user?.vendor_code === "601824";
  const showBGBTN =
    user?.department_id === DEPT_IT || user?.department_id === DEPT_FI || user?.vendor_code === "601824" || user?.vendor_code === "600233" || user?.vendor_code === "601824";
  const showDrawing =
    user?.department_id === DEPT_IT || user?.department_id === DEPT_DESIGN || user?.vendor_code === "601824" || user?.vendor_code === "600233" || user?.vendor_code === "601824";
  const showBTN = user?.user_type !== USER_VENDOR;
  const showHR =
    user?.department_id === USER_HSL_PURCHASE ||
    user?.department_id === DEPT_FI ||
    user?.department_id === USER_HSL_HR ||
    user?.department_id === DEPT_IT ||
    user?.user_type === USER_VENDOR ||
    user?.department_id === USER_HSL_CONTRACT ||
    user?.vendor_code === "199609";
  // GST Upload strictly visible only to Finance department users (department_id === 15)
  const showFinance = Number(user?.user_type) !== USER_VENDOR && Number(user?.department_id) === DEPT_FI;
  // User Active/Inactive strictly visible only to IT Dept Nodal (department_id === 1 && internal_role_id === 1) or K375 (Sadasiva Sir)
  const showUserStatus =
    Number(user?.user_type) !== USER_VENDOR &&
    ((Number(user?.department_id) === DEPT_IT && Number(user?.internal_role_id) === ASSIGNER) || String(user?.vendor_code || "").trim() === "K375");

  return (
    <>
      <nav className="mh-navbar">
        <div className="mh-inner">
          {/* LOGO + TITLE */}
          <div className="mh-brand">
            <Link to="/">
              <img src={logoheader} alt="HSL Logo" className="mh-logo" />
            </Link>
            <div className="mh-title-block">
              <span className="mh-title">{title}</span>
            </div>
          </div>

          {/* NAV LINKS */}
          <div className="mh-nav">
            {/* MY TASK */}
            <Link to="/" className="mh-nav-item" onClick={() => dispatch(poRemoveHandler())} title="My Task">
              <FaTasks className="mh-nav-icon" />
              <span>MY TASK</span>
            </Link>

            {/* PO LIST */}
            <Link to="/po" className="mh-nav-item" title="PO List">
              <FaFileAlt className="mh-nav-icon" />
              <span>PO LIST</span>
            </Link>

            {/* QAP */}
            {showQAP && (
              <Link to="/dashboard/qa" className="mh-nav-item mh-nav-item--qap" title="QAP">
                <FaCheckCircle className="mh-nav-icon" />
                <span>QAP</span>
              </Link>
            )}

            {/* BG */}
            {showBGBTN && (
              <Link to="/dashboard/bg" className="mh-nav-item mh-nav-item--bg" title="BG">
                <FaBuilding className="mh-nav-icon" />
                <span>BG</span>
              </Link>
            )}

            {/* BTN */}
            {showBTN && (
              <Link to="/dashboard/btn" className="mh-nav-item mh-nav-item--btn" title="BTN">
                <FaChartLine className="mh-nav-icon" />
                <span>BTN</span>
              </Link>
            )}

            {/* WDC */}
            {showBGBTN && (
              <Link to="/dashboard/wdc" className="mh-nav-item mh-nav-item--wdc" title="WDC">
                <FaFileContract className="mh-nav-icon" />
                <span>WDC</span>
              </Link>
            )}

            {/* DRAWING */}
            {showDrawing && (
              <Link to="/dashboard/drawing" className="mh-nav-item mh-nav-item--drawing" title="Drawing">
                <FaPaintBrush className="mh-nav-icon" />
                <span>DRAWING</span>
              </Link>
            )}

            {/* DISPATCH (To-Be 6.9) */}
            {showBTN && (
              <Link to="/dashboard/dispatch" className="mh-nav-item mh-nav-item--drawing" title="Dispatch">
                <FaFileAlt className="mh-nav-icon" />
                <span>DISPATCH</span>
              </Link>
            )}

            {/* ILMS */}
            {showBTN && (
              <Link to="/dashboard/ilms" className="mh-nav-item mh-nav-item--drawing" title="ILMS">
                <FaCheckCircle className="mh-nav-icon" />
                <span>ILMS</span>
              </Link>
            )}

            {/* BG EXTENSION */}
            {user?.user_type === 0 && (
              <Link to="/bg-extension" className="mh-nav-item" title="BG Extension">
                <FaFileAlt className="mh-nav-icon" />
                <span>BG EXT</span>
              </Link>
            )}

            {/* HR COMP */}
            {showHR && (
              <Link to="/contract-cell" className="mh-nav-item mh-nav-item--hr" title="HR Compliance">
                <FaUserTie className="mh-nav-icon" />
                <span>HR COMP</span>
              </Link>
            )}

            {/* SETTING DROPDOWN */}
            <div className="mh-dropdown" onMouseEnter={() => setSettingOpen(true)} onMouseLeave={() => setSettingOpen(false)}>
              <button className="mh-nav-item mh-dropdown-trigger" title="Settings">
                <FaCog className={`mh-nav-icon ${settingOpen ? "mh-cog-open" : "mh-cog-spin"}`} />
                <span>Setting</span>
                <FaChevronDown className={`mh-chevron ${settingOpen ? "mh-chevron-open" : ""}`} />
              </button>
              <div className={`mh-dropdown-menu ${settingOpen ? "mh-dropdown-menu--open" : ""}`}>
                {(user?.vendor_code === "600233" || user?.vendor_code === "602717") && (
                  <Link to="/authorisation" className="mh-dropdown-item">
                    <FaCog size={13} />
                    <span>Authorization</span>
                  </Link>
                )}
                <Link to="/holiday-calendar" className="mh-dropdown-item">
                  <FaCalendarAlt size={13} />
                  <span>Holiday Calendar</span>
                </Link>
                <button className="mh-dropdown-item" onClick={() => setIschangepasswordPopup(true)}>
                  <FaKey size={13} />
                  <span>Change Password</span>
                </button>
              </div>
            </div>

            {/* NON PO */}
            <Link to="/non-po" className="mh-nav-item mh-nav-item--nonpo" title="Non PO">
              <FaFileInvoice className="mh-nav-icon" />
              <span>NON PO</span>
            </Link>

            {/* USER STATUS (Visible only to IT Nodal & K375) */}
            {showUserStatus && (
              <Link to="/user-status" className="mh-nav-item mh-nav-item--users" title="User Active / Inactive">
                <FaUsersCog className="mh-nav-icon" />
                <span>USER STATUS</span>
              </Link>
            )}

            {/* NOTIFICATION (Bell Icon) */}
            <Link to="/notifications" className="mh-nav-item mh-nav-item--notification" title="Missed Milestone Notifications">
              <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <FaBell style={{ fontSize: "16px" }} className={`mh-nav-icon ${notificationCount > 0 ? "mh-bell-active" : ""}`} />
                {notificationCount > 0 && <span className="mh-notification-badge">{notificationCount > 99 ? "99+" : notificationCount}</span>}
              </div>
            </Link>

            {showFinance && (
              <Link to="/gst-upload" className="mh-nav-item mh-nav-item--gst" title="GST">
                <FaFileExcel className="mh-nav-icon" />
                <span>GST</span>
              </Link>
            )}
          </div>

          {/* USER INFO */}
          <div className="mh-user">
            <div className="mh-user-info">
              <span className="mh-user-label">Username:</span>
              <span className="mh-user-code" title={user?.name}>
                {user?.name}
              </span>
            </div>

            <button className="mh-logout-btn" onClick={handleLogout} title="Logout">
              <FaSignOutAlt />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </nav>

      {/* ===== CHANGE PASSWORD MODAL ===== */}
      {ischangepasswordPopup && (
        <div className="change-password-overlay" onClick={closePasswordPopup}>
          <div className="change-password-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                <FaKey className="me-2" /> Change Password
              </h3>
              <button className="modal-close-btn" aria-label="Close" onClick={closePasswordPopup}>
                <FaTimes />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                PasswordchangeBtn();
              }}
            >
              <div className="modal-body">
                <div className="form-group mb-3">
                  <label className="form-label">Old Password</label>
                  <div className="input-group">
                    <input
                      type={showOldPassword ? "text" : "password"}
                      name="old_pw"
                      className="form-control"
                      value={passwordForm.old_pw}
                      onChange={handleInputChange}
                      required
                      autoFocus
                    />
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => setShowOldPassword(!showOldPassword)}
                      aria-label={showOldPassword ? "Hide password" : "Show password"}
                    >
                      {showOldPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                </div>
                <div className="form-group mb-3">
                  <label className="form-label">New Password</label>
                  <div className="input-group">
                    <input type={showNewPassword ? "text" : "password"} name="new_pw" className="form-control" value={passwordForm.new_pw} onChange={handleInputChange} required />
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      aria-label={showNewPassword ? "Hide password" : "Show password"}
                    >
                      {showNewPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                  {renderPasswordStrength()}
                  {renderPasswordRequirements()}
                </div>
                <div className="form-group mb-3">
                  <label className="form-label">Confirm Password</label>
                  <div className="input-group">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      name="confirm_pw"
                      className="form-control"
                      value={passwordForm.confirm_pw}
                      onChange={handleInputChange}
                      required
                    />
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closePasswordPopup}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? "Changing..." : "Change Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default MainHeader;
