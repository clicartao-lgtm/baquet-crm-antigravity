// Baquet CRM - Background Script - v5.0.0
// Architecture: API Wrapper, Circular Logs, and Sync

const API_URL = 'https://script.google.com/macros/s/AKfycbwDVb2_w3OZVmjr8C20kfKk_lCNw0a33fsiqJmMBVfHffIs5b_4nw8s7Wcmz803n6a8/exec';
const CRM_ORIGIN = 'https://creative-banoffee-93b209.netlify.app';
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
    const timeout = 15000; // Aumentado para 15s
    
    const execute = async (attempt) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);

        try {
            const url = new URL(API_URL);
            let options = { 
                method: 'POST', 
                signal: controller.signal,
                headers: { 'Content-Type': 'text/plain;charset=utf-8' } // Previne preflight CORS
            };

            const bodyObj = { ...payload, action }; 
            delete bodyObj.action_internal; 

            options.body = JSON.stringify(bodyObj);

            const fullUrl = url.toString();
            logToStorage('debug', `Request URL: ${fullUrl}`);
            logToStorage('info', `API Request: ${action} | Attempt: ${attempt + 1}`);

            const response = await fetch(fullUrl, options);
            clearTimeout(timer);

            if (!response.ok) {
                const errorText = await response.text().catch(() => 'No body');
                logToStorage('error', `HTTP Error ${response.status}: ${errorText.substring(0, 100)}`);
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();
            
            // Se for erro de aplicação (ex: Lead não encontrado), não disparamos throw, 
            // pois throw aciona o mecanismo de retry de rede. Apenas retornamos o dado.
            if (data.status === 'error') {
                logToStorage('warn', `API retornou erro lógico para ${action}: ${data.message}`);
                // Não usamos throw. Retornamos o objeto de erro para o frontend lidar.
            }
            return data;
        } catch (err) {
            clearTimeout(timer);
            const isTimeout = err.name === 'AbortError';
            const msg = isTimeout ? 'Timeout' : err.message;

            if (attempt < retries) {
                logToStorage('warn', `API ${action} falhou (tentativa ${attempt + 1}): ${msg}. Tentando novamente...`);
                return execute(attempt + 1);
            }
            throw new Error(msg);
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
            logToStorage('debug', `Iniciando handler para: ${request.action}`);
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
            const errorMsg = err.message || 'Erro desconhecido na API';
            logToStorage('error', `Handler ${request.action} falhou: ${errorMsg}`);
            // Garante resposta para evitar travamento da UI (spinner infinito)
            sendResponse({ status: 'error', ok: false, error: errorMsg });
        }
    };

    if (['import_lead', 'update_lead', 'get_lead_by_phone', 'get_lead_by_id'].includes(request.action)) {
        handleApi();
        return true; // Crucial para requisições assíncronas
    }
});

// Sync cache notification
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.leadCache) {
        logToStorage('debug', 'Cache updated from another tab/device.');
    }
});
