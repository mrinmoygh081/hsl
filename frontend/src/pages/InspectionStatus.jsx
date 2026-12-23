import React from "react";
import InspectionCall, { INSPECTION_STATUS_CONFIG } from "./InspectionCall";

// Class inspection / FAT visit reports: same flow as the Inspection Call Letter, own table
const InspectionStatus = () => <InspectionCall config={INSPECTION_STATUS_CONFIG} />;

export default InspectionStatus;
