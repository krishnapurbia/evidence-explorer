"use strict";
const get = (id) => { const el = document.getElementById(id); if (!el)
    throw new Error('Missing element ' + id); return el; };
const esc = (v) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let health = null;
let apiBase = '';
let token = '';
let currentInvoice = 'INV-1042';
let invoiceSequence = 0;
let questionSequence = 0;
let fixtures = {};
try {
    apiBase = sessionStorage.getItem('evidence-api-url') || '';
}
catch { }
if (!apiBase)
    apiBase = location.hostname.endsWith('github.io') ? 'https://evidence-explorer-api.onrender.com' : location.origin;
get('api-url').value = apiBase;
function updateQuestion() {
    const enterprise = get('dataset').value === 'enterprise';
    get('dataset-note').textContent = enterprise ? 'Search the sample invoices, purchase orders, receipts, and matching policy. These records are synthetic.' : 'Search the connected knowledge collection.';
    get('question').value = enterprise ? 'INV-1042 purchase order goods receipt' : "What subgenre of blues is associated with the performer of Rollin' Stone: The Golden Anniversary Collection?";
}
function syncControls(busy = false) {
    get('question-form').querySelectorAll('button').forEach(b => {
        const action = b.getAttribute('value');
        b.disabled = busy || (action === 'investigate' ? get('dataset').value !== 'enterprise' : !health || (action === 'ask' && !health.model_ready));
        if (action === 'ask')
            b.hidden = !health?.model_ready;
    });
    get('capability-note').textContent = health ? (health.model_ready ? 'Search documents, explain a known invoice, or ask the agent to generate an answer.' : 'No model API key needed: search records or enter an invoice ID and choose Explain invoice for a rule-based investigation.') : 'Live search is unavailable. You can still explain known invoice IDs using clearly labeled saved results.';
}
async function api(path, body) {
    if (!apiBase)
        throw new Error('Connect a backend using the settings above. The recorded demo remains available.');
    const response = await fetch(apiBase + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(65000) });
    if (!response.ok) {
        let message = 'Request failed (' + response.status + ')';
        try {
            const b = await response.json();
            if (typeof b.detail === 'string')
                message = b.detail;
        }
        catch { }
        throw new Error(message);
    }
    return response.json();
}
function sourceMarkup(sources) { return sources.map(s => `<details class="document"><summary><code>${esc(s.id)}</code>${esc(s.title)}</summary><p>${esc(s.text)}</p>${s.score === undefined ? '' : `<small>Retrieval score: ${esc(s.score)}</small>`}</details>`).join(''); }
async function connect() {
    get('connection-status').textContent = 'Connecting to the live service… The first visit may take up to a minute.';
    try {
        health = await api('/api/health');
        const dataset = get('dataset');
        const knowledge = dataset.querySelector('option[value="course"]');
        if (knowledge)
            knowledge.disabled = !health.course_ready;
        if (!health.course_ready) {
            const option = dataset.querySelector('option[value="enterprise"]');
            if (option)
                option.selected = true;
            updateQuestion();
        }
        get('connection-status').textContent = health.model_ready ? 'Live service connected · document search and AI answers available' : 'Live service connected · document search and invoice checks available';
        get('connection-message').textContent = 'Connected automatically. You do not need to enter credentials to explore the public examples.';
    }
    catch {
        health = null;
        get('connection-status').textContent = 'Recorded demo available · live backend not connected';
        get('connection-message').textContent = 'Connect an API URL to enable live requests. Synthetic examples below are available as labeled previews.';
    }
    syncControls();
    await showInvoice(currentInvoice);
}
get('connect-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const value = get('api-url').value.trim().replace(/\/$/, '');
    try {
        const u = new URL(value);
        if (u.username || u.password || u.search || u.hash || u.pathname !== '/')
            throw new Error('Use an origin URL without credentials, path, query or fragment.');
        if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)))
            throw new Error('Use HTTPS, or HTTP on localhost.');
        apiBase = u.origin;
        token = get('access-token').value;
        try {
            sessionStorage.setItem('evidence-api-url', apiBase);
        }
        catch { }
        await connect();
    }
    catch (err) {
        get('connection-message').textContent = err instanceof Error ? err.message : 'Invalid backend URL';
    }
});
get('dataset').addEventListener('change', () => { updateQuestion(); syncControls(); });
get('question-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const seq = ++questionSequence;
    const submitter = event.submitter;
    const action = submitter?.value === 'ask' ? 'ask' : submitter?.value === 'investigate' ? 'investigate' : 'search';
    const question = get('question').value.trim();
    const dataset = get('dataset').value;
    const output = get('live-output');
    const buttons = get('question-form').querySelectorAll('button');
    buttons.forEach(b => b.disabled = true);
    output.innerHTML = '<span class="pill">Live request</span><p role="status">' + (action === 'ask' ? 'Agent is searching and reading evidence…' : 'Searching the selected corpus…') + '</p>';
    try {
        if (action === 'investigate') {
            if (dataset !== 'enterprise')
                throw new Error('Choose the synthetic business dataset to investigate an invoice.');
            const ids = [...new Set((question.match(/\bINV-\d{4}\b/gi) || []).map(s => s.toUpperCase()))];
            if (ids.length !== 1)
                throw new Error('Include exactly one invoice ID, such as INV-1042. This rule-based checker investigates a record; it is not an open-ended AI chat.');
            const { value, mode } = await loadInvoice(ids[0]);
            if (seq !== questionSequence)
                return;
            output.innerHTML = investigationMarkup(value, mode);
            bindDownload(output, value, mode);
            return;
        }
        if (!health)
            throw new Error('Connect a backend first. This page will not substitute a recorded answer.');
        if (dataset === 'course' && !health.course_ready)
            throw new Error('The knowledge base is not connected. Choose the synthetic dataset or ask the operator to connect a document collection.');
        if (action === 'ask' && !health.model_ready)
            throw new Error('Model access is not configured. Search evidence works without a model API key.');
        if (action === 'search') {
            const result = await api('/api/search', { question, dataset, k: 5 });
            if (seq !== questionSequence)
                return;
            output.innerHTML = `<span class="pill">Live retrieval · ${esc(dataset === 'course' ? 'Knowledge base' : 'Synthetic business records')}</span><h3>${result.documents.length} documents retrieved</h3><p class="quiet">${result.elapsed_ms} ms · retrieval only, no generated answer</p>${sourceMarkup(result.documents) || '<p>No matching documents found. Try a more specific name or identifier.</p>'}`;
        }
        else {
            const result = await api('/api/ask', { question, dataset });
            if (seq !== questionSequence)
                return;
            output.innerHTML = `<span class="pill">Live Evidence Explorer · ${esc(dataset === 'course' ? 'Knowledge base' : 'Synthetic business records')}</span><h3>${result.status === 'insufficient_evidence' ? 'Insufficient evidence' : esc(result.answer)}</h3><p class="quiet">${result.usage.searches} searches · ${result.usage.model_calls} model calls · ${(result.usage.elapsed_ms / 1000).toFixed(1)} s</p><p class="quiet">${esc(result.notice)}</p><h4>Cited documents</h4>${sourceMarkup(result.sources)}<h4>Actual search queries</h4>${result.search_trace.map((s, i) => `<details class="trace"><summary>Search ${i + 1}: ${esc(s.query)}</summary>${sourceMarkup(s.documents)}</details>`).join('')}`;
        }
    }
    catch (err) {
        if (seq === questionSequence)
            output.innerHTML = `<h3>Request unavailable</h3><p class="error">${esc(err instanceof Error ? err.message : 'An unexpected error occurred')}</p><p><a href="index.html#explorer">Explore recorded investigations</a></p>`;
    }
    finally {
        syncControls();
    }
});
const labels = { quantity_mismatch: 'Quantity difference', missing_evidence: 'Missing receipt', no_quantity_mismatch: 'No checked discrepancy', price_mismatch: 'Price difference', multiple_mismatches: 'Multiple discrepancies', missing_purchase_order: 'Missing purchase order' };
function category(outcome) { return outcome.startsWith('missing') ? 'missing' : outcome === 'no_quantity_mismatch' ? 'clear' : 'discrepancy'; }
function renderCatalog() {
    const term = get('case-filter').value.trim().toLowerCase();
    const group = get('case-status').value;
    const all = Object.values(fixtures);
    const matches = all.filter(v => (group === 'all' || category(v.outcome) === group) && `${v.invoice.id} ${v.invoice.description || ''} ${v.invoice.supplier || ''}`.toLowerCase().includes(term));
    get('catalog-summary').innerHTML = `<span><strong>${all.length}</strong> synthetic invoices</span><span><strong>${all.filter(v => category(v.outcome) === 'discrepancy').length}</strong> with discrepancies</span><span><strong>${all.filter(v => category(v.outcome) === 'missing').length}</strong> with missing records</span>`;
    get('case-count').textContent = `${matches.length} of ${all.length} invoices`;
    get('case-list').innerHTML = matches.length ? matches.map(v => `<button class="case ${v.invoice.id === currentInvoice ? 'active' : ''}" data-invoice="${esc(v.invoice.id)}" aria-pressed="${v.invoice.id === currentInvoice}"><strong>${esc(v.invoice.id)}</strong><span>${esc(v.invoice.description || 'Synthetic invoice')}</span><span class="case-status ${category(v.outcome)}">${esc(labels[v.outcome] || v.outcome)}</span></button>`).join('') : '<p class="quiet">No matching invoices. Clear the search or change the status filter.</p>';
    get('case-list').querySelectorAll('[data-invoice]').forEach(b => b.addEventListener('click', () => void showInvoice(b.dataset.invoice)));
    return matches.map(v => v.invoice.id);
}
function investigationMarkup(value, mode) {
    const statuses = { pass: 'Pass', fail: 'Review', missing: 'Missing evidence' };
    return `<div class="investigation-heading"><span class="pill">${esc(mode)}</span><button type="button" class="download-report text-link">Download report</button></div><h3>${esc(value.invoice.id)} · ${esc(labels[value.outcome] || value.outcome)}</h3><p class="quiet">${esc(value.invoice.description || 'Synthetic invoice')}${value.invoice.supplier ? ' · ' + esc(value.invoice.supplier) : ''}</p><p class="outcome">${esc(value.answer)}</p>${value.checks ? `<h4>Checks performed</h4><ol class="check-list">${value.checks.map(c => `<li class="check ${esc(c.status)}"><div><strong>${esc(c.name)}</strong><span>${esc(statuses[c.status] || c.status)}</span></div><p>${esc(c.detail)}</p><small>Evidence: ${c.source_ids.map(esc).join(' · ')}</small></li>`).join('')}</ol>` : ''}<div class="next-step"><strong>Suggested next step</strong><p>${esc(value.next_step)}</p></div><h4>Follow the supporting records</h4><div class="record-chain">${value.sources.map(s => `<span>${esc(s.id)}</span>`).join('')}</div>${sourceMarkup(value.sources)}<p class="quiet">${esc(value.notice || 'Synthetic example. No ERP or payment action is performed.')}</p>`;
}
function bindDownload(container, value, mode) {
    container.querySelector('button.download-report')?.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), data_origin: mode, ...value }, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = value.invoice.id + '-investigation.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
}
async function loadInvoice(id) {
    let value = fixtures[id];
    let mode = 'Saved synthetic preview · not a live backend response';
    if (health) {
        try {
            value = await api('/api/enterprise/investigate/' + encodeURIComponent(id), {});
            mode = 'Live backend · rule-based check · no model calls';
        }
        catch {
            if (!value)
                throw new Error('This invoice is not available. Try one of the listed sample IDs.');
            mode = 'Backend check unavailable · saved synthetic preview';
        }
    }
    if (!value)
        throw new Error('Unknown invoice ID. Try one of the listed sample IDs.');
    return { value, mode };
}
async function showInvoice(id) {
    currentInvoice = id;
    const seq = ++invoiceSequence;
    document.querySelectorAll('[data-invoice]').forEach(b => { const active = b.dataset.invoice === id; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
    try {
        const { value, mode } = await loadInvoice(id);
        if (seq !== invoiceSequence)
            return;
        get('enterprise-output').innerHTML = investigationMarkup(value, mode);
        bindDownload(get('enterprise-output'), value, mode);
    }
    catch {
        if (seq === invoiceSequence)
            get('enterprise-output').textContent = 'The invoice could not be loaded. Choose another listed example.';
    }
}
function filterCatalog() { const ids = renderCatalog(); if (!ids.length) {
    ++invoiceSequence;
    get('enterprise-output').textContent = 'No invoices match these filters. Clear the search or choose All invoices.';
}
else if (!ids.includes(currentInvoice) || !get('enterprise-output').querySelector('h3'))
    void showInvoice(ids[0]); }
get('case-filter').addEventListener('input', filterCatalog);
get('case-status').addEventListener('change', filterCatalog);
async function init() {
    try {
        const r = await fetch('enterprise.json');
        if (!r.ok)
            throw new Error('Missing preview');
        fixtures = await r.json();
    }
    catch { }
    renderCatalog();
    updateQuestion();
    await showInvoice(currentInvoice);
    syncControls();
    await connect();
}
void init();
