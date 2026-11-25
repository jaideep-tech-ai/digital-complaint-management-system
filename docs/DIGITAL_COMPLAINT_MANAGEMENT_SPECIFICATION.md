# Digital Complaint & Grievance Management System
## Detailed Requirements Analysis, System Architecture & Implementation Blueprint

---

## 1. Problem Definition & Objectives Analysis

### 1.1 Context & Background
Grievance handling in public administrative departments, consumer forums, and enterprise customer service portals often faces operational bottlenecks:
- **Paper & Disconnected Records:** Complainants frequently submit physical letters or emails that lack standardized categorization and assignment.
- **Opaque Tracking:** Complainants receive little to no feedback on case progression, creating frustration and duplicate submissions.
- **No Enforced SLA & Accountability:** Without automated escalation, cases can remain unresolved indefinitely without notification to supervisors.
- **Data Blindspots:** Decision-makers lack visibility into systemic issues, recurring complaints in specific districts/categories, and departmental performance.

### 1.2 Primary & Secondary Objectives

- **Unified Digital Interface:** Single, accessible portal for lodging complaints across departments.
- **Real-Time Transparency:** Public tracking interface featuring chronological timeline audit trails.
- **Time-Bound Multi-Level Escalation:** Automated SLA tracking (L1 Officer $\rightarrow$ L2 Supervisor $\rightarrow$ L3 Appellate Authority/Admin).
- **Comprehensive Analytics:** Aggregated metrics covering Mean Time to Resolution (MTTR), SLA compliance, category heatmaps, and citizen satisfaction scores.

---

## 2. Stakeholders & Role-Based Access Control (RBAC)

| Role | Responsibilities | Permissions Scope |
| :--- | :--- | :--- |
| **Citizen (Complainant)** | Lodge grievances, upload attachments, track progress, provide resolution ratings | Read/write own complaints; access public tracking by token |
| **Officer (L1 Grievance Officer)** | Investigate assigned cases, request clarification, record internal notes, resolve complaints | Read/update complaints assigned to their specific queue/branch |
| **Supervisor (L2 Nodal Officer)** | Review SLA breach warnings, reassign cases, approve complex resolutions, review appeals | Read/update department-wide complaints, override assignments |
| **Admin (L3 Appellate Authority)** | Configure SLA policies, manage departments/categories, audit system logs, resolve escalations | Full system-wide configuration, user management, and escalation handling |
| **Auditor / Oversight** | Review compliance reports, analyze department metrics, download audit summaries | Read-only analytics, aggregated reports, and sanitized audit trails |

---

## 3. Complaint Lifecycle & Workflow States

```
[SUBMITTED] 
    │
    ▼
[ASSIGNED] ──(Officer starts review)──► [UNDER_INVESTIGATION]
                                                │
                                    ┌───────────┴───────────┐
                       (Clarification needed)    (SLA breached)
                                    │                       │
                                    ▼                       ▼
                           [INFO_REQUESTED]          [ESCALATED_L2]
                                    │                       │
                           (Citizen responds)        (SLA breached)
                                    │                       │
                                    └───────────┐           ▼
                                                ▼    [ESCALATED_L3]
                                          [RESOLVED]        │
                                                │    (Admin resolves)
                                   ┌────────────┴───────────┘
                         (Within 7 days)
                           ┌───────┴───────┐
                     (Satisfied)     (Contested)
                           │               │
                           ▼               ▼
                        [CLOSED]      [REOPENED]
```

### Detailed State Transitions

1. **SUBMITTED:** Complaint registered; unique token `CMP-YYYYMMDD-XXXXX` generated; acknowledgement SMS/email triggered.
2. **ASSIGNED:** Routed to department & assigned to L1 Officer based on category/location mapping.
3. **UNDER_INVESTIGATION:** Officer begins review; SLA countdown timer starts.
4. **INFO_REQUESTED:** Clock is paused pending citizen response (max 72 hours window).
5. **ESCALATED_L2 / L3:** Automatically triggered by BullMQ/Redis scheduler if SLA deadline passes without action.
6. **RESOLVED:** Officer/Supervisor enters mandatory resolution summary and attaches proof.
7. **CLOSED:** Final state upon citizen confirmation or after 7 days of inactivity.
8. **REOPENED:** Complainant disputes resolution within 7 days, returning the complaint to investigation.

---

## 4. Multi-Level SLA & Escalation Engine

### 4.1 SLA Definition Table

| Priority Level | Typical Criteria | L1 SLA Deadline | L2 Escalation Trigger | L3 Escalation Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **Critical** | Hazard, public safety, direct fraud | 24 Hours | 48 Hours | 72 Hours |
| **High** | Essential utility outage (water/power), financial dispute | 48 Hours | 96 Hours | 144 Hours |
| **Medium** | Service delay, billing adjustment | 72 Hours | 120 Hours | 168 Hours |
| **Low / Routine** | General inquiry, suggestion, portal bug | 96 Hours | 168 Hours | 240 Hours |

### 4.2 Automated Engine Rules
- **Proactive Breach Warning:** Alert sent at 75% of elapsed SLA time to the assigned officer.
- **Breach Escalation:** When `CURRENT_TIMESTAMP > sla_deadline` and status is not `RESOLVED`/`CLOSED`:
  - Upgrade `escalation_level` to `2`.
  - Reassign or mirror task to the Department Supervisor.
  - Dispatch SMS/email to complainant explaining the escalation.
  - Record an immutable log entry in `complaint_logs`.

---

## 5. Functional Requirements Breakdown

### 5.1 Complaint Registration
- Dynamic cascading selection: `Department` $\rightarrow$ `Category` $\rightarrow$ `Subcategory`.
- File attachments (PDF, PNG, JPG, up to 10MB) with MIME-type and antivirus validation.
- Auto-generation of unique token: `CMP-YYYYMMDD-XXXXX`.
- Capture of geolocation / postal pincode for automated regional triage.

### 5.2 Real-Time Status Tracking
- Public tracking widget using `complaint_token` + OTP verification.
- Interactive chronological timeline displaying:
  - Event timestamp
  - Current state and stage
  - Sanitized officer remarks
  - Expected resolution date
- Exportable PDF case summary report.

### 5.3 Dashboards
- **Citizen Dashboard:** Active grievances, historical records, status badges, resolution feedback submission.
- **Officer Dashboard:** Prioritized queue sorted by "Time to SLA Breach", search & filter by category/pincode, action modal for notes & resolution evidence.
- **Admin Dashboard:** System-wide metrics, SLA breach rates, departmental comparative performance, audit log viewer.

### 5.4 Analytics & Reporting
- Departmental MTTR (Mean Time to Resolution).
- SLA compliance percentage by department and category.
- Geographic complaint density heatmaps.
- CSV/Excel/PDF export for executive audits.

---

## 6. Relational Database Schema (PostgreSQL)

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enums
CREATE TYPE user_role AS ENUM ('CITIZEN', 'OFFICER_L1', 'SUPERVISOR_L2', 'ADMIN_L3', 'AUDITOR');
CREATE TYPE complaint_status AS ENUM (
    'SUBMITTED', 'ASSIGNED', 'UNDER_INVESTIGATION', 
    'INFO_REQUESTED', 'ESCALATED_L2', 'ESCALATED_L3', 
    'RESOLVED', 'REOPENED', 'CLOSED'
);
CREATE TYPE severity_level AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- 1. Departments
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(150) NOT NULL,
    code VARCHAR(30) UNIQUE NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Users
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(20) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role user_role NOT NULL DEFAULT 'CITIZEN',
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Categories
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    description TEXT,
    severity severity_level DEFAULT 'MEDIUM',
    default_sla_hours INTEGER NOT NULL DEFAULT 48,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Complaints
CREATE TABLE complaints (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    complaint_token VARCHAR(32) UNIQUE NOT NULL,
    citizen_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    department_id UUID NOT NULL REFERENCES departments(id),
    category_id UUID NOT NULL REFERENCES categories(id),
    assigned_officer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    status complaint_status NOT NULL DEFAULT 'SUBMITTED',
    severity severity_level NOT NULL DEFAULT 'MEDIUM',
    pincode VARCHAR(10) NOT NULL,
    address_details TEXT,
    escalation_level INTEGER DEFAULT 1,
    sla_deadline TIMESTAMP WITH TIME ZONE NOT NULL,
    resolved_at TIMESTAMP WITH TIME ZONE,
    closed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Complaint Audit Logs
CREATE TABLE complaint_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action_type VARCHAR(50) NOT NULL,
    old_status complaint_status,
    new_status complaint_status,
    remarks TEXT,
    is_public BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Attachments
CREATE TABLE attachments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    uploader_id UUID NOT NULL REFERENCES users(id),
    file_name VARCHAR(255) NOT NULL,
    file_url TEXT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. Resolutions
CREATE TABLE resolutions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    complaint_id UUID UNIQUE NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    resolved_by UUID NOT NULL REFERENCES users(id),
    resolution_summary TEXT NOT NULL,
    proof_attachment_url TEXT,
    resolved_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. Feedback
CREATE TABLE feedback (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    complaint_id UUID UNIQUE NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    citizen_id UUID NOT NULL REFERENCES users(id),
    rating_stars INTEGER CHECK (rating_stars BETWEEN 1 AND 5),
    feedback_text TEXT,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Strategic Indexes
CREATE INDEX idx_complaints_token ON complaints(complaint_token);
CREATE INDEX idx_complaints_citizen ON complaints(citizen_id);
CREATE INDEX idx_complaints_dept_status ON complaints(department_id, status);
CREATE INDEX idx_complaints_sla_deadline ON complaints(sla_deadline) WHERE status NOT IN ('RESOLVED', 'CLOSED');
CREATE INDEX idx_complaint_logs_complaint ON complaint_logs(complaint_id, created_at DESC);
```

---

## 7. RESTful API Contract

### Authentication & Profiles
- `POST /api/v1/auth/register` - Register citizen with mobile/email verification.
- `POST /api/v1/auth/login` - Authenticate & obtain JWT with role claims.
- `GET /api/v1/auth/me` - Current session and permissions.

### Complaints & Tracking
- `POST /api/v1/complaints` - Register new complaint with document URLs.
- `GET /api/v1/complaints/track/:token` - Public timeline and status endpoint.
- `GET /api/v1/complaints/my` - Citizen's complaint history.
- `POST /api/v1/complaints/:id/feedback` - Submit CSAT rating (1-5 stars) upon resolution.

### Officer & Administrative Operations
- `GET /api/v1/officer/complaints` - Officer queue with filters (status, SLA remaining, priority).
- `PATCH /api/v1/officer/complaints/:id/status` - Transition status (`UNDER_INVESTIGATION`, `RESOLVED`, etc.).
- `POST /api/v1/officer/complaints/:id/escalate` - Manual supervisor escalation.
- `GET /api/v1/analytics/overview` - KPI summaries, breach rates, MTTR.
- `GET /api/v1/analytics/departments` - Comparative departmental metrics.

---

## 8. Non-Functional Requirements & Security Specifications

1. **Performance:** Sub-3-second page loads; API endpoint P95 latency $< 800\text{ms}$.
2. **Security & Cryptography:**
   - Password hashing via Argon2id or bcrypt.
   - S3 attachments accessed solely through short-lived presigned URLs (10-minute expiry).
   - OWASP Top 10 defenses: input sanitization, CSRF tokens, strict Content Security Policy (CSP), SQL injection prevention via parameterized queries.
3. **Data Privacy & Redaction:**
   - Complainant phone numbers and physical addresses masked on public tracking views (`+91 ******1234`).
   - Immutable audit logging for every state transition and officer action.
4. **Availability & Resilience:**
   - Horizontal stateless backend scaling behind a cloud load balancer.
   - PostgreSQL read-replicas for analytical queries to preserve transactional throughput.

---

## 9. Phased Implementation Roadmap

- **Phase 1 (Weeks 1–3):** Foundation, database migrations, auth service, citizen complaint lodging & token generator, public tracking interface.
- **Phase 2 (Weeks 4–6):** Officer workspace, supervisor console, Redis/BullMQ SLA scheduler, notification dispatcher (Email/SMS).
- **Phase 3 (Weeks 7–9):** Analytics dashboards, geo-heatmaps, feedback rating subsystem, security penetration testing.
- **Phase 4 (Weeks 10–12):** Pilot deployment with sample municipal departments, User Acceptance Testing (UAT), production rollout.
