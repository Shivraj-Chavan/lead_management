import crypto from 'crypto';
import { query } from '../config/db.js';
import { normalizePhone } from '../utils/leadUtils.js';
import { logLeadActivity, stopActiveSequencesForLead } from './leadController.js';

export const listDnc = async (req, res) => {
  try {
    const bizId = req.businessId;
    const rows = await query(
      `SELECT id, phone_normalized as phoneNormalized, email, business_name as businessName,
              reason, added_by_name as addedByName, created_at as createdAt
       FROM lead_dnc_list
       WHERE business_id = ?
       ORDER BY created_at DESC`,
      [bizId]
    );
    return res.json({ success: true, items: rows || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const addToDnc = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { phone, email, businessName, reason = 'Requested Do Not Contact', leadId = null } = req.body;
    const phoneNormalized = normalizePhone(phone);
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    if (!phoneNormalized && !cleanEmail) {
      return res.status(400).json({ success: false, message: 'Phone number or email address is required for Do-Not-Contact' });
    }

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO lead_dnc_list (id, business_id, phone_normalized, email, business_name, reason, added_by, added_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, bizId, phoneNormalized || null, cleanEmail, businessName || null, reason, req.user.id, req.user.name]
    );

    // Flag all matching leads in this business as DNC and stop active email sequences
    const matchedLeads = await query(
      `SELECT id FROM leads WHERE business_id = ? AND is_deleted = 0 AND (
         id = ? OR
         (? IS NOT NULL AND ? != '' AND phone_normalized = ?) OR
         (? IS NOT NULL AND ? != '' AND LOWER(email) = ?)
       )`,
      [bizId, leadId || '__none__', phoneNormalized, phoneNormalized, phoneNormalized, cleanEmail, cleanEmail, cleanEmail]
    );

    for (const l of matchedLeads || []) {
      await query('UPDATE leads SET is_dnc = 1, whatsapp_opt_in_status = "OPTED_OUT" WHERE id = ?', [l.id]);
      await stopActiveSequencesForLead(l.id, 'STOPPED_DNC', 'Added to Do-Not-Contact list');
      await logLeadActivity({
        businessId: bizId,
        leadId: l.id,
        userId: req.user.id,
        userName: req.user.name,
        type: 'SYSTEM',
        title: 'Added to Do-Not-Contact List',
        description: `All outreach blocked. Reason: ${reason}`
      });
    }

    return res.status(201).json({
      success: true,
      item: { id, phoneNormalized, email: cleanEmail, businessName, reason },
      affectedLeads: matchedLeads?.length || 0
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const removeFromDnc = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    const rows = await query('SELECT * FROM lead_dnc_list WHERE id = ? AND business_id = ? LIMIT 1', [id, bizId]);
    if (!rows?.length) return res.status(404).json({ success: false, message: 'DNC record not found' });

    await query('DELETE FROM lead_dnc_list WHERE id = ? AND business_id = ?', [id, bizId]);
    return res.json({ success: true, message: 'Removed from Do-Not-Contact list' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
