const { verifyGSTRecord } = require("./gstVerification.service");


const { calculateInvoice } = require("./invoiceCalculation.service");


const processExtractedInvoice = async (
  client,
  invoiceData,
  invoiceDate,
  gstResult,
  continueWithPenalty = false,
) => {
  try {
    console.log("GST Verification:", gstResult);
    console.log("Continue With Penalty:", continueWithPenalty);

    // STEP 1: GST verification
    if (!gstResult?.found && !continueWithPenalty) {
      return {
        success: false,
        requiresConfirmation: true,
        status: gstResult?.reason || "GST_NOT_FOUND",
        message: gstResult?.message || "GST record not found",

        penaltyPercentage: 10,
      };
    }

    // Gate entry / GRN amount checks by invoice number were removed (To-Be 6.14): the vendor or DO
    // now selects the GRNs explicitly and the GRN total is validated at submission (grnSelection.services).

    // STEP 4: Calculate invoice amount
    const penaltyApplicable = !gstResult?.found && continueWithPenalty === true;

    const amountDetails = calculateInvoice(
      invoiceData.sub_total,
      penaltyApplicable,
    );

    // STEP 5: Final response
    return {
      success: true,
      requiresConfirmation: false,
      status: "VERIFIED",
      message: "Invoice successfully verified",

      gstVerification: gstResult,

      invoiceDetails: invoiceData,

      amountDetails,
    };
  } catch (error) {
    console.error("processExtractedInvoice error:", error);
    throw error;
  }
};
module.exports = {
  processExtractedInvoice,
};
