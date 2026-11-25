/**
 * Digital Complaint & Grievance Management System
 * Main Application Frontend Logic
 */

// Application State
const state = {
  currentRole: 'CITIZEN',
  activeView: 'lodge',
  departments: [],
  selectedDepartment: null,
  activeComplaint: null,
  recentSubmittedTokens: JSON.parse(localStorage.getItem('dcgms_my_tokens') || '[]')
};

// DOM Elements & Initialization
document.addEventListener('DOMContentLoaded', async () => {
  initNavigation();
  initRoleSelector();
  await loadDepartments();
  setupLodgeForm();
  setupTrackingView();
  setupModals();

  // Check URL params for direct tracking token (e.g. ?track=CMP-...)
  const params = new URLSearchParams(window.location.search);
  const trackParam = params.get('track');
  if (trackParam) {
    switchView('track');
    const input = document.getElementById('tracking-input');
    if (input) {
      input.value = trackParam;
      performTrack(trackParam);
    }
  }
});

/* ==========================================================================
   Navigation & Role Switcher
   ========================================================================== */

function initNavigation() {
  const navButtons = document.querySelectorAll('.nav-btn');
  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.getAttribute('data-view');
      switchView(targetView);
    });
  });

  const brand = document.querySelector('.brand-section');
  if (brand) {
    brand.addEventListener('click', () => switchView('lodge'));
  }
}

function switchView(viewName) {
  state.activeView = viewName;

  // Update nav buttons
  document.querySelectorAll('.nav-btn').forEach(btn => {
    if (btn.getAttribute('data-view') === viewName) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // Update view sections
  document.querySelectorAll('.view-section').forEach(sec => {
    sec.classList.remove('active');
  });

  const activeSection = document.getElementById(`view-${viewName}`);
  if (activeSection) {
    activeSection.classList.add('active');
  }

  // Load data for views
  if (viewName === 'citizen') {
    loadCitizenDashboard();
  } else if (viewName === 'officer') {
    loadOfficerQueue();
  } else if (viewName === 'supervisor') {
    loadSupervisorQueue();
  } else if (viewName === 'admin') {
    loadAdminAnalytics();
  }
}

function initRoleSelector() {
  const selector = document.getElementById('role-select');
  if (!selector) return;

  selector.addEventListener('change', (e) => {
    state.currentRole = e.target.value;
    showToast(`Switched active portal view to: ${selector.options[selector.selectedIndex].text}`, 'info');

    if (state.currentRole === 'CITIZEN') {
      switchView('lodge');
    } else if (state.currentRole.startsWith('OFFICER')) {
      switchView('officer');
    } else if (state.currentRole === 'SUPERVISOR') {
      switchView('supervisor');
    } else if (state.currentRole === 'ADMIN') {
      switchView('admin');
    }
  });
}

/* ==========================================================================
   Master Data Loading
   ========================================================================== */

async function loadDepartments() {
  try {
    const res = await Api.getDepartments();
    if (res.success) {
      state.departments = res.data;
      populateDepartmentDropdowns();
    }
  } catch (err) {
    console.error('Error fetching departments:', err);
    showToast('Failed to load departmental list. Please check connection.', 'error');
  }
}

function populateDepartmentDropdowns() {
  const deptSelect = document.getElementById('dept-select');
  if (!deptSelect) return;

  deptSelect.innerHTML = '<option value="">-- Choose Relevant Department --</option>';
  state.departments.forEach(dept => {
    const opt = document.createElement('option');
    opt.value = dept.id;
    opt.textContent = `${dept.name} (${dept.code})`;
    deptSelect.appendChild(opt);
  });

  // Handle department change to populate categories
  deptSelect.addEventListener('change', (e) => {
    const deptId = e.target.value;
    const catSelect = document.getElementById('cat-select');
    catSelect.innerHTML = '<option value="">-- Select Grievance Category --</option>';

    if (!deptId) return;

    const matched = state.departments.find(d => d.id === deptId);
    if (matched && matched.categories) {
      matched.categories.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat.name;
        opt.textContent = `${cat.name} (SLA: ${cat.default_sla_hours}h)`;
        opt.setAttribute('data-sla', cat.default_sla_hours);
        opt.setAttribute('data-severity', cat.severity);
        catSelect.appendChild(opt);
      });
    }
  });

  // Auto-set priority when category is picked
  const catSelect = document.getElementById('cat-select');
  if (catSelect) {
    catSelect.addEventListener('change', (e) => {
      const selected = catSelect.options[catSelect.selectedIndex];
      const severity = selected.getAttribute('data-severity');
      const sevSelect = document.getElementById('severity-select');
      if (severity && sevSelect) {
        sevSelect.value = severity;
      }
    });
  }
}

/* ==========================================================================
   Lodge Grievance Form
   ========================================================================== */

function setupLodgeForm() {
  const form = document.getElementById('lodge-complaint-form');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const submitBtn = document.getElementById('submit-complaint-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting Grievance...';

    try {
      const formData = new FormData(form);
      const res = await Api.lodgeComplaint(formData);

      if (res.success && res.data) {
        const token = res.data.complaint_token;

        // Save to local tokens history
        if (!state.recentSubmittedTokens.includes(token)) {
          state.recentSubmittedTokens.unshift(token);
          if (state.recentSubmittedTokens.length > 20) state.recentSubmittedTokens.pop();
          localStorage.setItem('dcgms_my_tokens', JSON.stringify(state.recentSubmittedTokens));
        }

        form.reset();
        showSubmissionSuccessModal(res.data);
      } else {
        showToast(res.error || 'Failed to lodge complaint. Please check inputs.', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Network error while lodging complaint.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Official Grievance';
    }
  });
}

function showSubmissionSuccessModal(data) {
  const modal = document.getElementById('submission-success-modal');
  const tokenDisplay = document.getElementById('modal-token-display');
  const deptDisplay = document.getElementById('modal-dept-display');
  const slaDisplay = document.getElementById('modal-sla-display');
  const officerDisplay = document.getElementById('modal-officer-display');

  if (tokenDisplay) tokenDisplay.textContent = data.complaint_token;
  if (deptDisplay) deptDisplay.textContent = data.department_name;
  if (slaDisplay) slaDisplay.textContent = `${data.sla_hours} Hours`;
  if (officerDisplay) officerDisplay.textContent = data.assigned_officer;

  openModal(modal);

  // Setup track button in modal
  const trackNowBtn = document.getElementById('modal-track-now-btn');
  if (trackNowBtn) {
    trackNowBtn.onclick = () => {
      closeModal(modal);
      switchView('track');
      document.getElementById('tracking-input').value = data.complaint_token;
      performTrack(data.complaint_token);
    };
  }

  // Setup copy button
  const copyBtn = document.getElementById('modal-copy-btn');
  if (copyBtn) {
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(data.complaint_token);
      showToast('Complaint Token copied to clipboard!', 'success');
    };
  }
}

/* ==========================================================================
   Public Tracking & Timeline View
   ========================================================================== */

function setupTrackingView() {
  const trackBtn = document.getElementById('track-search-btn');
  const input = document.getElementById('tracking-input');

  if (trackBtn && input) {
    trackBtn.addEventListener('click', () => {
      const token = input.value.trim();
      if (!token) {
        showToast('Please enter a valid Complaint Token (e.g. CMP-20261124-10021)', 'warning');
        return;
      }
      performTrack(token);
    });

    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        trackBtn.click();
      }
    });
  }

  // Setup quick sample tokens
  const samplePills = document.querySelectorAll('.token-pill');
  samplePills.forEach(pill => {
    pill.addEventListener('click', () => {
      const token = pill.getAttribute('data-token');
      if (input) input.value = token;
      performTrack(token);
    });
  });
}

async function performTrack(token) {
  const container = document.getElementById('tracking-result-container');
  if (!container) return;

  container.innerHTML = `
    <div style="text-align: center; padding: 40px; color: var(--gray-500);">
      <p style="font-size: 1.1rem; font-weight: 500;">Searching central registry for <strong>${escapeHtml(token)}</strong>...</p>
    </div>
  `;

  try {
    const res = await Api.trackByToken(token);
    if (!res.success || !res.data) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 40px; border-color: #fecaca; background: #fff5f5;">
          <h3 style="color: var(--danger); margin-bottom: 8px;">Complaint Not Found</h3>
          <p style="color: var(--gray-700); margin-bottom: 16px;">${escapeHtml(res.error || 'No matching record exists for this token.')}</p>
          <p style="font-size: 0.85rem; color: var(--gray-500);">Verify the token format (e.g. CMP-YYYYMMDD-XXXXX) or try one of the demo tokens above.</p>
        </div>
      `;
      return;
    }

    renderTrackingDetails(res.data, container);
  } catch (err) {
    console.error(err);
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 30px; color: var(--danger);">
        <p>Error retrieving tracking records. Please try again.</p>
      </div>
    `;
  }
}

function renderTrackingDetails(c, container) {
  state.activeComplaint = c;
  const now = new Date();
  const deadline = new Date(c.sla_deadline);
  const isBreached = now > deadline && !['RESOLVED', 'CLOSED'].includes(c.status);

  // Time diff calculation
  let slaText = '';
  if (['RESOLVED', 'CLOSED'].includes(c.status)) {
    slaText = `Resolved on ${formatDate(c.resolved_at || c.updated_at)}`;
  } else if (isBreached) {
    const diffHours = Math.round((now - deadline) / (1000 * 3600));
    slaText = `SLA BREACHED: Overdue by ${diffHours} hour(s)`;
  } else {
    const diffHours = Math.round((deadline - now) / (1000 * 3600));
    slaText = `Target SLA: ~${diffHours} hour(s) remaining (Deadline: ${formatDate(c.sla_deadline)})`;
  }

  // Format logs
  const logsHtml = (c.logs || []).map(log => {
    const isBreachLog = log.action_type === 'AUTO_ESCALATION';
    return `
      <div class="timeline-item ${isBreachLog ? 'breach' : 'active'}">
        <div class="timeline-dot"></div>
        <div class="timeline-content">
          <div class="timeline-header">
            <div>
              <span class="timeline-actor">${escapeHtml(log.actor_name)}</span>
              <span class="badge badge-${(log.new_status || 'submitted').toLowerCase()}" style="margin-left: 8px;">${formatStatus(log.new_status || log.action_type)}</span>
            </div>
            <span class="timeline-date">${formatDate(log.created_at)}</span>
          </div>
          <p class="timeline-remarks">${escapeHtml(log.remarks || '')}</p>
        </div>
      </div>
    `;
  }).join('');

  // Attachments HTML
  let attachmentsHtml = '';
  if (c.attachments && c.attachments.length > 0) {
    attachmentsHtml = `
      <div style="margin-top: 20px;">
        <h4 style="font-size: 0.95rem; font-weight: 600; margin-bottom: 8px;">Supporting Documents Attached:</h4>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          ${c.attachments.map(att => `
            <a href="${att.file_url}" target="_blank" class="btn btn-secondary btn-sm" style="font-size: 0.8rem;">
              📎 ${escapeHtml(att.file_name)}
            </a>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Resolution & Citizen Action Section
  let resolutionHtml = '';
  if (c.resolution) {
    resolutionHtml = `
      <div class="card" style="background: #f0fdf4; border-color: #bbf7d0; margin-top: 24px;">
        <h4 style="color: var(--success); margin-bottom: 10px; font-size: 1.1rem; display: flex; align-items: center; gap: 8px;">
          ✓ Official Resolution Summary
        </h4>
        <p style="color: var(--gray-800); margin-bottom: 12px; font-size: 0.95rem;">
          ${escapeHtml(c.resolution.resolution_summary)}
        </p>
        <div style="font-size: 0.85rem; color: var(--gray-600); margin-bottom: 14px;">
          Resolved by: <strong>${escapeHtml(c.resolution.resolved_by)}</strong> on ${formatDate(c.resolution.resolved_at)}
        </div>
        ${c.resolution.proof_file_url ? `
          <div style="margin-bottom: 14px;">
            <a href="${c.resolution.proof_file_url}" target="_blank" class="btn btn-sm btn-secondary">
              📄 View Redressal Proof Document
            </a>
          </div>
        ` : ''}

        ${!c.feedback && c.status === 'RESOLVED' ? `
          <div style="border-top: 1px solid #dcfce7; padding-top: 16px; margin-top: 10px;">
            <h5 style="font-size: 0.95rem; margin-bottom: 8px; color: var(--gray-900);">Are you satisfied with this resolution?</h5>
            <div style="display: flex; gap: 12px; flex-wrap: wrap;">
              <button class="btn btn-success btn-sm" onclick="openFeedbackModal('${c.id}')">
                ★ Rate & Accept Resolution
              </button>
              <button class="btn btn-danger btn-sm" onclick="openDisputeModal('${c.id}')">
                ✕ Contest / Reopen Complaint
              </button>
            </div>
          </div>
        ` : ''}

        ${c.feedback ? `
          <div style="border-top: 1px solid #dcfce7; padding-top: 14px; margin-top: 10px;">
            <div style="font-weight: 600; color: var(--gray-900);">Citizen Rating: ${'★'.repeat(c.feedback.rating_stars)}${'☆'.repeat(5 - c.feedback.rating_stars)} (${c.feedback.rating_stars}/5)</div>
            <p style="font-style: italic; color: var(--gray-700); font-size: 0.9rem; margin-top: 4px;">"${escapeHtml(c.feedback.feedback_text || 'No comments provided')}"</p>
          </div>
        ` : ''}
      </div>
    `;
  }

  container.innerHTML = `
    <div class="card">
      <div class="tracking-card-header">
        <div class="tracking-title">
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 6px;">
            <span class="badge badge-${c.status.toLowerCase()}">${formatStatus(c.status)}</span>
            <span class="severity-tag severity-${c.severity.toLowerCase()}">● ${c.severity} Priority</span>
            ${c.escalation_level > 1 ? `<span class="badge badge-escalated_l2">Escalated (Tier ${c.escalation_level})</span>` : ''}
          </div>
          <h3>${escapeHtml(c.title)}</h3>
          <div class="tracking-meta">
            <span>Tracking Token: <strong style="font-family: monospace; color: var(--primary);">${c.complaint_token}</strong></span>
            <span>Department: <strong>${escapeHtml(c.department_name || '')}</strong></span>
            <span>Category: <strong>${escapeHtml(c.category_name)}</strong></span>
            <span>Filed: <strong>${formatDate(c.created_at)}</strong></span>
          </div>
        </div>
      </div>

      <div class="tracking-sla-box ${isBreached ? 'breached' : ''}">
        <div>
          <div style="font-weight: 600; font-size: 0.95rem;">${slaText}</div>
          <div style="font-size: 0.8rem; opacity: 0.85;">Assigned Officer: ${escapeHtml(c.assigned_officer_name || 'Department Officer')} | Pincode: ${escapeHtml(c.pincode)}</div>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="printReceipt()">🖨 Print / Export Receipt</button>
      </div>

      <div style="margin-bottom: 24px;">
        <h4 style="font-size: 0.95rem; font-weight: 600; color: var(--gray-700); margin-bottom: 6px;">Grievance Description:</h4>
        <p style="background: var(--gray-50); border: 1px solid var(--gray-200); border-radius: var(--radius-sm); padding: 14px; font-size: 0.95rem; color: var(--gray-800);">
          ${escapeHtml(c.description)}
        </p>
        ${c.address_details ? `
          <div style="font-size: 0.85rem; color: var(--gray-600); margin-top: 6px;">
            Location: ${escapeHtml(c.address_details)} (Pincode: ${escapeHtml(c.pincode)})
          </div>
        ` : ''}
        ${attachmentsHtml}
      </div>

      ${resolutionHtml}

      <div style="margin-top: 32px;">
        <h4 style="font-size: 1.1rem; font-weight: 600; color: var(--gray-900); margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
          ⏱ Chronological Redressal Timeline
        </h4>
        <div class="timeline">
          ${logsHtml}
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   Citizen Dashboard
   ========================================================================== */

async function loadCitizenDashboard() {
  const container = document.getElementById('citizen-complaints-list');
  if (!container) return;

  container.innerHTML = '<p style="color: var(--gray-500); padding: 20px;">Loading your filed grievances...</p>';

  try {
    const res = await Api.getComplaints();
    if (!res.success || !res.data || res.data.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 40px;">
          <p style="color: var(--gray-600); margin-bottom: 14px;">No complaints found in the registry.</p>
          <button class="btn btn-primary" onclick="switchView('lodge')">Lodge Your First Complaint</button>
        </div>
      `;
      return;
    }

    const complaints = res.data;

    // Render Stats
    const total = complaints.length;
    const pending = complaints.filter(c => !['RESOLVED', 'CLOSED'].includes(c.status)).length;
    const resolved = complaints.filter(c => ['RESOLVED', 'CLOSED'].includes(c.status)).length;

    const statsElem = document.getElementById('citizen-stats-cards');
    if (statsElem) {
      statsElem.innerHTML = `
        <div class="stat-card">
          <div class="stat-card-label">Total Grievances</div>
          <div class="stat-card-value">${total}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">Active / In Progress</div>
          <div class="stat-card-value" style="color: var(--warning);">${pending}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">Resolved & Closed</div>
          <div class="stat-card-value" style="color: var(--success);">${resolved}</div>
        </div>
      `;
    }

    // Render Table
    container.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tracking ID</th>
              <th>Department & Category</th>
              <th>Subject</th>
              <th>Status</th>
              <th>Filed On</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${complaints.map(c => `
              <tr>
                <td><strong style="font-family: monospace; color: var(--primary);">${c.complaint_token}</strong></td>
                <td>
                  <div style="font-weight: 500;">${escapeHtml(c.department_name || '')}</div>
                  <div style="font-size: 0.8rem; color: var(--gray-500);">${escapeHtml(c.category_name)}</div>
                </td>
                <td style="max-width: 280px; font-weight: 500;">${escapeHtml(c.title)}</td>
                <td>
                  <span class="badge badge-${c.status.toLowerCase()}">${formatStatus(c.status)}</span>
                  ${c.escalation_level > 1 ? `<span class="badge badge-escalated_l2" style="font-size: 0.7rem; display: block; margin-top: 4px;">Tier ${c.escalation_level} Escalated</span>` : ''}
                </td>
                <td style="font-size: 0.85rem; color: var(--gray-600);">${formatDate(c.created_at)}</td>
                <td>
                  <button class="btn btn-secondary btn-sm" onclick="trackFromTable('${c.complaint_token}')">
                    Track Live
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    console.error(err);
    container.innerHTML = '<p style="color: var(--danger); padding: 20px;">Failed to load complaints.</p>';
  }
}

function trackFromTable(token) {
  switchView('track');
  const input = document.getElementById('tracking-input');
  if (input) input.value = token;
  performTrack(token);
}

/* ==========================================================================
   Officer Queue (L1)
   ========================================================================== */

async function loadOfficerQueue() {
  const container = document.getElementById('officer-queue-container');
  if (!container) return;

  container.innerHTML = '<p style="color: var(--gray-500); padding: 20px;">Fetching assigned complaints queue...</p>';

  try {
    const deptFilter = document.getElementById('officer-dept-filter') ? document.getElementById('officer-dept-filter').value : '';
    const statusFilter = document.getElementById('officer-status-filter') ? document.getElementById('officer-status-filter').value : '';

    const res = await Api.getComplaints({
      department_id: deptFilter,
      status: statusFilter
    });

    if (!res.success || !res.data || res.data.length === 0) {
      container.innerHTML = '<div class="card" style="text-align: center; padding: 30px; color: var(--gray-500);">No complaints found in this officer filter queue.</div>';
      return;
    }

    container.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Token</th>
              <th>Complainant</th>
              <th>Department</th>
              <th>Grievance Title</th>
              <th>Priority</th>
              <th>Status</th>
              <th>SLA Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${res.data.map(c => {
              const now = new Date();
              const deadline = new Date(c.sla_deadline);
              const isBreached = now > deadline && !['RESOLVED', 'CLOSED'].includes(c.status);
              return `
                <tr>
                  <td><strong style="font-family: monospace; color: var(--primary);">${c.complaint_token}</strong></td>
                  <td>
                    <div style="font-weight: 500;">${escapeHtml(c.citizen_name)}</div>
                    <div style="font-size: 0.8rem; color: var(--gray-500);">${escapeHtml(c.citizen_phone)}</div>
                  </td>
                  <td>${escapeHtml(c.department_name || '')}</td>
                  <td style="max-width: 250px;">
                    <div style="font-weight: 600;">${escapeHtml(c.title)}</div>
                    <div style="font-size: 0.8rem; color: var(--gray-500);">${escapeHtml(c.category_name)}</div>
                  </td>
                  <td><span class="severity-tag severity-${c.severity.toLowerCase()}">● ${c.severity}</span></td>
                  <td><span class="badge badge-${c.status.toLowerCase()}">${formatStatus(c.status)}</span></td>
                  <td>
                    ${isBreached ? `
                      <span style="color: var(--danger); font-weight: 600; font-size: 0.8rem;">⚠️ BREACHED</span>
                    ` : `
                      <span style="color: var(--success); font-size: 0.8rem;">Within SLA</span>
                    `}
                  </td>
                  <td>
                    <button class="btn btn-primary btn-sm" onclick="openOfficerActionModal('${c.id}')">
                      Take Action
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    console.error(err);
    container.innerHTML = '<p style="color: var(--danger); padding: 20px;">Failed to load officer queue.</p>';
  }
}

/* ==========================================================================
   Supervisor Desk (L2)
   ========================================================================== */

async function loadSupervisorQueue() {
  const container = document.getElementById('supervisor-queue-container');
  if (!container) return;

  container.innerHTML = '<p style="color: var(--gray-500); padding: 20px;">Scanning for escalated grievances and SLA bottlenecks...</p>';

  try {
    const res = await Api.getComplaints();
    if (!res.success || !res.data) return;

    // Filter escalated or breached complaints
    const now = new Date();
    const escalatedOrBreached = res.data.filter(c => {
      const deadline = new Date(c.sla_deadline);
      const isBreached = now > deadline && !['RESOLVED', 'CLOSED'].includes(c.status);
      return c.escalation_level > 1 || isBreached || c.status === 'REOPENED';
    });

    const banner = document.getElementById('supervisor-alert-banner');
    if (banner) {
      if (escalatedOrBreached.length > 0) {
        banner.style.display = 'block';
        banner.innerHTML = `
          <strong>Attention Nodal Supervisor:</strong> There are <strong>${escalatedOrBreached.length}</strong> grievances requiring urgent supervisory intervention due to SLA breaches, reopenings, or escalation triggers.
        `;
      } else {
        banner.style.display = 'none';
      }
    }

    if (escalatedOrBreached.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 40px; color: var(--success);">
          <h3>All Departments Operating Within Target SLA</h3>
          <p style="color: var(--gray-600); margin-top: 6px;">No escalated or breached complaints currently require supervisor intervention.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Token</th>
              <th>Department</th>
              <th>Assigned Officer</th>
              <th>Grievance Subject</th>
              <th>Escalation Level</th>
              <th>Reason</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${escalatedOrBreached.map(c => `
              <tr style="background: ${c.status === 'REOPENED' ? '#fff7ed' : '#fff5f5'};">
                <td><strong style="font-family: monospace; color: var(--danger);">${c.complaint_token}</strong></td>
                <td>${escapeHtml(c.department_name || '')}</td>
                <td>${escapeHtml(c.assigned_officer_name || 'Unassigned')}</td>
                <td style="max-width: 250px;">
                  <div style="font-weight: 600;">${escapeHtml(c.title)}</div>
                  <div style="font-size: 0.8rem; color: var(--gray-500);">${escapeHtml(c.category_name)}</div>
                </td>
                <td><span class="badge badge-escalated_l2">Tier ${c.escalation_level} Escalated</span></td>
                <td>
                  <span style="font-size: 0.85rem; font-weight: 600; color: var(--danger);">
                    ${c.status === 'REOPENED' ? 'Contested by Citizen' : 'SLA Breach (Timeout)'}
                  </span>
                </td>
                <td>
                  <div style="display: flex; gap: 6px;">
                    <button class="btn btn-warning btn-sm" onclick="openOfficerActionModal('${c.id}', true)">
                      Direct Action
                    </button>
                    <button class="btn btn-secondary btn-sm" onclick="trackFromTable('${c.complaint_token}')">
                      Timeline
                    </button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    console.error(err);
    container.innerHTML = '<p style="color: var(--danger); padding: 20px;">Error loading supervisor workspace.</p>';
  }
}

/* ==========================================================================
   Admin & Analytics Portal
   ========================================================================== */

async function loadAdminAnalytics() {
  const view = document.getElementById('view-admin');
  if (!view) return;

  try {
    const res = await Api.getAnalytics();
    if (!res.success || !res.data) return;

    const d = res.data;

    // KPI cards
    const statsGrid = document.getElementById('admin-stats-grid');
    if (statsGrid) {
      statsGrid.innerHTML = `
        <div class="stat-card">
          <div class="stat-card-label">Total Grievances</div>
          <div class="stat-card-value">${d.totalComplaints}</div>
          <div class="stat-card-subtext">Lifetime across all portals</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">Active Backlog</div>
          <div class="stat-card-value" style="color: var(--warning);">${d.openComplaints}</div>
          <div class="stat-card-subtext">Pending investigation/action</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">Successfully Resolved</div>
          <div class="stat-card-value" style="color: var(--success);">${d.resolvedComplaints}</div>
          <div class="stat-card-subtext">Resolved or closed</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">SLA Compliance</div>
          <div class="stat-card-value" style="color: ${d.slaComplianceRate >= 80 ? 'var(--success)' : 'var(--danger)'};">
            ${d.slaComplianceRate}%
          </div>
          <div class="stat-card-subtext">Target: ≥ 90% adherence</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">Escalated Grievances</div>
          <div class="stat-card-value" style="color: var(--danger);">${d.escalatedComplaints}</div>
          <div class="stat-card-subtext">Passed L1 to supervisor</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">Citizen CSAT Rating</div>
          <div class="stat-card-value" style="color: #d97706;">★ ${d.averageRating}</div>
          <div class="stat-card-subtext">Out of 5.0 stars</div>
        </div>
      `;
    }

    // Department Performance Table
    const deptTableContainer = document.getElementById('admin-dept-table-container');
    if (deptTableContainer && d.departmentStats) {
      deptTableContainer.innerHTML = `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Department Name</th>
                <th>Total Cases</th>
                <th>Resolved</th>
                <th>Active Backlog</th>
                <th>Escalated</th>
                <th>Compliance Status</th>
              </tr>
            </thead>
            <tbody>
              ${d.departmentStats.map(ds => {
                const total = ds.total_complaints || 0;
                const resolved = ds.resolved_count || 0;
                const pct = total > 0 ? Math.round((resolved / total) * 100) : 0;
                return `
                  <tr>
                    <td><strong>${escapeHtml(ds.name)}</strong> (${ds.code})</td>
                    <td>${total}</td>
                    <td><span style="color: var(--success); font-weight: 600;">${resolved}</span></td>
                    <td><span style="color: var(--warning); font-weight: 600;">${ds.pending_count || 0}</span></td>
                    <td><span style="color: var(--danger); font-weight: 600;">${ds.escalated_count || 0}</span></td>
                    <td>
                      <span class="badge ${pct >= 70 ? 'badge-resolved' : 'badge-under_investigation'}">
                        ${pct}% Resolved
                      </span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // Recent System Activity
    const activityContainer = document.getElementById('admin-recent-activity');
    if (activityContainer && d.recentLogs) {
      activityContainer.innerHTML = d.recentLogs.map(log => `
        <div style="padding: 10px 0; border-bottom: 1px solid var(--gray-200); font-size: 0.875rem;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <span><strong style="color: var(--primary);">${escapeHtml(log.complaint_token)}</strong> - <em>${escapeHtml(log.complaint_title)}</em></span>
            <span style="color: var(--gray-400); font-size: 0.775rem;">${formatDate(log.created_at)}</span>
          </div>
          <div style="color: var(--gray-700);">
            <strong>${escapeHtml(log.actor_name)}</strong> (${log.actor_role}): ${escapeHtml(log.remarks || '')}
          </div>
        </div>
      `).join('');
    }
  } catch (err) {
    console.error(err);
  }
}

// Trigger SLA Check
async function triggerSlaCheck() {
  const btn = document.getElementById('trigger-sla-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Scanning SLAs...';
  }

  try {
    const res = await Api.checkSla();
    if (res.success && res.data) {
      showToast(`SLA Check Complete! Checked: ${res.data.checkedCount}, Escalated: ${res.data.escalatedCount}`, 'success');
      loadAdminAnalytics();
    }
  } catch (err) {
    showToast('Failed to execute SLA check.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⚡ Run SLA Watchdog Check';
    }
  }
}

// Seed Demo
async function triggerSeedDemo() {
  try {
    const res = await Api.seedDemo();
    showToast(res.message || 'Demo data loaded.', 'success');
    loadAdminAnalytics();
  } catch (err) {
    showToast('Failed to seed demo data.', 'error');
  }
}

/* ==========================================================================
   Modals & Officer Action Handlers
   ========================================================================== */

function setupModals() {
  // Modal Close buttons
  document.querySelectorAll('.modal-close-btn, .modal-cancel-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.modal-overlay').forEach(m => closeModal(m));
    });
  });

  // Officer Action Submit Form
  const actionForm = document.getElementById('officer-action-form');
  if (actionForm) {
    actionForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const complaintId = document.getElementById('action-complaint-id').value;
      const actionType = document.getElementById('action-type-select').value;
      const remarks = document.getElementById('action-remarks').value;

      try {
        if (actionType === 'RESOLVE') {
          const resolveFormData = new FormData();
          resolveFormData.append('resolution_summary', remarks);
          resolveFormData.append('resolved_by', state.currentRole === 'SUPERVISOR' ? 'Nodal Supervisor' : 'Grievance Officer');
          const fileInput = document.getElementById('action-proof-file');
          if (fileInput && fileInput.files[0]) {
            resolveFormData.append('proof_file', fileInput.files[0]);
          }

          const res = await Api.resolveComplaint(complaintId, resolveFormData);
          if (res.success) {
            showToast('Complaint successfully RESOLVED with proof!', 'success');
            closeModal(document.getElementById('officer-action-modal'));
            if (state.activeView === 'officer') loadOfficerQueue();
            if (state.activeView === 'supervisor') loadSupervisorQueue();
          } else {
            showToast(res.error || 'Failed to resolve.', 'error');
          }
        } else if (actionType === 'ESCALATE_L2') {
          const res = await Api.escalateComplaint(complaintId, { target_level: 2, reason: remarks });
          if (res.success) {
            showToast('Complaint escalated to Level 2!', 'success');
            closeModal(document.getElementById('officer-action-modal'));
            loadOfficerQueue();
          }
        } else {
          // Status update
          const res = await Api.updateStatus(complaintId, {
            status: actionType,
            remarks,
            actor_name: state.currentRole === 'SUPERVISOR' ? 'Nodal Supervisor' : 'Grievance Officer'
          });
          if (res.success) {
            showToast('Status updated successfully!', 'success');
            closeModal(document.getElementById('officer-action-modal'));
            if (state.activeView === 'officer') loadOfficerQueue();
            if (state.activeView === 'supervisor') loadSupervisorQueue();
          }
        }
      } catch (err) {
        showToast('Action failed to save.', 'error');
      }
    });
  }

  // Toggle proof file input visibility based on action
  const actionSelect = document.getElementById('action-type-select');
  if (actionSelect) {
    actionSelect.addEventListener('change', (e) => {
      const proofGroup = document.getElementById('action-proof-group');
      if (proofGroup) {
        proofGroup.style.display = e.target.value === 'RESOLVE' ? 'block' : 'none';
      }
    });
  }

  // Citizen Feedback Form
  const feedbackForm = document.getElementById('feedback-form');
  if (feedbackForm) {
    feedbackForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const complaintId = document.getElementById('feedback-complaint-id').value;
      const stars = document.getElementById('feedback-stars').value;
      const text = document.getElementById('feedback-text').value;

      try {
        const res = await Api.submitFeedback(complaintId, {
          rating_stars: stars,
          feedback_text: text
        });
        if (res.success) {
          showToast(res.message, 'success');
          closeModal(document.getElementById('feedback-modal'));
          if (state.activeComplaint) performTrack(state.activeComplaint.complaint_token);
        }
      } catch (err) {
        showToast('Error recording feedback.', 'error');
      }
    });
  }

  // Citizen Dispute / Reopen Form
  const disputeForm = document.getElementById('dispute-form');
  if (disputeForm) {
    disputeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const complaintId = document.getElementById('dispute-complaint-id').value;
      const reason = document.getElementById('dispute-reason').value;

      try {
        const res = await Api.reopenComplaint(complaintId, { reason });
        if (res.success) {
          showToast(res.message, 'success');
          closeModal(document.getElementById('dispute-modal'));
          if (state.activeComplaint) performTrack(state.activeComplaint.complaint_token);
        }
      } catch (err) {
        showToast('Error contesting complaint.', 'error');
      }
    });
  }
}

async function openOfficerActionModal(complaintId, isSupervisor = false) {
  const modal = document.getElementById('officer-action-modal');
  const idInput = document.getElementById('action-complaint-id');
  const detailsBox = document.getElementById('action-modal-complaint-summary');

  idInput.value = complaintId;
  detailsBox.innerHTML = 'Loading case summary...';
  openModal(modal);

  try {
    const res = await Api.getComplaintDetails(complaintId);
    if (res.success && res.data) {
      const c = res.data;
      detailsBox.innerHTML = `
        <div style="background: var(--gray-50); border: 1px solid var(--gray-200); padding: 12px; border-radius: var(--radius-sm); margin-bottom: 16px; font-size: 0.85rem;">
          <div><strong>Token:</strong> ${c.complaint_token} | <strong>Current Status:</strong> ${c.status}</div>
          <div><strong>Title:</strong> ${escapeHtml(c.title)}</div>
          <div><strong>Citizen:</strong> ${escapeHtml(c.citizen_name)} (${escapeHtml(c.citizen_phone)})</div>
        </div>
      `;
    }
  } catch (err) {
    detailsBox.innerHTML = 'Failed to load details.';
  }
}

function openFeedbackModal(complaintId) {
  const modal = document.getElementById('feedback-modal');
  document.getElementById('feedback-complaint-id').value = complaintId;
  openModal(modal);
}

function openDisputeModal(complaintId) {
  const modal = document.getElementById('dispute-modal');
  document.getElementById('dispute-complaint-id').value = complaintId;
  openModal(modal);
}

function openModal(modal) {
  if (modal) modal.classList.add('active');
}

function closeModal(modal) {
  if (modal) modal.classList.remove('active');
}

/* ==========================================================================
   Utilities
   ========================================================================== */

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 200);
  }, 4000);
}

function formatDate(isoStr) {
  if (!isoStr) return '-';
  const d = new Date(isoStr);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatStatus(status) {
  if (!status) return '';
  return status.replace(/_/g, ' ');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function printReceipt() {
  window.print();
}

// Global exports for inline HTML onclick handlers
window.switchView = switchView;
window.trackFromTable = trackFromTable;
window.openOfficerActionModal = openOfficerActionModal;
window.openFeedbackModal = openFeedbackModal;
window.openDisputeModal = openDisputeModal;
window.triggerSlaCheck = triggerSlaCheck;
window.triggerSeedDemo = triggerSeedDemo;
window.printReceipt = printReceipt;
