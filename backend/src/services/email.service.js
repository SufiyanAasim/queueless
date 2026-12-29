const config = require('../config/env');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!config.email.host) return null;

  const nodemailer = require('nodemailer');
  transporter = nodemailer.createTransport({
    host: config.email.host,
    port: config.email.port,
    secure: config.email.port === 465,
    auth: {
      user: config.email.user,
      pass: config.email.pass,
    },
  });
  return transporter;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function sendTokenEmail({ to, token, trackingUrl }) {
  const t = getTransporter();
  if (!t) return;

  const serviceLabel = {
    general: 'General Inquiry',
    consultation: 'Consultation',
    transaction: 'Transaction',
  }[token.service] || token.service;

  const tokenNum = String(token.number).padStart(2, '0');
  const issuedAt = new Date(token.issuedAt).toLocaleString();

  await t.sendMail({
    from: `"QueueLess" <${config.email.from}>`,
    to,
    subject: `Your token is #${tokenNum} — ${serviceLabel}`,
    text: [
      `Your QueueLess Token`,
      ``,
      `Token Number : #${tokenNum}`,
      `Service      : ${serviceLabel}`,
      `Issued At    : ${issuedAt}`,
      ``,
      `Track your position live:`,
      trackingUrl,
      ``,
      `Stay nearby — we'll call your number soon.`,
    ].join('\n'),
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#F7F3EC;font-family:'Georgia',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F3EC;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#FDFAF5;border:1px solid #E0D9CE;max-width:560px;width:100%;">

        <tr>
          <td style="padding:32px 40px 24px;border-bottom:1px solid #E0D9CE;">
            <span style="font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:#8A8278;">QueueLess</span>
          </td>
        </tr>

        <tr>
          <td style="padding:40px 40px 16px;text-align:center;">
            <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#8A8278;">${escapeHtml(serviceLabel)}</p>
            <p style="margin:0;font-size:96px;font-weight:700;line-height:1;letter-spacing:-0.04em;color:#1A1714;">#${tokenNum}</p>
          </td>
        </tr>

        <tr>
          <td style="padding:0 40px 32px;text-align:center;">
            <p style="margin:0;font-size:13px;color:#6B6560;">Issued ${issuedAt}</p>
          </td>
        </tr>

        <tr>
          <td style="padding:0 40px 40px;text-align:center;border-top:1px solid #E0D9CE;padding-top:32px;">
            <p style="margin:0 0 20px;font-size:14px;color:#3D3A36;">Track your position live — no refresh needed.</p>
            <a href="${trackingUrl}"
               style="display:inline-block;background:#1A1714;color:#F7F3EC;text-decoration:none;padding:14px 32px;font-size:13px;letter-spacing:0.06em;text-transform:uppercase;">
              View My Token →
            </a>
          </td>
        </tr>

        <tr>
          <td style="padding:20px 40px;border-top:1px solid #E0D9CE;">
            <p style="margin:0;font-size:11px;color:#A09890;text-align:center;">
              Stay nearby — your number will be called soon.
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`,
  });
}

const minutes = (s) => (s === null ? 'No visits' : s < 60 ? 'under 1 min' : `${Math.round(s / 60)} min`);
const hourName = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

/** The end-of-day figures as plain rows. Holds totals only, never a customer's name. */
function summaryRows(s) {
  return [
    ['Tokens issued', s.issued],
    ['Served', s.served],
    ['No shows', s.missed],
    ['Still waiting', s.waiting],
    ['Average wait', minutes(s.averageWaitSeconds)],
    ['Longest wait', minutes(s.longestWaitSeconds)],
    ['Busiest counter', s.busiestCounter ? `${s.busiestCounter.name}, ${s.busiestCounter.tokens} tokens` : 'None'],
    ['Busiest hour', s.busiestHour ? `${hourName(s.busiestHour.hour)}, ${s.busiestHour.tokens} tokens` : 'None'],
    ['Customer rating', s.rating ? `${s.rating.average} out of 5, from ${s.rating.count}` : 'No answers'],
  ];
}

async function sendSummaryEmail({ to, summary }) {
  const t = getTransporter();
  if (!t) throw new Error('Email is not set up on the server.');
  const rows = summaryRows(summary);
  const day = new Date(`${summary.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const link = `${config.frontendUrl}/admin/analytics${summary.branch ? `?branch=${summary.branch}` : ''}`;
  // Blind copies: recipients need not see each other's addresses.
  await t.sendMail({
    from: `"QueueLess" <${config.email.from}>`,
    bcc: to,
    subject: `${summary.orgName}: ${summary.served} served on ${day}`.replace(/[\r\n]+/g, ' '),
    text: [`${summary.orgName}, ${day}`, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', `Full figures: ${link}`].join('\n'),
    html: `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#e4e9ed;font-family:'Segoe UI',Arial,sans-serif;color:#17212a;">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#fff;border-radius:8px;border-collapse:collapse;">
<tr><td colspan="2" style="padding:24px 24px 12px;"><div style="font-size:20px;font-weight:600;">${escapeHtml(summary.orgName)}</div><div style="color:#465360;">${escapeHtml(day)}</div></td></tr>
${rows.map(([k, v]) => `<tr><td style="padding:10px 24px;border-top:1px solid #dde3e8;color:#465360;">${k}</td><td style="padding:10px 24px;border-top:1px solid #dde3e8;text-align:right;font-weight:600;">${escapeHtml(v)}</td></tr>`).join('\n')}
<tr><td colspan="2" style="padding:20px 24px;border-top:1px solid #dde3e8;"><a href="${escapeHtml(link)}" style="color:#b2401c;font-weight:600;">Open the full figures</a></td></tr>
</table></body></html>`,
  });
}

module.exports = { sendTokenEmail, sendSummaryEmail, summaryRows };
