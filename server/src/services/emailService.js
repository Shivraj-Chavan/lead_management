import nodemailer from 'nodemailer';
import { query } from '../config/db.js';

export async function getSmtpSettings(businessId) {
  const rows = await query('SELECT * FROM lead_settings WHERE business_id = ? LIMIT 1', [businessId]);
  return rows?.[0] || null;
}

export async function getDailyEmailUsage(businessId) {
  const today = new Date().toLocaleDateString('en-CA');
  const rows = await query(
    `SELECT COUNT(*) as sentCount FROM lead_email_logs WHERE business_id = ? AND sent_date = ? AND status = 'SENT'`,
    [businessId, today]
  );
  return Number(rows?.[0]?.sentCount || 0);
}

export async function sendRawEmail(businessId, { to, subject, text, html }) {
  const settings = await getSmtpSettings(businessId);
  if (!settings || !settings.smtp_host || !settings.smtp_user || !settings.smtp_pass) {
    return { sent: false, reason: 'SMTP email account is not configured in Admin Settings.' };
  }

  const transporter = nodemailer.createTransport({
    host: settings.smtp_host,
    port: Number(settings.smtp_port) || 587,
    secure: Boolean(settings.smtp_secure),
    auth: {
      user: settings.smtp_user,
      pass: settings.smtp_pass
    }
  });

  const fromName = settings.from_name || 'Biz360 Sales Team';
  const fromEmail = settings.from_email || settings.smtp_user;

  try {
    const info = await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to,
      subject,
      text,
      html
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    const msg = err.message || 'SMTP send failed';
    const isBounce = /550|551|552|553|554|mailbox|user unknown|rejected|bounce|invalid recipient/i.test(msg);
    return { sent: false, bounced: isBounce, reason: msg };
  }
}
