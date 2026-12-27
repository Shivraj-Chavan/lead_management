import crypto from 'crypto';
import { query } from '../config/db.js';
import { DEFAULT_SCORING_RULES, calculateLeadScore, safeJsonParse } from '../utils/leadUtils.js';
import { sendRawEmail } from '../services/emailService.js';

export const getSettings = async (req, res) => {
  try {
    const bizId = req.businessId;
    const rows = await query('SELECT * FROM lead_settings WHERE business_id = ? LIMIT 1', [bizId]);
    const row = rows?.[0];

    return res.json({
      success: true,
      settings: {
        smtpHost: row?.smtp_host || '',
        smtpPort: row?.smtp_port || 587,
        smtpSecure: Boolean(row?.smtp_secure),
        smtpUser: row?.smtp_user || '',
        smtpPassConfigured: Boolean(row?.smtp_pass),
        fromName: row?.from_name || '',
        fromEmail: row?.from_email || '',
        dailyEmailLimit: row?.daily_email_limit || 100,
        hotThreshold: row?.hot_threshold || 60,
        warmThreshold: row?.warm_threshold || 30,
        scoringRules: safeJsonParse(row?.scoring_rules, DEFAULT_SCORING_RULES)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateSettings = async (req, res) => {
  try {
    const bizId = req.businessId;
    const {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
      fromName,
      fromEmail,
      dailyEmailLimit,
      hotThreshold,
      warmThreshold,
      scoringRules
    } = req.body;

    const existing = await query('SELECT * FROM lead_settings WHERE business_id = ? LIMIT 1', [bizId]);
    const rulesJson = JSON.stringify(Array.isArray(scoringRules) ? scoringRules : DEFAULT_SCORING_RULES);

    if (existing?.length > 0) {
      const cur = existing[0];
      await query(
        `UPDATE lead_settings SET
          smtp_host = ?, smtp_port = ?, smtp_secure = ?, smtp_user = ?,
          smtp_pass = ?, from_name = ?, from_email = ?, daily_email_limit = ?,
          hot_threshold = ?, warm_threshold = ?, scoring_rules = ?
         WHERE business_id = ?`,
        [
          smtpHost !== undefined ? smtpHost : cur.smtp_host,
          smtpPort !== undefined ? Number(smtpPort) : cur.smtp_port,
          smtpSecure !== undefined ? (smtpSecure ? 1 : 0) : cur.smtp_secure,
          smtpUser !== undefined ? smtpUser : cur.smtp_user,
          smtpPass && smtpPass.trim() ? smtpPass.trim() : cur.smtp_pass,
          fromName !== undefined ? fromName : cur.from_name,
          fromEmail !== undefined ? fromEmail : cur.from_email,
          dailyEmailLimit !== undefined ? Math.max(1, Number(dailyEmailLimit)) : cur.daily_email_limit,
          hotThreshold !== undefined ? Number(hotThreshold) : cur.hot_threshold,
          warmThreshold !== undefined ? Number(warmThreshold) : cur.warm_threshold,
          scoringRules !== undefined ? rulesJson : (cur.scoring_rules ? JSON.stringify(safeJsonParse(cur.scoring_rules, DEFAULT_SCORING_RULES)) : rulesJson),
          bizId
        ]
      );
    } else {
      await query(
        `INSERT INTO lead_settings (
          id, business_id, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass,
          from_name, from_email, daily_email_limit, hot_threshold, warm_threshold, scoring_rules
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          bizId,
          smtpHost || null,
          Number(smtpPort) || 587,
          smtpSecure ? 1 : 0,
          smtpUser || null,
          smtpPass || null,
          fromName || null,
          fromEmail || null,
          Math.max(1, Number(dailyEmailLimit) || 100),
          Number(hotThreshold) || 60,
          Number(warmThreshold) || 30,
          rulesJson
        ]
      );
    }

    return res.json({ success: true, message: 'Settings saved successfully' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const recalculateAllScores = async (req, res) => {
  try {
    const bizId = req.businessId;
    const cfgRows = await query('SELECT scoring_rules, hot_threshold, warm_threshold FROM lead_settings WHERE business_id = ? LIMIT 1', [bizId]);
    const rules = safeJsonParse(cfgRows?.[0]?.scoring_rules, DEFAULT_SCORING_RULES);
    const hotT = cfgRows?.[0]?.hot_threshold || 60;
    const warmT = cfgRows?.[0]?.warm_threshold || 30;

    const leads = await query('SELECT * FROM leads WHERE business_id = ? AND is_deleted = 0', [bizId]);
    let updated = 0;
    for (const l of leads || []) {
      const { score, priority } = calculateLeadScore(l, rules, hotT, warmT);
      await query('UPDATE leads SET score = ?, priority = ? WHERE id = ?', [score, priority, l.id]);
      updated++;
    }
    return res.json({ success: true, updated, message: `Recalculated priority scores for ${updated} leads.` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const testSmtpConnection = async (req, res) => {
  try {
    const bizId = req.businessId;
    const to = req.body.to || req.user.email;
    const result = await sendRawEmail(bizId, {
      to,
      subject: 'Biz360 LeadFlow — SMTP Test Email',
      text: 'Your SMTP email account is connected and ready to send follow-up emails and sequences!',
      html: '<p>Your SMTP email account is connected and ready to send follow-up emails and sequences from <strong>Biz360 LeadFlow</strong>.</p>'
    });
    if (!result.sent) {
      return res.status(400).json({ success: false, message: result.reason });
    }
    return res.json({ success: true, message: `Test email successfully sent to ${to}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
