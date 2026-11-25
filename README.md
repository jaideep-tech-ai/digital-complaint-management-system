# Digital Complaint & Grievance Management System (DCGMS)

A centralized, responsive, role-based web platform for citizen grievance redressal, real-time tracking, statutory SLA monitoring, and automated multi-tier escalation.

---

## 🌐 Live Production Deployment

- **Production URL:** [https://digital-complaint-management-system-rho.vercel.app](https://digital-complaint-management-system-rho.vercel.app)
- **Vercel Project Dashboard:** [https://vercel.com/jaideep-tech-ais-projects/digital-complaint-management-system](https://vercel.com/jaideep-tech-ais-projects/digital-complaint-management-system)
- **API Health Check:** [https://digital-complaint-management-system-rho.vercel.app/api/health](https://digital-complaint-management-system-rho.vercel.app/api/health)

---

## 🚀 Key Features

1. **Lodge Grievance (Citizen Portal):**
   - Cascading department & category selector with predefined SLA time limits.
   - Priority tagging (Routine, Medium, High, Emergency/Critical).
   - Document/photo attachment uploader with validation.
   - Auto-generated tracking token (`CMP-YYYYMMDD-XXXXX`) with copyable badge and printable receipt.

2. **Real-Time Tracking & Chronological Audit Timeline:**
   - Public token lookup with masked citizen identity for privacy.
   - Live SLA countdown (calculates hours remaining or highlights red SLA breach).
   - Chronological step-by-step progress timeline with actor attribution and public remarks.
   - Interactive resolution satisfaction rating (1-5 stars) and dispute/reopen action.

3. **Officer Desk (L1 Grievance Redressal Officer):**
   - Filterable operational case queue by department and status.
   - Action modal: mark *Under Investigation*, request more info from citizen, or resolve with mandatory redressal summary and proof document.

4. **Supervisor Console (L2 Nodal Officer):**
   - Priority alert banner for SLA breaches and citizen-contested grievances.
   - Direct supervisory override, reassignment, and manual escalation.

5. **Executive Analytics & Governance (L3 Admin):**
   - Live KPI cards: Total Complaints, Active Backlog, Resolved %, SLA Compliance Rate %, and Citizen CSAT score.
   - Cross-departmental SLA compliance ranking table.
   - Real-time audit trail feed.
   - **"⚡ Run SLA Watchdog Check"** button to execute automated escalation scans.

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Start local server (http://localhost:3000)
npm start
```

---

## 📦 Pushing to GitHub

Git has already been initialized and committed on the `main` branch. To connect your remote GitHub repository:

```bash
# 1. Create an empty repository on GitHub (e.g. brandshield-ai)
# 2. Add remote origin:
git remote add origin https://github.com/<your-username>/brandshield-ai.git

# 3. Push to GitHub:
git push -u origin main
```

---

## 📄 Documentation

- [Detailed PRD & Architecture Specification](file:///Users/jaideep/Brandshield-ai/brandshield-ai/docs/DIGITAL_COMPLAINT_MANAGEMENT_SPECIFICATION.md)
