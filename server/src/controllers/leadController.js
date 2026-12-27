import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { query } from '../config/db.js';
import {
  PIPELINE_STAGES,
  DEFAULT_SCORING_RULES,
  analyzePhone,
  validateEmail,
  parseSocialLinks,
  parseTags,
  calculateLeadScore,
  generateUnsubscribeToken,
  safeJsonParse
} from '../utils/leadUtils.js';

function toMysqlDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

export async function getBusinessScoringConfig(businessId) {
  const rows = await query(
    'SELECT scoring_rules, hot_threshold, warm_threshold FROM lead_settings WHERE business_id = ? LIMIT 1',
    [businessId]
  );
  if (rows?.[0]) {
    return {
      rules: safeJsonParse(rows[0].scoring_rules, DEFAULT_SCORING_RULES),
      hotThreshold: rows[0].hot_threshold || 60,
      warmThreshold: rows[0].warm_threshold || 30
    };
  }
  return { rules: DEFAULT_SCORING_RULES, hotThreshold: 60, warmThreshold: 30 };
}

function hydrateLead(row) {
  if (!row) return null;
  const socialLinks = safeJsonParse(row.social_links, {});
  const tags = safeJsonParse(row.tags, []);
  return {
    id: row.id,
    businessId: row.business_id,
    importId: row.import_id,
    businessName: row.business_name,
    category: row.category || '',
    address: row.address || '',
    city: row.city || '',
    phone: row.phone || '',
    phoneNormalized: row.phone_normalized || '',
    mobileNumber: row.mobile_number || '',
    landlineNumber: row.landline_number || '',
    phoneValid: Boolean(row.phone_valid),
    email: row.email || '',
    emailValid: Boolean(row.email_valid),
    website: row.website || '',
    socialLinks,
    noWebsite: Boolean(row.no_website),
    noSocialMedia: Boolean(row.no_social_media),
    source: row.source || 'MapsLeads (Bing Maps)',
    tags,
    stage: row.stage || 'New',
    score: Number(row.score || 0),
    priority: row.priority || 'Cold',
    assignedTo: row.assigned_to || null,
    assignedToName: row.assigned_to_name || null,
    nextFollowUpDate: row.next_follow_up_date
      ? (row.next_follow_up_date instanceof Date
          ? row.next_follow_up_date.toISOString().slice(0, 10)
          : String(row.next_follow_up_date).slice(0, 10))
      : null,
    lostReason: row.lost_reason || null,
    lostNotes: row.lost_notes || null,
    whatsappOptInStatus: row.whatsapp_opt_in_status || 'NOT_ASKED',
    whatsappOptInDate: row.whatsapp_opt_in_date
      ? (row.whatsapp_opt_in_date instanceof Date
          ? row.whatsapp_opt_in_date.toISOString().slice(0, 10)
          : String(row.whatsapp_opt_in_date).slice(0, 10))
      : null,
    whatsappOptInSource: row.whatsapp_opt_in_source || null,
    isDnc: Boolean(row.is_dnc),
    unsubscribed: Boolean(row.unsubscribed),
    emailBounced: Boolean(row.email_bounced),
    lastContactedAt: row.last_contacted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function logLeadActivity({ businessId, leadId, userId, userName, type, title, description = '', metadata = null }) {
  await query(
    `INSERT INTO lead_activities (id, business_id, lead_id, user_id, user_name, type, title, description, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      businessId,
      leadId,
      userId || null,
      userName || 'System',
      type,
      title,
      description,
      metadata ? JSON.stringify(metadata) : null
    ]
  );
}

export async function stopActiveSequencesForLead(leadId, status, reason) {
  await query(
    `UPDATE lead_sequence_enrollments
     SET status = ?, stop_reason = ?, next_send_at = NULL
     WHERE lead_id = ? AND status = 'ACTIVE'`,
    [status, reason, leadId]
  );
}

export const listLeads = async (req, res) => {
  try {
    const bizId = req.businessId;
    if (!bizId) return res.json({ success: true, leads: [], total: 0 });

    const {
      search,
      stage,
      priority,
      assignedTo,
      city,
      category,
      source,
      tag,
      noWebsite,
      noSocialMedia,
      whatsappOptedIn,
      invalidContact,
      isDnc,
      limit = 500,
      offset = 0
    } = req.query;

    let sql = `
      SELECT l.*, u.name as assigned_to_name
      FROM leads l
      LEFT JOIN sys_users u ON l.assigned_to = u.id
      WHERE l.business_id = ? AND l.is_deleted = 0
    `;
    const params = [bizId];

    // Role enforcement: Sales users ONLY see leads assigned to them
    if (!req.user.isAdmin) {
      sql += ' AND l.assigned_to = ?';
      params.push(req.user.id);
    } else if (assignedTo && assignedTo !== 'ALL') {
      if (assignedTo === 'UNASSIGNED') {
        sql += ' AND l.assigned_to IS NULL';
      } else {
        sql += ' AND l.assigned_to = ?';
        params.push(assignedTo);
      }
    }

    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ' AND (l.business_name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.city LIKE ? OR l.category LIKE ?)';
      params.push(q, q, q, q, q);
    }
    if (stage && stage !== 'ALL') {
      sql += ' AND l.stage = ?';
      params.push(stage);
    }
    if (priority && priority !== 'ALL') {
      sql += ' AND l.priority = ?';
      params.push(priority);
    }
    if (city && city !== 'ALL') {
      sql += ' AND l.city = ?';
      params.push(city);
    }
    if (category && category !== 'ALL') {
      sql += ' AND l.category = ?';
      params.push(category);
    }
    if (source && source !== 'ALL') {
      sql += ' AND l.source = ?';
      params.push(source);
    }
    if (noWebsite === 'true') sql += ' AND l.no_website = 1';
    if (noSocialMedia === 'true') sql += ' AND l.no_social_media = 1';
    if (whatsappOptedIn === 'true') sql += " AND l.whatsapp_opt_in_status = 'OPTED_IN'";
    if (invalidContact === 'true') sql += ' AND (l.phone_valid = 0 OR l.email_valid = 0)';
    if (isDnc === 'true') sql += ' AND l.is_dnc = 1';

    sql += ' ORDER BY l.score DESC, l.updated_at DESC LIMIT ? OFFSET ?';
    params.push(Math.min(1000, parseInt(limit, 10) || 500), parseInt(offset, 10) || 0);

    const rows = await query(sql, params);
    let leads = (rows || []).map(hydrateLead);

    if (tag && tag !== 'ALL') {
      leads = leads.filter((l) => l.tags.includes(tag));
    }

    return res.json({ success: true, leads, total: leads.length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getTodaysWork = async (req, res) => {
  try {
    const bizId = req.businessId;
    if (!bizId) {
      return res.json({ success: true, overdue: [], dueToday: [], newAssigned: [], stats: {} });
    }

    const today = req.query.date || new Date().toLocaleDateString('en-CA');
    let scopeSql = '';
    const baseParams = [bizId];

    // Sales users see ONLY their assigned leads; Admins can toggle all or mine
    if (!req.user.isAdmin || req.query.onlyMine === 'true') {
      scopeSql = ' AND l.assigned_to = ?';
      baseParams.push(req.user.id);
    }

    const rows = await query(
      `SELECT l.*, u.name as assigned_to_name
       FROM leads l
       LEFT JOIN sys_users u ON l.assigned_to = u.id
       WHERE l.business_id = ? AND l.is_deleted = 0 AND l.stage NOT IN ('Won', 'Lost') ${scopeSql}
       ORDER BY l.next_follow_up_date ASC, l.score DESC`,
      baseParams
    );

    const openLeads = (rows || []).map(hydrateLead);
    const overdue = openLeads.filter((l) => l.nextFollowUpDate && l.nextFollowUpDate < today);
    const dueToday = openLeads.filter((l) => l.nextFollowUpDate === today);
    const newAssigned = openLeads.filter(
      (l) => l.stage === 'New' && (!l.nextFollowUpDate || l.nextFollowUpDate > today)
    );

    // Quick summary counts
    const allCounts = await query(
      `SELECT
         COUNT(*) as totalOpen,
         SUM(CASE WHEN priority = 'Hot' THEN 1 ELSE 0 END) as hotCount,
         SUM(CASE WHEN no_website = 1 THEN 1 ELSE 0 END) as noWebsiteCount,
         SUM(CASE WHEN whatsapp_opt_in_status = 'OPTED_IN' THEN 1 ELSE 0 END) as optedInCount
       FROM leads l
       WHERE l.business_id = ? AND l.is_deleted = 0 AND l.stage NOT IN ('Won', 'Lost') ${scopeSql}`,
      baseParams
    );

    return res.json({
      success: true,
      today,
      overdue,
      dueToday,
      newAssigned,
      stats: {
        overdueCount: overdue.length,
        dueTodayCount: dueToday.length,
        newAssignedCount: newAssigned.length,
        totalOpen: Number(allCounts?.[0]?.totalOpen || 0),
        hotCount: Number(allCounts?.[0]?.hotCount || 0),
        noWebsiteCount: Number(allCounts?.[0]?.noWebsiteCount || 0),
        optedInCount: Number(allCounts?.[0]?.optedInCount || 0)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getLeadDetail = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;

    const rows = await query(
      `SELECT l.*, u.name as assigned_to_name
       FROM leads l
       LEFT JOIN sys_users u ON l.assigned_to = u.id
       WHERE l.id = ? AND l.business_id = ? AND l.is_deleted = 0 LIMIT 1`,
      [id, bizId]
    );
    if (!rows?.length) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }
    const lead = hydrateLead(rows[0]);

    if (!req.user.isAdmin && lead.assignedTo !== req.user.id) {
      return res.status(403).json({ success: false, message: 'You do not have access to this lead' });
    }

    const [activities, files, enrollments] = await Promise.all([
      query(
        `SELECT * FROM lead_activities WHERE lead_id = ? ORDER BY created_at DESC LIMIT 200`,
        [id]
      ),
      query(
        `SELECT id, original_name as originalName, mime_type as mimeType, size_bytes as sizeBytes, uploaded_by_name as uploadedByName, created_at as createdAt
         FROM lead_files WHERE lead_id = ? ORDER BY created_at DESC`,
        [id]
      ),
      query(
        `SELECT e.*, s.name as sequenceName
         FROM lead_sequence_enrollments e
         JOIN lead_sequences s ON e.sequence_id = s.id
         WHERE e.lead_id = ? ORDER BY e.created_at DESC`,
        [id]
      )
    ]);

    return res.json({
      success: true,
      lead,
      activities: (activities || []).map((a) => ({
        ...a,
        metadata: safeJsonParse(a.metadata, null)
      })),
      files: files || [],
      enrollments: enrollments || []
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createLead = async (req, res) => {
  try {
    const bizId = req.businessId;
    const data = req.body;
    if (!data.businessName || !data.businessName.trim()) {
      return res.status(400).json({ success: false, message: 'Business name is required' });
    }

    const phoneInfo = analyzePhone(data.phone || data.mobileNumber || data.landlineNumber);
    const emailInfo = validateEmail(data.email);
    const socialLinks = parseSocialLinks(data.socialLinks);
    const tags = parseTags(data.tags);
    const noWebsite = !data.website || !String(data.website).trim();
    const noSocialMedia = Object.keys(socialLinks).length === 0;

    // Check DNC list
    let isDnc = false;
    if (phoneInfo.normalized || emailInfo.email) {
      const dncRows = await query(
        `SELECT id FROM lead_dnc_list WHERE business_id = ? AND ((phone_normalized IS NOT NULL AND phone_normalized != '' AND phone_normalized = ?) OR (email IS NOT NULL AND email != '' AND LOWER(email) = ?)) LIMIT 1`,
        [bizId, phoneInfo.normalized || '__none__', emailInfo.email || '__none__']
      );
      isDnc = Boolean(dncRows?.length > 0);
    }

    const stage = PIPELINE_STAGES.includes(data.stage) ? data.stage : 'New';
    const nextFollowUpDate =
      data.nextFollowUpDate ||
      (stage !== 'Won' && stage !== 'Lost' ? new Date().toLocaleDateString('en-CA') : null);

    const scoringCfg = await getBusinessScoringConfig(bizId);
    const { score, priority } = calculateLeadScore(
      {
        no_website: noWebsite,
        no_social_media: noSocialMedia,
        mobile_number: data.mobileNumber || phoneInfo.mobileNumber,
        phone_valid: phoneInfo.isValid,
        email: emailInfo.email,
        email_valid: emailInfo.isValid,
        whatsapp_opt_in_status: data.whatsappOptInStatus || 'NOT_ASKED',
        stage
      },
      scoringCfg.rules,
      scoringCfg.hotThreshold,
      scoringCfg.warmThreshold
    );

    const leadId = crypto.randomUUID();
    const assignedTo = req.user.isAdmin ? (data.assignedTo || req.user.id) : req.user.id;

    await query(
      `INSERT INTO leads (
        id, business_id, business_name, category, address, city,
        phone, phone_normalized, mobile_number, landline_number, phone_valid,
        email, email_valid, website, social_links, no_website, no_social_media,
        source, tags, stage, score, priority, assigned_to, next_follow_up_date,
        whatsapp_opt_in_status, whatsapp_opt_in_date, whatsapp_opt_in_source,
        is_dnc, unsubscribe_token, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        leadId,
        bizId,
        data.businessName.trim(),
        data.category || null,
        data.address || null,
        data.city || null,
        phoneInfo.raw || null,
        phoneInfo.normalized || null,
        data.mobileNumber || phoneInfo.mobileNumber || null,
        data.landlineNumber || phoneInfo.landlineNumber || null,
        phoneInfo.isValid ? 1 : 0,
        emailInfo.email || null,
        emailInfo.isValid ? 1 : 0,
        data.website?.trim() || null,
        JSON.stringify(socialLinks),
        noWebsite ? 1 : 0,
        noSocialMedia ? 1 : 0,
        data.source || 'MapsLeads (Bing Maps)',
        JSON.stringify(tags),
        stage,
        score,
        priority,
        assignedTo,
        nextFollowUpDate,
        data.whatsappOptInStatus || 'NOT_ASKED',
        data.whatsappOptInStatus === 'OPTED_IN' ? (data.whatsappOptInDate || new Date().toLocaleDateString('en-CA')) : null,
        data.whatsappOptInSource || null,
        isDnc ? 1 : 0,
        generateUnsubscribeToken(),
        req.user.id
      ]
    );

    await logLeadActivity({
      businessId: bizId,
      leadId,
      userId: req.user.id,
      userName: req.user.name,
      type: 'SYSTEM',
      title: 'Lead Created',
      description: `Added manually (${data.source || 'MapsLeads (Bing Maps)'})${isDnc ? ' — Flagged as Do-Not-Contact' : ''}`
    });

    const created = await query('SELECT l.*, u.name as assigned_to_name FROM leads l LEFT JOIN sys_users u ON l.assigned_to = u.id WHERE l.id = ?', [leadId]);
    return res.status(201).json({ success: true, lead: hydrateLead(created[0]) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateLead = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    const data = req.body;

    const rows = await query('SELECT * FROM leads WHERE id = ? AND business_id = ? AND is_deleted = 0 LIMIT 1', [id, bizId]);
    if (!rows?.length) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }
    const existing = rows[0];

    if (!req.user.isAdmin && existing.assigned_to !== req.user.id) {
      return res.status(403).json({ success: false, message: 'You can only update leads assigned to you' });
    }

    const nextStage = data.stage && PIPELINE_STAGES.includes(data.stage) ? data.stage : existing.stage;
    const isClosedStage = nextStage === 'Won' || nextStage === 'Lost';

    // Enforce Lost Reason when marking as Lost
    if (nextStage === 'Lost' && !data.lostReason && !existing.lost_reason) {
      return res.status(400).json({ success: false, message: 'Please provide a reason when marking a lead as Lost.' });
    }

    // Enforce next follow-up date for open leads
    const nextFollowUpDate =
      data.nextFollowUpDate !== undefined ? data.nextFollowUpDate : existing.next_follow_up_date;
    if (!isClosedStage && !nextFollowUpDate) {
      return res.status(400).json({ success: false, message: 'Every open lead requires a next follow-up date.' });
    }

    const phoneRaw = data.phone !== undefined ? data.phone : existing.phone;
    const phoneInfo = analyzePhone(phoneRaw);
    const emailRaw = data.email !== undefined ? data.email : existing.email;
    const emailInfo = validateEmail(emailRaw);
    const website = data.website !== undefined ? (data.website?.trim() || null) : existing.website;
    const socialLinks = data.socialLinks !== undefined ? parseSocialLinks(data.socialLinks) : safeJsonParse(existing.social_links, {});
    const tags = data.tags !== undefined ? parseTags(data.tags) : safeJsonParse(existing.tags, []);
    const noWebsite = !website;
    const noSocialMedia = Object.keys(socialLinks).length === 0;

    const mobileNumber = data.mobileNumber !== undefined ? data.mobileNumber : (data.phone !== undefined ? phoneInfo.mobileNumber : existing.mobile_number);
    const landlineNumber = data.landlineNumber !== undefined ? data.landlineNumber : (data.phone !== undefined ? phoneInfo.landlineNumber : existing.landline_number);

    const optInStatus = data.whatsappOptInStatus !== undefined ? data.whatsappOptInStatus : existing.whatsapp_opt_in_status;
    const optInDate = data.whatsappOptInDate !== undefined ? data.whatsappOptInDate : existing.whatsapp_opt_in_date;
    const optInSource = data.whatsappOptInSource !== undefined ? data.whatsappOptInSource : existing.whatsapp_opt_in_source;

    const scoringCfg = await getBusinessScoringConfig(bizId);
    const { score, priority } = calculateLeadScore(
      {
        no_website: noWebsite,
        no_social_media: noSocialMedia,
        mobile_number: mobileNumber,
        phone_valid: phoneInfo.isValid,
        email: emailInfo.email,
        email_valid: emailInfo.isValid,
        whatsapp_opt_in_status: optInStatus,
        stage: nextStage
      },
      scoringCfg.rules,
      scoringCfg.hotThreshold,
      scoringCfg.warmThreshold
    );

    const assignedTo = req.user.isAdmin && data.assignedTo !== undefined ? data.assignedTo : existing.assigned_to;

    await query(
      `UPDATE leads SET
        business_name = ?, category = ?, address = ?, city = ?,
        phone = ?, phone_normalized = ?, mobile_number = ?, landline_number = ?, phone_valid = ?,
        email = ?, email_valid = ?, website = ?, social_links = ?, no_website = ?, no_social_media = ?,
        source = ?, tags = ?, stage = ?, score = ?, priority = ?,
        assigned_to = ?, next_follow_up_date = ?, lost_reason = ?, lost_notes = ?,
        whatsapp_opt_in_status = ?, whatsapp_opt_in_date = ?, whatsapp_opt_in_source = ?
       WHERE id = ? AND business_id = ?`,
      [
        data.businessName !== undefined ? data.businessName.trim() : existing.business_name,
        data.category !== undefined ? data.category : existing.category,
        data.address !== undefined ? data.address : existing.address,
        data.city !== undefined ? data.city : existing.city,
        phoneInfo.raw || null,
        phoneInfo.normalized || null,
        mobileNumber || null,
        landlineNumber || null,
        phoneInfo.isValid ? 1 : 0,
        emailInfo.email || null,
        emailInfo.isValid ? 1 : 0,
        website,
        JSON.stringify(socialLinks),
        noWebsite ? 1 : 0,
        noSocialMedia ? 1 : 0,
        data.source !== undefined ? data.source : existing.source,
        JSON.stringify(tags),
        nextStage,
        score,
        priority,
        assignedTo || null,
        isClosedStage ? null : toMysqlDate(nextFollowUpDate),
        nextStage === 'Lost' ? (data.lostReason || existing.lost_reason) : null,
        nextStage === 'Lost' ? (data.lostNotes || existing.lost_notes) : null,
        optInStatus,
        toMysqlDate(optInDate),
        optInSource || null,
        id,
        bizId
      ]
    );

    // Log stage change & trigger sequence auto-stops
    if (nextStage !== existing.stage) {
      await logLeadActivity({
        businessId: bizId,
        leadId: id,
        userId: req.user.id,
        userName: req.user.name,
        type: 'STAGE_CHANGE',
        title: `Stage changed: ${existing.stage} → ${nextStage}`,
        description: nextStage === 'Lost' ? `Lost reason: ${data.lostReason || existing.lost_reason}${data.lostNotes ? ` (${data.lostNotes})` : ''}` : ''
      });

      if (nextStage === 'Replied' || nextStage === 'Interested' || nextStage === 'Won') {
        await stopActiveSequencesForLead(id, 'STOPPED_REPLIED', `Lead moved to ${nextStage}`);
      } else if (nextStage === 'Lost') {
        await stopActiveSequencesForLead(id, 'STOPPED_MANUAL', 'Lead marked as Lost');
      }
    }

    const updated = await query('SELECT l.*, u.name as assigned_to_name FROM leads l LEFT JOIN sys_users u ON l.assigned_to = u.id WHERE l.id = ?', [id]);
    return res.json({ success: true, lead: hydrateLead(updated[0]) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const bulkActionLeads = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { leadIds, action, payload = {} } = req.body;
    if (!Array.isArray(leadIds) || leadIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No leads selected' });
    }

    const placeholders = leadIds.map(() => '?').join(',');
    const scopeClause = req.user.isAdmin ? '' : ' AND assigned_to = ?';
    const scopeParams = req.user.isAdmin ? [] : [req.user.id];

    if (action === 'ASSIGN') {
      if (!req.user.isAdmin) {
        return res.status(403).json({ success: false, message: 'Only Admins can bulk reassign leads' });
      }
      await query(
        `UPDATE leads SET assigned_to = ? WHERE business_id = ? AND id IN (${placeholders})`,
        [payload.assignedTo || null, bizId, ...leadIds]
      );
      return res.json({ success: true, message: `Updated assignment for ${leadIds.length} leads` });
    }

    if (action === 'STAGE') {
      const stage = payload.stage;
      if (!PIPELINE_STAGES.includes(stage)) {
        return res.status(400).json({ success: false, message: 'Invalid stage' });
      }
      if (stage === 'Lost' && !payload.lostReason) {
        return res.status(400).json({ success: false, message: 'Lost reason is required' });
      }
      await query(
        `UPDATE leads SET stage = ?, lost_reason = ? WHERE business_id = ? AND id IN (${placeholders}) ${scopeClause}`,
        [stage, stage === 'Lost' ? payload.lostReason : null, bizId, ...leadIds, ...scopeParams]
      );
      return res.json({ success: true, message: `Moved ${leadIds.length} leads to ${stage}` });
    }

    if (action === 'ADD_TAG' && payload.tag) {
      const rows = await query(
        `SELECT id, tags FROM leads WHERE business_id = ? AND id IN (${placeholders}) ${scopeClause}`,
        [bizId, ...leadIds, ...scopeParams]
      );
      for (const r of rows) {
        const currentTags = safeJsonParse(r.tags, []);
        if (!currentTags.includes(payload.tag.trim())) {
          currentTags.push(payload.tag.trim());
          await query('UPDATE leads SET tags = ? WHERE id = ?', [JSON.stringify(currentTags), r.id]);
        }
      }
      return res.json({ success: true, message: `Tagged ${rows.length} leads with "${payload.tag}"` });
    }

    if (action === 'DELETE') {
      if (!req.user.isAdmin) {
        return res.status(403).json({ success: false, message: 'Only Admins can bulk delete leads' });
      }
      await query(
        `UPDATE leads SET is_deleted = 1 WHERE business_id = ? AND id IN (${placeholders})`,
        [bizId, ...leadIds]
      );
      return res.json({ success: true, message: `Deleted ${leadIds.length} leads` });
    }

    return res.status(400).json({ success: false, message: 'Unsupported bulk action' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const addActivity = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    const { type = 'NOTE', title, description = '', nextFollowUpDate, markReplied } = req.body;

    const rows = await query('SELECT * FROM leads WHERE id = ? AND business_id = ? AND is_deleted = 0 LIMIT 1', [id, bizId]);
    if (!rows?.length) return res.status(404).json({ success: false, message: 'Lead not found' });
    const lead = rows[0];

    if (!req.user.isAdmin && lead.assigned_to !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    await logLeadActivity({
      businessId: bizId,
      leadId: id,
      userId: req.user.id,
      userName: req.user.name,
      type: type.toUpperCase(),
      title: title || `${type} logged`,
      description
    });

    const updates = [];
    const params = [];
    if (['CALL', 'EMAIL', 'WHATSAPP'].includes(type.toUpperCase())) {
      updates.push('last_contacted_at = NOW()');
      if (lead.stage === 'New') {
        updates.push("stage = 'Contacted'");
      }
    }
    if (nextFollowUpDate) {
      const formattedDate = toMysqlDate(nextFollowUpDate);
      if (formattedDate) {
        updates.push('next_follow_up_date = ?');
        params.push(formattedDate);
      }
    }
    if (markReplied) {
      updates.push("stage = 'Replied'");
      await stopActiveSequencesForLead(id, 'STOPPED_REPLIED', 'Lead replied');
    }

    if (updates.length > 0) {
      params.push(id, bizId);
      await query(`UPDATE leads SET ${updates.join(', ')} WHERE id = ? AND business_id = ?`, params);
    }

    return res.status(201).json({ success: true, message: 'Activity logged' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const uploadLeadFile = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { id } = req.params;
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const fileId = crypto.randomUUID();
    await query(
      `INSERT INTO lead_files (id, business_id, lead_id, uploaded_by, uploaded_by_name, original_name, stored_name, mime_type, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [fileId, bizId, id, req.user.id, req.user.name, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size]
    );

    await logLeadActivity({
      businessId: bizId,
      leadId: id,
      userId: req.user.id,
      userName: req.user.name,
      type: 'FILE',
      title: `Uploaded file: ${req.file.originalname}`,
      description: `${Math.round(req.file.size / 1024)} KB`,
      metadata: { fileId, originalName: req.file.originalname }
    });

    return res.status(201).json({
      success: true,
      file: { id: fileId, originalName: req.file.originalname, sizeBytes: req.file.size }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const downloadLeadFile = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { fileId } = req.params;
    const rows = await query('SELECT * FROM lead_files WHERE id = ? AND business_id = ? LIMIT 1', [fileId, bizId]);
    if (!rows?.length) return res.status(404).json({ success: false, message: 'File not found' });

    const filePath = path.resolve(process.cwd(), 'uploads', rows[0].stored_name);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Stored file missing on disk' });
    }
    return res.download(filePath, rows[0].original_name);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Saved Views
export const listSavedViews = async (req, res) => {
  try {
    const bizId = req.businessId;
    const rows = await query(
      `SELECT id, name, filters, is_shared as isShared, user_id as userId
       FROM lead_saved_views
       WHERE business_id = ? AND (user_id = ? OR is_shared = 1)
       ORDER BY created_at DESC`,
      [bizId, req.user.id]
    );
    return res.json({
      success: true,
      views: (rows || []).map((v) => ({ ...v, filters: safeJsonParse(v.filters, {}) }))
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createSavedView = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { name, filters = {}, isShared = false } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'View name is required' });
    }
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO lead_saved_views (id, business_id, user_id, name, filters, is_shared)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, bizId, req.user.id, name.trim(), JSON.stringify(filters), req.user.isAdmin && isShared ? 1 : 0]
    );
    return res.status(201).json({ success: true, view: { id, name: name.trim(), filters, isShared: Boolean(isShared) } });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteSavedView = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { viewId } = req.params;
    await query('DELETE FROM lead_saved_views WHERE id = ? AND business_id = ?', [viewId, bizId]);
    return res.json({ success: true, message: 'Saved view deleted' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
