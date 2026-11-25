const { randomUUID: uuidv4 } = require('node:crypto');
const { db } = require('./database');

function seedDemoComplaints() {
  const existing = db.prepare('SELECT COUNT(*) as count FROM complaints').get().count;
  if (existing > 0) {
    return { count: existing, message: 'Complaints already exist.' };
  }

  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const hoursAhead = (h) => new Date(now.getTime() + h * 3600 * 1000).toISOString();

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (
      id, complaint_token, citizen_name, citizen_email, citizen_phone,
      department_id, category_name, title, description, severity,
      pincode, address_details, status, escalation_level,
      assigned_officer_id, assigned_officer_name, sla_deadline,
      created_at, updated_at, resolved_at, closed_at
    ) VALUES (
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?
    )
  `);

  const insertLog = db.prepare(`
    INSERT INTO complaint_logs (
      id, complaint_id, actor_name, actor_role, action_type,
      old_status, new_status, remarks, is_public, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertResolution = db.prepare(`
    INSERT INTO resolutions (
      id, complaint_id, resolved_by, resolution_summary, proof_file_url, resolved_at
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertFeedback = db.prepare(`
    INSERT INTO feedback (
      id, complaint_id, rating_stars, feedback_text, submitted_at
    ) VALUES (?, ?, ?, ?, ?)
  `);

  // Demo 1: New Water Pipeline Leakage (SUBMITTED)
  const id1 = uuidv4();
  const token1 = 'CMP-20261124-10021';
  insertComplaint.run(
    id1, token1, 'Ananya Sen', 'ananya.sen@example.com', '9811223344',
    'dept-water', 'Major Main Pipeline Leakage / Burst',
    'Fresh drinking water leaking onto street from underground junction',
    'High-pressure drinking water line burst near Pillar 140. Drinking water has been gushing onto the road since 6 AM, flooding nearby basements and wasting thousands of liters of clean water.',
    'HIGH', '110001', 'Opposite Metro Gate 3, Connaught Place Outer Circle',
    'SUBMITTED', 1, 'usr-off-water', 'Rajesh Sharma',
    hoursAhead(22), hoursAgo(2), hoursAgo(2), null, null
  );
  insertLog.run(
    uuidv4(), id1, 'Ananya Sen', 'CITIZEN', 'SUBMISSION',
    null, 'SUBMITTED', 'Grievance submitted via Digital Portal with photo proof.', 1, hoursAgo(2)
  );

  // Demo 2: Electricity Transformer Breakdown (UNDER_INVESTIGATION)
  const id2 = uuidv4();
  const token2 = 'CMP-20261124-20045';
  insertComplaint.run(
    id2, token2, 'Karan Malhotra', 'karan.m@example.com', '9822334455',
    'dept-elec', 'Transformer Breakdown / Local Blackout',
    'Substation transformer caught fire; power cut across Sector 9 for 8 hours',
    'Loud blast heard at 2:00 AM in the local distribution transformer followed by smoke. Entire street lights and residential blocks 4 to 12 are without electricity. Multiple senior citizens living in the area.',
    'HIGH', '110085', 'Plot 88, Near Community Center, Sector 9, Rohini',
    'UNDER_INVESTIGATION', 1, 'usr-off-elec', 'Priya Verma',
    hoursAhead(16), hoursAgo(8), hoursAgo(6), null, null
  );
  insertLog.run(
    uuidv4(), id2, 'Karan Malhotra', 'CITIZEN', 'SUBMISSION',
    null, 'SUBMITTED', 'Emergency power outage reported online.', 1, hoursAgo(8)
  );
  insertLog.run(
    uuidv4(), id2, 'Priya Verma', 'OFFICER_L1', 'ASSIGNMENT',
    'SUBMITTED', 'ASSIGNED', 'Complaint assigned to Junior Field Engineer Team B.', 1, hoursAgo(7)
  );
  insertLog.run(
    uuidv4(), id2, 'Priya Verma', 'OFFICER_L1', 'STATUS_UPDATE',
    'ASSIGNED', 'UNDER_INVESTIGATION', 'Line technician on site. Mobile replacement transformer 250kVA dispatched from central depot. Expected restoration within 4 hours.', 1, hoursAgo(6)
  );

  // Demo 3: Severe Pothole / Hazardous Road Cavity (ESCALATED_L2)
  const id3 = uuidv4();
  const token3 = 'CMP-20261121-30089';
  insertComplaint.run(
    id3, token3, 'Ramesh Gupta', 'ramesh.gupta@example.com', '9833445566',
    'dept-roads', 'Severe Pothole / Hazardous Road Cavity',
    'Large deep pothole causing two-wheeler accidents near hospital curve',
    'There is a 3-foot wide, 8-inch deep crater on the main arterial road leading to City Civil Hospital. Two motorbike riders skidded and sustained injuries last evening. Immediate cold-mix asphalt patch work required.',
    'HIGH', '110016', 'Ring Road Flyover exit towards Green Park',
    'ESCALATED_L2', 2, 'usr-off-roads', 'Vikram Singh',
    hoursAgo(4), hoursAgo(52), hoursAgo(4), null, null
  );
  insertLog.run(
    uuidv4(), id3, 'Ramesh Gupta', 'CITIZEN', 'SUBMISSION',
    null, 'SUBMITTED', 'Grievance submitted with location coordinates.', 1, hoursAgo(52)
  );
  insertLog.run(
    uuidv4(), id3, 'Vikram Singh', 'OFFICER_L1', 'ASSIGNMENT',
    'SUBMITTED', 'ASSIGNED', 'Assigned to Ward 14 Road Maintenance Division.', 1, hoursAgo(50)
  );
  insertLog.run(
    uuidv4(), id3, 'SYSTEM_SLA_ENGINE', 'SYSTEM', 'AUTO_ESCALATION',
    'ASSIGNED', 'ESCALATED_L2', 'SLA BREACH ALERT: 48-hour deadline elapsed without resolution. Case automatically escalated to Nodal Officer / Supervisor Sunita Rao for intervention.', 1, hoursAgo(4)
  );

  // Demo 4: Garbage Dump Cleared (RESOLVED)
  const id4 = uuidv4();
  const token4 = 'CMP-20261122-40112';
  insertComplaint.run(
    id4, token4, 'Sneha Patel', 'sneha.p@example.com', '9844556677',
    'dept-sanitation', 'Overflowing Community Garbage Bin / Dump',
    'Community dumpster overflowing onto pedestrian footpath for 4 days',
    'Municipal dumpster at the corner of 5th Cross is overflowing. Stray dogs and cattle scattering plastic waste. Foul odor entering nearby school classrooms.',
    'MEDIUM', '110034', 'Corner of 5th Cross and Market Road, Saraswati Vihar',
    'RESOLVED', 1, 'usr-off-san', 'Amit Kulkarni',
    hoursAhead(12), hoursAgo(30), hoursAgo(2), hoursAgo(2), null
  );
  insertLog.run(
    uuidv4(), id4, 'Sneha Patel', 'CITIZEN', 'SUBMISSION',
    null, 'SUBMITTED', 'Grievance filed with photos of dump.', 1, hoursAgo(30)
  );
  insertLog.run(
    uuidv4(), id4, 'Amit Kulkarni', 'OFFICER_L1', 'STATUS_UPDATE',
    'SUBMITTED', 'UNDER_INVESTIGATION', 'Sanitation truck #DL-1M-4421 assigned for mechanical clearance.', 1, hoursAgo(18)
  );
  insertLog.run(
    uuidv4(), id4, 'Amit Kulkarni', 'OFFICER_L1', 'RESOLUTION',
    'UNDER_INVESTIGATION', 'RESOLVED', 'Dumpster emptied completely, surrounding pavement swept, and disinfectant lime powder sprayed across 50 meters.', 1, hoursAgo(2)
  );
  insertResolution.run(
    uuidv4(), id4, 'Amit Kulkarni',
    'Dumpster completely cleared using hydraulic compacting truck. Area disinfected with bleaching agent. Daily 7 AM collection schedule instituted.',
    '/uploads/sanitation_clearance_proof.png', hoursAgo(2)
  );

  // Demo 5: Defective Consumer Product (CLOSED with 5-Star Feedback)
  const id5 = uuidv4();
  const token5 = 'CMP-20261118-50201';
  insertComplaint.run(
    id5, token5, 'Vikrant Joshi', 'vikrant.j@example.com', '9855667788',
    'dept-consumer', 'E-Commerce Fake Product / Refusal to Refund',
    'E-commerce portal refused refund for counterfeit smartphone charger',
    'Purchased high-speed charger order #EZ-99120. Item received was unbranded fake without safety markings. Merchant customer care rejected return claim claiming no-return policy.',
    'HIGH', '110025', 'Flat 402, Riverview Enclave, Jamia Nagar',
    'CLOSED', 1, 'usr-off-cons', 'Meera Nair',
    hoursAgo(96), hoursAgo(140), hoursAgo(24), hoursAgo(28), hoursAgo(24)
  );
  insertLog.run(
    uuidv4(), id5, 'Vikrant Joshi', 'CITIZEN', 'SUBMISSION',
    null, 'SUBMITTED', 'Consumer grievance lodged with invoice and merchant chat transcripts.', 1, hoursAgo(140)
  );
  insertLog.run(
    uuidv4(), id5, 'Meera Nair', 'OFFICER_L1', 'RESOLUTION',
    'UNDER_INVESTIGATION', 'RESOLVED', 'Notice served to marketplace compliance officer. Full refund of Rs. 1,499 credited back to complainant bank account.', 1, hoursAgo(28)
  );
  insertResolution.run(
    uuidv4(), id5, 'Meera Nair',
    'Legal conciliation completed. Marketplace admitted vendor violation, cancelled merchant listing, and reversed payment transaction #TXN88291.',
    '/uploads/refund_settlement_receipt.pdf', hoursAgo(28)
  );
  insertLog.run(
    uuidv4(), id5, 'Vikrant Joshi', 'CITIZEN', 'CLOSURE',
    'RESOLVED', 'CLOSED', 'Citizen satisfied with prompt resolution. Case closed.', 1, hoursAgo(24)
  );
  insertFeedback.run(
    uuidv4(), id5, 5,
    'Exceptional support! I was struggling with the merchant for 3 weeks, but this portal got my money refunded in less than 48 hours. Thank you Officer Meera!', hoursAgo(24)
  );

  return { count: 5, message: 'Successfully seeded 5 realistic demo complaints!' };
}

module.exports = {
  seedDemoComplaints
};
