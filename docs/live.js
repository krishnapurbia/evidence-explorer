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
    get('question-form').querySelectorAll('button').forEach(b => b.disabled = busy || !health || (b.getAttribute('value') === 'ask' && !health.model_ready));
    get('capability-note').textContent = health ? (health.model_ready ? 'Search documents or ask the agent to generate an answer with selected sources.' : 'Live document search and invoice checks are ready. AI-written answers are not enabled; the invoice checks below explain their results directly.') : 'Saved invoice examples remain available while the service is unavailable.';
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
            dataset.querySelectorAll('option').forEach(o => o.selected = o.value === 'enterprise');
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
get('dataset').addEventListener('change', updateQuestion);
get('question-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const seq = ++questionSequence;
    const submitter = event.submitter;
    const action = submitter?.value === 'ask' ? 'ask' : 'search';
    const question = get('question').value.trim();
    const dataset = get('dataset').value;
    const output = get('live-output');
    const buttons = get('question-form').querySelectorAll('button');
    buttons.forEach(b => b.disabled = true);
    output.innerHTML = '<span class="pill">Live request</span><p role="status">' + (action === 'ask' ? 'Agent is searching and reading evidence…' : 'Searching the selected corpus…') + '</p>';
    try {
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
async function showInvoice(id) {
    currentInvoice = id;
    const seq = ++invoiceSequence;
    document.querySelectorAll('[data-invoice]').forEach(b => { const active = b.dataset.invoice === id; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
    let value = fixtures[id];
    let mode = 'Saved synthetic preview · not a live backend response';
    if (health) {
        try {
            value = await api('/api/enterprise/investigate/' + encodeURIComponent(id), {});
            mode = 'Live backend · deterministic synthetic check · 0 model calls';
        }
        catch (err) {
            mode = 'Backend check unavailable · saved synthetic preview';
        }
    }
    if (seq !== invoiceSequence)
        return;
    if (!value) {
        get('enterprise-output').textContent = 'Synthetic preview could not load. Try refreshing.';
        return;
    }
    get('enterprise-output').innerHTML = `<span class="pill">${esc(mode)}</span><h3>${esc(value.invoice.id)}</h3><p class="outcome">${esc(value.answer)}</p><div class="record-chain">${value.sources.map(s => `<span>${esc(s.id)}</span>`).join('')}</div>${sourceMarkup(value.sources)}<p class="quiet">${esc(value.next_step)}</p>`;
}
document.querySelectorAll('[data-invoice]').forEach(b => b.addEventListener('click', () => void showInvoice(b.dataset.invoice)));
async function init() {
    try {
        const r = await fetch('enterprise.json');
        if (!r.ok)
            throw new Error('Missing preview');
        fixtures = await r.json();
    }
    catch { }
    await showInvoice(currentInvoice);
    syncControls();
    await connect();
}
void init();
