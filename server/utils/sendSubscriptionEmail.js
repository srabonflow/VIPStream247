const SibApiV3Sdk = require("sib-api-v3-sdk");
const { getDb } = require("../db/mongo");

const defaultClient = SibApiV3Sdk.ApiClient.instance;
const apiKeyAuth = defaultClient.authentications["api-key"];

async function getTransactionalApi(smtpConfig = null) {
  let key = String(smtpConfig?.brevoApiKey || "").trim();
  if (!key) {
    try {
      const settings = await getDb()
        .collection("site_settings")
        .findOne({ _id: "default" }, { projection: { "smtpConfig.brevoApiKey": 1 } });
      key = String(settings?.smtpConfig?.brevoApiKey || "").trim();
    } catch {
      // Fallback to env
    }
  }
  if (!key) key = String(process.env.BREVO_API_KEY || "").trim();
  if (!key) return null;
  apiKeyAuth.apiKey = key;
  return new SibApiV3Sdk.TransactionalEmailsApi();
}

async function getBrandConfig() {
  let settings = null;
  try {
    settings = await getDb().collection("site_settings").findOne(
      { _id: "default" },
      { projection: { brand: 1, logoUrl: 1, smtpConfig: 1 } }
    );
  } catch {
    // Fallback to env defaults if DB is not ready
  }

  const smtp = settings?.smtpConfig || {};
  const siteUrl = String(smtp.siteUrl || process.env.SITE_URL || "https://viaplaycast.com")
    .trim()
    .replace(/\/+$/, "");
  const backupUrl = String(process.env.BACKUP_SITE_URL || "")
    .trim()
    .replace(/\/+$/, "");

  const brandName = String(settings?.brand || process.env.BRAND_NAME || "ViaPlayCast").trim();
  const logoUrl = String(
    smtp.logoUrl || settings?.logoUrl || process.env.LOGO_URL || `${siteUrl}/logo.png`
  ).trim();
  const senderEmail = String(
    smtp.senderEmail || process.env.SMTP_SENDER_EMAIL || "support@streamhubmedia.com"
  ).trim();
  const senderName = String(
    smtp.senderName || process.env.SMTP_SENDER_NAME || brandName
  ).trim();

  return { siteUrl, backupUrl, brandName, logoUrl, senderEmail, senderName, smtp };
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Send subscription confirmation email via Brevo after payment completes.
 */
async function sendSubscriptionEmail(user, subscriptionPlan, endDate, tempPassword = null) {
  if (!user?.email) return null;

  const { siteUrl, backupUrl, brandName, logoUrl, senderEmail, senderName, smtp } =
    await getBrandConfig();
  const transactionalApi = await getTransactionalApi(smtp);
  if (!transactionalApi) {
    console.warn("[SMTP] BREVO_API_KEY is not configured; skipping subscription email.");
    return null;
  }

  const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();

  const planName = subscriptionPlan?.name || "Premium Pass";
  const hasPrice = (v) => v !== undefined && v !== null && v !== "";
  const price = hasPrice(subscriptionPlan?.offerPrice)
    ? subscriptionPlan.offerPrice
    : hasPrice(subscriptionPlan?.price)
      ? subscriptionPlan.price
      : hasPrice(subscriptionPlan?.regularPrice)
        ? subscriptionPlan.regularPrice
        : "—";
  const regularPrice = subscriptionPlan?.regularPrice || null;
  const discount = subscriptionPlan?.discount || null;
  const duration =
    subscriptionPlan?.durationDays || subscriptionPlan?.duration || "30";
  const deviceLimit = subscriptionPlan?.deviceLimit || "1";

  const formattedEnd = endDate
    ? new Date(endDate).toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "Active";
  const year = new Date().getFullYear();

  const discountBadge = discount
    ? `<span style="
        background: linear-gradient(135deg, #e8443a, #ff6b5a);
        color: #ffffff;
        font-size: 11px;
        font-weight: 700;
        padding: 3px 10px;
        border-radius: 20px;
        letter-spacing: 0.5px;
        margin-left: 10px;
        display: inline-block;
        vertical-align: middle;
      ">${escapeHtml(discount)}% OFF</span>`
    : "";

  const priceDisplay =
    discount && regularPrice
      ? `<span style="text-decoration: line-through; color: #666; font-size: 16px; margin-right: 8px;">$${escapeHtml(regularPrice)}</span>
         <span class="price-amount" style="font-size: 32px; font-weight: 800; color: #dd8f3c;">$${escapeHtml(price)}</span>`
      : `<span class="price-amount" style="font-size: 32px; font-weight: 800; color: #dd8f3c;">$${escapeHtml(price)}</span>`;

  const backupButtonHtml = backupUrl
    ? `
                  <td align="center" style="padding:6px;">
                    <a href="${escapeHtml(backupUrl)}" style="
                      display:inline-block;
                      background:transparent;
                      color:#f0b95e;
                      text-decoration:none;
                      padding:13px 34px;
                      border-radius:50px;
                      font-size:15px;
                      font-weight:700;
                      letter-spacing:0.5px;
                      border:2px solid rgba(221,143,60,0.55);
                    ">
                      &#9654; Backup Server
                    </a>
                  </td>`
    : "";

  sendSmtpEmail.subject = `Your ${brandName} Subscription is Active!`;
  sendSmtpEmail.sender = { name: senderName, email: senderEmail };
  sendSmtpEmail.to = [{ email: user.email, name: user.name || "Subscriber" }];
  sendSmtpEmail.htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @media only screen and (max-width: 620px) {
      .email-wrapper { padding: 16px 8px !important; }
      .email-card { width: 100% !important; border-radius: 10px !important; }
      .email-logo { padding: 28px 20px 10px 20px !important; }
      .email-logo img { width: 140px !important; }
      .email-body { padding: 0 20px 24px 20px !important; }
      .email-plan { padding: 20px 20px !important; }
      .email-cta { padding: 0 20px 16px 20px !important; }
      .email-cta a { padding: 14px 28px !important; font-size: 14px !important; }
      .email-footer { padding: 16px 20px 24px 20px !important; }
      .email-divider { padding: 8px 20px !important; }
      .plan-card { border-radius: 10px !important; }
      .plan-header { padding: 18px 16px 14px 16px !important; }
      .plan-rows { padding: 14px 16px !important; }
      h1 { font-size: 20px !important; }
      .subtitle { font-size: 14px !important; }
      .price-amount { font-size: 26px !important; }
      .icon-circle { width: 60px !important; height: 60px !important; line-height: 60px !important; font-size: 28px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#0a0e14; font-family:'Segoe UI',Arial,sans-serif; -webkit-font-smoothing:antialiased;">

  <table width="100%" cellpadding="0" cellspacing="0" class="email-wrapper" style="padding:40px 16px; background-color:#0a0e14;">
    <tr>
      <td align="center">

        <table class="email-card" width="600" cellpadding="0" cellspacing="0" style="
          max-width:600px;
          width:100%;
          background:#131a24;
          border-radius:16px;
          overflow:hidden;
          box-shadow:0 20px 60px rgba(0,0,0,0.5);
          border:1px solid rgba(221,143,60,0.15);
        ">

          <!-- Top Accent Bar -->
          <tr>
            <td style="height:4px; background:linear-gradient(90deg,#dd8f3c,#f0b95e,#dd8f3c);"></td>
          </tr>

          <!-- Logo -->
          <tr>
            <td class="email-logo" style="padding:44px 40px 10px 40px; text-align:center;">
              <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brandName)}" width="180" style="display:inline-block; max-width:180px; height:auto;" />
            </td>
          </tr>

          <!-- Success Icon -->
          <tr>
            <td align="center" style="padding:20px 0 10px 0;">
              <div class="icon-circle" style="
                width:72px; height:72px; border-radius:50%;
                background:linear-gradient(135deg,rgba(34,197,94,0.2),rgba(34,197,94,0.05));
                border:2px solid rgba(34,197,94,0.4);
                line-height:72px; font-size:34px; text-align:center; color:#22c55e;
                margin:0 auto;
              ">&#10003;</div>
            </td>
          </tr>

          <!-- Title -->
          <tr>
            <td class="email-body" style="padding:16px 40px 0 40px; text-align:center;">
              <h1 style="margin:0; font-size:24px; font-weight:700; color:#ffffff;">
                Subscription Activated!
              </h1>
              <p class="subtitle" style="margin:10px 0 0 0; font-size:15px; color:#8a94a6; line-height:1.5;">
                Hey <strong style="color:#eaeaea;">${escapeHtml(user?.name || "there")}</strong>, your premium sports streaming is ready to go.
              </p>
            </td>
          </tr>

          <!-- Plan Details Card -->
          <tr>
            <td class="email-plan" style="padding:30px 40px;">
              <table class="plan-card" width="100%" cellpadding="0" cellspacing="0" style="
                background:linear-gradient(145deg,#0e1520,#0a0e14);
                border:1px solid rgba(221,143,60,0.2);
                border-radius:12px;
                overflow:hidden;
              ">
                <tr>
                  <td class="plan-header" style="padding:24px 24px 16px 24px; text-align:center; border-bottom:1px solid rgba(255,255,255,0.06);">
                    <div style="font-size:12px; text-transform:uppercase; letter-spacing:1.5px; color:#dd8f3c; font-weight:700; margin-bottom:6px;">
                      Your Plan ${discountBadge}
                    </div>
                    <div style="font-size:20px; font-weight:700; color:#ffffff; margin-bottom:14px;">
                      ${escapeHtml(planName)}
                    </div>
                    <div style="margin-bottom:4px;">
                      ${priceDisplay}
                    </div>
                    <div style="font-size:13px; color:#666;">/ ${escapeHtml(duration)} days</div>
                  </td>
                </tr>
                <tr>
                  <td class="plan-rows" style="padding:20px 24px;">
                    <table width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:8px 0; font-size:14px; color:#8a94a6;">Duration</td>
                        <td style="padding:8px 0; font-size:14px; color:#ffffff; text-align:right; font-weight:600;">${escapeHtml(duration)} Days</td>
                      </tr>
                      <tr>
                        <td style="padding:8px 0; font-size:14px; color:#8a94a6; border-top:1px solid rgba(255,255,255,0.04);">Devices</td>
                        <td style="padding:8px 0; font-size:14px; color:#ffffff; text-align:right; font-weight:600; border-top:1px solid rgba(255,255,255,0.04);">Up to ${escapeHtml(deviceLimit)}</td>
                      </tr>
                      <tr>
                        <td style="padding:8px 0; font-size:14px; color:#8a94a6; border-top:1px solid rgba(255,255,255,0.04);">Active Until</td>
                        <td style="padding:8px 0; font-size:14px; color:#ffffff; text-align:right; font-weight:600; border-top:1px solid rgba(255,255,255,0.04);">${escapeHtml(formattedEnd)}</td>
                      </tr>
                      <tr>
                        <td style="padding:8px 0; font-size:14px; color:#8a94a6; border-top:1px solid rgba(255,255,255,0.04);">Streaming</td>
                        <td style="padding:8px 0; font-size:14px; color:#ffffff; text-align:right; font-weight:600; border-top:1px solid rgba(255,255,255,0.04);">HD / Ad-Free</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          ${
            tempPassword
              ? `
          <!-- Login Credentials (auto-created accounts only) -->
          <tr>
            <td style="padding:0 40px 24px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="
                background:#0e1520;
                border:1px solid rgba(221,143,60,0.3);
                border-radius:12px;
                overflow:hidden;
              ">
                <tr>
                  <td style="padding:16px 24px 10px 24px; border-bottom:1px solid rgba(255,255,255,0.06);">
                    <div style="font-size:12px; text-transform:uppercase; letter-spacing:1.5px; color:#dd8f3c; font-weight:700;">
                      Your Login Credentials
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:16px 24px;">
                    <table width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:7px 0; font-size:14px; color:#8a94a6;">Email</td>
                        <td style="padding:7px 0; font-size:14px; color:#ffffff; text-align:right; font-weight:600;">${escapeHtml(user.email)}</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0; font-size:14px; color:#8a94a6; border-top:1px solid rgba(255,255,255,0.04);">Temporary Password</td>
                        <td style="padding:7px 0; font-size:14px; color:#f0b95e; text-align:right; font-weight:700; font-family:monospace; letter-spacing:1px; border-top:1px solid rgba(255,255,255,0.04);">${escapeHtml(tempPassword)}</td>
                      </tr>
                    </table>
                    <p style="margin:12px 0 0 0; font-size:12px; color:#8a94a6; line-height:1.5;">
                      We recommend changing your password after your first login.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          `
              : ""
          }

          <tr>
            <td align="center" style="padding:8px 40px 10px 40px;">
              <div style="font-size:12px; text-transform:uppercase; letter-spacing:1.5px; color:#dd8f3c; font-weight:700;">
                Start Watching Now
              </div>
            </td>
          </tr>

          <!-- CTA Buttons -->
          <tr>
            <td class="email-cta" align="center" style="padding:0 40px 16px 40px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
                <tr>
                  <td align="center" style="padding:6px;">
                    <a href="${escapeHtml(siteUrl)}" style="
                      display:inline-block;
                      background:linear-gradient(135deg,#dd8f3c,#f0b95e);
                      color:#0a0e14;
                      text-decoration:none;
                      padding:15px 36px;
                      border-radius:50px;
                      font-size:15px;
                      font-weight:700;
                      letter-spacing:0.5px;
                      box-shadow:0 4px 20px rgba(221,143,60,0.35);
                    ">
                      &#9654; Watch Live on ${escapeHtml(brandName)}
                    </a>
                  </td>${backupButtonHtml}
                </tr>
              </table>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td class="email-divider" style="padding:10px 40px;">
              <div style="border-top:1px solid rgba(255,255,255,0.06);"></div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="email-footer" style="padding:20px 40px 30px 40px; text-align:center;">
              <p style="margin:0 0 8px 0; font-size:11px; color:#444;">
                &copy; ${year} ${escapeHtml(brandName)}. All rights reserved.
              </p>
              <p style="margin:0; font-size:11px;">
                <a href="${escapeHtml(siteUrl)}/refund-policy" style="color:#555; text-decoration:none; margin:0 8px;">Refund Policy</a>
                <span style="color:#333;">|</span>
                <a href="${escapeHtml(siteUrl)}/privacy-policy" style="color:#555; text-decoration:none; margin:0 8px;">Privacy</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>

</body>
</html>
`;

  return transactionalApi.sendTransacEmail(sendSmtpEmail);
}

/**
 * Send subscription expiry reminder email via Brevo before the plan ends.
 */
async function sendExpiryReminderEmail(user, daysLeft, endDate) {
  if (!user?.email) return null;

  const { siteUrl, brandName, logoUrl, senderEmail, senderName, smtp } =
    await getBrandConfig();
  const transactionalApi = await getTransactionalApi(smtp);
  if (!transactionalApi) {
    console.warn("[SMTP] BREVO_API_KEY is not configured; skipping expiry reminder email.");
    return null;
  }

  const formattedEnd = endDate
    ? new Date(endDate).toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const dayLabel = daysLeft === 1 ? "1 day" : `${daysLeft} days`;
  const year = new Date().getFullYear();

  const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();
  sendSmtpEmail.subject = `Your ${brandName} subscription expires in ${dayLabel}`;
  sendSmtpEmail.sender = { name: senderName, email: senderEmail };
  sendSmtpEmail.to = [{ email: user.email, name: user.name || "Subscriber" }];
  sendSmtpEmail.htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0; padding:0; background-color:#0a0e14; font-family:'Segoe UI',Arial,sans-serif; -webkit-font-smoothing:antialiased;">

  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px; background-color:#0a0e14;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="
          max-width:600px;
          width:100%;
          background:#131a24;
          border-radius:16px;
          overflow:hidden;
          box-shadow:0 20px 60px rgba(0,0,0,0.5);
          border:1px solid rgba(221,143,60,0.15);
        ">
          <tr>
            <td style="height:4px; background:linear-gradient(90deg,#dd8f3c,#f0b95e,#dd8f3c);"></td>
          </tr>
          <tr>
            <td style="padding:40px 40px 16px 40px; text-align:center;">
              <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brandName)}" width="180" style="display:inline-block; max-width:180px; height:auto;" />
            </td>
          </tr>
          <tr>
            <td style="padding:10px 40px 0 40px; text-align:center;">
              <h1 style="margin:0; font-size:22px; font-weight:700; color:#ffffff;">
                Your Subscription Expires in ${escapeHtml(dayLabel)}
              </h1>
              <p style="margin:14px 0 0 0; font-size:15px; color:#8a94a6; line-height:1.6;">
                Hi <strong style="color:#eaeaea;">${escapeHtml(user.name || "Subscriber")}</strong>,
              </p>
              <p style="margin:12px 0 0 0; font-size:15px; color:#8a94a6; line-height:1.6;">
                This is a quick reminder that your <strong style="color:#eaeaea;">${escapeHtml(brandName)}</strong>${
                  user.plan ? ` (${escapeHtml(user.plan)})` : ""
                } subscription${
                  formattedEnd
                    ? ` ends on <strong style="color:#f0b95e;">${escapeHtml(formattedEnd)}</strong>`
                    : ` has <strong style="color:#f0b95e;">${escapeHtml(dayLabel)}</strong> remaining`
                }.
              </p>
              <p style="margin:12px 0 28px 0; font-size:15px; color:#8a94a6; line-height:1.6;">
                Renew early now so you don't miss any live games &mdash; <strong style="color:#eaeaea;">any remaining days on your current plan will automatically stack onto your renewal!</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:0 40px 28px 40px;">
              <a href="${escapeHtml(siteUrl)}/price" style="
                display:inline-block;
                background:linear-gradient(135deg,#dd8f3c,#f0b95e);
                color:#0a0e14;
                text-decoration:none;
                padding:15px 36px;
                border-radius:50px;
                font-size:15px;
                font-weight:700;
                letter-spacing:0.5px;
                box-shadow:0 4px 20px rgba(221,143,60,0.35);
              ">
                Renew Early &amp; Stack Days
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 40px;">
              <div style="border-top:1px solid rgba(255,255,255,0.06);"></div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px 30px 40px; text-align:center;">
              <p style="margin:0 0 8px 0; font-size:11px; color:#444;">
                &copy; ${year} ${escapeHtml(brandName)}. All rights reserved.
              </p>
              <p style="margin:0; font-size:11px;">
                <a href="${escapeHtml(siteUrl)}/refund-policy" style="color:#555; text-decoration:none; margin:0 8px;">Refund Policy</a>
                <span style="color:#333;">|</span>
                <a href="${escapeHtml(siteUrl)}/privacy-policy" style="color:#555; text-decoration:none; margin:0 8px;">Privacy</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

</body>
</html>
`;

  return transactionalApi.sendTransacEmail(sendSmtpEmail);
}

/**
 * Send password reset link email via Brevo.
 */
async function sendPasswordResetEmail(user, resetUrl) {
  if (!user?.email || !resetUrl) return null;

  const { siteUrl, brandName, logoUrl, senderEmail, senderName, smtp } =
    await getBrandConfig();
  const transactionalApi = await getTransactionalApi(smtp);
  if (!transactionalApi) {
    console.warn("[SMTP] BREVO_API_KEY is not configured; skipping password reset email.");
    return null;
  }
  const year = new Date().getFullYear();

  const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();
  sendSmtpEmail.subject = `Reset your ${brandName} password`;
  sendSmtpEmail.sender = { name: senderName, email: senderEmail };
  sendSmtpEmail.to = [{ email: user.email, name: user.name || "User" }];
  sendSmtpEmail.htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0; padding:0; background-color:#0a0e14; font-family:'Segoe UI',Arial,sans-serif; -webkit-font-smoothing:antialiased;">

  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px; background-color:#0a0e14;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="
          max-width:600px;
          width:100%;
          background:#131a24;
          border-radius:16px;
          overflow:hidden;
          box-shadow:0 20px 60px rgba(0,0,0,0.5);
          border:1px solid rgba(221,143,60,0.15);
        ">
          <tr>
            <td style="height:4px; background:linear-gradient(90deg,#dd8f3c,#f0b95e,#dd8f3c);"></td>
          </tr>
          <tr>
            <td style="padding:40px 40px 16px 40px; text-align:center;">
              <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brandName)}" width="180" style="display:inline-block; max-width:180px; height:auto;" />
            </td>
          </tr>
          <tr>
            <td style="padding:10px 40px 0 40px; text-align:center;">
              <h1 style="margin:0; font-size:22px; font-weight:700; color:#ffffff;">
                Reset Your Password
              </h1>
              <p style="margin:14px 0 0 0; font-size:15px; color:#8a94a6; line-height:1.6;">
                Hi <strong style="color:#eaeaea;">${escapeHtml(user.name || "there")}</strong>,
              </p>
              <p style="margin:12px 0 28px 0; font-size:15px; color:#8a94a6; line-height:1.6;">
                We received a request to reset your <strong style="color:#eaeaea;">${escapeHtml(brandName)}</strong> password. Click the button below to choose a new password. This link expires in <strong style="color:#f0b95e;">30 minutes</strong>.
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:0 40px 24px 40px;">
              <a href="${escapeHtml(resetUrl)}" style="
                display:inline-block;
                background:linear-gradient(135deg,#dd8f3c,#f0b95e);
                color:#0a0e14;
                text-decoration:none;
                padding:15px 36px;
                border-radius:50px;
                font-size:15px;
                font-weight:700;
                letter-spacing:0.5px;
                box-shadow:0 4px 20px rgba(221,143,60,0.35);
              ">
                Reset Password
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 24px 40px; text-align:center;">
              <p style="margin:0; font-size:12px; color:#667085; line-height:1.5;">
                If you didn't request this, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 40px;">
              <div style="border-top:1px solid rgba(255,255,255,0.06);"></div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px 30px 40px; text-align:center;">
              <p style="margin:0 0 8px 0; font-size:11px; color:#444;">
                &copy; ${year} ${escapeHtml(brandName)}. All rights reserved.
              </p>
              <p style="margin:0; font-size:11px;">
                <a href="${escapeHtml(siteUrl)}/refund-policy" style="color:#555; text-decoration:none; margin:0 8px;">Refund Policy</a>
                <span style="color:#333;">|</span>
                <a href="${escapeHtml(siteUrl)}/privacy-policy" style="color:#555; text-decoration:none; margin:0 8px;">Privacy</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

</body>
</html>
`;

  return transactionalApi.sendTransacEmail(sendSmtpEmail);
}

/**
 * Send a reply email from Admin to a user's contact form submission via Brevo.
 */
async function sendContactReplyEmail({
  toEmail,
  toName,
  subject,
  replyMessage,
  originalSubject,
  originalMessage,
}) {
  if (!toEmail) {
    throw new Error("Recipient email is required.");
  }

  const { siteUrl, brandName, logoUrl, senderEmail, senderName, smtp } =
    await getBrandConfig();
  const transactionalApi = await getTransactionalApi(smtp);
  if (!transactionalApi) {
    throw new Error("BREVO_API_KEY is not configured in Site Settings or .env.");
  }

  const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();
  const year = new Date().getFullYear();
  const safeName = escapeHtml(toName || "there");
  const safeReplyHtml = escapeHtml(replyMessage || "").replace(/\r?\n/g, "<br/>");
  const safeOriginalHtml = escapeHtml(originalMessage || "").replace(/\r?\n/g, "<br/>");

  sendSmtpEmail.subject = String(subject || `Re: ${originalSubject || "Your message"}`).trim();
  sendSmtpEmail.sender = { name: senderName, email: senderEmail };
  sendSmtpEmail.replyTo = { name: senderName, email: senderEmail };
  sendSmtpEmail.to = [{ email: String(toEmail).trim(), name: toName || undefined }];

  sendSmtpEmail.htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(sendSmtpEmail.subject)}</title>
</head>
<body style="margin:0; padding:0; background-color:#0b0f17; font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif; color:#e0e0e0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0b0f17; padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px; width:100%; background-color:#131823; border-radius:16px; border:1px solid rgba(255,255,255,0.08); overflow:hidden;">
          <tr>
            <td style="padding:28px 36px 18px 36px; text-align:center; border-bottom:1px solid rgba(255,255,255,0.06);">
              <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brandName)}" style="max-height:38px; width:auto; display:inline-block;" />
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px;">
              <p style="margin:0 0 14px 0; font-size:15px; color:#ffffff;">
                Hi <strong>${safeName}</strong>,
              </p>
              <div style="font-size:14px; line-height:1.65; color:#d1d5db; margin-bottom:24px;">
                ${safeReplyHtml}
              </div>
              ${
                originalMessage
                  ? `<div style="margin-top:20px; padding:14px 16px; border-left:3px solid #f59e0b; background-color:rgba(255,255,255,0.03); border-radius:6px;">
                      <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.5px; color:#9ca3af; margin-bottom:6px;">
                        Your original message${originalSubject ? ` (${escapeHtml(originalSubject)})` : ""}
                      </div>
                      <div style="font-size:13px; line-height:1.5; color:#9ca3af;">
                        ${safeOriginalHtml}
                      </div>
                    </div>`
                  : ""
              }
            </td>
          </tr>
          <tr>
            <td style="padding:18px 36px 26px 36px; text-align:center; border-top:1px solid rgba(255,255,255,0.06);">
              <p style="margin:0 0 6px 0; font-size:12px; color:#9ca3af;">
                Sent by ${escapeHtml(brandName)} Support
              </p>
              <p style="margin:0; font-size:11px; color:#6b7280;">
                &copy; ${year} <a href="${escapeHtml(siteUrl)}" style="color:#f59e0b; text-decoration:none;">${escapeHtml(brandName)}</a>. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  return transactionalApi.sendTransacEmail(sendSmtpEmail);
}

module.exports = {
  getBrandConfig,
  sendSubscriptionEmail,
  sendExpiryReminderEmail,
  sendPasswordResetEmail,
  sendContactReplyEmail,
};
