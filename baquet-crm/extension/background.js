// Baquet CRM - Background Script - v5.0.0
// Architecture: API Wrapper, Circular Logs, and Sync

const API_URL = 'https://script.google.com/macros/s/AKfycbxO4m0cCD33E4RYOkTT2csJmC7aiIuEbDB5RZ8BkCS9lGv36NVWT25E3VhLTyFGZL9x/exec';
const CRM_ORIGIN = 'https://baquet-crm-pwa.vercel.app';
const MAX_LOGS = 200;

// ---------------------------------------------------
// LOGGING SYSTEM
// ---------------------------------------------------

function logToStorage(level, msg) {
    chrome.storage.local.get(['baquetLogs'], (data) => {
        let logs = data.baquetLogs || [];
        const entry = `[${new Date().toISOString().slice(11, 19)}] [${level.toUpperCase()}] ${msg}`;
        logs.push(entry);
        if (logs.length > MAX_LOGS) logs.shift();
        chrome.storage.local.set({ baquetLogs: logs });
    });
}

// ---------------------------------------------------
// API WRAPPER WITH RETRY & TIMEOUT
// ---------------------------------------------------

async function apiRequest(action, payload = {}, retries = 2) {
    const timeout = 10000;
    
    const execute = async (attempt) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);

        try {
            const url = new URL(API_URL);
            let options = { method: 'GET', signal: controller.signal };

            // Clone payload and ensure action is strictly what we passed to apiRequest
            const bodyObj = { ...payload, action }; 
            delete bodyObj.action_internal; // prevent conflict

            if (['create', 'update_stage', 'delete', 'update_data'].includes(action)) {
                options.method = 'POST';
                options.body = JSON.stringify(bodyObj);
            } else {
                url.searchParams.set('action', action);
                Object.entries(payload).forEach(([k, v]) => {
                    if (k !== 'action') url.searchParams.set(k, String(v));
                });
            }

            logToStorage('info', `API Request: ${action} | Attempt: ${attempt + 1} | Payload: ${JSON.stringify(bodyObj).substring(0, 100)}...`);

            const response = await fetch(url.toString(), options);
            clearTimeout(timer);

            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            
            if (data.status === 'error' && data.message !== 'duplicated') {
                throw new Error(data.message);
            }
            return data;
        } catch (err) {
            clearTimeout(timer);
            if (attempt < retries) {
                logToStorage('warn', `API ${action} failed (attempt ${attempt + 1}): ${err.message}. Retrying...`);
                return execute(attempt + 1);
            }
            throw err;
        }
    };

    return execute(0);
}

// ---------------------------------------------------
// MESSAGE HANDLERS
// ---------------------------------------------------

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'log') {
        logToStorage(request.level, request.msg);
        return false;
    }

    if (request.action === 'get_logs') {
        chrome.storage.local.get(['baquetLogs'], (data) => {
            sendResponse({ logs: data.baquetLogs || [] });
        });
        return true;
    }

    if (request.action === 'open_crm') {
        chrome.tabs.query({ url: CRM_ORIGIN + '/*' }, (tabs) => {
            if (tabs.length > 0) {
                chrome.tabs.update(tabs[0].id, { url: request.url, active: true });
            } else {
                chrome.tabs.create({ url: request.url });
            }
        });
        return false;
    }

    // API ACTIONS
    const handleApi = async () => {
        try {
            let res;
            if (request.action === 'import_lead') {
                res = await apiRequest('create', request);
                sendResponse({ ok: res.status === 'success', id: res.data?.id, duplicate: res.message === 'duplicated' });
            } else if (request.action === 'update_lead') {
                res = await apiRequest('update_data', request);
                sendResponse({ ok: res.status === 'success' });
            } else if (request.action === 'get_lead_by_phone') {
                res = await apiRequest('get_by_phone', { telefone: request.telefone });
                sendResponse(res);
            } else if (request.action === 'get_lead_by_id') {
                res = await apiRequest('get_by_id', { id: request.id });
                sendResponse(res);
            }
        } catch (err) {
            logToStorage('error', `Handler ${request.action} failed: ${err.message}`);
            sendResponse({ ok: false, error: err.message });
        }
    };

    if (['import_lead', 'update_lead', 'get_lead_by_phone', 'get_lead_by_id'].includes(request.action)) {
        handleApi();
        return true;
    }
});

// Sync cache notification
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.leadCache) {
        logToStorage('debug', 'Cache updated from another tab/device.');
    }
});
