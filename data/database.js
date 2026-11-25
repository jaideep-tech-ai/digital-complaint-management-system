const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

let dbPath;
if (process.env.VERCEL) {
  dbPath = path.join(os.tmpdir(), 'grievance.db');
  const bundledDb = path.join(__dirname, 'grievance.db');
  if (!fs.existsSync(dbPath) && fs.existsSync(bundledDb)) {
    try {
      fs.copyFileSync(bundledDb, dbPath);
    } catch (e) {
      console.error('Failed to copy bundled db to tmp:', e);
    }
  }
} else {
  dbPath = path.join(__dirname, 'grievance.db');
}

const db = new DatabaseSync(dbPath);

// Enable foreign keys
db.exec(`PRAGMA foreign_keys = ON;`);

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      department_id TEXT NOT NULL,
      name TEXT NOT NULL,
      default_sla_hours INTEGER NOT NULL,
      severity TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT,
      role TEXT NOT NULL, -- CITIZEN, OFFICER_L1, SUPERVISOR_L2, ADMIN_L3
      department_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      complaint_token TEXT UNIQUE NOT NULL,
      citizen_name TEXT NOT NULL,
      citizen_email TEXT,
      citizen_phone TEXT NOT NULL,
      department_id TEXT NOT NULL,
      category_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL, -- LOW, MEDIUM, HIGH, CRITICAL
      pincode TEXT NOT NULL,
      address_details TEXT,
      status TEXT NOT NULL, -- SUBMITTED, ASSIGNED, UNDER_INVESTIGATION, INFO_REQUESTED, ESCALATED_L2, ESCALATED_L3, RESOLVED, REOPENED, CLOSED
      escalation_level INTEGER DEFAULT 1,
      assigned_officer_id TEXT,
      assigned_officer_name TEXT,
      sla_deadline TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT,
      closed_at TEXT,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS complaint_logs (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action_type TEXT NOT NULL,
      old_status TEXT,
      new_status TEXT,
      remarks TEXT,
      is_public INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_size INTEGER,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resolutions (
      id TEXT PRIMARY KEY,
      complaint_id TEXT UNIQUE NOT NULL,
      resolved_by TEXT NOT NULL,
      resolution_summary TEXT NOT NULL,
      proof_file_url TEXT,
      resolved_at TEXT NOT NULL,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      complaint_id TEXT UNIQUE NOT NULL,
      rating_stars INTEGER NOT NULL,
      feedback_text TEXT,
      submitted_at TEXT NOT NULL,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_complaints_token ON complaints(complaint_token);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_department ON complaints(department_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_phone ON complaints(citizen_phone);
    CREATE INDEX IF NOT EXISTS idx_logs_complaint_id ON complaint_logs(complaint_id);
  `);

  seedInitialData();
}

function seedInitialData() {
  const deptCount = db.prepare('SELECT COUNT(*) as count FROM departments').get().count;
  if (deptCount > 0) return;

  const now = new Date().toISOString();

  const depts = [
    {
      id: 'dept-water',
      name: 'Municipal Water Supply & Drainage Board',
      code: 'WATER',
      description: 'Handles municipal water supply quality, pipeline repairs, leakages and meter queries.',
      categories: [
        { id: 'cat-w-1', name: 'Contaminated / Muddy Water Supply', sla: 24, severity: 'CRITICAL' },
        { id: 'cat-w-2', name: 'Major Main Pipeline Leakage / Burst', sla: 24, severity: 'HIGH' },
        { id: 'cat-w-3', name: 'Low Water Pressure / Irregular Timing', sla: 48, severity: 'MEDIUM' },
        { id: 'cat-w-4', name: 'Water Meter Fault / Excessive Billing', sla: 72, severity: 'LOW' }
      ]
    },
    {
      id: 'dept-elec',
      name: 'Electricity Distribution Corporation (Power)',
      code: 'ELEC',
      description: 'Handles grid power failures, transformer faults, fallen wires and voltage spikes.',
      categories: [
        { id: 'cat-e-1', name: 'Fallen Wire / Sparking / Danger', sla: 12, severity: 'CRITICAL' },
        { id: 'cat-e-2', name: 'Transformer Breakdown / Local Blackout', sla: 24, severity: 'HIGH' },
        { id: 'cat-e-3', name: 'Frequent Voltage Fluctuations', sla: 48, severity: 'MEDIUM' },
        { id: 'cat-e-4', name: 'Smart Meter Dispute / Billing Issue', sla: 72, severity: 'LOW' }
      ]
    },
    {
      id: 'dept-roads',
      name: 'Public Works & Roads Infrastructure (PWD)',
      code: 'ROADS',
      description: 'Handles road maintenance, hazardous potholes, streetlighting and storm drains.',
      categories: [
        { id: 'cat-r-1', name: 'Severe Pothole / Hazardous Road Cavity', sla: 48, severity: 'HIGH' },
        { id: 'cat-r-2', name: 'Street Lights Non-Functional on Main Road', sla: 48, severity: 'MEDIUM' },
        { id: 'cat-r-3', name: 'Waterlogging & Blocked Storm Drain', sla: 24, severity: 'HIGH' },
        { id: 'cat-r-4', name: 'Damaged Pavement / Missing Manhole Cover', sla: 24, severity: 'CRITICAL' }
      ]
    },
    {
      id: 'dept-sanitation',
      name: 'Solid Waste Management & Sanitation Board',
      code: 'SANITATION',
      description: 'Handles garbage collection, overflowing dumpsters and street sanitization.',
      categories: [
        { id: 'cat-s-1', name: 'Overflowing Community Garbage Bin / Dump', sla: 24, severity: 'HIGH' },
        { id: 'cat-s-2', name: 'Open Sewage Flow / Stagnant Filth', sla: 24, severity: 'HIGH' },
        { id: 'cat-s-3', name: 'Dead Animal Removal on Roadway', sla: 12, severity: 'CRITICAL' },
        { id: 'cat-s-4', name: 'Door-to-Door Waste Collector Absent', sla: 48, severity: 'LOW' }
      ]
    },
    {
      id: 'dept-consumer',
      name: 'Consumer Protection & E-Commerce Forum',
      code: 'CONSUMER',
      description: 'Handles consumer complaints, retail overcharging, and online purchase disputes.',
      categories: [
        { id: 'cat-c-1', name: 'E-Commerce Fake Product / Refusal to Refund', sla: 48, severity: 'HIGH' },
        { id: 'cat-c-2', name: 'Retailer Charging Above MRP', sla: 72, severity: 'MEDIUM' },
        { id: 'cat-c-3', name: 'Appliance Under Warranty Service Refusal', sla: 72, severity: 'MEDIUM' },
        { id: 'cat-c-4', name: 'Misleading Advertisement / Hidden Charges', sla: 96, severity: 'LOW' }
      ]
    }
  ];

  const insertDept = db.prepare(`
    INSERT INTO departments (id, name, code, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertCat = db.prepare(`
    INSERT INTO categories (id, department_id, name, default_sla_hours, severity)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (const d of depts) {
    insertDept.run(d.id, d.name, d.code, d.description, now);
    for (const c of d.categories) {
      insertCat.run(c.id, d.id, c.name, c.sla, c.severity);
    }
  }

  // Prepopulate standard officers
  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, email, phone, role, department_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const officers = [
    { id: 'usr-off-water', name: 'Rajesh Sharma', email: 'rajesh.sharma@grievance.gov', phone: '9876543210', role: 'OFFICER_L1', dept: 'dept-water' },
    { id: 'usr-off-elec', name: 'Priya Verma', email: 'priya.verma@grievance.gov', phone: '9876543211', role: 'OFFICER_L1', dept: 'dept-elec' },
    { id: 'usr-off-roads', name: 'Vikram Singh', email: 'vikram.singh@grievance.gov', phone: '9876543212', role: 'OFFICER_L1', dept: 'dept-roads' },
    { id: 'usr-off-san', name: 'Amit Kulkarni', email: 'amit.kulkarni@grievance.gov', phone: '9876543213', role: 'OFFICER_L1', dept: 'dept-sanitation' },
    { id: 'usr-off-cons', name: 'Meera Nair', email: 'meera.nair@grievance.gov', phone: '9876543214', role: 'OFFICER_L1', dept: 'dept-consumer' },
    { id: 'usr-sup-nodal', name: 'Sunita Rao (Nodal Supervisor)', email: 'sunita.rao@grievance.gov', phone: '9876543220', role: 'SUPERVISOR_L2', dept: null },
    { id: 'usr-adm-iyer', name: 'Dr. V. K. Iyer (Appellate Authority)', email: 'vk.iyer@grievance.gov', phone: '9876543230', role: 'ADMIN_L3', dept: null }
  ];

  for (const u of officers) {
    insertUser.run(u.id, u.name, u.email, u.phone, u.role, u.dept, now);
  }
}

module.exports = {
  db,
  initializeDatabase
};
