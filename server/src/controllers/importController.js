import crypto from 'crypto';
import { query } from '../config/db.js';
import {
  analyzePhone,
  validateEmail,
  parseSocialLinks,
  parseTags,
  calculateLeadScore,
  generateUnsubscribeToken,
  safeJsonParse
} from '../utils/leadUtils.js';
import { getBusinessScoringConfig, logLeadActivity } from './leadController.js';

function buildNameAddrKey(name, address) {
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const a = String(address || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!n || !a) return '';
  return `${n}|${a}`;
}

async function loadExistingLookups(businessId) {
  const [existingLeads, dncRows] = await Promise.all([
    query(
      `SELECT id, business_name, address, phone_normalized, email, website, social_links, category, city, tags, mobile_number, landline_number
       FROM leads WHERE business_id = ? AND is_deleted = 0`,
      [businessId]
    ),
    query(
      `SELECT phone_normalized, email FROM lead_dnc_list WHERE business_id = ?`,
      [businessId]
    )
  ]);

  const byPhone = new Map();
  const byEmail = new Map();
  const byNameAddr = new Map();

  for (const l of existingLeads || []) {
    if (l.phone_normalized) byPhone.set(l.phone_normalized, l);
    if (l.email) byEmail.set(l.email.toLowerCase().trim(), l);
    const key = buildNameAddrKey(l.business_name, l.address);
    if (key) byNameAddr.set(key, l);
  }

  const dncPhones = new Set();
  const dncEmails = new Set();
  for (const d of dncRows || []) {
    if (d.phone_normalized) dncPhones.add(d.phone_normalized);
    if (d.email) dncEmails.add(d.email.toLowerCase().trim());
  }

  return { byPhone, byEmail, byNameAddr, dncPhones, dncEmails };
}

function cleanRow(raw) {
  const businessName = String(raw.businessName || '').trim();
  const phoneInfo = analyzePhone(raw.phone);
  const emailInfo = validateEmail(raw.email);
  const website = raw.website ? String(raw.website).trim() : '';
  const socialLinks = parseSocialLinks(raw.socialLinks);
  const tags = parseTags(raw.tags);

  return {
    businessName,
    category: raw.category ? String(raw.category).trim() : '',
    address: raw.address ? String(raw.address).trim() : '',
    city: raw.city ? String(raw.city).trim() : '',
    phone: phoneInfo.raw,
    phoneNormalized: phoneInfo.normalized,
    mobileNumber: phoneInfo.mobileNumber,
    landlineNumber: phoneInfo.landlineNumber,
    phoneValid: phoneInfo.isValid,
    email: emailInfo.email,
    emailValid: emailInfo.isValid,
    website,
    socialLinks,
    noWebsite: !website,
    noSocialMedia: Object.keys(socialLinks).length === 0,
    source: raw.source ? String(raw.source).trim() : 'MapsLeads (Bing Maps)',
    tags
  };
}

/**
 * POST /api/v1/imports/preview
 * Accepts mapped rows, runs duplicate detection (phone, email, or name+address),
 * separates mobile vs landline, flags invalid contacts & DNC matches.
 */
export const previewImport = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { rows = [] } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'No rows provided for preview' });
    }

    const lookups = await loadExistingLookups(bizId);
    const seenPhones = new Set();
    const seenEmails = new Set();
    const seenNameAddr = new Set();

    let duplicatesCount = 0;
    let invalidPhoneCount = 0;
    let invalidEmailCount = 0;
    let mobileCount = 0;
    let landlineCount = 0;
    let dncCount = 0;
    let noWebsiteCount = 0;

    const analyzed = rows.slice(0, 2000).map((raw, idx) => {
      const cleaned = cleanRow(raw);
      const nameAddrKey = buildNameAddrKey(cleaned.businessName, cleaned.address);

      let duplicateReason = null;
      let existingLeadId = null;

      if (cleaned.phoneNormalized && (lookups.byPhone.has(cleaned.phoneNormalized) || seenPhones.has(cleaned.phoneNormalized))) {
        duplicateReason = 'Phone match';
        existingLeadId = lookups.byPhone.get(cleaned.phoneNormalized)?.id || null;
      } else if (cleaned.email && (lookups.byEmail.has(cleaned.email) || seenEmails.has(cleaned.email))) {
        duplicateReason = 'Email match';
        existingLeadId = lookups.byEmail.get(cleaned.email)?.id || null;
      } else if (nameAddrKey && (lookups.byNameAddr.has(nameAddrKey) || seenNameAddr.has(nameAddrKey))) {
        duplicateReason = 'Name + Address match';
        existingLeadId = lookups.byNameAddr.get(nameAddrKey)?.id || null;
      }

      if (cleaned.phoneNormalized) seenPhones.add(cleaned.phoneNormalized);
      if (cleaned.email) seenEmails.add(cleaned.email);
      if (nameAddrKey) seenNameAddr.add(nameAddrKey);

      const isDnc = Boolean(
        (cleaned.phoneNormalized && lookups.dncPhones.has(cleaned.phoneNormalized)) ||
        (cleaned.email && lookups.dncEmails.has(cleaned.email))
      );

      if (duplicateReason) duplicatesCount++;
      if (!cleaned.phoneValid) invalidPhoneCount++;
      if (!cleaned.emailValid) invalidEmailCount++;
      if (cleaned.mobileNumber) mobileCount++;
      if (cleaned.landlineNumber) landlineCount++;
      if (isDnc) dncCount++;
      if (cleaned.noWebsite) noWebsiteCount++;

      return {
        rowIndex: idx + 1,
        ...cleaned,
        isDuplicate: Boolean(duplicateReason),
        duplicateReason,
        existingLeadId,
        isDnc
      };
    });

    return res.json({
      success: true,
      summary: {
        totalRows: analyzed.length,
        newCount: analyzed.filter((r) => !r.isDuplicate && r.businessName).length,
        duplicatesCount,
        invalidPhoneCount,
        invalidEmailCount,
        mobileCount,
        landlineCount,
        dncCount,
        noWebsiteCount
      },
      previewRows: analyzed.slice(0, 100)
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/v1/imports/execute
 * Executes the import with duplicateMode: 'skip' | 'merge', records import history for Undo.
 */
export const executeImport = async (req, res) => {
  try {
    const bizId = req.businessId;
    const {
      fileName = 'mapsleads_import.csv',
      rows = [],
      duplicateMode = 'skip', // 'skip' | 'merge'
      assignTo = null,
      defaultFollowUpDate = null
    } = req.body;

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'No rows to import' });
    }

    const importId = crypto.randomUUID();
    const lookups = await loadExistingLookups(bizId);
    const scoringCfg = await getBusinessScoringConfig(bizId);
    const followUpDate = defaultFollowUpDate || new Date().toLocaleDateString('en-CA');
    const targetAssignee = req.user.isAdmin ? (assignTo || req.user.id) : req.user.id;

    let importedCount = 0;
    let mergedCount = 0;
    let skippedCount = 0;
    let invalidCount = 0;
    let dncBlockedCount = 0;

    for (const raw of rows) {
      const c = cleanRow(raw);
      if (!c.businessName) {
        skippedCount++;
        continue;
      }

      if (!c.phoneValid || !c.emailValid) invalidCount++;

      const isDnc = Boolean(
        (c.phoneNormalized && lookups.dncPhones.has(c.phoneNormalized)) ||
        (c.email && lookups.dncEmails.has(c.email))
      );
      if (isDnc) dncBlockedCount++;

      const nameAddrKey = buildNameAddrKey(c.businessName, c.address);
      const existing =
        (c.phoneNormalized && lookups.byPhone.get(c.phoneNormalized)) ||
        (c.email && lookups.byEmail.get(c.email)) ||
        (nameAddrKey && lookups.byNameAddr.get(nameAddrKey)) ||
        null;

      if (existing) {
        if (duplicateMode === 'merge') {
          const mergedSocials = {
            ...safeJsonParse(existing.social_links, {}),
            ...c.socialLinks
          };
          const mergedTags = [...new Set([...safeJsonParse(existing.tags, []), ...c.tags])];
          const finalWebsite = existing.website || c.website || null;
          const noWebsite = !finalWebsite;
          const noSocialMedia = Object.keys(mergedSocials).length === 0;

          await query(
            `UPDATE leads SET
              category = COALESCE(NULLIF(category, ''), ?),
              address = COALESCE(NULLIF(address, ''), ?),
              city = COALESCE(NULLIF(city, ''), ?),
              mobile_number = COALESCE(NULLIF(mobile_number, ''), ?),
              landline_number = COALESCE(NULLIF(landline_number, ''), ?),
              email = COALESCE(NULLIF(email, ''), ?),
              website = ?,
              social_links = ?,
              no_website = ?,
              no_social_media = ?,
              tags = ?,
              is_dnc = GREATEST(is_dnc, ?)
             WHERE id = ?`,
            [
              c.category || null,
              c.address || null,
              c.city || null,
              c.mobileNumber || null,
              c.landlineNumber || null,
              c.email || null,
              finalWebsite,
              JSON.stringify(mergedSocials),
              noWebsite ? 1 : 0,
              noSocialMedia ? 1 : 0,
              JSON.stringify(mergedTags),
              isDnc ? 1 : 0,
              existing.id
            ]
          );
          mergedCount++;
        } else {
          skippedCount++;
        }
        continue;
      }

      const { score, priority } = calculateLeadScore(
        {
          no_website: c.noWebsite,
          no_social_media: c.noSocialMedia,
          mobile_number: c.mobileNumber,
          phone_valid: c.phoneValid,
          email: c.email,
          email_valid: c.emailValid,
          whatsapp_opt_in_status: 'NOT_ASKED',
          stage: 'New'
        },
        scoringCfg.rules,
        scoringCfg.hotThreshold,
        scoringCfg.warmThreshold
      );

      const leadId = crypto.randomUUID();
      await query(
        `INSERT INTO leads (
          id, business_id, import_id, business_name, category, address, city,
          phone, phone_normalized, mobile_number, landline_number, phone_valid,
          email, email_valid, website, social_links, no_website, no_social_media,
          source, tags, stage, score, priority, assigned_to, next_follow_up_date,
          whatsapp_opt_in_status, is_dnc, unsubscribe_token, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, ?, ?, ?, 'NOT_ASKED', ?, ?, ?)`,
        [
          leadId,
          bizId,
          importId,
          c.businessName,
          c.category || null,
          c.address || null,
          c.city || null,
          c.phone || null,
          c.phoneNormalized || null,
          c.mobileNumber || null,
          c.landlineNumber || null,
          c.phoneValid ? 1 : 0,
          c.email || null,
          c.emailValid ? 1 : 0,
          c.website || null,
          JSON.stringify(c.socialLinks),
          c.noWebsite ? 1 : 0,
          c.noSocialMedia ? 1 : 0,
          c.source,
          JSON.stringify(c.tags),
          score,
          priority,
          targetAssignee,
          followUpDate,
          isDnc ? 1 : 0,
          generateUnsubscribeToken(),
          req.user.id
        ]
      );

      // Update in-memory lookups to catch intra-file duplicates
      const insertedStub = { id: leadId, business_name: c.businessName, address: c.address, website: c.website, social_links: c.socialLinks, tags: c.tags };
      if (c.phoneNormalized) lookups.byPhone.set(c.phoneNormalized, insertedStub);
      if (c.email) lookups.byEmail.set(c.email, insertedStub);
      if (nameAddrKey) lookups.byNameAddr.set(nameAddrKey, insertedStub);

      await logLeadActivity({
        businessId: bizId,
        leadId,
        userId: req.user.id,
        userName: req.user.name,
        type: 'SYSTEM',
        title: `Imported from ${fileName}`,
        description: isDnc ? 'Matched Do-Not-Contact list — outreach blocked.' : `Source: ${c.source}`
      });

      importedCount++;
    }

    await query(
      `INSERT INTO lead_imports (
        id, business_id, imported_by, imported_by_name, file_name,
        total_rows, imported_count, merged_count, skipped_count, invalid_count, dnc_blocked_count, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED')`,
      [importId, bizId, req.user.id, req.user.name, fileName, rows.length, importedCount, mergedCount, skippedCount, invalidCount, dncBlockedCount]
    );

    return res.status(201).json({
      success: true,
      importRecord: {
        id: importId,
        fileName,
        totalRows: rows.length,
        importedCount,
        mergedCount,
        skippedCount,
        invalidCount,
        dncBlockedCount,
        status: 'COMPLETED'
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const listImports = async (req, res) => {
  try {
    const bizId = req.businessId;
    const rows = await query(
      `SELECT id, file_name as fileName, imported_by_name as importedByName,
              total_rows as totalRows, imported_count as importedCount,
              merged_count as mergedCount, skipped_count as skippedCount,
              invalid_count as invalidCount, dnc_blocked_count as dncBlockedCount,
              status, undone_at as undoneAt, created_at as createdAt
       FROM lead_imports
       WHERE business_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [bizId]
    );
    return res.json({ success: true, imports: rows || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const undoImport = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { importId } = req.params;

    const rows = await query('SELECT * FROM lead_imports WHERE id = ? AND business_id = ? LIMIT 1', [importId, bizId]);
    if (!rows?.length) {
      return res.status(404).json({ success: false, message: 'Import record not found' });
    }
    if (rows[0].status === 'UNDONE') {
      return res.status(400).json({ success: false, message: 'This import has already been undone' });
    }

    const result = await query(
      `UPDATE leads SET is_deleted = 1 WHERE business_id = ? AND import_id = ? AND is_deleted = 0`,
      [bizId, importId]
    );

    await query(
      `UPDATE lead_imports SET status = 'UNDONE', undone_at = NOW(), undone_by = ? WHERE id = ?`,
      [req.user.id, importId]
    );

    return res.json({
      success: true,
      message: `Import undone — removed ${result.affectedRows || 0} leads from "${rows[0].file_name}"`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
