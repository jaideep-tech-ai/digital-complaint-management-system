/**
 * Digital Complaint & Grievance Management System
 * API Client Module
 */

const API_BASE = '/api';

const Api = {
  async getDepartments() {
    const res = await fetch(`${API_BASE}/departments`);
    return res.json();
  },

  async lodgeComplaint(formData) {
    const res = await fetch(`${API_BASE}/complaints`, {
      method: 'POST',
      body: formData // multipart/form-data for file uploads
    });
    return res.json();
  },

  async trackByToken(token) {
    const clean = encodeURIComponent(token.trim().toUpperCase());
    const res = await fetch(`${API_BASE}/complaints/track/${clean}`);
    return res.json();
  },

  async getComplaints(params = {}) {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    }
    const res = await fetch(`${API_BASE}/complaints?${query.toString()}`);
    return res.json();
  },

  async getComplaintDetails(id) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}`);
    return res.json();
  },

  async updateStatus(id, payload) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async resolveComplaint(id, formData) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: formData
    });
    return res.json();
  },

  async escalateComplaint(id, payload) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/escalate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async reassignComplaint(id, payload) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/reassign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async submitFeedback(id, payload) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async reopenComplaint(id, payload) {
    const res = await fetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async getAnalytics() {
    const res = await fetch(`${API_BASE}/analytics/stats`);
    return res.json();
  },

  async checkSla() {
    const res = await fetch(`${API_BASE}/admin/check-sla`, { method: 'POST' });
    return res.json();
  },

  async seedDemo() {
    const res = await fetch(`${API_BASE}/admin/seed-demo`, { method: 'POST' });
    return res.json();
  }
};

window.Api = Api;
