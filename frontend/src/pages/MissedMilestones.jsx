import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaBell,
  FaCheckCircle,
  FaClock,
  FaExclamationTriangle,
  FaFilter,
  FaSearch,
  FaArrowLeft,
  FaExternalLinkAlt,
  FaSyncAlt,
  FaCheckDouble,
  FaFileContract,
} from "react-icons/fa";
import MainHeader from "../components/MainHeader";
import Footer from "../components/Footer";
import { apiCallBack } from "../utils/fetchAPIs";

const formatDateDisplay = (val) => {
  if (!val || val === "--") return "--";
  if (typeof val === "number" || (/^\d+$/.test(String(val).trim()) && String(val).length <= 11)) {
    const d = new Date(Number(val) * 1000);
    return isNaN(d.getTime()) ? "--" : d.toLocaleDateString("en-GB");
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? String(val) : d.toLocaleDateString("en-GB");
};

const formatDateTimeDisplay = (val) => {
  if (!val) return "--";
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const MissedMilestones = () => {
  const navigate = useNavigate();
  const { user, token } = useSelector((state) => state.auth);

  const [notifications, setNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all"); // 'all' or 'unread'
  const [searchTerm, setSearchTerm] = useState("");
  const [stats, setStats] = useState({
    total: 0,
    unread: 0,
    active: 0,
  });

  const fetchNotifications = async (unreadOnly = false) => {
    if (!token) return;
    setIsLoading(true);
    try {
      const url = unreadOnly
        ? "missed-milestone/notifications?unread_only=true"
        : "missed-milestone/notifications";

      const res = await apiCallBack("GET", url, null, token);

      if (res?.success || res?.status) {
        const list = res?.details?.notifications || res?.data || [];
        setNotifications(list);

        setStats({
          total: res?.details?.pagination?.total ?? list.length,
          unread:
            res?.details?.unread_count !== undefined
              ? Number(res.details.unread_count)
              : list.filter((n) => !n.is_read).length,
          active: res?.details?.active_count ?? list.length,
        });
      } else {
        toast.warn(res?.message || "Failed to load notifications");
      }
    } catch (err) {
      console.error("Error fetching notifications:", err);
      toast.error("Failed to load notifications");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  /* ==========================================================================
     Mark as Read & Mark All as Read Handlers
     (Temporarily commented for now, will be used in 2nd page)
     ========================================================================== */
  /*
  const handleMarkAsRead = async (id) => {
    try {
      const res = await apiCallBack("PATCH", `missed-milestone/notifications/${id}/read`, {}, token);
      if (res?.success) {
        toast.success("Notification marked as read");
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
        );
        setStats((prev) => ({
          ...prev,
          unread: Math.max(0, prev.unread - 1),
        }));
      } else {
        toast.warn(res?.message || "Failed to update notification");
      }
    } catch (err) {
      console.error("Error marking as read:", err);
      toast.error("Failed to mark notification as read");
    }
  };

  const handleMarkAllAsRead = async () => {
    if (stats.unread === 0) {
      toast.info("No unread notifications to mark");
      return;
    }
    try {
      const res = await apiCallBack("PATCH", "missed-milestone/notifications/read-all", {}, token);
      if (res?.success) {
        toast.success("All notifications marked as read");
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setStats((prev) => ({ ...prev, unread: 0 }));
      } else {
        toast.warn(res?.message || "Failed to update notifications");
      }
    } catch (err) {
      console.error("Error marking all as read:", err);
      toast.error("Failed to mark all notifications as read");
    }
  };
  */

  // Filtered notifications
  const filteredNotifications = notifications.filter((item) => {
    const q = searchTerm.toLowerCase();
    const po = String(item.purchasing_doc_no || "").toLowerCase();
    const module = String(item.module_name || "").toLowerCase();
    const milestone = String(item.milestone_name || "").toLowerCase();
    const title = String(item.title || "").toLowerCase();
    const message = String(item.message || "").toLowerCase();

    const matchesSearch =
      !searchTerm ||
      po.includes(q) ||
      module.includes(q) ||
      milestone.includes(q) ||
      title.includes(q) ||
      message.includes(q);

    // Commented unread filter for now (will be used in 2nd page)
    /*
    if (activeTab === "unread") {
      return matchesSearch && !item.is_read;
    }
    */
    return matchesSearch;
  });

  return (
    <div className="d-flex flex-column min-vh-100 bg-light">
      <MainHeader title="Notifications" />

      <div className="content d-flex flex-column flex-column-fluid">
        <div className="container py-4 flex-grow-1">
          {/* Header Action Bar */}
          <div className="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-3">
            <div className="d-flex align-items-center gap-3">
              <button
                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-2"
                onClick={() => navigate(-1)}
                title="Back"
              >
                <FaArrowLeft />
                <span>Back</span>
              </button>
              <div>
                <h3 className="mb-0 fw-bold text-dark d-flex align-items-center gap-2">
                  <FaBell className="text-warning" />
                  Missed Milestone Notifications
                </h3>
                <small className="text-muted">
                  View and manage alert notifications for missed contractual milestones
                </small>
              </div>
            </div>

            <div className="d-flex align-items-center gap-2">
              <button
                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-2"
                onClick={() => fetchNotifications(false)}
                disabled={isLoading}
              >
                <FaSyncAlt className={isLoading ? "fa-spin" : ""} />
                <span>Refresh</span>
              </button>
              {/* Mark All as Read - Commented for now, will be used in 2nd page */}
              {/* {stats.unread > 0 && (
                <button
                  className="btn btn-sm btn-success d-inline-flex align-items-center gap-2"
                  onClick={handleMarkAllAsRead}
                >
                  <FaCheckDouble />
                  <span>Mark All as Read</span>
                </button>
              )} */}
            </div>
          </div>

          {/* Stats Cards */}
          <div className="row g-3 mb-4">
            <div className="col-md-6 col-sm-6">
              <div className="card border-0 shadow-sm p-3 bg-white">
                <div className="d-flex align-items-center justify-content-between">
                  <div>
                    <div className="text-muted small fw-semibold text-uppercase">Total Alerts</div>
                    <div className="fs-3 fw-bold text-dark mt-1">{stats.total}</div>
                  </div>
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center"
                    style={{ width: "45px", height: "45px", background: "#ebf8ff", color: "#3182ce" }}
                  >
                    <FaBell size={20} />
                  </div>
                </div>
              </div>
            </div>

            {/* Unread Alerts Card - Commented for now, will be used in 2nd page */}
            {/* <div className="col-md-4 col-sm-6">
              <div className="card border-0 shadow-sm p-3 bg-white">
                <div className="d-flex align-items-center justify-content-between">
                  <div>
                    <div className="text-muted small fw-semibold text-uppercase">Unread Alerts</div>
                    <div className="fs-3 fw-bold text-danger mt-1">{stats.unread}</div>
                  </div>
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center"
                    style={{ width: "45px", height: "45px", background: "#fff5f5", color: "#e53e3e" }}
                  >
                    <FaExclamationTriangle size={20} />
                  </div>
                </div>
              </div>
            </div> */}

            <div className="col-md-6 col-sm-6">
              <div className="card border-0 shadow-sm p-3 bg-white">
                <div className="d-flex align-items-center justify-content-between">
                  <div>
                    <div className="text-muted small fw-semibold text-uppercase">Active Milestones</div>
                    <div className="fs-3 fw-bold text-success mt-1">{stats.active}</div>
                  </div>
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center"
                    style={{ width: "45px", height: "45px", background: "#f0fff4", color: "#38a169" }}
                  >
                    <FaClock size={20} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body p-3">
              <div className="row g-3 align-items-center">
                {/* All / Unread Filter Toggle - Commented for now, will be used in 2nd page */}
                {/* <div className="col-md-6 col-12">
                  <div className="btn-group" role="group">
                    <button
                      type="button"
                      className={`btn btn-sm ${activeTab === "all" ? "btn-primary" : "btn-outline-secondary"}`}
                      onClick={() => setActiveTab("all")}
                    >
                      All ({stats.total})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${activeTab === "unread" ? "btn-primary" : "btn-outline-secondary"}`}
                      onClick={() => setActiveTab("unread")}
                    >
                      Unread Only ({stats.unread})
                    </button>
                  </div>
                </div> */}

                <div className="col-md-5 col-lg-4 col-12 ms-auto">
                  <div className="input-group input-group-sm">
                    <span className="input-group-text bg-white border-end-0">
                      <FaSearch className="text-muted" />
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Search by PO No, Milestone, Module or Title..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    {searchTerm && (
                      <button
                        className="btn btn-outline-secondary border-start-0"
                        type="button"
                        onClick={() => setSearchTerm("")}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Notifications Table */}
          <div className="card border-0 shadow-sm">
            <div className="card-body p-0">
              {isLoading ? (
                <div className="text-center py-5">
                  <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                  </div>
                  <div className="text-muted mt-2">Loading notifications...</div>
                </div>
              ) : filteredNotifications.length === 0 ? (
                <div className="text-center py-5">
                  <FaCheckCircle className="text-success mb-3" size={48} />
                  <h5 className="text-dark">No Notifications Found</h5>
                  <p className="text-muted mb-0">
                    There are no missed milestone notifications recorded.
                  </p>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        {/* Status Column - Commented for now, will be used in 2nd page */}
                        {/* <th style={{ width: "80px" }}>Status</th> */}
                        <th style={{ width: "140px" }}>PO Number</th>
                        <th style={{ width: "120px" }}>Module</th>
                        <th>Milestone Details</th>
                        <th style={{ width: "150px" }}>Contractual Date</th>
                        <th style={{ width: "170px" }}>Date & Time</th>
                        {/* Action Column - Commented for now, will be used in 2nd page */}
                        {/* <th style={{ width: "110px" }} className="text-center">Action</th> */}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredNotifications.map((item) => {
                        return (
                          <tr key={item.id}>
                            {/* Status Cell - Commented for now, will be used in 2nd page */}
                            {/* <td>
                              {item.is_read ? (
                                <span className="badge bg-secondary rounded-pill px-2 py-1">Read</span>
                              ) : (
                                <span className="badge bg-danger rounded-pill px-2 py-1">New</span>
                              )}
                            </td> */}
                            <td>
                              <Link
                                to={`/po/${item.purchasing_doc_no}`}
                                className="fw-bold text-primary text-decoration-none d-inline-flex align-items-center gap-1"
                                title="View PO Details"
                              >
                                {item.purchasing_doc_no}
                                <FaExternalLinkAlt size={10} />
                              </Link>
                            </td>
                            <td>
                              <span className="badge bg-info text-dark text-uppercase px-2 py-1">
                                {item.module_name || "--"}
                              </span>
                            </td>
                            <td>
                              <div className="fw-bold text-dark">{item.title || item.milestone_name || "Milestone Missed"}</div>
                              <div className="text-muted small mt-1" style={{ whiteSpace: "pre-wrap", maxWidth: "450px" }}>
                                {item.message || `Contractual milestone '${item.milestone_name}' was not completed on schedule.`}
                              </div>
                            </td>
                            <td>
                              <span className="text-danger fw-semibold">
                                {formatDateDisplay(item.contractual_date)}
                              </span>
                            </td>
                            <td>
                              <small className="text-muted">
                                {formatDateTimeDisplay(item.created_at)}
                              </small>
                            </td>
                            {/* Action Cell - Commented for now, will be used in 2nd page */}
                            {/* <td className="text-center">
                              {!item.is_read ? (
                                <button
                                  className="btn btn-sm btn-outline-success px-2 py-1"
                                  onClick={() => handleMarkAsRead(item.id)}
                                  title="Mark as Read"
                                >
                                  <FaCheckCircle className="me-1" />
                                  Read
                                </button>
                              ) : (
                                <span className="text-muted small">--</span>
                              )}
                            </td> */}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default MissedMilestones;
