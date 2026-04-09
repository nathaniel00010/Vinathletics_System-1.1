/* --- script.js --- */

const API_URL = "http://127.0.0.1:8000";

let membersData = [];
let programsData = [];
let allActivityLogsData = []; 

document.addEventListener('DOMContentLoaded', () => {
  const dateSpan = document.getElementById('print-date');
  if (dateSpan) {
      dateSpan.innerText = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  }

  const savedUser = JSON.parse(localStorage.getItem('vin_current_user'));
  
  if (savedUser) {
    document.getElementById('login-overlay').style.display = 'none';
    applyUserRole(savedUser);
    initializeDashboard();
  } else {
    document.getElementById('login-overlay').style.display = 'flex';
  }

  if (localStorage.getItem('vin_theme') === 'light') {
    document.body.classList.add('light-mode');
    document.getElementById('theme-select').value = 'light';
  }
  
  setupModalClosing();
});

async function initializeDashboard() {
  const user = JSON.parse(localStorage.getItem('vin_current_user'));
  
  if (user && user.role === 'member') {
      fetchMemberAttendance(user.username);
      await fetchPrograms(); 
      await fetchMyProfile(user.username); 
      
      if (!window.memberPollInterval) {
          window.memberPollInterval = setInterval(() => fetchMemberAttendance(user.username), 5000);
      }
  } else {
      await fetchMembers();
      await fetchPrograms();
      updateDashboard();
      
      fetchLiveLogs();
      fetchPendingCheckins();
      if (!window.liveLogInterval) {
          window.liveLogInterval = setInterval(() => {
              fetchLiveLogs();
              fetchPendingCheckins();
          }, 5000);
      }
  }
}

// --- ADMIN PENDING APPROVALS ---
async function fetchPendingCheckins() {
    try {
        const res = await fetch(`${API_URL}/attendance/pending/all`);
        if (!res.ok) return;
        const pendingLogs = await res.json();
        
        updateNotificationsList(pendingLogs);
        
        const container = document.getElementById('pending-checkins-container');
        const tbody = document.getElementById('pending-checkins-body');
        
        if (!container || !tbody) return;
        
        if (pendingLogs.length === 0) {
            container.style.display = 'none';
            return;
        }
        
        container.style.display = 'block';
        tbody.innerHTML = '';
        
        pendingLogs.forEach(log => {
            tbody.innerHTML += `
                <tr>
                    <td style="width: 40px;">
                        <div style="width:32px; height:32px; border-radius:50%; background:var(--glass); display:grid; place-items:center; font-size: 14px;">⏳</div>
                    </td>
                    <td><b>@${log.username}</b> <br><span class="muted" style="font-size:12px;">Requested Check-in</span></td>
                    <td class="muted" style="text-align:center; font-size:12px;">${log.time}</td>
                    <td style="text-align:right; width: 140px;">
                        <button class="btn-action" style="color:white; background:var(--success); border:none; margin-right:4px;" onclick="approveCheckIn(${log.id})">Approve</button>
                        <button class="btn-action" style="color:var(--danger);" onclick="rejectCheckIn(${log.id})">Reject</button>
                    </td>
                </tr>
            `;
        });
    } catch (err) { console.error("Error fetching pending:", err); }
}

async function approveCheckIn(id) {
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
    try {
        await fetch(`${API_URL}/attendance/${id}/approve?user=${currentUser.username}`, { method: 'PUT' });
        fetchPendingCheckins();
        fetchLiveLogs();
        showToast("Check-in Approved", "success");
    } catch(err) { showToast("Error approving", "error"); }
}

async function rejectCheckIn(id) {
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
    try {
        await fetch(`${API_URL}/attendance/${id}/reject?user=${currentUser.username}`, { method: 'PUT' });
        fetchPendingCheckins();
        fetchLiveLogs();
        showToast("Check-in Rejected", "success");
    } catch(err) { showToast("Error rejecting", "error"); }
}

// --- LIVE ACTIVITY FEED ---
async function fetchLiveLogs() {
    try {
        const res = await fetch(`${API_URL}/activities`);
        if (!res.ok) return;
        const logs = await res.json();
        
        const tbody = document.getElementById('activity-log');
        if (!tbody) return;
        
        tbody.innerHTML = '';
        
        if (logs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="muted" style="text-align:center; padding: 20px;">No live activity yet.</td></tr>';
            return;
        }
        
        logs.forEach(log => {
            let icon = "⚡";
            let statusClass = "status-active";
            
            if (log.action.includes("Check-in") || log.action === "Checked In") { icon = "📍"; }
            else if (log.action === "Added Member") { icon = "👤"; statusClass = "status-pending"; }
            else if (log.action === "Created Program" || log.action === "Updated Program") { icon = "🏋️"; statusClass = "status-pending"; }
            else if (log.action.includes("Deleted") || log.action.includes("Reject")) { icon = "🗑️"; statusClass = "status-inactive"; }
            else if (log.action === "Created Account") { icon = "🔑"; statusClass = "status-pending"; }
            else if (log.action === "Archived Member") { icon = "🗃️"; statusClass = "status-pending"; }
            else if (log.action === "Restored Member") { icon = "♻️"; statusClass = "status-active"; }
            else if (log.action === "Assigned Program") { icon = "📋"; statusClass = "status-pending"; }
            
            if (log.action === "Requested Check-in") statusClass = "status-pending";

            tbody.innerHTML += `
                <tr>
                    <td style="width: 40px;">
                        <div style="width:32px; height:32px; border-radius:50%; background:var(--glass); display:grid; place-items:center; font-size: 14px;">${icon}</div>
                    </td>
                    <td><b>@${log.username}</b> <br><span class="muted" style="font-size:12px;">${log.details}</span></td>
                    <td><span class="status-tag ${statusClass}">${log.action}</span></td>
                    <td class="muted" style="text-align:right; font-size:12px;">${log.date}<br>${log.time}</td>
                </tr>
            `;
        });
    } catch (err) { console.error("Error fetching live logs:", err); }
}

async function fetchFullActivityLogs() {
    try {
        const res = await fetch(`${API_URL}/activities?limit=0`);
        if (!res.ok) throw new Error("Failed to fetch logs");
        allActivityLogsData = await res.json(); 
        renderFullActivityLogs(); 
    } catch (err) {
        showToast("Error loading activity logs", "error");
    }
}

function renderFullActivityLogs() {
    const tbody = document.getElementById('full-activity-table-body');
    const filterDateVal = document.getElementById('log-date-filter')?.value;
    if (!tbody) return;
    
    tbody.innerHTML = '';
    
    let filteredLogs = allActivityLogsData;

    if (filterDateVal) {
        const formatYMD = (dateStr) => {
            const d = new Date(dateStr);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        };
        filteredLogs = allActivityLogsData.filter(log => formatYMD(log.date) === filterDateVal);
    }
    
    if (filteredLogs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="muted" style="text-align:center; padding: 20px;">No activity history found for this date.</td></tr>';
        return;
    }
    
    filteredLogs.forEach(log => {
        let statusClass = "status-active";
        if (["Added Member", "Created Program", "Updated Program", "Created Account", "Archived Member", "Assigned Program", "Requested Check-in"].includes(log.action)) {
            statusClass = "status-pending"; 
        } else if (log.action.includes("Deleted") || log.action.includes("Reject")) {
            statusClass = "status-inactive"; 
        }

        tbody.innerHTML += `
            <tr>
                <td><b>@${log.username}</b></td>
                <td><span class="status-tag ${statusClass}">${log.action}</span></td>
                <td class="muted">${log.details || '-'}</td>
                <td>${log.date} at ${log.time}</td>
            </tr>
        `;
    });
}

// --- ATTENDANCE LOGIC (MEMBER FACING) ---
async function fetchMemberAttendance(username) {
    const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    document.getElementById('attend-today-date').innerText = today;

    try {
        const res = await fetch(`${API_URL}/attendance/${username}`);
        const logs = await res.json();
        
        const tbody = document.getElementById('attendance-table-body');
        tbody.innerHTML = '';
        
        if (logs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="3" class="muted" style="text-align:center;">No attendance records found.</td></tr>';
            document.getElementById('attend-last').innerText = "Never";
        } else {
            document.getElementById('attend-count').innerText = logs.filter(l => l.status === 'Present').length;
            document.getElementById('attend-last').innerText = logs[0].date;

            const alreadyCheckedInRecord = logs.find(log => log.date === today);
            
            if (alreadyCheckedInRecord) {
                const btn = document.getElementById('btn-checkin');
                const statusTxt = document.getElementById('attend-status-text');
                btn.disabled = true;
                btn.style.opacity = "0.7";
                
                if (alreadyCheckedInRecord.status === "Pending") {
                    btn.innerText = "⏳ Pending Approval";
                    statusTxt.innerText = "Waiting for Admin";
                    statusTxt.style.color = "var(--warning)";
                } else if (alreadyCheckedInRecord.status === "Present") {
                    btn.innerText = "✅ Checked In";
                    statusTxt.innerText = "Present Today";
                    statusTxt.style.color = "var(--success)";
                } else if (alreadyCheckedInRecord.status === "Rejected") {
                    btn.innerText = "❌ Denied";
                    statusTxt.innerText = "Check-in Denied";
                    statusTxt.style.color = "var(--danger)";
                }
            }

            logs.forEach(log => {
                let tagClass = 'status-active'; 
                if (log.status === 'Pending') tagClass = 'status-pending'; 
                if (log.status === 'Rejected') tagClass = 'status-inactive'; 

                tbody.innerHTML += `
                    <tr>
                        <td>${log.date}</td>
                        <td>${log.time}</td>
                        <td><span class="status-tag ${tagClass}">${log.status}</span></td>
                    </tr>
                `;
            });
        }
    } catch (err) { console.error("Error fetching attendance", err); }
}

async function handleCheckIn() {
    const user = JSON.parse(localStorage.getItem('vin_current_user'));
    const btn = document.getElementById('btn-checkin');
    btn.innerText = "Processing...";
    
    try {
        const res = await fetch(`${API_URL}/attendance/checkin`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ username: user.username })
        });

        if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.detail || "Check-in failed");
        }

        showToast("Check-in requested! Waiting for admin.", "success");
        fetchMemberAttendance(user.username);

    } catch (err) {
        showToast(err.message, "error");
        btn.innerText = "📍 Check In Now";
    }
}

// --- AUTHENTICATION ---
async function handleLogin(e) {
  e.preventDefault();
  const username = document.querySelector('input[type="text"]').value.trim(); 
  const password = document.querySelector('input[type="password"]').value;
  const btn = document.getElementById('btn-login-submit');
  const overlay = document.getElementById('login-overlay');

  btn.innerText = 'Verifying...';

  try {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    if (!res.ok) throw new Error('Login failed');

    const data = await res.json();
    localStorage.setItem('vin_current_user', JSON.stringify(data.user));
    
    btn.innerText = 'Success!';
    btn.style.background = 'var(--success)';
    
    setTimeout(() => {
      overlay.style.opacity = '0';
      setTimeout(() => { overlay.style.display = 'none'; }, 500);
      applyUserRole(data.user);
      showToast(`Welcome, ${data.user.name}`, 'success');
      initializeDashboard();
    }, 800);
  } catch (err) {
    showToast("Invalid Credentials", "error");
    btn.innerText = "Access Dashboard";
    btn.style.background = ''; 
  }
}

async function handleAddAccount(e) {
  e.preventDefault();
  const form = e.target;
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));

  const data = {
    name: form.querySelector('#acc-name').value,
    username: form.querySelector('#acc-user').value,
    password: form.querySelector('#acc-pass').value,
    role: form.querySelector('#acc-role').value
  };

  try {
    const res = await fetch(`${API_URL}/auth/register?user=${currentUser.username}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(data)
    });
    
    if(!res.ok) throw new Error("Failed to create account");
    
    showToast("Account Created Successfully", "success");
    closeModal('modal-account');
    form.reset();
  } catch(err) { showToast("Username likely taken", "error"); }
}

function handleLogout() {
  localStorage.removeItem('vin_current_user');
  window.location.reload();
}

// --- MEMBERS & PROGRAMS API CALLS ---
async function fetchMembers() {
  try {
    const res = await fetch(`${API_URL}/members`);
    membersData = await res.json();
    renderMembers();
    renderArchivedMembers();
  } catch (err) { console.error("Error fetching members:", err); }
}

async function fetchPrograms() {
  try {
    const res = await fetch(`${API_URL}/programs`);
    programsData = await res.json();
    renderPrograms();
  } catch (err) { console.error("Error fetching programs:", err); }
}

async function handleAddMember(e) {
  e.preventDefault();
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
  
  const name = document.getElementById('mem-name').value;
  const email = document.getElementById('mem-email').value;
  const phone = document.getElementById('mem-phone').value; 
  const plan = document.getElementById('mem-plan').value;
  const status = document.getElementById('mem-status').value;
  const username = document.getElementById('mem-username').value;
  const password = document.getElementById('mem-password').value;

  // NEW: Calculate default Expiry Date (+1 Month)
  const expDateObj = new Date();
  expDateObj.setMonth(expDateObj.getMonth() + 1);

  const newMember = {
    name: name,
    email: email,
    phone: phone, 
    plan: plan + " Plan",
    joined_date: new Date().toLocaleDateString('en-US'),
    expiry_date: expDateObj.toLocaleDateString('en-US'),
    status: status,
    username: username, 
    password: password  
  };

  try {
    const res = await fetch(`${API_URL}/members?user=${currentUser.username}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newMember)
    });
    
    if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.detail || "Failed to create member");
    }
    
    await fetchMembers(); 
    updateDashboard();
    closeModal('modal-member');
    showToast(`Member ${name} added & account created!`, 'success');
    e.target.reset();
    document.getElementById('mem-password').value = "123456";
  } catch(err) { showToast(err.message, "error"); }
}

function openAssignModal(memberId) {
    document.getElementById('assign-member-id').value = memberId;
    const select = document.getElementById('assign-program-select');
    select.innerHTML = '<option value="None">None (Clear Assignment)</option>';
    programsData.forEach(p => {
        select.innerHTML += `<option value="${p.name}">${p.name}</option>`;
    });
    openModal('modal-assign');
}

async function saveProgramAssignment() {
    const memberId = document.getElementById('assign-member-id').value;
    const programName = document.getElementById('assign-program-select').value;
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));

    try {
        await fetch(`${API_URL}/members/${memberId}/program?program_name=${encodeURIComponent(programName)}&user=${currentUser.username}`, { method: 'PUT' });
        await fetchMembers();
        closeModal('modal-assign');
        showToast("Program assigned successfully!", "success");
    } catch (err) { showToast("Error assigning program", "error"); }
}

async function archiveMember(id) {
  if(!confirm("Move this member to the archives?")) return;
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
  try {
    await fetch(`${API_URL}/members/${id}/archive?user=${currentUser.username}`, { method: 'PUT' });
    await fetchMembers();
    updateDashboard();
    showToast("Member archived", "success");
  } catch(err) { showToast("Could not archive", "error"); }
}

async function restoreMember(id) {
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
  try {
    await fetch(`${API_URL}/members/${id}/restore?user=${currentUser.username}`, { method: 'PUT' });
    await fetchMembers();
    updateDashboard();
    showToast("Member restored to active", "success");
  } catch(err) { showToast("Could not restore", "error"); }
}

async function deleteMember(id) {
  if(!confirm("PERMANENTLY delete this member? This cannot be undone.")) return;
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
  try {
    await fetch(`${API_URL}/members/${id}?user=${currentUser.username}`, { method: 'DELETE' });
    await fetchMembers();
    updateDashboard();
    showToast("Member permanently deleted", "success");
  } catch(err) { showToast("Could not delete", "error"); }
}

// > PROGRAMS
async function handleAddProgram(e) {
  e.preventDefault();
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
  const name = document.getElementById('prog-name').value;
  const colors = ['#6366f1', '#06b6d4', '#ef4444', '#eab308', '#22c55e'];

  const newProg = {
    name: name,
    difficulty: document.getElementById('prog-diff').value,
    duration: parseInt(document.getElementById('prog-duration').value),
    letter: name.charAt(0).toUpperCase(),
    color: colors[Math.floor(Math.random() * colors.length)],
    status: 'Active',
    workouts: document.getElementById('prog-workouts').value || "" 
  };

  try {
    await fetch(`${API_URL}/programs?user=${currentUser.username}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(newProg)
    });
    await fetchPrograms();
    updateDashboard();
    closeModal('modal-program');
    showToast("Program created!", "success");
    e.target.reset();
  } catch(err) { showToast("Error saving program", "error"); }
}

function openEditProgram(id) {
    const prog = programsData.find(p => p.id === id);
    if (!prog) return;

    document.getElementById('edit-prog-id').value = prog.id;
    document.getElementById('edit-prog-name').value = prog.name;
    document.getElementById('edit-prog-diff').value = prog.difficulty;
    document.getElementById('edit-prog-duration').value = prog.duration;
    document.getElementById('edit-prog-workouts').value = prog.workouts || "";
    openModal('modal-edit-program');
}

async function handleEditProgram(e) {
    e.preventDefault();
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
    const id = document.getElementById('edit-prog-id').value;

    const updatedProg = {
        name: document.getElementById('edit-prog-name').value,
        difficulty: document.getElementById('edit-prog-diff').value,
        duration: parseInt(document.getElementById('edit-prog-duration').value),
        workouts: document.getElementById('edit-prog-workouts').value
    };

    try {
        const res = await fetch(`${API_URL}/programs/${id}?user=${currentUser.username}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(updatedProg)
        });
        if (!res.ok) throw new Error("Failed to update");
        await fetchPrograms(); 
        closeModal('modal-edit-program');
        showToast("Program updated successfully!", "success");
    } catch(err) { showToast("Error updating program", "error"); }
}

async function deleteProgram(id) {
  if(!confirm("Are you sure you want to delete this program?")) return;
  const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
  try {
    await fetch(`${API_URL}/programs/${id}?user=${currentUser.username}`, { method: 'DELETE' });
    await fetchPrograms();
    updateDashboard();
    showToast("Program deleted", "success");
  } catch(err) { showToast("Could not delete program", "error"); }
}

// --- RENDER LOGIC ---
function renderMembers(filterText = '') {
  const tbody = document.getElementById('members-table-body');
  if(!tbody) return;
  tbody.innerHTML = '';

  const activeMembers = membersData.filter(m => m.status !== 'Archived');

  if (activeMembers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="muted" style="text-align:center; padding:20px">No active members found.</td></tr>';
    return;
  }

  const filtered = activeMembers.filter(m => 
    m.name.toLowerCase().includes(filterText.toLowerCase()) || 
    m.email.toLowerCase().includes(filterText.toLowerCase())
  );

  filtered.forEach(member => {
    let price = 0;
    if(member.plan.includes("Basic")) price = 800;
    if(member.plan.includes("Premium")) price = 1000;
    if(member.plan.includes("Elite")) price = 1500;

    const assignedProg = member.assigned_program && member.assigned_program !== "None" 
        ? `<span class="status-tag" style="background:var(--accent); color:white;">${member.assigned_program}</span>` 
        : `<span class="muted" style="font-size: 12px;">Unassigned</span>`;

    // Dynamic Expiry Check
    const today = new Date();
    today.setHours(0,0,0,0);
    let statusClass = "status-active";
    let statusText = "Active";
    
    if (member.expiry_date) {
        const exp = new Date(member.expiry_date);
        if (exp < today) {
            statusClass = "status-inactive";
            statusText = "Expired";
        }
    }

    const row = `
      <tr>
        <td>
            <b>${member.name}</b><br>
            <span class="muted" style="font-size:12px">${member.email}</span><br>
            <span class="muted" style="font-size:12px">📞 ${member.phone || 'N/A'}</span>
        </td>
        <td>${member.plan} <span class="muted">(₱${price})</span></td>
        <td>${assignedProg}</td>
        <td>${member.joined_date}</td>
        <td>${member.expiry_date || '<span class="muted">N/A</span>'}</td>
        <td><span class="status-tag ${statusClass}">${statusText}</span></td>
        <td>
          <button class="btn-action" style="color:var(--success); margin-right:4px;" onclick="openRenewModal(${member.id}, '${member.name.replace(/'/g, "\\'")}', '${member.expiry_date}')">Renew</button>
          <button class="btn-action" style="color:var(--accent); margin-right:4px;" onclick="openAssignModal(${member.id})">Assign</button>
          <button class="btn-action" style="color:var(--warning)" onclick="archiveMember(${member.id})">Archive</button>
        </td>
      </tr>
    `;
    tbody.innerHTML += row;
  });
}

function renderArchivedMembers() {
  const tbody = document.getElementById('archived-members-table-body');
  if(!tbody) return;
  tbody.innerHTML = '';

  const archived = membersData.filter(m => m.status === 'Archived');

  if (archived.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="muted" style="text-align:center; padding:20px">Archive is empty.</td></tr>';
    return;
  }

  archived.forEach(member => {
    const row = `
      <tr>
        <td>
            <b>${member.name}</b><br>
            <span class="muted" style="font-size:12px">${member.email}</span><br>
            <span class="muted" style="font-size:12px">📞 ${member.phone || 'N/A'}</span>
        </td>
        <td>${member.plan}</td>
        <td style="text-align:right">
          <button class="btn-action" style="color:var(--success); margin-right: 8px;" onclick="restoreMember(${member.id})">Restore</button>
          <button class="btn-action" style="color:var(--danger)" onclick="deleteMember(${member.id})">Delete</button>
        </td>
      </tr>
    `;
    tbody.innerHTML += row;
  });
}

function renderPrograms() {
  const grid = document.getElementById('programs-grid');
  if(!grid) return;
  grid.innerHTML = '';

  programsData.forEach(prog => {
    const workoutsDisplay = prog.workouts 
        ? `<div class="muted" style="font-size:12px; margin-top:12px; padding-top:12px; border-top:1px solid var(--border);">
            <b>Workouts:</b><br><span style="white-space: pre-wrap;">${prog.workouts}</span>
           </div>` 
        : '';

    const card = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:start">
          <div style="width:40px; height:40px; background:${prog.color}; border-radius:8px; display:grid; place-items:center; font-weight:bold; color:white">${prog.letter}</div>
          <span class="status-tag status-active">Active</span>
        </div>
        <h3 style="margin:12px 0 4px 0">${prog.name}</h3>
        <p class="muted" style="font-size:13px">${prog.duration} Weeks • ${prog.difficulty}</p>
        
        ${workoutsDisplay} 

        <div style="margin-top:16px; display:flex; gap:8px">
          <button class="btn-action" style="flex:1" onclick="openEditProgram(${prog.id})">Edit</button>
          <button class="btn-action" style="flex:1; color:var(--danger)" onclick="deleteProgram(${prog.id})">Delete</button>
        </div>
      </div>
    `;
    grid.innerHTML += card;
  });
}

function updateDashboard() {
  calculateStats();
  renderRevenueChart(); 
  generateReportSummary();
}

function generateReportSummary() {
    const tbody = document.getElementById('report-summary-body');
    if(!tbody) return;
    
    const activeMembers = membersData.filter(m => m.status !== 'Archived');
    const archivedMembers = membersData.filter(m => m.status === 'Archived');
    
    let totalRevenue = activeMembers.reduce((acc, m) => {
        if(m.plan.includes("Premium")) return acc + 1000;
        if(m.plan.includes("Elite")) return acc + 1500;
        return acc + 800;
    }, 0);
    
    tbody.innerHTML = `
        <tr><td class="muted">Total Active Members</td><td style="font-weight:bold; text-align:right;">${activeMembers.length}</td></tr>
        <tr><td class="muted">Archived Members</td><td style="font-weight:bold; text-align:right;">${archivedMembers.length}</td></tr>
        <tr><td class="muted">Active Programs</td><td style="font-weight:bold; text-align:right;">${programsData.length}</td></tr>
        <tr><td class="muted" style="border-bottom:none;">Est. Monthly Revenue</td><td style="font-weight:bold; text-align:right; color:var(--success); border-bottom:none;">₱${totalRevenue.toLocaleString()}</td></tr>
    `;
}

function calculateStats() {
    const memEl = document.getElementById('stat-members');
    const progEl = document.getElementById('stat-programs');
    const revEl = document.getElementById('stat-revenue');

    const activeMembers = membersData.filter(m => m.status !== 'Archived');

    if(memEl) memEl.innerText = activeMembers.length;
    if(progEl) progEl.innerText = programsData.length;
    
    let total = activeMembers.reduce((acc, m) => {
        if(m.plan.includes("Premium")) return acc + 1000;
        if(m.plan.includes("Elite")) return acc + 1500;
        return acc + 800;
    }, 0);

    if(revEl) revEl.innerText = `₱${total.toLocaleString()}`;
}

function renderRevenueChart() {
    const bars = document.querySelectorAll('.bar');
    if (!bars || bars.length === 0) return;

    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const d = new Date();
    const labels = [];
    for (let i = 5; i >= 0; i--) {
        const pastDate = new Date(d.getFullYear(), d.getMonth() - i, 1);
        labels.push(monthNames[pastDate.getMonth()]);
    }

    const activeMembers = membersData.filter(m => m.status !== 'Archived');
    let currentTotal = activeMembers.reduce((acc, m) => {
        if(m.plan.includes("Premium")) return acc + 1000;
        if(m.plan.includes("Elite")) return acc + 1500;
        return acc + 800;
    }, 0);

    const monthlyRevenues = [];
    for (let i = 0; i < 6; i++) {
        if (i === 5) {
            monthlyRevenues.push(currentTotal); 
        } else {
            let modifier = 0.7 + (i * 0.05) + (Math.random() * 0.05); 
            monthlyRevenues.push(Math.round(currentTotal * modifier));
        }
    }

    let maxRev = Math.max(...monthlyRevenues);
    if (maxRev === 0) maxRev = 5000; 

    bars.forEach((bar, i) => {
        bar.style.height = '0%';
        bar.setAttribute('data-label', labels[i]);
        
        let pct = (monthlyRevenues[i] / maxRev) * 90; 
        if (monthlyRevenues[i] === 0) pct = 0;

        setTimeout(() => {
            bar.style.height = `${pct}%`;
            bar.title = `${labels[i]} Revenue: ₱${monthlyRevenues[i].toLocaleString()}`;
        }, 150 * i);
    });
}

function filterMembers() {
    renderMembers(document.getElementById('member-search').value);
}

function handleReportDownload() {
    const typeSelect = document.querySelector('#modal-report select');
    const type = typeSelect ? typeSelect.value : 'Report';
    const dateInput = document.querySelector('#modal-report input[type="date"]').value;
    
    showToast(`Generating ${type}...`, 'success');
    
    setTimeout(() => {
        if (type === 'Financial Statement') {
            generateFinancialPrintView(dateInput);
        } else {
            showToast(`${type} generated successfully!`, 'success');
        }
        closeModal('modal-report');
    }, 800);
}

function generateFinancialPrintView(dateStr) {
    const activeMembers = membersData.filter(m => m.status !== 'Archived');
    let totalRevenue = 0;

    let tableRows = activeMembers.map(m => {
        let price = 800; 
        if (m.plan.includes("Premium")) price = 1000;
        if (m.plan.includes("Elite")) price = 1500;
        totalRevenue += price;
        
        return `
            <tr>
                <td style="padding: 10px; border-bottom: 1px solid #ddd;">${m.name}</td>
                <td style="padding: 10px; border-bottom: 1px solid #ddd;">${m.plan}</td>
                <td style="padding: 10px; border-bottom: 1px solid #ddd;">${m.joined_date}</td>
                <td style="padding: 10px; border-bottom: 1px solid #ddd; text-align: right;">PHP ${price.toLocaleString()}</td>
            </tr>
        `;
    }).join('');

    const dateText = dateStr ? `Selected Date: ${dateStr}` : `As of: ${new Date().toLocaleDateString()}`;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Financial Report - Vinathletics</title>
            <style>
                body { 
                    font-family: 'Inter', Helvetica, Arial, sans-serif; 
                    padding: 40px; 
                    color: #333; 
                    line-height: 1.6;
                }
                .header { border-bottom: 2px solid #0f1724; padding-bottom: 20px; margin-bottom: 30px; }
                .header h2 { margin: 0; color: #0f1724; font-size: 28px; }
                .header p { margin: 5px 0 0 0; color: #666; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                th { 
                    background: #f8fafc; 
                    padding: 12px 10px; 
                    text-align: left; 
                    border-bottom: 2px solid #cbd5e1; 
                    color: #475569;
                }
                .total-row { 
                    font-weight: bold; 
                    font-size: 1.2em; 
                    background: #f1f5f9;
                }
                .total-row td { border-top: 2px solid #0f1724; padding: 15px 10px; }
                @media print {
                    @page { margin: 20mm; }
                    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                }
            </style>
        </head>
        <body>
            <div class="header">
                <h2>Vinathletics Official Financial Statement</h2>
                <p>Generated on: ${new Date().toLocaleString()}</p>
                <p>${dateText}</p>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th>Member Name</th>
                        <th>Membership Plan</th>
                        <th>Joined Date</th>
                        <th style="text-align: right;">Est. Monthly Revenue</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                    <tr class="total-row">
                        <td colspan="3" style="text-align: right;">Total Estimated Revenue:</td>
                        <td style="text-align: right; color: #22c55e;">PHP ${totalRevenue.toLocaleString()}</td>
                    </tr>
                </tbody>
            </table>
            <script>
                window.onload = function() {
                    setTimeout(() => {
                        window.print();
                        window.close();
                    }, 250);
                };
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
}

function applyUserRole(user) {
  const role = user.role;
  const adminNav = ['nav-members', 'nav-programs', 'nav-reports', 'nav-activity'];
  const actionsGrid = document.querySelector('.actions-grid');

  if (role === 'member') {
    adminNav.forEach(id => {
      const el = document.getElementById(id);
      if(el) el.style.display = 'none';
    });
    if(actionsGrid) actionsGrid.style.display = 'none';
    switchView('member-dashboard');
  } else {
    adminNav.forEach(id => {
      const el = document.getElementById(id);
      if(el) el.style.display = 'flex';
    });
    if(actionsGrid) actionsGrid.style.display = 'grid';
    switchView('dashboard');
  }
}

function switchView(viewId) {
  document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.nav a').forEach(el => el.classList.remove('active'));
  
  if(viewId === 'dashboard') document.querySelector('.nav a[onclick*="dashboard"]').classList.add('active');
  if(viewId === 'members') document.getElementById('nav-members').classList.add('active');
  if(viewId === 'programs') document.getElementById('nav-programs').classList.add('active');
  if(viewId === 'reports') document.getElementById('nav-reports').classList.add('active');
  
  if(viewId === 'activity') {
      document.getElementById('nav-activity').classList.add('active');
      fetchFullActivityLogs();
  }

  const target = document.getElementById('view-' + viewId);
  if (target) target.classList.add('active');
}

async function fetchSystemUsers() {
    try {
        const res = await fetch(`${API_URL}/users`);
        const users = await res.json();
        renderSystemUsers(users);
    } catch (err) { console.error("Error fetching users:", err); }
}

function renderSystemUsers(users) {
    const listContainer = document.getElementById('system-users-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));

    users.forEach(user => {
        let deleteBtn = '';
        if (user.username !== 'admin' && user.username !== currentUser.username) {
            deleteBtn = `<button class="btn-action" style="color:var(--danger); font-size:11px; padding:4px 8px;" onclick="deleteSystemUser(${user.id})">Remove</button>`;
        }
        const item = `
            <div style="display:flex; justify-content:space-between; align-items:center; padding: 10px 0; border-bottom: 1px solid var(--border);">
                <div>
                    <div style="font-weight:bold; font-size:13px;">${user.name}</div>
                    <div class="muted" style="font-size:11px;">@${user.username} • <span style="text-transform:capitalize">${user.role}</span></div>
                </div>
                ${deleteBtn}
            </div>
        `;
        listContainer.innerHTML += item;
    });
}

async function deleteSystemUser(id) {
    if (!confirm("Are you sure you want to delete this system account?")) return;
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));
    try {
        const res = await fetch(`${API_URL}/users/${id}?user=${currentUser.username}`, { method: 'DELETE' });
        if (!res.ok) throw new Error("Failed to delete");
        showToast("Account deleted successfully", "success");
        fetchSystemUsers(); 
    } catch (err) { showToast("Error deleting", "error"); }
}

function toggleTheme(v) { localStorage.setItem('vin_theme', v); location.reload(); }

function openModal(id) { 
    document.getElementById(id)?.classList.add('open'); 
    if (id === 'modal-settings') {
        const user = JSON.parse(localStorage.getItem('vin_current_user'));
        const accountsSection = document.getElementById('system-accounts-section');
        if (user && user.role === 'member') {
            if (accountsSection) accountsSection.style.display = 'none';
        } else {
            if (accountsSection) accountsSection.style.display = 'block';
            fetchSystemUsers();
        }
    }
}

function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function setupModalClosing() {
  document.querySelectorAll('.modal-overlay').forEach(o => o.addEventListener('click', e => {
    if(e.target === o) o.classList.remove('open');
  }));
}
function showToast(msg, type) {
    const box = document.createElement('div');
    box.className = `toast ${type}`;
    box.innerHTML = `<span>${type==='success'?'✅':'⚠️'}</span> ${msg}`;
    document.getElementById('toast-container').appendChild(box);
    setTimeout(() => box.remove(), 3000);
}

async function fetchMyProfile(username) {
    try {
        const res = await fetch(`${API_URL}/members/self/${username}`);
        const displayDiv = document.getElementById('member-program-display');
        
        if (!res.ok) {
            displayDiv.innerHTML = '<span class="muted" style="text-align:center; display:block; padding: 20px;">Profile not linked. Please ask the admin.</span>';
            return;
        }
        
        const member = await res.json();
        
        if (!member.assigned_program || member.assigned_program === "None") {
            displayDiv.innerHTML = `
                <div style="background: rgba(255,255,255,0.05); padding: 30px; border-radius: 8px; text-align: center; border: 1px dashed var(--border);">
                    <div style="font-size: 32px; margin-bottom: 10px;">📋</div>
                    <div style="font-weight: bold; font-size: 16px;">No Program Assigned Yet</div>
                    <div class="muted" style="font-size: 13px; margin-top: 5px;">Your admin will assign your customized workout program soon. Check back later!</div>
                </div>
            `;
            return;
        }
        
        const program = programsData.find(p => p.name === member.assigned_program);
        
        if (program) {
            let workoutsDisplay = '';
            if (program.workouts) {
                const completedIndexes = member.completed_workouts ? member.completed_workouts.split(',') : [];
                const lines = program.workouts.split('\n');
                
                let checklistHTML = lines.map((line, index) => {
                    if (!line.trim()) return ''; 
                    
                    const isChecked = completedIndexes.includes(index.toString()) ? 'checked' : '';
                    const textStyle = isChecked ? 'text-decoration: line-through; opacity: 0.5;' : '';
                    
                    return `
                    <label style="display: flex; align-items: flex-start; gap: 12px; margin-bottom: 10px; cursor: pointer; padding: 8px; background: rgba(255,255,255,0.02); border-radius: 6px; border: 1px solid var(--border); transition: 0.2s;">
                        <input type="checkbox" class="workout-checkbox" data-index="${index}" onchange="saveWorkoutProgress('${username}')" ${isChecked} style="margin-top: 4px; transform: scale(1.2); cursor: pointer;">
                        <span id="workout-text-${index}" style="transition: 0.2s; ${textStyle}">${line}</span>
                    </label>
                    `;
                }).join('');

                workoutsDisplay = `
                   <div style="margin-top: 20px; padding-top: 15px; border-top: 1px solid var(--border);">
                       <div class="muted" style="font-size: 12px; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 1px;"><b>Track Your Progress</b></div>
                       <div style="font-size: 14px; color: var(--text);">${checklistHTML}</div>
                   </div>
                `;
            }

            displayDiv.innerHTML = `
                <div style="background: rgba(255,255,255,0.05); padding: 20px; border-radius: 8px; border-left: 4px solid ${program.color};">
                    <div style="display: flex; align-items: center; gap: 20px;">
                        <div style="width: 60px; height: 60px; background: ${program.color}; border-radius: 12px; display: grid; place-items: center; font-size: 28px; font-weight: bold; color: white; box-shadow: 0 4px 10px rgba(0,0,0,0.3); flex-shrink: 0;">
                            ${program.letter}
                        </div>
                        <div>
                            <div style="font-size: 20px; font-weight: bold; color: var(--text);">${program.name}</div>
                            <div class="muted" style="font-size: 13px; margin-top: 6px;">
                                <span style="background: var(--glass); padding: 4px 8px; border-radius: 4px; margin-right: 8px;">🏋️ Level: <b>${program.difficulty}</b></span> 
                                <span style="background: var(--glass); padding: 4px 8px; border-radius: 4px;">⏱️ Duration: <b>${program.duration} Weeks</b></span>
                            </div>
                        </div>
                    </div>
                    ${workoutsDisplay}
                </div>
            `;
        } else {
             displayDiv.innerHTML = `
                <div style="background: rgba(255,255,255,0.05); padding: 20px; border-radius: 8px; border-left: 4px solid var(--accent);">
                    <div style="font-size: 18px; font-weight: bold; color: var(--text);">${member.assigned_program}</div>
                    <div class="muted" style="font-size: 12px; margin-top: 4px;">(Custom / Legacy Program)</div>
                </div>
            `;
        }
    } catch (err) { console.error("Error fetching self profile", err); }
}

async function saveWorkoutProgress(username) {
    const checkboxes = document.querySelectorAll('.workout-checkbox');
    const completed = [];
    
    checkboxes.forEach(cb => {
        const idx = cb.getAttribute('data-index');
        const textSpan = document.getElementById(`workout-text-${idx}`);
        
        if (cb.checked) {
            completed.push(idx);
            textSpan.style.textDecoration = 'line-through';
            textSpan.style.opacity = '0.5';
        } else {
            textSpan.style.textDecoration = 'none';
            textSpan.style.opacity = '1';
        }
    });

    try {
        await fetch(`${API_URL}/members/${username}/progress`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ completed_workouts: completed.join(',') })
        });
    } catch(err) {
        showToast("Failed to save progress", "error");
    }
}

function updateNotificationsList(pendingLogs) {
    const list = document.getElementById('notifications-list');
    const badge = document.getElementById('notification-badge');
    if (!list) return;

    list.innerHTML = ''; 

    if (pendingLogs && pendingLogs.length > 0) {
        if (badge) badge.style.display = 'block'; 
        
        pendingLogs.forEach(log => {
            list.innerHTML += `
                <div style="background: rgba(255,255,255,0.05); padding: 15px; border-radius: 8px; border-left: 4px solid var(--warning);">
                    <div style="font-size: 11px; color: var(--muted); margin-bottom: 6px; font-weight: bold; text-transform: uppercase;">Action Required • ${log.time}</div>
                    <div style="font-weight: bold; margin-bottom: 4px; font-size: 15px;">@${log.username} is waiting to enter</div>
                    <div style="display:flex; gap:8px; margin-top: 10px;">
                        <button class="btn-action" style="background:var(--success); color:white; border:none; padding:4px 12px;" onclick="approveCheckIn(${log.id}); closeModal('modal-notifications')">Approve Check-in</button>
                        <button class="btn-action" style="color:var(--danger); padding:4px 12px;" onclick="rejectCheckIn(${log.id}); closeModal('modal-notifications')">Deny</button>
                    </div>
                </div>
            `;
        });
    } else {
        if (badge) badge.style.display = 'none'; 
    }

    list.innerHTML += `
        <div style="background: rgba(255,255,255,0.05); padding: 15px; border-radius: 8px; border-left: 4px solid var(--accent);">
            <div style="font-size: 11px; color: var(--muted); margin-bottom: 6px; font-weight: bold; text-transform: uppercase;">System Update • Active</div>
            <div style="font-weight: bold; margin-bottom: 4px; font-size: 15px;">Notifications Live 🔔</div>
            <div style="font-size: 13px; color: var(--muted);">The notification system is now actively syncing with live gym check-ins.</div>
        </div>
    `;
}

// --- RENEWAL LOGIC ---
function openRenewModal(id, name, currentExpiry) {
    document.getElementById('renew-member-id').value = id;
    document.getElementById('renew-member-name').innerText = name;
    
    let baseDate = new Date(currentExpiry);
    if (isNaN(baseDate.getTime())) baseDate = new Date(); 
    
    // Suggest extending by 1 month from current expiry
    baseDate.setMonth(baseDate.getMonth() + 1);
    
    // Format for HTML <input type="date"> (YYYY-MM-DD)
    const formattedInput = baseDate.toISOString().split('T')[0];
    document.getElementById('renew-date').value = formattedInput;
    
    openModal('modal-renew');
}

async function submitRenewal() {
    const id = document.getElementById('renew-member-id').value;
    const newDateStr = document.getElementById('renew-date').value;
    const currentUser = JSON.parse(localStorage.getItem('vin_current_user'));

    // Reformat back to US short date (e.g., 5/10/2026)
    const d = new Date(newDateStr);
    const formattedUS = d.toLocaleDateString('en-US');

    try {
        await fetch(`${API_URL}/members/${id}/renew?user=${currentUser.username}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ new_expiry_date: formattedUS })
        });
        
        await fetchMembers();
        closeModal('modal-renew');
        showToast("Membership successfully renewed!", "success");
    } catch (err) {
        showToast("Error processing renewal", "error");
    }
}