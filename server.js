const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const multer = require('multer');
const { randomUUID: uuidv4 } = require('node:crypto');

const { db, initializeDatabase } = require('./data/database');
const { seedDemoComplaints } = require('./data/seedDemo');
const { checkAndProcessSLAs } = require('./data/slaEngine');

// Ensure upload directory exists
const uploadDir = process.env.VERCEL
  ? path.join(os.tmpdir(), 'uploads')
  : path.join(__dirname, 'uploads');

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safeName = `${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend and uploaded files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadDir));
if (process.env.VERCEL) {
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
}

// Initialize DB and seed demo data on boot
initializeDatabase();
seedDemoComplaints();

// Schedule periodic SLA checks every 60 seconds (when running in standalone/long-running mode)
if (!process.env.VERCEL) {
  setInterval(() => {
    try {
      checkAndProcessSLAs();
    } catch (err) {
      console.error('Periodic SLA check error:', err);
    }
  }, 60 * 1000);
}

/* ==========================================================================
   API ROUTES
   ========================================================================== */

// 1. Health & System Info
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    system: 'Digital Complaint & Grievance Management System (DCGMS)'
  });
});

// 2. Get Departments with Categories & Officers
app.get('/api/departments', (req, res) => {
  try {
    const departments = db.prepare('SELECT * FROM departments ORDER BY name ASC').all();
    const categories = db.prepare('SELECT * FROM categories').all();
    const officers = db.prepare(`SELECT id, full_name, role, department_id FROM users WHERE role LIKE 'OFFICER%' OR role LIKE 'SUPERVISOR%'`).all();

    const result = departments.map(d => ({
      ...d,
      categories: categories.filter(c => c.department_id === d.id),
      officers: officers.filter(o => o.department_id === d.id)
    }));

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Lodge a New Complaint
app.post('/api/complaints', upload.array('attachments', 3), (req, res) => {
  try {
    const {
      citizen_name,
      citizen_email,
      citizen_phone,
      department_id,
      category_name,
      title,
      description,
      severity = 'MEDIUM',
      pincode,
      address_details
    } = req.body;

    if (!citizen_name || !citizen_phone || !department_id || !title || !description || !pincode) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: Name, Phone, Department, Title, Description, and Pincode are mandatory.'
      });
    }

    // Determine SLA hours
    let slaHours = 48;
    if (severity === 'CRITICAL') slaHours = 24;
    else if (severity === 'HIGH') slaHours = 36;
    else if (severity === 'LOW') slaHours = 72;

    const matchedCat = db.prepare('SELECT default_sla_hours FROM categories WHERE department_id = ? AND name = ?').get(department_id, category_name);
    if (matchedCat && matchedCat.default_sla_hours) {
      slaHours = matchedCat.default_sla_hours;
    }

    const now = new Date();
    const slaDeadline = new Date(now.getTime() + slaHours * 3600 * 1000).toISOString();
    const createdIso = now.toISOString();

    // Generate unique token: CMP-YYYYMMDD-XXXXX
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = Math.floor(10000 + Math.random() * 90000);
    const complaint_token = `CMP-${dateStr}-${randPart}`;
    const complaint_id = uuidv4();

    // Auto-assign to an L1 officer of the department
    const officer = db.prepare('SELECT id, full_name FROM users WHERE department_id = ? AND role = ? LIMIT 1').get(department_id, 'OFFICER_L1');
    const assigned_officer_id = officer ? officer.id : null;
    const assigned_officer_name = officer ? officer.full_name : 'Pending Departmental Queue';

    db.prepare(`
      INSERT INTO complaints (
        id, complaint_token, citizen_name, citizen_email, citizen_phone,
        department_id, category_name, title, description, severity,
        pincode, address_details, status, escalation_level,
        assigned_officer_id, assigned_officer_name, sla_deadline,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?
      )
    `).run(
      complaint_id, complaint_token, citizen_name, citizen_email || '', citizen_phone,
      department_id, category_name || 'General Grievance', title, description, severity,
      pincode, address_details || '', 'SUBMITTED', 1,
      assigned_officer_id, assigned_officer_name, slaDeadline,
      createdIso, createdIso
    );

    // Initial log entry
    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaint_id, citizen_name, 'CITIZEN', 'SUBMISSION',
      null, 'SUBMITTED', 'Grievance officially submitted and registered with unique tracking ID.', 1, createdIso
    );

    // If an officer was auto-assigned, log assignment
    if (assigned_officer_name) {
      db.prepare(`
        INSERT INTO complaint_logs (
          id, complaint_id, actor_name, actor_role, action_type,
          old_status, new_status, remarks, is_public, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        uuidv4(), complaint_id, 'SYSTEM_ROUTER', 'SYSTEM', 'ASSIGNMENT',
        'SUBMITTED', 'ASSIGNED', `Case assigned to Grievance Redressal Officer: ${assigned_officer_name}. Target resolution window: ${slaHours} hours.`, 1, createdIso
      );
    }

    // Save uploaded files if any
    if (req.files && req.files.length > 0) {
      const insertAttach = db.prepare(`
        INSERT INTO attachments (id, complaint_id, file_name, file_url, file_size, uploaded_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const f of req.files) {
        insertAttach.run(
          uuidv4(),
          complaint_id,
          f.originalname,
          `/uploads/${f.filename}`,
          f.size,
          createdIso
        );
      }
    }

    const dept = db.prepare('SELECT name FROM departments WHERE id = ?').get(department_id);

    res.status(201).json({
      success: true,
      message: 'Complaint successfully registered!',
      data: {
        complaint_id,
        complaint_token,
        status: 'SUBMITTED',
        department_name: dept ? dept.name : '',
        assigned_officer: assigned_officer_name,
        sla_deadline: slaDeadline,
        sla_hours: slaHours
      }
    });
  } catch (err) {
    console.error('Error creating complaint:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Public Tracking by Token
app.get('/api/complaints/track/:token', (req, res) => {
  try {
    const token = req.params.token.trim().toUpperCase();
    const complaint = db.prepare(`
      SELECT c.*, d.name as department_name, d.code as department_code
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      WHERE UPPER(c.complaint_token) = ?
    `).get(token);

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: `No complaint found matching tracking ID: ${token}. Please verify and retry.`
      });
    }

    const logs = db.prepare(`
      SELECT * FROM complaint_logs
      WHERE complaint_id = ? AND is_public = 1
      ORDER BY created_at ASC
    `).all(complaint.id);

    const attachments = db.prepare(`
      SELECT file_name, file_url, file_size, uploaded_at 
      FROM attachments 
      WHERE complaint_id = ?
    `).all(complaint.id);

    const resolution = db.prepare(`
      SELECT * FROM resolutions WHERE complaint_id = ?
    `).get(complaint.id);

    const feedback = db.prepare(`
      SELECT * FROM feedback WHERE complaint_id = ?
    `).get(complaint.id);

    // Sanitize complainant info for public transparency
    const phone = complaint.citizen_phone || '';
    const maskedPhone = phone.length > 4 ? `${phone.slice(0, 2)}******${phone.slice(-2)}` : '******';
    const nameParts = (complaint.citizen_name || '').split(' ');
    const sanitizedName = nameParts.length > 1 ? `${nameParts[0]} ${nameParts[1][0]}.` : complaint.citizen_name;

    res.json({
      success: true,
      data: {
        ...complaint,
        citizen_name_sanitized: sanitizedName,
        citizen_phone_masked: maskedPhone,
        logs,
        attachments,
        resolution: resolution || null,
        feedback: feedback || null
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Query Complaints (Filtered list for Citizen, Officer, Supervisor, Admin)
app.get('/api/complaints', (req, res) => {
  try {
    const {
      department_id,
      status,
      severity,
      phone,
      escalation_level,
      search
    } = req.query;

    let query = `
      SELECT c.*, d.name as department_name, d.code as department_code,
             f.rating_stars, r.resolution_summary
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN feedback f ON c.id = f.complaint_id
      LEFT JOIN resolutions r ON c.id = r.complaint_id
      WHERE 1=1
    `;
    const params = [];

    if (department_id) {
      query += ` AND c.department_id = ?`;
      params.push(department_id);
    }
    if (status) {
      query += ` AND c.status = ?`;
      params.push(status);
    }
    if (severity) {
      query += ` AND c.severity = ?`;
      params.push(severity);
    }
    if (escalation_level) {
      query += ` AND c.escalation_level = ?`;
      params.push(Number(escalation_level));
    }
    if (phone) {
      query += ` AND c.citizen_phone = ?`;
      params.push(phone.trim());
    }
    if (search) {
      query += ` AND (c.title LIKE ? OR c.complaint_token LIKE ? OR c.description LIKE ? OR c.pincode LIKE ?)`;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }

    query += ` ORDER BY c.created_at DESC`;

    const complaints = db.prepare(query).all(...params);
    res.json({ success: true, count: complaints.length, data: complaints });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Get Single Complaint Full Details (Including Internal Logs)
app.get('/api/complaints/:id', (req, res) => {
  try {
    const complaint = db.prepare(`
      SELECT c.*, d.name as department_name, d.code as department_code
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      WHERE c.id = ?
    `).get(req.params.id);

    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const logs = db.prepare(`
      SELECT * FROM complaint_logs 
      WHERE complaint_id = ? 
      ORDER BY created_at ASC
    `).all(complaint.id);

    const attachments = db.prepare(`
      SELECT * FROM attachments WHERE complaint_id = ?
    `).all(complaint.id);

    const resolution = db.prepare(`
      SELECT * FROM resolutions WHERE complaint_id = ?
    `).get(complaint.id);

    const feedback = db.prepare(`
      SELECT * FROM feedback WHERE complaint_id = ?
    `).get(complaint.id);

    res.json({
      success: true,
      data: {
        ...complaint,
        logs,
        attachments,
        resolution: resolution || null,
        feedback: feedback || null
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Update Status (Officer / Supervisor action)
app.post('/api/complaints/:id/status', (req, res) => {
  try {
    const { status, actor_name = 'Officer', actor_role = 'OFFICER_L1', remarks = '', is_public = 1 } = req.body;
    const complaintId = req.params.id;

    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE complaints 
      SET status = ?, updated_at = ?
      WHERE id = ?
    `).run(status, nowIso, complaintId);

    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, actor_name, actor_role, 'STATUS_UPDATE',
      complaint.status, status, remarks || `Status changed from ${complaint.status} to ${status}.`,
      Number(is_public), nowIso
    );

    res.json({ success: true, message: `Status updated to ${status}.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Resolve Complaint (Mandatory resolution summary & optional proof file)
app.post('/api/complaints/:id/resolve', upload.single('proof_file'), (req, res) => {
  try {
    const { resolution_summary, resolved_by = 'Grievance Officer' } = req.body;
    const complaintId = req.params.id;

    if (!resolution_summary || resolution_summary.trim().length < 10) {
      return res.status(400).json({
        success: false,
        error: 'A detailed resolution summary (minimum 10 characters) is required to close a grievance.'
      });
    }

    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const nowIso = new Date().toISOString();
    const proofUrl = req.file ? `/uploads/${req.file.filename}` : null;

    db.prepare(`
      UPDATE complaints 
      SET status = 'RESOLVED', resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(nowIso, nowIso, complaintId);

    // Insert or replace resolution record
    db.prepare(`
      INSERT OR REPLACE INTO resolutions (
        id, complaint_id, resolved_by, resolution_summary, proof_file_url, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, resolved_by, resolution_summary, proofUrl, nowIso
    );

    // Log the resolution
    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, resolved_by, 'OFFICER_L1', 'RESOLUTION',
      complaint.status, 'RESOLVED', `Complaint marked as Resolved. Redressal: ${resolution_summary}`, 1, nowIso
    );

    res.json({ success: true, message: 'Complaint marked as RESOLVED successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Manual Escalation to L2 Supervisor or L3 Admin
app.post('/api/complaints/:id/escalate', (req, res) => {
  try {
    const { target_level = 2, reason = 'Manual supervisory escalation requested', actor_name = 'Supervisor' } = req.body;
    const complaintId = req.params.id;

    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const newStatus = target_level === 3 ? 'ESCALATED_L3' : 'ESCALATED_L2';
    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE complaints 
      SET status = ?, escalation_level = ?, updated_at = ?
      WHERE id = ?
    `).run(newStatus, target_level, nowIso, complaintId);

    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, actor_name, 'SUPERVISOR_L2', 'MANUAL_ESCALATION',
      complaint.status, newStatus, `Manual Escalation to Level ${target_level}: ${reason}`, 1, nowIso
    );

    res.json({ success: true, message: `Complaint escalated to Level ${target_level}.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 10. Reassign Officer or Department
app.post('/api/complaints/:id/reassign', (req, res) => {
  try {
    const { department_id, assigned_officer_id, assigned_officer_name, reason = '' } = req.body;
    const complaintId = req.params.id;

    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE complaints 
      SET department_id = COALESCE(?, department_id),
          assigned_officer_id = ?,
          assigned_officer_name = ?,
          updated_at = ?
      WHERE id = ?
    `).run(department_id || null, assigned_officer_id, assigned_officer_name, nowIso, complaintId);

    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, 'Nodal Officer', 'SUPERVISOR_L2', 'REASSIGNMENT',
      complaint.status, complaint.status, `Reassigned to officer ${assigned_officer_name}. Reason: ${reason || 'Workload balancing'}`, 1, nowIso
    );

    res.json({ success: true, message: `Reassigned successfully to ${assigned_officer_name}.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 11. Citizen Feedback & Rating (1 to 5 Stars)
app.post('/api/complaints/:id/feedback', (req, res) => {
  try {
    const { rating_stars, feedback_text = '' } = req.body;
    const complaintId = req.params.id;

    if (!rating_stars || rating_stars < 1 || rating_stars > 5) {
      return res.status(400).json({ success: false, error: 'Rating stars must be an integer between 1 and 5.' });
    }

    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT OR REPLACE INTO feedback (
        id, complaint_id, rating_stars, feedback_text, submitted_at
      ) VALUES (?, ?, ?, ?, ?)
    `).run(uuidv4(), complaintId, Number(rating_stars), feedback_text, nowIso);

    // Also transition status to CLOSED if citizen accepted resolution
    db.prepare(`
      UPDATE complaints 
      SET status = 'CLOSED', closed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(nowIso, nowIso, complaintId);

    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, complaint.citizen_name, 'CITIZEN', 'FEEDBACK_SUBMISSION',
      complaint.status, 'CLOSED', `Citizen provided ${rating_stars}-star rating. Feedback: "${feedback_text || 'No additional remarks'}". Case is now formally CLOSED.`, 1, nowIso
    );

    res.json({ success: true, message: 'Thank you! Your feedback has been recorded and the complaint is closed.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 12. Citizen Dispute / Reopen Complaint
app.post('/api/complaints/:id/reopen', (req, res) => {
  try {
    const { reason = 'Citizen not satisfied with resolution' } = req.body;
    const complaintId = req.params.id;

    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
    if (!complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found.' });
    }

    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE complaints 
      SET status = 'REOPENED', escalation_level = 2, updated_at = ?
      WHERE id = ?
    `).run(nowIso, complaintId);

    db.prepare(`
      INSERT INTO complaint_logs (
        id, complaint_id, actor_name, actor_role, action_type,
        old_status, new_status, remarks, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(), complaintId, complaint.citizen_name, 'CITIZEN', 'REOPEN',
      complaint.status, 'REOPENED', `Resolution contested by citizen. Reason: ${reason}. Case escalated to Supervisor.`, 1, nowIso
    );

    res.json({ success: true, message: 'Complaint has been reopened and forwarded to the Department Supervisor.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 13. System Analytics & KPI Metrics
app.get('/api/analytics/stats', (req, res) => {
  try {
    const totalComplaints = db.prepare('SELECT COUNT(*) as count FROM complaints').get().count;
    const openComplaints = db.prepare(`SELECT COUNT(*) as count FROM complaints WHERE status NOT IN ('RESOLVED', 'CLOSED')`).get().count;
    const resolvedComplaints = db.prepare(`SELECT COUNT(*) as count FROM complaints WHERE status IN ('RESOLVED', 'CLOSED')`).get().count;
    const escalatedComplaints = db.prepare(`SELECT COUNT(*) as count FROM complaints WHERE escalation_level > 1 OR status LIKE 'ESCALATED%'`).get().count;

    // SLA Compliance rate: complaints resolved on or before sla_deadline
    const totalResolved = db.prepare(`SELECT COUNT(*) as count FROM complaints WHERE resolved_at IS NOT NULL`).get().count;
    const resolvedWithinSla = db.prepare(`
      SELECT COUNT(*) as count FROM complaints 
      WHERE resolved_at IS NOT NULL AND datetime(resolved_at) <= datetime(sla_deadline)
    `).get().count;
    const slaComplianceRate = totalResolved > 0 ? Math.round((resolvedWithinSla / totalResolved) * 100) : 100;

    // Average rating
    const avgRatingRow = db.prepare('SELECT AVG(rating_stars) as avg_rating FROM feedback').get();
    const averageRating = avgRatingRow.avg_rating ? Number(avgRatingRow.avg_rating).toFixed(1) : '5.0';

    // Department breakdown
    const departmentStats = db.prepare(`
      SELECT 
        d.id, d.name, d.code,
        COUNT(c.id) as total_complaints,
        SUM(CASE WHEN c.status IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END) as resolved_count,
        SUM(CASE WHEN c.status NOT IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END) as pending_count,
        SUM(CASE WHEN c.escalation_level > 1 THEN 1 ELSE 0 END) as escalated_count
      FROM departments d
      LEFT JOIN complaints c ON d.id = c.department_id
      GROUP BY d.id
      ORDER BY total_complaints DESC
    `).all();

    // Category breakdown
    const categoryStats = db.prepare(`
      SELECT category_name, COUNT(*) as count
      FROM complaints
      GROUP BY category_name
      ORDER BY count DESC
      LIMIT 6
    `).all();

    // Recent activity logs
    const recentLogs = db.prepare(`
      SELECT l.*, c.complaint_token, c.title as complaint_title
      FROM complaint_logs l
      JOIN complaints c ON l.complaint_id = c.id
      ORDER BY l.created_at DESC
      LIMIT 8
    `).all();

    res.json({
      success: true,
      data: {
        totalComplaints,
        openComplaints,
        resolvedComplaints,
        escalatedComplaints,
        slaComplianceRate,
        averageRating,
        departmentStats,
        categoryStats,
        recentLogs
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 14. Admin Action: Trigger Immediate SLA Check
app.post('/api/admin/check-sla', (req, res) => {
  try {
    const result = checkAndProcessSLAs();
    res.json({ success: true, message: 'SLA Engine scan executed successfully.', data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 15. Admin Action: Seed Demo Complaints
app.post('/api/admin/seed-demo', (req, res) => {
  try {
    const result = seedDemoComplaints();
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Fallback to index.html for single-page routing
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server in standalone mode
if (require.main === module || !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(` Digital Complaint & Grievance Management System (DCGMS)`);
    console.log(` Server is running at: http://localhost:${PORT}`);
    console.log(` Database: SQLite initialized with active SLA watchdog`);
    console.log(`=======================================================`);
  });
}

// Export for Vercel serverless functions
module.exports = app;
