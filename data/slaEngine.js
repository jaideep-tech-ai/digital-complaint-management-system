const { randomUUID: uuidv4 } = require('node:crypto');
const { db } = require('./database');

function checkAndProcessSLAs() {
  const now = new Date();
  const activeComplaints = db.prepare(`
    SELECT * FROM complaints 
    WHERE status NOT IN ('RESOLVED', 'CLOSED')
  `).all();

  const updateComplaint = db.prepare(`
    UPDATE complaints 
    SET status = ?, escalation_level = ?, updated_at = ?
    WHERE id = ?
  `);

  const insertLog = db.prepare(`
    INSERT INTO complaint_logs (
      id, complaint_id, actor_name, actor_role, action_type,
      old_status, new_status, remarks, is_public, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let escalatedCount = 0;
  const results = [];

  for (const c of activeComplaints) {
    const deadline = new Date(c.sla_deadline).getTime();
    const nowTime = now.getTime();

    // Check Level 1 breach
    if (nowTime > deadline && c.escalation_level === 1) {
      const oldStatus = c.status;
      const newStatus = 'ESCALATED_L2';
      const nowIso = now.toISOString();

      updateComplaint.run(newStatus, 2, nowIso, c.id);
      insertLog.run(
        uuidv4(),
        c.id,
        'SYSTEM_SLA_ENGINE',
        'SYSTEM',
        'AUTO_ESCALATION',
        oldStatus,
        newStatus,
        `SLA Breach: Target resolution deadline was breached. Automatically escalated to Level 2 (Department Nodal Officer / Supervisor).`,
        1,
        nowIso
      );

      escalatedCount++;
      results.push({
        id: c.id,
        token: c.complaint_token,
        title: c.title,
        oldStatus,
        newStatus: 'ESCALATED_L2',
        level: 2
      });
    }
    // Check Level 2 breach (more than 48 hours past initial deadline)
    else if (c.escalation_level === 2 && nowTime > (deadline + 48 * 3600 * 1000) && c.status !== 'ESCALATED_L3') {
      const oldStatus = c.status;
      const newStatus = 'ESCALATED_L3';
      const nowIso = now.toISOString();

      updateComplaint.run(newStatus, 3, nowIso, c.id);
      insertLog.run(
        uuidv4(),
        c.id,
        'SYSTEM_SLA_ENGINE',
        'SYSTEM',
        'AUTO_ESCALATION',
        oldStatus,
        newStatus,
        `Severe SLA Breach: L2 supervisory intervention window exceeded. Escalated to Level 3 (Appellate Authority & Chief Administrator).`,
        1,
        nowIso
      );

      escalatedCount++;
      results.push({
        id: c.id,
        token: c.complaint_token,
        title: c.title,
        oldStatus,
        newStatus: 'ESCALATED_L3',
        level: 3
      });
    }
  }

  return {
    checkedCount: activeComplaints.length,
    escalatedCount,
    escalatedDetails: results,
    timestamp: now.toISOString()
  };
}

module.exports = {
  checkAndProcessSLAs
};
