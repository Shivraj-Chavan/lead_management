import { query } from '../config/db.js';
import { PIPELINE_STAGES } from '../utils/leadUtils.js';
import { getDailyEmailUsage, getSmtpSettings } from '../services/emailService.js';

export const getReports = async (req, res) => {
  try {
    const bizId = req.businessId;
    if (!bizId) return res.json({ success: true, report: {} });

    const [stageRows, priorityRows, repRows, lostRows, sourceRows, summaryRows] = await Promise.all([
      query(
        `SELECT stage, COUNT(*) as count FROM leads WHERE business_id = ? AND is_deleted = 0 GROUP BY stage`,
        [bizId]
      ),
      query(
        `SELECT priority, COUNT(*) as count FROM leads WHERE business_id = ? AND is_deleted = 0 GROUP BY priority`,
        [bizId]
      ),
      query(
        `SELECT COALESCE(u.name, 'Unassigned') as repName,
                COUNT(*) as totalLeads,
                SUM(CASE WHEN l.stage = 'Won' THEN 1 ELSE 0 END) as wonCount,
                SUM(CASE WHEN l.stage = 'Lost' THEN 1 ELSE 0 END) as lostCount,
                SUM(CASE WHEN l.stage NOT IN ('Won', 'Lost') THEN 1 ELSE 0 END) as openCount,
                SUM(CASE WHEN l.priority = 'Hot' THEN 1 ELSE 0 END) as hotCount
         FROM leads l
         LEFT JOIN sys_users u ON l.assigned_to = u.id
         WHERE l.business_id = ? AND l.is_deleted = 0
         GROUP BY l.assigned_to, u.name
         ORDER BY wonCount DESC, totalLeads DESC`,
        [bizId]
      ),
      query(
        `SELECT COALESCE(lost_reason, 'Not specified') as reason, COUNT(*) as count
         FROM leads WHERE business_id = ? AND is_deleted = 0 AND stage = 'Lost'
         GROUP BY lost_reason ORDER BY count DESC`,
        [bizId]
      ),
      query(
        `SELECT COALESCE(source, 'Unknown') as source, COUNT(*) as count
         FROM leads WHERE business_id = ? AND is_deleted = 0
         GROUP BY source ORDER BY count DESC LIMIT 10`,
        [bizId]
      ),
      query(
        `SELECT
           COUNT(*) as totalLeads,
           SUM(CASE WHEN stage = 'Won' THEN 1 ELSE 0 END) as wonLeads,
           SUM(CASE WHEN stage = 'Lost' THEN 1 ELSE 0 END) as lostLeads,
           SUM(CASE WHEN no_website = 1 THEN 1 ELSE 0 END) as noWebsiteLeads,
           SUM(CASE WHEN no_social_media = 1 THEN 1 ELSE 0 END) as noSocialLeads,
           SUM(CASE WHEN whatsapp_opt_in_status = 'OPTED_IN' THEN 1 ELSE 0 END) as whatsappOptedIn,
           SUM(CASE WHEN is_dnc = 1 THEN 1 ELSE 0 END) as dncCount
         FROM leads WHERE business_id = ? AND is_deleted = 0`,
        [bizId]
      )
    ]);

    const stageMap = new Map((stageRows || []).map((r) => [r.stage, Number(r.count)]));
    const funnel = PIPELINE_STAGES.map((stage) => ({
      stage,
      count: stageMap.get(stage) || 0
    }));

    const dailySent = await getDailyEmailUsage(bizId);
    const smtpCfg = await getSmtpSettings(bizId);
    const s = summaryRows?.[0] || {};
    const total = Number(s.totalLeads || 0);
    const won = Number(s.wonLeads || 0);
    const winRate = total > 0 ? Math.round((won / total) * 100) : 0;

    return res.json({
      success: true,
      report: {
        summary: {
          totalLeads: total,
          wonLeads: won,
          lostLeads: Number(s.lostLeads || 0),
          winRate,
          noWebsiteLeads: Number(s.noWebsiteLeads || 0),
          noSocialLeads: Number(s.noSocialLeads || 0),
          whatsappOptedIn: Number(s.whatsappOptedIn || 0),
          dncCount: Number(s.dncCount || 0),
          emailsSentToday: dailySent,
          dailyEmailLimit: smtpCfg?.daily_email_limit || 100
        },
        funnel,
        byPriority: priorityRows || [],
        bySalesRep: repRows || [],
        lostReasons: lostRows || [],
        bySource: sourceRows || []
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Standardized Biz360 Micro-SaaS Analytics Summary Endpoint
 * GET /api/v1/analytics/summary
 * Polled by Biz360 Core Platform Dashboard to show live KPIs on the Hub card.
 */
export const getAnalyticsSummary = async (req, res) => {
  try {
    const businessId = req.query.businessId || req.headers['x-business-id'] || req.businessId;
    const userId = req.query.userId;
    const role = (req.query.role || '').toUpperCase();
    const isAdmin = role === 'OWNER' || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'MANAGER';

    if (!businessId) {
      return res.json({ success: false, message: 'businessId required' });
    }

    const today = new Date().toLocaleDateString('en-CA');
    const scopeSql = !isAdmin && userId ? ' AND assigned_to = ?' : '';
    const params = !isAdmin && userId ? [businessId, userId] : [businessId];

    const rows = await query(
      `SELECT
         COUNT(*) as totalOpen,
         SUM(CASE WHEN next_follow_up_date < ? THEN 1 ELSE 0 END) as overdueCount,
         SUM(CASE WHEN next_follow_up_date = ? THEN 1 ELSE 0 END) as dueTodayCount,
         SUM(CASE WHEN priority = 'Hot' THEN 1 ELSE 0 END) as hotCount
       FROM leads
       WHERE business_id = ? AND is_deleted = 0 AND stage NOT IN ('Won', 'Lost') ${scopeSql}`,
      [today, today, ...params]
    );

    const r = rows?.[0] || {};
    const overdue = Number(r.overdueCount || 0);
    const dueToday = Number(r.dueTodayCount || 0);
    const hot = Number(r.hotCount || 0);
    const open = Number(r.totalOpen || 0);

    return res.json({
      success: true,
      appSlug: 'leads',
      appName: 'Lead Management',
      isEmployeeView: !isAdmin,
      summary: {
        headline: overdue > 0 ? `${overdue} overdue follow-ups need attention` : `${dueToday} follow-ups due today`,
        subtext: `${open} open leads • ${hot} Hot priority`,
        status: overdue > 0 ? 'warning' : 'active'
      },
      metrics: [
        { id: 'due-today', label: 'Due Today', value: dueToday, status: dueToday > 0 ? 'amber' : 'success', subtext: 'Scheduled follow-ups' },
        { id: 'overdue', label: 'Overdue', value: overdue, status: overdue > 0 ? 'warning' : 'success', subtext: 'Needs immediate action' },
        { id: 'hot-leads', label: 'Hot Leads', value: hot, status: 'success', subtext: 'High score priority' },
        { id: 'open-pipeline', label: 'Open Pipeline', value: open, status: 'neutral', subtext: 'Active prospects' }
      ],
      quickAction: {
        label: "Open Today's Work",
        route: '/leads'
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
