import crypto from 'crypto';
import { query } from '../config/db.js';
import { renderTemplate, generateUnsubscribeToken } from '../utils/leadUtils.js';
import { getSmtpSettings, getDailyEmailUsage, sendRawEmail } from '../services/emailService.js';
import { logLeadActivity, stopActiveSequencesForLead } from './leadController.js';

const PUBLIC_API_URL = process.env.PUBLIC_API_URL || 'http://localhost:5004';

export const listSequences = async (req, res) => {
  try {
    const bizId = req.businessId;
    const seqs = await query(
      `SELECT id, name, description, is_active as isActive, created_at as createdAt
       FROM lead_sequences WHERE business_id = ? ORDER BY created_at DESC`,
      [bizId]
    );

    const results = [];
    for (const s of seqs || []) {
      const [steps, stats] = await Promise.all([
        query(
          `SELECT id, step_order as stepOrder, delay_days as delayDays, subject, body
           FROM lead_sequence_steps WHERE sequence_id = ? ORDER BY step_order ASC`,
          [s.id]
        ),
        query(
          `SELECT
             COUNT(*) as totalEnrolled,
             SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) as activeCount,
             SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completedCount,
             SUM(CASE WHEN status LIKE 'STOPPED_%' THEN 1 ELSE 0 END) as stoppedCount
           FROM lead_sequence_enrollments WHERE sequence_id = ?`,
          [s.id]
        )
      ]);
      results.push({
        ...s,
        isActive: Boolean(s.isActive),
        steps: steps || [],
        stats: {
          totalEnrolled: Number(stats?.[0]?.totalEnrolled || 0),
          activeCount: Number(stats?.[0]?.activeCount || 0),
          completedCount: Number(stats?.[0]?.completedCount || 0),
          stoppedCount: Number(stats?.[0]?.stoppedCount || 0)
        }
      });
    }

    const dailySent = await getDailyEmailUsage(bizId);
    const smtpCfg = await getSmtpSettings(bizId);

    return res.json({
      success: true,
      sequences: results,
      dailyEmailUsage: {
        sentToday: dailySent,
        dailyLimit: smtpCfg?.daily_email_limit || 100,
        smtpConfigured: Boolean(smtpCfg?.smtp_host && smtpCfg?.smtp_user && smtpCfg?.smtp_pass)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createSequence = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { name, description = '', steps = [] } = req.body;
    if (!name || !Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({ success: false, message: 'Sequence name and at least one email step are required' });
    }

    const seqId = crypto.randomUUID();
    await query(
      `INSERT INTO lead_sequences (id, business_id, name, description, is_active, created_by)
       VALUES (?, ?, ?, ?, 1, ?)`,
      [seqId, bizId, name.trim(), description, req.user.id]
    );

    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      await query(
        `INSERT INTO lead_sequence_steps (id, sequence_id, step_order, delay_days, subject, body)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), seqId, i + 1, Math.max(0, parseInt(st.delayDays, 10) || 0), st.subject || 'Follow-up', st.body || '']
      );
    }

    return res.status(201).json({ success: true, sequenceId: seqId, message: 'Email sequence created' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteSequence = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    await query("UPDATE lead_sequence_enrollments SET status = 'STOPPED_MANUAL', stop_reason = 'Sequence deleted', next_send_at = NULL WHERE sequence_id = ? AND status = 'ACTIVE'", [id]);
    await query('DELETE FROM lead_sequence_steps WHERE sequence_id = ?', [id]);
    await query('DELETE FROM lead_sequences WHERE id = ? AND business_id = ?', [id, bizId]);
    return res.json({ success: true, message: 'Sequence deleted' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const enrollLeadsInSequence = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id: sequenceId } = req.params;
    const { leadIds = [] } = req.body;

    if (!Array.isArray(leadIds) || leadIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one lead to enroll' });
    }

    const steps = await query('SELECT * FROM lead_sequence_steps WHERE sequence_id = ? ORDER BY step_order ASC', [sequenceId]);
    if (!steps?.length) {
      return res.status(404).json({ success: false, message: 'Sequence has no steps' });
    }

    const firstDelayDays = Number(steps[0].delay_days || 0);
    const firstSendAt = new Date(Date.now() + firstDelayDays * 86400000).toISOString().slice(0, 19).replace('T', ' ');

    let enrolled = 0;
    let skipped = 0;

    for (const leadId of leadIds) {
      const lRows = await query('SELECT * FROM leads WHERE id = ? AND business_id = ? AND is_deleted = 0 LIMIT 1', [leadId, bizId]);
      const lead = lRows?.[0];
      if (!lead || !lead.email || !lead.email_valid || lead.is_dnc || lead.unsubscribed || lead.email_bounced) {
        skipped++;
        continue;
      }
      if (!req.user.isAdmin && lead.assigned_to !== req.user.id) {
        skipped++;
        continue;
      }

      const existing = await query(
        "SELECT id FROM lead_sequence_enrollments WHERE sequence_id = ? AND lead_id = ? AND status = 'ACTIVE' LIMIT 1",
        [sequenceId, leadId]
      );
      if (existing?.length) {
        skipped++;
        continue;
      }

      await query(
        `INSERT INTO lead_sequence_enrollments (id, business_id, sequence_id, lead_id, enrolled_by, current_step_order, status, next_send_at)
         VALUES (?, ?, ?, ?, ?, 0, 'ACTIVE', ?)`,
        [crypto.randomUUID(), bizId, sequenceId, leadId, req.user.id, firstSendAt]
      );

      await logLeadActivity({
        businessId: bizId,
        leadId,
        userId: req.user.id,
        userName: req.user.name,
        type: 'EMAIL',
        title: 'Enrolled in Email Sequence',
        description: `Scheduled Step 1 for ${firstSendAt.slice(0, 10)}`
      });
      enrolled++;
    }

    return res.json({
      success: true,
      enrolled,
      skipped,
      message: `Enrolled ${enrolled} lead(s)${skipped ? ` (${skipped} skipped due to missing/invalid email, DNC, or already active)` : ''}`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const stopEnrollment = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { enrollmentId } = req.params;
    const { reason = 'Stopped manually' } = req.body || {};
    await query(
      `UPDATE lead_sequence_enrollments SET status = 'STOPPED_MANUAL', stop_reason = ?, next_send_at = NULL
       WHERE id = ? AND business_id = ?`,
      [reason, enrollmentId, bizId]
    );
    return res.json({ success: true, message: 'Sequence enrollment stopped' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Send a direct 1-to-1 email from a lead's page using own SMTP account
 */
export const sendDirectEmail = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { leadId, subject, body, includeUnsubscribe = true } = req.body;

    const lRows = await query('SELECT * FROM leads WHERE id = ? AND business_id = ? AND is_deleted = 0 LIMIT 1', [leadId, bizId]);
    const lead = lRows?.[0];
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    if (lead.is_dnc) return res.status(403).json({ success: false, message: 'Blocked: This lead is on the Do-Not-Contact list.' });
    if (lead.unsubscribed) return res.status(403).json({ success: false, message: 'Blocked: This lead has unsubscribed from emails.' });
    if (!lead.email || !lead.email_valid) return res.status(400).json({ success: false, message: 'Lead does not have a valid email address.' });

    const smtpCfg = await getSmtpSettings(bizId);
    const dailyLimit = smtpCfg?.daily_email_limit || 100;
    const sentToday = await getDailyEmailUsage(bizId);
    if (sentToday >= dailyLimit) {
      return res.status(429).json({ success: false, message: `Daily email sending limit (${dailyLimit}) reached for today.` });
    }

    let token = lead.unsubscribe_token;
    if (!token) {
      token = generateUnsubscribeToken();
      await query('UPDATE leads SET unsubscribe_token = ? WHERE id = ?', [token, lead.id]);
    }

    const renderedSubject = renderTemplate(subject, lead, req.user);
    const renderedBody = renderTemplate(body, lead, req.user);
    const unsubUrl = `${PUBLIC_API_URL}/api/v1/public/unsubscribe/${token}`;
    const htmlBody = `
      <div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">
        ${renderedBody.replace(/\n/g, '<br/>')}
        ${includeUnsubscribe ? `<hr style="margin-top:24px;border:none;border-top:1px solid #e2e8f0;"/><p style="font-size:11px;color:#64748b;">Don't want to receive these emails? <a href="${unsubUrl}" style="color:#4f46e5;">Unsubscribe here</a>.</p>` : ''}
      </div>
    `;

    const result = await sendRawEmail(bizId, {
      to: lead.email,
      subject: renderedSubject,
      text: includeUnsubscribe ? `${renderedBody}\n\nUnsubscribe: ${unsubUrl}` : renderedBody,
      html: htmlBody
    });

    const todayStr = new Date().toLocaleDateString('en-CA');
    await query(
      `INSERT INTO lead_email_logs (id, business_id, lead_id, to_email, subject, status, error_message, sent_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        bizId,
        lead.id,
        lead.email,
        renderedSubject,
        result.sent ? 'SENT' : (result.bounced ? 'BOUNCED' : 'FAILED'),
        result.reason || null,
        todayStr
      ]
    );

    if (result.bounced) {
      await query('UPDATE leads SET email_bounced = 1, email_valid = 0 WHERE id = ?', [lead.id]);
      await stopActiveSequencesForLead(lead.id, 'STOPPED_BOUNCED', `Email bounced: ${result.reason}`);
      await logLeadActivity({
        businessId: bizId,
        leadId: lead.id,
        userId: req.user.id,
        userName: req.user.name,
        type: 'EMAIL',
        title: `Email Bounced: ${renderedSubject}`,
        description: result.reason
      });
      return res.status(400).json({ success: false, message: `Email bounced and active sequences stopped: ${result.reason}` });
    }

    if (!result.sent) {
      return res.status(400).json({ success: false, message: result.reason });
    }

    await query(
      `UPDATE leads SET last_contacted_at = NOW(), stage = IF(stage = 'New', 'Contacted', stage) WHERE id = ?`,
      [lead.id]
    );

    await logLeadActivity({
      businessId: bizId,
      leadId: lead.id,
      userId: req.user.id,
      userName: req.user.name,
      type: 'EMAIL',
      title: `Email Sent: ${renderedSubject}`,
      description: renderedBody.slice(0, 400)
    });

    return res.json({ success: true, message: `Email sent to ${lead.email}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Process due sequence emails (respects daily limit, DNC, unsubscribe, reply, bounce)
 */
export async function processDueSequenceEmails(filterBusinessId = null) {
  let sql = `
    SELECT e.*, l.business_name, l.category, l.city, l.address, l.phone, l.mobile_number, l.email,
           l.email_valid, l.website, l.source, l.is_dnc, l.unsubscribed, l.email_bounced, l.stage, l.unsubscribe_token,
           u.name as sender_name, u.email as sender_email
    FROM lead_sequence_enrollments e
    JOIN leads l ON e.lead_id = l.id
    LEFT JOIN sys_users u ON e.enrolled_by = u.id
    WHERE e.status = 'ACTIVE' AND e.next_send_at <= NOW() AND l.is_deleted = 0
  `;
  const params = [];
  if (filterBusinessId) {
    sql += ' AND e.business_id = ?';
    params.push(filterBusinessId);
  }
  sql += ' ORDER BY e.next_send_at ASC LIMIT 50';

  const due = await query(sql, params);
  let sentCount = 0;
  let stoppedCount = 0;
  let skippedLimitCount = 0;

  for (const enr of due || []) {
    // Check auto-stop conditions
    if (enr.is_dnc) {
      await stopActiveSequencesForLead(enr.lead_id, 'STOPPED_DNC', 'Lead is on Do-Not-Contact list');
      stoppedCount++;
      continue;
    }
    if (enr.unsubscribed) {
      await stopActiveSequencesForLead(enr.lead_id, 'STOPPED_UNSUBSCRIBED', 'Lead unsubscribed');
      stoppedCount++;
      continue;
    }
    if (enr.email_bounced || !enr.email || !enr.email_valid) {
      await stopActiveSequencesForLead(enr.lead_id, 'STOPPED_BOUNCED', 'Invalid or bounced email');
      stoppedCount++;
      continue;
    }
    if (['Replied', 'Interested', 'Won', 'Lost'].includes(enr.stage)) {
      await stopActiveSequencesForLead(enr.lead_id, 'STOPPED_REPLIED', `Lead stage is ${enr.stage}`);
      stoppedCount++;
      continue;
    }

    // Check daily sending limit
    const smtpCfg = await getSmtpSettings(enr.business_id);
    const dailyLimit = smtpCfg?.daily_email_limit || 100;
    const usedToday = await getDailyEmailUsage(enr.business_id);
    if (usedToday >= dailyLimit) {
      skippedLimitCount++;
      continue;
    }

    const nextOrder = Number(enr.current_step_order || 0) + 1;
    const stepRows = await query(
      'SELECT * FROM lead_sequence_steps WHERE sequence_id = ? AND step_order = ? LIMIT 1',
      [enr.sequence_id, nextOrder]
    );
    if (!stepRows?.length) {
      await query("UPDATE lead_sequence_enrollments SET status = 'COMPLETED', next_send_at = NULL WHERE id = ?", [enr.id]);
      continue;
    }

    const step = stepRows[0];
    let token = enr.unsubscribe_token;
    if (!token) {
      token = generateUnsubscribeToken();
      await query('UPDATE leads SET unsubscribe_token = ? WHERE id = ?', [token, enr.lead_id]);
    }

    const renderedSubject = renderTemplate(step.subject, enr, { name: enr.sender_name, email: enr.sender_email });
    const renderedBody = renderTemplate(step.body, enr, { name: enr.sender_name, email: enr.sender_email });
    const unsubUrl = `${PUBLIC_API_URL}/api/v1/public/unsubscribe/${token}`;
    const htmlBody = `
      <div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">
        ${renderedBody.replace(/\n/g, '<br/>')}
        <hr style="margin-top:24px;border:none;border-top:1px solid #e2e8f0;"/>
        <p style="font-size:11px;color:#64748b;">
          If you prefer not to receive follow-up emails from us, you can <a href="${unsubUrl}" style="color:#4f46e5;">unsubscribe with one click</a>.
        </p>
      </div>
    `;

    const result = await sendRawEmail(enr.business_id, {
      to: enr.email,
      subject: renderedSubject,
      text: `${renderedBody}\n\nUnsubscribe: ${unsubUrl}`,
      html: htmlBody
    });

    const todayStr = new Date().toLocaleDateString('en-CA');
    await query(
      `INSERT INTO lead_email_logs (id, business_id, lead_id, enrollment_id, to_email, subject, status, error_message, sent_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        enr.business_id,
        enr.lead_id,
        enr.id,
        enr.email,
        renderedSubject,
        result.sent ? 'SENT' : (result.bounced ? 'BOUNCED' : 'FAILED'),
        result.reason || null,
        todayStr
      ]
    );

    if (result.bounced) {
      await query('UPDATE leads SET email_bounced = 1, email_valid = 0 WHERE id = ?', [enr.lead_id]);
      await stopActiveSequencesForLead(enr.lead_id, 'STOPPED_BOUNCED', `Bounced: ${result.reason}`);
      stoppedCount++;
      continue;
    }

    if (!result.sent) {
      // Leave active to retry later if SMTP was temporarily unavailable
      continue;
    }

    // Advance to next step or mark completed
    const followingStep = await query(
      'SELECT * FROM lead_sequence_steps WHERE sequence_id = ? AND step_order = ? LIMIT 1',
      [enr.sequence_id, nextOrder + 1]
    );

    if (followingStep?.length) {
      const delayDays = Math.max(1, Number(followingStep[0].delay_days || 2));
      const nextAt = new Date(Date.now() + delayDays * 86400000).toISOString().slice(0, 19).replace('T', ' ');
      await query(
        `UPDATE lead_sequence_enrollments SET current_step_order = ?, last_sent_at = NOW(), next_send_at = ? WHERE id = ?`,
        [nextOrder, nextAt, enr.id]
      );
    } else {
      await query(
        `UPDATE lead_sequence_enrollments SET current_step_order = ?, last_sent_at = NOW(), status = 'COMPLETED', next_send_at = NULL WHERE id = ?`,
        [nextOrder, enr.id]
      );
    }

    await query(
      `UPDATE leads SET last_contacted_at = NOW(), stage = IF(stage = 'New', 'Contacted', stage) WHERE id = ?`,
      [enr.lead_id]
    );

    await logLeadActivity({
      businessId: enr.business_id,
      leadId: enr.lead_id,
      userId: enr.enrolled_by,
      userName: enr.sender_name || 'Sequence Engine',
      type: 'EMAIL',
      title: `Sequence Step ${nextOrder} Sent: ${renderedSubject}`,
      description: renderedBody.slice(0, 300)
    });

    sentCount++;
  }

  return { sentCount, stoppedCount, skippedLimitCount };
}

export const triggerSequenceRunner = async (req, res) => {
  try {
    const result = await processDueSequenceEmails(req.businessId);
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Public 1-click Unsubscribe handler (included in every sequence email)
 */
export const handlePublicUnsubscribe = async (req, res) => {
  try {
    const { token } = req.params;
    const rows = await query('SELECT id, business_id, business_name, email FROM leads WHERE unsubscribe_token = ? LIMIT 1', [token]);
    if (!rows?.length) {
      return res.status(404).send('<h2>Invalid or expired unsubscribe link.</h2>');
    }

    const lead = rows[0];
    await query('UPDATE leads SET unsubscribed = 1 WHERE id = ?', [lead.id]);
    await stopActiveSequencesForLead(lead.id, 'STOPPED_UNSUBSCRIBED', 'Recipient clicked unsubscribe link');
    await logLeadActivity({
      businessId: lead.business_id,
      leadId: lead.id,
      userId: null,
      userName: 'Recipient',
      type: 'SYSTEM',
      title: 'Lead Unsubscribed from Emails',
      description: `${lead.email || lead.business_name} clicked the unsubscribe link. All active email sequences stopped.`
    });

    return res.send(`
      <!doctype html>
      <html>
        <head><title>Unsubscribed</title><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
        <body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f8fafc;color:#0f172a;margin:0;">
          <div style="background:#fff;padding:32px;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.06);max-width:420px;text-align:center;">
            <h2 style="margin:0 0 8px;">You've been unsubscribed</h2>
            <p style="color:#475569;font-size:14px;">We have removed <strong>${lead.email || lead.business_name}</strong> from all automated follow-up email sequences.</p>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    return res.status(500).send('<h2>Something went wrong while processing your request.</h2>');
  }
};
