import React, { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaCaretLeft,
  FaCheckCircle,
  FaSearch,
  FaSync,
  FaTimesCircle,
  FaUsersCog,
} from "react-icons/fa";
import MainHeader from "../../components/MainHeader";
import Footer from "../../components/Footer";
import SkeletonLoader from "../../loader/SkeletonLoader";
import { apiCallBack } from "../../utils/fetchAPIs";
import { reConfirm } from "../../utils/reConfirm";
import { checkTypeArr } from "../../utils/smallFun";
import {
  ASSIGNER,
  DEPT_IT,
  GENERALUSER,
  NODALOFFICER,
  USER_VENDOR,
} from "../../constants/userConstants";

const INITIAL_FILTERS = {
  search: "",
  department_id: "",
  internal_role_id: "",
  is_active: "",
};

const UserStatus = () => {
  const navigate = useNavigate();
  const { user, token } = useSelector((state) => state.auth);

  // Access strictly limited to IT Dept Nodal Officer (department_id === 1 && internal_role_id === 1) or K375 (Sadasiva Sir)
  const hasAccess =
    Number(user?.user_type) !== USER_VENDOR &&
    ((Number(user?.department_id) === DEPT_IT && Number(user?.internal_role_id) === ASSIGNER) ||
      String(user?.vendor_code || "").trim() === "K375");

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [departments, setDepartments] = useState([]);
  const [empList, setEmpList] = useState([]);
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);

  const fetchDepartments = useCallback(async () => {
    try {
      const res = await apiCallBack("GET", "auth2/department-master-list", null, token);
      if (res?.status && Array.isArray(res.data)) {
        setDepartments(res.data);
      }
    } catch (error) {
      console.error("Failed to fetch departments:", error);
    }
  }, [token]);

  const fetchEmpList = useCallback(
    async (activeFilters = filters) => {
      if (!token || !hasAccess) return;
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (activeFilters.search?.trim()) {
          params.append("search", activeFilters.search.trim());
        }
        if (activeFilters.department_id) {
          params.append("department_id", activeFilters.department_id);
        }
        if (activeFilters.internal_role_id) {
          params.append("internal_role_id", activeFilters.internal_role_id);
        }
        if (activeFilters.is_active !== "") {
          params.append("is_active", activeFilters.is_active);
        }

        const qs = params.toString();
        const url = qs ? `auth2/getEmpList?${qs}` : "auth2/getEmpList";
        const res = await apiCallBack("GET", url, null, token);

        if (res?.status && Array.isArray(res.data)) {
          setEmpList(res.data);
          setSelectedCodes([]);
        } else {
          setEmpList([]);
          if (res?.message) toast.warn(res.message);
        }
      } catch (error) {
        console.error("Error fetching employee list:", error);
        toast.error("Failed to fetch employee list.");
      } finally {
        setLoading(false);
      }
    },
    [token, hasAccess, filters]
  );

  useEffect(() => {
    if (hasAccess && token) {
      fetchDepartments();
      fetchEmpList(INITIAL_FILTERS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAccess, token]);

  const executeStatusUpdate = async (userCodes, targetStatus) => {
    if (!userCodes.length || updating) return;
    setUpdating(true);
    try {
      const payload = userCodes.map((code) => ({
        user_code: code,
        status: Number(targetStatus),
      }));

      const res = await apiCallBack("POST", "auth2/updateEmpStatus", payload, token);
      if (res?.status) {
        const actionLabel = Number(targetStatus) === 1 ? "activated" : "deactivated";
        toast.success(`${payload.length} user(s) ${actionLabel} successfully.`);
        setSelectedCodes([]);
        await fetchEmpList(filters);
      } else {
        toast.error(res?.message || "Failed to update employee status.");
      }
    } catch (error) {
      console.error("Error updating employee status:", error);
      toast.error("Failed to update employee status.");
    } finally {
      setUpdating(false);
    }
  };

  const handleSingleAction = (emp) => {
    const isCurrentlyActive = Number(emp.is_active) === 1;
    const nextStatus = isCurrentlyActive ? 0 : 1;
    const actionText = isCurrentlyActive ? "deactivate" : "activate";
    reConfirm(
      { file: true },
      () => executeStatusUpdate([emp.user_code], nextStatus),
      `Are you sure you want to ${actionText} ${emp.name || emp.user_code} (${emp.user_code})?`
    );
  };

  const handleBulkAction = (targetStatus) => {
    if (!selectedCodes.length) {
      toast.warn("Please select at least one employee.");
      return;
    }
    const actionText = Number(targetStatus) === 1 ? "activate" : "deactivate";
    reConfirm(
      { file: true },
      () => executeStatusUpdate(selectedCodes, targetStatus),
      `Are you sure you want to ${actionText} ${selectedCodes.length} selected user(s)?`
    );
  };

  const handleToggleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedCodes(empList.map((emp) => emp.user_code).filter(Boolean));
    } else {
      setSelectedCodes([]);
    }
  };

  const handleToggleRow = (userCode) => {
    setSelectedCodes((prev) =>
      prev.includes(userCode) ? prev.filter((code) => code !== userCode) : [...prev, userCode]
    );
  };

  const handleFilterChange = (field, value) => {
    const next = { ...filters, [field]: value };
    setFilters(next);
    if (field !== "search") {
      fetchEmpList(next);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchEmpList(filters);
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    fetchEmpList(INITIAL_FILTERS);
  };

  if (!hasAccess) {
    return (
      <div className="d-flex flex-column min-vh-100 bg-light">
        <MainHeader title="User Active / Inactive" />
        <div className="container py-5 text-center flex-grow-1">
          <div className="card shadow-sm p-5 mx-auto" style={{ maxWidth: "600px" }}>
            <h4 className="text-danger mb-3">Access Restricted</h4>
            <p className="text-muted">
              This screen is accessible only to IT Department Nodal Officer or authorized personnel.
            </p>
            <div className="mt-3">
              <button className="btn btn-primary" onClick={() => navigate("/")}>
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const allSelected =
    empList.length > 0 && selectedCodes.length === empList.filter((e) => e.user_code).length;

  return (
    <div className="d-flex flex-column min-vh-100 bg-light">
      <MainHeader title="User Active / Inactive" />

      <div className="content d-flex flex-column flex-column-fluid">
        <div className="container py-4 flex-grow-1">
          {/* Page Header */}
          <div className="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
            <div className="d-flex align-items-center">
              <button
                className="btn btn-sm btn-outline-secondary me-3 d-inline-flex align-items-center"
                type="button"
                onClick={() => navigate(-1)}
                title="Go Back"
              >
                <FaCaretLeft className="fs-5 me-1" /> Back
              </button>
              <div>
                <h3 className="mb-0 fw-bold text-dark d-flex align-items-center gap-2">
                  <FaUsersCog className="text-primary" /> Employee Status Management
                </h3>
                <small className="text-muted">
                  Activate or deactivate internal HSL employee portal accounts
                </small>
              </div>
            </div>
          </div>

          {/* Filter Card */}
          <div className="card shadow-sm border-0 mb-4">
            <div className="card-body p-3">
              <form onSubmit={handleSearchSubmit} className="row g-3 align-items-end">
                <div className="col-12 col-md-4 col-lg-3">
                  <label className="form-label small fw-semibold mb-1">
                    Search Name / Emp Code
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. K375 or Name"
                    value={filters.search}
                    onChange={(e) => handleFilterChange("search", e.target.value)}
                  />
                </div>

                <div className="col-12 col-md-4 col-lg-3">
                  <label className="form-label small fw-semibold mb-1">Department</label>
                  <select
                    className="form-select form-select-sm"
                    value={filters.department_id}
                    onChange={(e) => handleFilterChange("department_id", e.target.value)}
                  >
                    <option value="">All Departments</option>
                    {checkTypeArr(departments) &&
                      departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="col-12 col-md-4 col-lg-2">
                  <label className="form-label small fw-semibold mb-1">Internal Role</label>
                  <select
                    className="form-select form-select-sm"
                    value={filters.internal_role_id}
                    onChange={(e) => handleFilterChange("internal_role_id", e.target.value)}
                  >
                    <option value="">All Roles</option>
                    <option value={NODALOFFICER}>Nodal Officer</option>
                    <option value={GENERALUSER}>General User</option>
                  </select>
                </div>

                <div className="col-12 col-md-4 col-lg-2">
                  <label className="form-label small fw-semibold mb-1">Status</label>
                  <select
                    className="form-select form-select-sm"
                    value={filters.is_active}
                    onChange={(e) => handleFilterChange("is_active", e.target.value)}
                  >
                    <option value="">All</option>
                    <option value="1">Active</option>
                    <option value="0">Inactive</option>
                  </select>
                </div>

                <div className="col-12 col-md-8 col-lg-2 d-flex gap-2">
                  <button
                    type="submit"
                    className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1 flex-grow-1 justify-content-center"
                    disabled={loading}
                  >
                    <FaSearch /> Search
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                    onClick={handleResetFilters}
                    disabled={loading}
                    title="Reset Filters"
                  >
                    <FaSync />
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Employee Table Card */}
          <div className="card shadow-sm border-0">
            <div className="card-header bg-white py-3 border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2">
                <span className="fw-semibold text-dark">
                  Employees List ({empList.length})
                </span>
                {selectedCodes.length > 0 && (
                  <span className="badge bg-primary">{selectedCodes.length} selected</span>
                )}
              </div>

              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm btn-success d-inline-flex align-items-center gap-1 fw-semibold"
                  disabled={!selectedCodes.length || updating}
                  onClick={() => handleBulkAction(1)}
                >
                  <FaCheckCircle /> Activate Selected
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger d-inline-flex align-items-center gap-1 fw-semibold"
                  disabled={!selectedCodes.length || updating}
                  onClick={() => handleBulkAction(0)}
                >
                  <FaTimesCircle /> Deactivate Selected
                </button>
              </div>
            </div>

            <div className="card-body p-3">
              <div className="table-responsive" style={{ maxHeight: "550px", overflowY: "auto" }}>
                <table className="table table-striped table-bordered table_height align-middle mb-0">
                  <thead>
                    <tr className="border-0">
                      <th className="text-center" style={{ width: "42px" }}>
                        <input
                          type="checkbox"
                          className="form-check-input"
                          checked={allSelected}
                          onChange={handleToggleSelectAll}
                          disabled={loading || !empList.length}
                          aria-label="Select all employees"
                        />
                      </th>
                      <th style={{ width: "55px" }}>#</th>
                      <th>Emp Code</th>
                      <th>Name</th>
                      <th>Department</th>
                      <th>Internal Role</th>
                      <th>Email</th>
                      <th className="text-center">Status</th>
                      <th className="text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={9}>
                          <SkeletonLoader col={9} row={6} />
                        </td>
                      </tr>
                    ) : checkTypeArr(empList) && empList.length > 0 ? (
                      empList.map((emp, index) => {
                        const isActive = Number(emp.is_active) === 1;
                        const isChecked = selectedCodes.includes(emp.user_code);
                        return (
                          <tr key={emp.user_code || index}>
                            <td className="text-center">
                              <input
                                type="checkbox"
                                className="form-check-input"
                                checked={isChecked}
                                onChange={() => handleToggleRow(emp.user_code)}
                                disabled={!emp.user_code || updating}
                                aria-label={`Select ${emp.user_code}`}
                              />
                            </td>
                            <td>{index + 1}</td>
                            <td className="fw-semibold">{emp.user_code || "--"}</td>
                            <td>{emp.name || "--"}</td>
                            <td>{emp.depertment_name || "--"}</td>
                            <td>{emp.internal_role || "--"}</td>
                            <td>{emp.email || "--"}</td>
                            <td className="text-center">
                              <span
                                className={`badge ${
                                  isActive ? "bg-success" : "bg-danger"
                                }`}
                              >
                                {isActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="text-center">
                              <button
                                type="button"
                                className={`btn btn-sm fw-semibold ${
                                  isActive ? "btn-outline-danger" : "btn-outline-success"
                                }`}
                                disabled={updating || !emp.user_code}
                                onClick={() => handleSingleAction(emp)}
                              >
                                {isActive ? "Deactivate" : "Activate"}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={9} className="text-center py-4 text-muted">
                          No employees found matching the selected criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default UserStatus;
