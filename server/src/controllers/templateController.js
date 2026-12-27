import crypto from 'crypto';
import { query } from '../config/db.js';

const STARTER_TEMPLATES = [
  {
    channel: 'EMAIL',
    name: 'Intro — No Website Offer',
    subject: 'Quick idea for {{business_name}} in {{city}}',
    body: `Hi {{business_name}} team,\n\nI found {{business_name}} listed under {{category}} in {{city}} and noticed you currently don't have a dedicated website.\n\nWe help local {{category}} businesses get more calls and walk-in customers with a fast, mobile-friendly website.\n\nWould you be open to a quick 10-minute demo this week?\n\nBest regards,\n{{sender_name}}`
  },
  {
    channel: 'EMAIL',
    name: 'Follow-up #1 — Gentle Bump',
    subject: 'Following up — {{business_name}}',
    body: `Hi {{business_name}},\n\nJust following up on my previous note. We've helped several {{category}} businesses in {{city}} grow their online leads.\n\nLet me know if you'd like to see a quick sample tailored for {{business_name}}.\n\nBest,\n{{sender_name}}`
  },
  {
    channel: 'WHATSAPP',
    name: 'WhatsApp — No Website / Website Upgrade Pitch',
    subject: null,
    body: `Hi {{business_name}}! I came across your {{category}} business in {{city}} and noticed an opportunity to help you get more local customers with a modern mobile-friendly website & online booking/inquiry features. Would you like to see a quick sample tailored for {{business_name}}? - {{sender_name}}`
  },
  {
    channel: 'WHATSAPP',
    name: 'WhatsApp — Opted-In Intro',
    subject: null,
    body: `Hi {{business_name}}! Thanks for connecting with us. As discussed, we help {{category}} businesses in {{city}} grow online with a clean website & Google/Bing visibility. When is a good time for a quick 5-min call? - {{sender_name}}`
  },
  {
    channel: 'WHATSAPP',
    name: 'WhatsApp — Send Quotation Follow-up',
    subject: null,
    body: `Hi {{business_name}}, just checking in regarding the quotation we shared for your {{category}} business in {{city}}. Let me know if you have any questions! - {{sender_name}}`
  }
];

export const listTemplates = async (req, res) => {
  try {
    const bizId = req.businessId;
    if (!bizId) return res.json({ success: true, templates: [] });

    let rows = await query(
      `SELECT id, channel, name, subject, body, created_at as createdAt, updated_at as updatedAt
       FROM lead_templates WHERE business_id = ? ORDER BY channel ASC, created_at DESC`,
      [bizId]
    );

    // Seed starter templates once if empty
    if (!rows || rows.length === 0) {
      for (const t of STARTER_TEMPLATES) {
        await query(
          `INSERT INTO lead_templates (id, business_id, channel, name, subject, body, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), bizId, t.channel, t.name, t.subject, t.body, req.user.id]
        );
      }
      rows = await query(
        `SELECT id, channel, name, subject, body, created_at as createdAt, updated_at as updatedAt
         FROM lead_templates WHERE business_id = ? ORDER BY channel ASC, created_at DESC`,
        [bizId]
      );
    }

    return res.json({ success: true, templates: rows || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createTemplate = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { channel = 'EMAIL', name, subject = null, body } = req.body;
    if (!name || !body) {
      return res.status(400).json({ success: false, message: 'Template name and body are required' });
    }
    const ch = channel.toUpperCase() === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL';
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO lead_templates (id, business_id, channel, name, subject, body, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, bizId, ch, name.trim(), ch === 'EMAIL' ? (subject || '') : null, body, req.user.id]
    );
    return res.status(201).json({ success: true, template: { id, channel: ch, name: name.trim(), subject, body } });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateTemplate = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    const { name, subject, body } = req.body;
    await query(
      `UPDATE lead_templates SET name = COALESCE(?, name), subject = COALESCE(?, subject), body = COALESCE(?, body)
       WHERE id = ? AND business_id = ?`,
      [name || null, subject !== undefined ? subject : null, body || null, id, bizId]
    );
    return res.json({ success: true, message: 'Template updated' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteTemplate = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    await query('DELETE FROM lead_templates WHERE id = ? AND business_id = ?', [id, bizId]);
    return res.json({ success: true, message: 'Template deleted' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
