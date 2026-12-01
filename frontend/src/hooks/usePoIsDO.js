import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { apiCallBack } from "../utils/fetchAPIs";

/**
 * True when the logged-in HSL user is the Dealing Officer of the PO.
 * Uses the selected PO in the store and confirms with po/details (the page may be opened directly).
 */
const usePoIsDO = (poNo) => {
  const { user, token } = useSelector((state) => state.auth);
  const { isDO: isDOFromStore } = useSelector((state) => state.selectedPO || {});
  const [poIsDO, setPoIsDO] = useState(false);
  const isVendor = Number(user?.user_type) === 1;

  useEffect(() => {
    if (!poNo || !token || isVendor) return;
    apiCallBack("GET", `po/details?id=${poNo}`, null, token)
      .then((res) => setPoIsDO(Boolean(res?.status && res?.data?.[0]?.isDO)))
      .catch((error) => console.error("Error fetching PO details:", error));
  }, [poNo, token, isVendor]);

  return !isVendor && (Boolean(isDOFromStore) || poIsDO);
};

export default usePoIsDO;
