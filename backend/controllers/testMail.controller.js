const { sendMail } = require("../services/mail.services");

const testMail = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({
                success: false,
                message: "Email address is required"
            });
        }

        const mailData = {
            subject: "Test Mail - HSL Vizag",
            message: "This is a test email. Mail service is working successfully."
        };

        const userInfo = {
            users: [
                {
                    u_type: "vendor",
                    u_email: email
                }
            ]
        };

        await sendMail(
            "MISSED_MILESTONE",
            mailData,
            userInfo,
            "TEST_MAIL"
        );

        return res.status(200).json({
            success: true,
            message: "Test mail request submitted successfully",
            email
        });

    } catch (error) {
        console.error("Test Mail Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to send test mail",
            error: error.message
        });
    }
};

module.exports = { testMail };