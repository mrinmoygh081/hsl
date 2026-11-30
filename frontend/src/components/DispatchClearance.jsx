import React, { useEffect, useState } from "react";
import { apiCallBack } from "../utils/fetchAPIs";
import { formatDate } from "../utils/getDateTimeNow";
import { DISPATCH_CLEARANCE_GRANTED } from "../constants/dispatchConstants";

/** Latest Design dispatch clearance of a PO (To-Be 6.7). Returns { clearance, isCleared, reload }. */
export const useDispatchClearance = (poNo, token) => {
  const [clearance, setClearance] = useState(null);
  const reload = async () => {
    if (!poNo || !token) return;
    try {
      const res = await apiCallBack("GET", `po/inspectionCallLetter/clearance?poNo=${poNo}`, null, token);
      setClearance(res?.status ? res.data : null);
    } catch (error) {
      console.error("Error fetching dispatch clearance:", error);
      setClearance(null);
    }
  };
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poNo, token]);
  return { clearance, isCleared: clearance?.action_type === DISPATCH_CLEARANCE_GRANTED, reload };
};

/** Banner showing the dispatch clearance status. */
export const DispatchClearanceBadge = ({ clearance }) => {
  const granted = clearance?.action_type === DISPATCH_CLEARANCE_GRANTED;
  const cls = !clearance ? "alert-secondary" : granted ? "alert-success" : "alert-danger";
  return (
    <div className={`alert ${cls} py-2 px-3 mb-0 d-inline-block`}>
      <b>Dispatch Clearance (Design): </b>
      {clearance ? clearance.action_type : "NOT GIVEN YET"}
      {clearance?.created_at ? ` on ${formatDate(clearance.created_at)}` : ""}
      {clearance?.remarks ? ` - ${clearance.remarks}` : ""}
    </div>
  );
};
