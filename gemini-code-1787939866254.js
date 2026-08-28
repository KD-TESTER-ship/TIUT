<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
<script>
  const TOKENS_KEY = 'tiut_tokens_v1';
  const REDEEMED_KEY = 'tiut_redeemed_v1';

  // ---------- Storage Helpers ----------
  function loadJSON(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      console.error('Corrupt data for', key, e);
      return {};
    }
  }
  function saveJSON(key, obj) {
    localStorage.setItem(key, JSON.stringify(obj));
  }
  function getTokens() { return loadJSON(TOKENS_KEY); }
  function getRedeemed() { return loadJSON(REDEEMED_KEY); }

  window.addEventListener('storage', (e) => {
    if (e.key === TOKENS_KEY || e.key === REDEEMED_KEY) {
      renderDashboard();
    }
  });

  // ---------- Token Generation ----------
  function randomTokenId() {
    const bytes = new Uint8Array(5);
    crypto.getRandomValues(bytes);
    const code = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `TIUT-${code}`;
  }

  function generateToken() {
    const name = document.getElementById('stuName').value.trim();
    const branch = document.getElementById('stuBranch').value.trim();
    const msg = document.getElementById('genMsg');
    msg.textContent = '';
    msg.className = 'small mt-2';

    if (!name) {
      msg.textContent = 'Please enter the student\'s name.';
      msg.classList.add('text-danger');
      return;
    }

    const tokens = getTokens();
    let tokenID = randomTokenId();
    while (tokens[tokenID]) tokenID = randomTokenId();

    tokens[tokenID] = { id: tokenID, name, branch, issuedAt: new Date().toISOString() };
    saveJSON(TOKENS_KEY, tokens);

    const record = tokens[tokenID];
    const qrData = JSON.stringify({ id: record.id, name: record.name, branch: record.branch });

    document.getElementById('outName').innerText = record.name;
    document.getElementById('outDetails').innerText = record.branch || '';
    document.getElementById('outTokenId').innerText = record.id;
    document.getElementById('tokenOutput').style.display = 'block';

    QRCode.toCanvas(document.getElementById('qrcode-canvas'), qrData, { width: 160, margin: 1 }, (err) => {
      if (err) console.error(err);
    });

    renderDashboard();
  }

  // ---------- Scanning ----------
  let html5QrcodeScanner = null;
  let lastScanId = null;
  let lastScanAt = 0;
  const SCAN_COOLDOWN_MS = 2500;

  document.getElementById('tab-scan').addEventListener('click', function () {
    if (!html5QrcodeScanner) {
      html5QrcodeScanner = new Html5QrcodeScanner('reader', { fps: 10, qrbox: 250 });
      html5QrcodeScanner.render(onScanSuccess);
    }
  });

  function redeem(tokenId, name, branch, sourceEl) {
    const tokens = getTokens();
    const redeemed = getRedeemed();
    const record = tokens[tokenId];

    if (redeemed[tokenId]) {
      sourceEl.innerHTML = `
        <div class="alert alert-danger">
          <h4>❌ ALREADY REDEEMED</h4>
          <p class="mb-0">Token <strong>${tokenId}</strong> (${name}) was already used at ${new Date(redeemed[tokenId].redeemedAt).toLocaleTimeString()}.</p>
        </div>`;
      return;
    }

    redeemed[tokenId] = { redeemedAt: new Date().toISOString() };
    saveJSON(REDEEMED_KEY, redeemed);
    sourceEl.innerHTML = `
      <div class="alert alert-success">
        <h4>✅ VALID TOKEN</h4>
        <p class="mb-0">Dispense refreshment to: <strong>${name}</strong> ${branch ? `(${branch})` : ''}</p>
      </div>`;
    renderDashboard();
  }

  function onScanSuccess(decodedText) {
    const resultDiv = document.getElementById('scanResult');
    let data;
    try {
      data = JSON.parse(decodedText);
      if (!data.id) throw new Error('missing id');
    } catch (e) {
      resultDiv.innerHTML = `<div class="alert alert-warning">Invalid QR code — this doesn't look like a token issued by this system.</div>`;
      return;
    }

    const now = Date.now();
    if (data.id === lastScanId && now - lastScanAt < SCAN_COOLDOWN_MS) {
      return;
    }
    lastScanId = data.id;
    lastScanAt = now;

    redeem(data.id, data.name, data.branch, resultDiv);
  }

  function manualLookup() {
    const tokenId = document.getElementById('manualTokenId').value.trim().toUpperCase().replace(/\s+/g, '');
    const box = document.getElementById('manualResult');
    if (!tokenId) return;
    const tokens = getTokens();
    const record = tokens[tokenId];
    if (!record) {
      box.innerHTML = `<div class="alert alert-warning mt-2">No token found with ID ${tokenId}. Check the ID printed on the pass.</div>`;
      return;
    }
    redeem(tokenId, record.name, record.branch, box);
  }

  // ---------- Dashboard ----------
  function renderDashboard() {
    const tokens = getTokens();
    const redeemed = getRedeemed();
    const rows = Object.values(tokens).sort((a, b) => a.name.localeCompare(b.name));

    document.getElementById('statTotal').textContent = rows.length;
    const redeemedCount = rows.filter(r => redeemed[r.id]).length;
    document.getElementById('statRedeemed').textContent = redeemedCount;
    document.getElementById('statPending').textContent = rows.length - redeemedCount;

    const body = document.getElementById('dashBody');
    body.innerHTML = rows.map(r => {
      const red = redeemed[r.id];
      return `<tr>
        <td>${r.name}</td>
        <td>${r.branch || '—'}</td>
        <td>${r.id}</td>
        <td>${red ? '<span class="badge bg-success">Redeemed</span>' : '<span class="badge bg-secondary">Pending</span>'}</td>
        <td>${red ? new Date(red.redeemedAt).toLocaleString() : '—'}</td>
      </tr>`;
    }).join('') || `<tr><td colspan="5" class="text-center text-muted">No tokens issued yet.</td></tr>`;
  }

  function exportCSV() {
    const tokens = getTokens();
    const redeemed = getRedeemed();
    const rows = Object.values(tokens);
    let csv = 'Name,Branch,TokenID,Status,RedeemedAt\n';
    rows.forEach(r => {
      const red = redeemed[r.id];
      csv += `"${r.name}","${r.branch || ''}","${r.id}","${red ? 'Redeemed' : 'Pending'}","${red ? red.redeemedAt : ''}"\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tiut-tokens-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  // ---------- Reset & Deletion Logic ----------
  function resetAllData() {
    localStorage.removeItem(TOKENS_KEY);
    localStorage.removeItem(REDEEMED_KEY);
    renderDashboard();

    // Close Bootstrap Modal safely
    const modalEl = document.getElementById('resetModal');
    const modalInstance = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
    modalInstance.hide();

    const msg = document.getElementById('resetMsg');
    msg.textContent = 'All tokens and redemption records have been deleted.';
    msg.className = 'small mb-2 text-danger fw-bold';
  }

  // Attach event listeners for input typing & Enter key support
  const resetInput = document.getElementById('resetConfirmInput');
  const resetBtn = document.getElementById('resetConfirmBtn');

  resetInput.addEventListener('input', () => {
    resetBtn.disabled = resetInput.value.trim() !== 'DELETE';
  });

  resetInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && resetInput.value.trim() === 'DELETE') {
      e.preventDefault();
      resetAllData();
    }
  });

  // Reset modal input field whenever modal is closed
  document.getElementById('resetModal').addEventListener('hidden.bs.modal', () => {
    resetInput.value = '';
    resetBtn.disabled = true;
  });

  // Initial dashboard load
  renderDashboard();
</script>