export const clrLegend = (flag) => {
  let clr = "";
  if (flag === "REJECTED") {
    clr = "red";
  } else if (
    flag === "ACCEPTED" ||
    flag === "APPROVED" ||
    flag === "RECEIVED" ||
    flag === "RELEASED" ||
    flag === "QR_RELEASED" ||
    flag === "JRI COMPLETED"
  ) {
    clr = "green";
  } else if (flag === "SUBMITTED" || flag === "RE_SUBMITTED" || flag === "VENDOR DOCUMENTS") {
    clr = "orange";
  } else if (flag === "ASSIGNED" || flag === "JRI SCHEDULED" || flag === "DOCUMENT REQUEST") {
    clr = "blue";
  } else if (flag === "FORWARD_TO_FINANCE") {
    clr = "blue";
  } else if (flag === "RETURN_TO_DO") {
    clr = "orange";
  } else if (flag === "SUBMITTED_BY_VENDOR") {
    clr = "yellow";
  } else if (flag === "HOLD") {
    clr = "red";
  } else if (flag === "SUBMITTED_BY_DO") {
    clr = "blue";
  } else if (flag === "FORWARDED_TO_FI_STAFF") {
    clr = "orange";
  } else {
    clr = "black";
  }
  return clr;
};
