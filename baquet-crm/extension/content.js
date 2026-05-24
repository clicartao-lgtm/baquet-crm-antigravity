// Baquet CRM - Content Script - v6.0.0
// Pattern: Senior Architect Robust State Management

/** @type {Object} modalState - Centralized UI state */
const modalState = {
    loading: false,
    phone: '',
    leadId: null,
    cache: {},
    retryCount: 0,
    maxRetries: 2,
    safetyTimeout: 20000,
    activeTab: 'tab-vendas'
};

// ---------------------------------------------------
// UTILS
// ---------------------------------------------------

function digitsOnly(s) {
    return (s || '').replace(/\D/g, '');
}

function formatToBRL(val) {
    if (val === null || val === undefined || val === '') return '';
    let num = typeof val === 'string' ? parseFloat(val.replace(/[^\d,.-]/g, '').replace(',', '.')) : val;
    if (isNaN(num)) return val;
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    }).format(num);
}

function unformatFromBRL(str) {
    if (typeof str === 'number') return str.toString();
    if (!str || typeof str !== 'string') return '';
    let clean = str.replace(/[^\d,]/g, '');
    return clean.replace(',', '.');
}

function log(level, msg) {
    console.log(`[Baquet CRM] [${level.toUpperCase()}] ${msg}`);
    try {
        chrome.runtime.sendMessage({ action: 'log', level, msg });
    } catch (e) {}
}

// ---------------------------------------------------
// STORAGE & DRAFTS
// ---------------------------------------------------

function saveLocalDraft(phone, payload) {
    if (!phone) return;
    chrome.storage.local.get(['baquetDrafts'], (data) => {
        const drafts = data.baquetDrafts || {};
        drafts[phone] = { ...payload, timestamp: Date.now() };
        chrome.storage.local.set({ baquetDrafts: drafts });
    });
}

function clearLocalDraft(phone) {
    if (!phone) return;
    chrome.storage.local.get(['baquetDrafts'], (data) => {
        const drafts = data.baquetDrafts || {};
        delete drafts[phone];
        chrome.storage.local.set({ baquetDrafts: drafts });
    });
}

function restoreLocalDraft(phone, overlay) {
    if (!phone) return;
    chrome.storage.local.get(['baquetDrafts'], (data) => {
        const drafts = data.baquetDrafts || {};
        const d = drafts[phone];
        if (!d) return;

        // 2h TTL
        if (Date.now() - d.timestamp > 2 * 60 * 60 * 1000) {
            log('debug', `Draft for ${phone} expired.`);
            return;
        }

        log('info', `Restoring local draft for ${phone}`);
        const setVal = (id, val) => {
            const el = overlay.querySelector(id);
            if (el && val !== undefined) el.value = val;
        };

        setVal('#baquet-inp-nome', d.nome);
        setVal('#baquet-sel-etapa', d.etapa);
        setVal('#baquet-inp-notas', d.notas);
        setVal('#baquet-sel-local', d.local);
        setVal('#baquet-sel-ambiente', d.ambiente);
        setVal('#baquet-inp-orcamento', formatToBRL(d.orcamento));
        setVal('#baquet-inp-valor-recebido', formatToBRL(d.valor_recebido));
        setVal('#baquet-inp-saldo-devedor', formatToBRL(d.saldo_devedor));
        setVal('#baquet-inp-medidas', d.medidas);
        setVal('#baquet-inp-lista-materiais', d.lista_materiais);
        setVal('#baquet-inp-imagem-referencia', d.imagem_referencia);
        setVal('#baquet-inp-data', d.data_entrega);
        setVal('#baquet-inp-data-visita', d.data_visita);
        setVal('#baquet-inp-data-instalacao', d.data_instalacao);
        setVal('#baquet-inp-endereco', d.endereco);

        if (d.servicos) {
            d.servicos.split(',').forEach(s => {
                const cb = overlay.querySelector(`input[name="servico"][value="${s.trim()}"]`);
                if (cb) cb.checked = true;
            });
        }
        if (d.etiquetas) {
            d.etiquetas.split(',').forEach(e => {
                const cb = overlay.querySelector(`input[name="etiqueta"][value="${e.trim()}"]`);
                if (cb) cb.checked = true;
            });
        }
    });
}

// ---------------------------------------------------
// WHATSAPP EXTRACTION
// ---------------------------------------------------

function extractPhoneFromRightDrawer() {
    // 1. Busca containers específicos do WhatsApp Web moderno
    const drawer = document.querySelector('[data-testid="contact-info-drawer"]') || 
                   document.querySelector('[data-testid="drawer-right"]') ||
                   document.querySelector('section') || 
                   document.querySelector('#right-col');
    
    if (!drawer) return '';

    // 2. Estratégia A: Buscar por elementos que o WhatsApp marca como copiáveis (contêm o número limpo)
    const copyableElements = drawer.querySelectorAll('[data-copyable-text], .copyable-text');
    for (let el of copyableElements) {
        const text = el.getAttribute('data-copyable-text') || el.innerText || '';
        const d = digitsOnly(text);
        // Números internacionais variam de 10 a 15 dígitos
        if (d.length >= 10 && d.length <= 15) {
            log('debug', `Telefone detectado via seletor copyable: ${d}`);
            return d;
        }
    }

    // 3. Estratégia B: Regex agressivo no texto bruto do painel
    const rawText = drawer.innerText || '';
    // Padrão que aceita +, espaços, parênteses e hifens, com 8 a 15 dígitos
    const matches = rawText.match(/\+?(\d[\s\-\(\)]?){8,18}/g);
    
    if (!matches) return '';

    let best = '';
    let bestScore = 0;

    matches.forEach(m => {
        const d = digitsOnly(m);
        // Filtro: Telefone real geralmente tem entre 10 e 14 dígitos (incluindo DDI/DDD)
        if (d.length >= 10 && d.length <= 15) {
            let score = d.length;
            if (m.includes('+')) score += 50; 
            if (d.startsWith('55')) score += 20;
            
            // Penalizar números que parecem ser apenas datas ou IDs internos (muito curtos ou sem +)
            if (score > bestScore) {
                bestScore = score;
                best = d;
            }
        }
    });

    if (best) log('info', `Scanner de Painel encontrou: ${best}`);
    return best;
}

function guessInitialPhoneAndName() {
    let phone = '';
    let name = '';
    
    // ESTRATÉGIA 1: Foco Absoluto no Painel Lateral Direito (Dados do Contato)
    const drawer = document.querySelector('[data-testid="contact-info-drawer"]') || 
                   document.querySelector('[data-testid="drawer-right"]') ||
                   document.querySelector('section[role="region"]');
    
    if (drawer) {
        log('debug', 'Painel lateral encontrado. Buscando dados...');
        
        // 1.1 Buscar Telefone no Painel
        let copyables = drawer.querySelectorAll('[data-copyable-text], .copyable-text');
        for (let el of copyables) {
            let text = el.getAttribute('data-copyable-text') || el.innerText || '';
            let d = digitsOnly(text);
            if (d.length >= 10 && d.length <= 15) {
                phone = '+' + d;
                break;
            }
        }

        // 1.1b Fallback agressivo com regex caso as classes sumam
        if (!phone) {
            let rawText = drawer.innerText || '';
            let matches = rawText.match(/\+?(\d[\s\-\(\)]?){8,18}/g);
            if (matches) {
                matches.forEach(m => {
                    let d = digitsOnly(m);
                    if (d.length >= 10 && d.length <= 15 && (!phone || (m.includes('+') && d.length > phone.length))) {
                        phone = '+' + d;
                    }
                });
            }
        }
        
        // 1.2 Buscar Nome no Painel (ignorar o próprio telefone)
        // O WhatsApp moderno usa span[dir="auto"] e h2 para nomes.
        const nameEls = drawer.querySelectorAll('h2, span[dir="auto"].copyable-text, h2 span[dir="auto"]');
        for (let el of nameEls) {
            const t = el.innerText.trim();
            // Ignorar textos inúteis ou o próprio telefone
            if (t && t.length > 1 && !/^\+?\d/.test(t) && !t.includes('Dados do') && !t.includes('Grupo')) {
                name = t;
                log('debug', `Nome via Drawer: ${name}`);
                break;
            }
        }
    }

    // ESTRATÉGIA 2: Fallback para o Cabeçalho Principal (apenas se o painel lateral estiver ausente ou falhar)
    if (!phone || !name) {
        const mainHeader = document.querySelector('#main header') || document.querySelector('[data-testid="conversation-info-header"]');
        if (mainHeader) {
            // Busca nome
            if (!name) {
                const nameEl = mainHeader.querySelector('span[dir="auto"]');
                const t = nameEl?.innerText?.trim();
                if (t && !/^\+?\d/.test(t)) {
                    name = t;
                    log('debug', `Nome via Header: ${name}`);
                }
            }
            
            // Busca telefone via imagem (JID)
            if (!phone) {
                const imgContainer = mainHeader.querySelector('div[role="button"]');
                const possibleJid = imgContainer?.getAttribute('data-id') || mainHeader.getAttribute('data-id');
                if (possibleJid && (possibleJid.includes('@c.us') || possibleJid.includes('@s.whatsapp.net'))) {
                    phone = '+' + digitsOnly(possibleJid.split('@')[0]);
                    log('debug', `Telefone via Header JID: ${phone}`);
                }
            }
        }
    }

    // Normalização Final
    if (!name) name = 'Sem Nome (Novo Lead)';
    if (phone && !phone.startsWith('+')) phone = '+' + phone;

    return { name, phone };
}

// ---------------------------------------------------
// UI & MODAL
// ---------------------------------------------------

function readFormPayload(overlay) {
    const getVal = (id) => overlay.querySelector(id)?.value?.trim() || '';
    const getCsv = (name) => Array.from(overlay.querySelectorAll(`input[name="${name}"]:checked`)).map(cb => cb.value).join(',');

    return {
        atendente: getVal('#baquet-inp-atendente') || 'Desconhecido',
        nome: getVal('#baquet-inp-nome') || 'Sem Nome',
        telefone: getVal('#baquet-inp-tel'),
        notas: getVal('#baquet-inp-notas'),
        local: getVal('#baquet-sel-local'),
        ambiente: getVal('#baquet-sel-ambiente'),
        data_entrega: getVal('#baquet-inp-data'),
        orcamento: unformatFromBRL(getVal('#baquet-inp-orcamento')),
        servicos: getCsv('servico'),
        medidas: getVal('#baquet-inp-medidas'),
        etiquetas: getCsv('etiqueta'),
        etapa: getVal('#baquet-sel-etapa'),
        valor_recebido: unformatFromBRL(getVal('#baquet-inp-valor-recebido')),
        saldo_devedor: unformatFromBRL(getVal('#baquet-inp-saldo-devedor')),
        lista_materiais: getVal('#baquet-inp-lista-materiais'),
        imagem_referencia: getVal('#baquet-inp-imagem-referencia'),
        data_visita: getVal('#baquet-inp-data-visita'),
        data_instalacao: getVal('#baquet-inp-data-instalacao'),
        endereco: getVal('#baquet-inp-endereco')
    };
}

function openFullLeadModal(initialId = null) {
    const existing = document.getElementById('baquet-crm-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'baquet-crm-modal-overlay';
    overlay.innerHTML = `
<div class="baquet-crm-modal baquet-crm-modal-wide" role="dialog" aria-modal="true">
  <div id="baquet-loading-overlay" class="baquet-loading-overlay baquet-hidden">
    <div class="baquet-spinner"></div>
    <p id="baquet-loading-text">Buscando dados no CRM...</p>
  </div>
  <div class="baquet-crm-modal-top">
    <div class="baquet-header-row">
        <h2>Baquet CRM & ERP <span style="font-size:11px;color:#8696a0;font-weight:normal;margin-left:8px;">v6.0</span></h2>
        <div style="display:flex; gap:10px; align-items:center;">
            <input type="text" id="baquet-inp-atendente" class="baquet-crm-input" placeholder="Seu Nome (Vendedor)" style="width: 140px; font-size: 12px; padding: 4px;" title="Seu nome para registrar quem adicionou o lead" />
            <button id="baquet-btn-diag" class="baquet-diag-btn" title="Ver logs de diagnóstico">⚙️</button>
        </div>
    </div>
    <p class="baquet-crm-hint">O rascunho é salvo automaticamente localmente.</p>
    <p id="baquet-banner" class="baquet-crm-banner baquet-hidden"></p>
    
    <div class="baquet-tabs">
      <button class="baquet-tab-btn active" data-tab="tab-vendas">Vendas & Contato</button>
      <button class="baquet-tab-btn" data-tab="tab-producao">Produção & Financeiro</button>
    </div>
  </div>

  <div class="baquet-crm-scroll">
    <div id="tab-vendas" class="baquet-tab-content">
      <div class="baquet-crm-grid2">
        <div>
          <label class="baquet-crm-label">Nome / projeto</label>
          <input type="text" id="baquet-inp-nome" class="baquet-crm-input" value="" />
        </div>
        <div>
          <label class="baquet-crm-label">Estágio do Funil</label>
          <select id="baquet-sel-etapa" class="baquet-crm-input">
            <option value="Novo lead">Novo lead</option>
            <option value="Negociação">Negociação</option>
            <option value="Envio de Proposta">Envio de Proposta</option>
            <option value="Fechado">Fechado</option>
            <option value="Compras">Compras</option>
            <option value="Produção">Produção</option>
            <option value="Entregue">Entregue</option>
          </select>
        </div>
      </div>

      <div class="baquet-row-tel">
        <div style="flex:1">
          <label class="baquet-crm-label">Telefone</label>
          <input type="text" id="baquet-inp-tel" class="baquet-crm-input" placeholder="+55..." />
        </div>
        <button type="button" id="baquet-btn-refresh-wa" class="baquet-crm-btn baquet-crm-btn-muted baquet-btn-refresh">🔄 Ler Chat</button>
      </div>

      <label class="baquet-crm-label">Notas Rápidas</label>
      <textarea id="baquet-inp-notas" class="baquet-crm-textarea" rows="2" placeholder="Opcional"></textarea>
      
      <label class="baquet-crm-label">Serviços Orçados</label>
      <div class="baquet-chk-grid">
        <label class="baquet-chk"><input type="checkbox" name="servico" value="Vertical"> Vertical</label>
        <label class="baquet-chk"><input type="checkbox" name="servico" value="Vasos"> Vasos</label>
        <label class="baquet-chk"><input type="checkbox" name="servico" value="Manutenção"> Manutenção</label>
        <label class="baquet-chk"><input type="checkbox" name="servico" value="Paisagismo"> Paisagismo</label>
        <label class="baquet-chk"><input type="checkbox" name="servico" value="Plantas"> Plantas</label>
      </div>

      <label class="baquet-crm-label">Público / Etiquetas</label>
      <div class="baquet-chk-grid">
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Arquiteto"> Arquiteto</label>
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Construtora"> Construtora</label>
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Fornecedor"> Fornecedor</label>
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Tem projeto"> Tem projeto</label>
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Lead importante"> Lead importante</label>
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Residencial"> Residencial</label>
        <label class="baquet-chk"><input type="checkbox" name="etiqueta" value="Comercial"> Comercial</label>
      </div>
    </div>

    <div id="tab-producao" class="baquet-tab-content" style="display: none;">
      <div class="baquet-crm-grid2">
        <div>
          <label class="baquet-crm-label">Valor Total (R$)</label>
          <input type="text" id="baquet-inp-orcamento" class="baquet-crm-input" placeholder="R$ 0,00" />
        </div>
        <div>
          <label class="baquet-crm-label">Sinal / Recebido (R$)</label>
          <input type="text" id="baquet-inp-valor-recebido" class="baquet-crm-input" placeholder="R$ 0,00" />
        </div>
        <div>
          <label class="baquet-crm-label">Saldo Devedor (R$)</label>
          <input type="text" id="baquet-inp-saldo-devedor" class="baquet-crm-input" placeholder="R$ 0,00" readonly style="background: rgba(15,23,42,.85); color:#e9edef;" />
        </div>
        <div>
          <label class="baquet-crm-label">Data Entrega (Provisória)</label>
          <input type="date" id="baquet-inp-data" class="baquet-crm-input" />
        </div>
      </div>

      <div class="baquet-crm-grid2">
        <div>
          <label class="baquet-crm-label">Local</label>
          <select id="baquet-sel-local" class="baquet-crm-input">
            <option value="">-- Selecione --</option>
            <option value="Em obras">Em obras</option>
            <option value="Pronto para instalação">Pronto para instalação</option>
          </select>
        </div>
        <div>
          <label class="baquet-crm-label">Ambiente</label>
          <select id="baquet-sel-ambiente" class="baquet-crm-input">
            <option value="">-- Selecione --</option>
            <option value="Externo">Externo</option>
            <option value="Interno">Interno</option>
            <option value="Ambos">Ambos</option>
          </select>
        </div>
      </div>

      <div class="baquet-section-divider" style="border-top: 1px solid #2a3942; margin: 16px 0 12px; position: relative;">
        <span style="position: absolute; top: -9px; left: 12px; background: #111b21; padding: 0 8px; font-size: 11px; color: #10b981; font-weight: 600; letter-spacing: 0.5px;">📅 AGENDA & LOGÍSTICA</span>
      </div>

      <label class="baquet-crm-label">📍 Endereço Completo</label>
      <input type="text" id="baquet-inp-endereco" class="baquet-crm-input" placeholder="Rua, nº, bairro, cidade — abre no Maps" />

      <div class="baquet-crm-grid2">
        <div>
          <label class="baquet-crm-label" style="color: #86efac;">🟢 Visita Técnica</label>
          <input type="datetime-local" id="baquet-inp-data-visita" class="baquet-crm-input" />
        </div>
        <div>
          <label class="baquet-crm-label" style="color: #22c55e;">🟩 Instalação</label>
          <input type="datetime-local" id="baquet-inp-data-instalacao" class="baquet-crm-input" />
        </div>
      </div>

      <div class="baquet-section-divider" style="border-top: 1px solid #2a3942; margin: 16px 0 12px; position: relative;">
        <span style="position: absolute; top: -9px; left: 12px; background: #111b21; padding: 0 8px; font-size: 11px; color: #8696a0; font-weight: 600; letter-spacing: 0.5px;">📐 DETALHES DO PROJETO</span>
      </div>

      <label class="baquet-crm-label">Medidas Específicas</label>
      <textarea id="baquet-inp-medidas" class="baquet-crm-textarea" rows="2" placeholder="Ex.: parede 3m × 2m…"></textarea>
      
      <label class="baquet-crm-label">🛒 Lista de Materiais</label>
      <textarea id="baquet-inp-lista-materiais" class="baquet-crm-textarea" rows="2"></textarea>
      
      <label class="baquet-crm-label">Imagem Referência (Link)</label>
      <input type="url" id="baquet-inp-imagem-referencia" class="baquet-crm-input" />
    </div>
  </div>

  <div class="baquet-crm-modal-actions">
    <label class="baquet-inline-chk"><input type="checkbox" id="baquet-chk-open-crm" /> Abrir painel ao salvar</label>
    <div class="baquet-actions-row">
      <button type="button" id="baquet-btn-close" class="baquet-crm-btn baquet-crm-btn-muted">Fechar</button>
      <button type="button" id="baquet-btn-save-draft" class="baquet-crm-btn baquet-crm-btn-muted baquet-hidden">Salvar Alterações</button>
      <button type="button" id="baquet-btn-create" class="baquet-crm-btn baquet-crm-btn-primary">Criar Lead</button>
    </div>
  </div>
</div>`;

    document.body.appendChild(overlay);

    // Variáveis do formulário
    const inpNome = overlay.querySelector('#baquet-inp-nome');
    const inpTel = overlay.querySelector('#baquet-inp-tel');
    
    // UI ELEMENTS
    const banner = overlay.querySelector('#baquet-banner');
    const loader = overlay.querySelector('#baquet-loading-overlay');
    const loadingText = overlay.querySelector('#baquet-loading-text');
    const btnCreate = overlay.querySelector('#baquet-btn-create');
    const btnSave = overlay.querySelector('#baquet-btn-save-draft');

    function setBanner(text, isError) {
        banner.textContent = text;
        banner.className = `baquet-crm-banner ${isError ? 'baquet-banner-err' : 'baquet-banner-ok'}`;
        banner.classList.toggle('baquet-hidden', !text);
    }

    function setLoading(isLoading, text = 'Buscando...') {
        modalState.loading = isLoading;
        loadingText.textContent = text;
        loader.classList.toggle('baquet-hidden', !isLoading);
        btnCreate.disabled = isLoading;
        btnSave.disabled = isLoading;
    }

    // ATENDENTE STORAGE
    const inpAtendente = overlay.querySelector('#baquet-inp-atendente');
    chrome.storage.local.get(['baquetAtendente'], (data) => {
        if(data.baquetAtendente) inpAtendente.value = data.baquetAtendente;
    });
    inpAtendente.addEventListener('change', (e) => {
        chrome.storage.local.set({ baquetAtendente: e.target.value.trim() });
    });

    // TABS
    overlay.querySelectorAll('.baquet-tab-btn').forEach(btn => {
        btn.onclick = () => {
            overlay.querySelectorAll('.baquet-tab-btn').forEach(b => b.classList.remove('active'));
            overlay.querySelectorAll('.baquet-tab-content').forEach(c => c.style.display = 'none');
            btn.classList.add('active');
            overlay.querySelector('#' + btn.dataset.tab).style.display = 'block';
            modalState.activeTab = btn.dataset.tab;
        };
    });

    // AUTO-CALC
    const calc = () => {
        const total = parseFloat(unformatFromBRL(overlay.querySelector('#baquet-inp-orcamento')?.value)) || 0;
        const sub = parseFloat(unformatFromBRL(overlay.querySelector('#baquet-inp-valor-recebido')?.value)) || 0;
        const out = overlay.querySelector('#baquet-inp-saldo-devedor');
        if (out) out.value = formatToBRL(total - sub);
    };
    overlay.querySelector('#baquet-inp-orcamento').onblur = (e) => { e.target.value = formatToBRL(e.target.value); calc(); };
    overlay.querySelector('#baquet-inp-valor-recebido').onblur = (e) => { e.target.value = formatToBRL(e.target.value); calc(); };

    // ACTIONS
    overlay.querySelector('#baquet-btn-close').onclick = () => overlay.remove();
    
    // AUTO-SAVE DRAFTS
    overlay.oninput = () => {
        const p = readFormPayload(overlay);
        if (p.telefone) saveLocalDraft(digitsOnly(p.telefone), p);
    };

    // DIAGNOSTIC
    overlay.querySelector('#baquet-btn-diag').onclick = () => {
        chrome.runtime.sendMessage({ action: 'get_logs' }, (res) => {
            alert("Últimos Logs:\n" + (res?.logs?.join('\n') || "Sem logs."));
        });
    };

    overlay.querySelector('#baquet-btn-refresh-wa').onclick = () => {
        const { name, phone } = guessInitialPhoneAndName();
        overlay.querySelector('#baquet-inp-nome').value = name;
        overlay.querySelector('#baquet-inp-tel').value = phone;
        if (phone) fetchLead(phone);
    };

    function fetchLead(phone) {
        if (!phone) return;
        setLoading(true, "Verificando lead no CRM...");
        
        const safety = setTimeout(() => {
            if (modalState.loading) {
                log('warn', 'Fetch timeout. Releasing UI.');
                setLoading(false);
                setBanner('O servidor demorou a responder. Usando rascunho.', true);
            }
        }, modalState.safetyTimeout);

        chrome.runtime.sendMessage({ action: 'get_lead_by_phone', telefone: phone }, (res) => {
            clearTimeout(safety);
            setLoading(false);

            if (chrome.runtime.lastError) {
                log('error', `Runtime error: ${chrome.runtime.lastError.message}`);
                setBanner('Erro de conexão com a extensão.', true);
                return;
            }

            if (res && res.status === 'success' && res.data) {
                const d = res.data;
                const leadId = d.id || d.ID || d.Id || Object.values(d)[0];
                
                log('info', `Lead reconhecido! ID: ${leadId}`);
                modalState.leadId = leadId;
                
                // Populate fields
                const update = (id, val, isMoney = false) => {
                    const el = overlay.querySelector(id);
                    if (el && document.activeElement !== el) {
                        el.value = isMoney ? formatToBRL(val) : (val || '');
                    }
                };

                update('#baquet-inp-nome', d.nome);
                update('#baquet-sel-etapa', d.etapa || 'Novo lead');
                update('#baquet-inp-notas', d.notas);
                update('#baquet-sel-local', d.local);
                update('#baquet-sel-ambiente', d.ambiente);
                update('#baquet-inp-orcamento', d.orcamento, true);
                update('#baquet-inp-valor-recebido', d.valorrecebido, true);
                update('#baquet-inp-saldo-devedor', d.saldodevedor, true);
                update('#baquet-inp-medidas', d.medidas);
                update('#baquet-inp-lista-materiais', d.listamateriais);
                update('#baquet-inp-imagem-referencia', d.imagemreferencia);

                if (d.servicos) {
                    overlay.querySelectorAll('input[name="servico"]').forEach(cb => cb.checked = false);
                    d.servicos.split(',').forEach(s => {
                        const cb = overlay.querySelector(`input[name="servico"][value="${s.trim()}"]`);
                        if (cb) cb.checked = true;
                    });
                }

                if (d.etiquetas) {
                    overlay.querySelectorAll('input[name="etiqueta"]').forEach(cb => cb.checked = false);
                    d.etiquetas.split(',').forEach(e => {
                        const cb = overlay.querySelector(`input[name="etiqueta"][value="${e.trim()}"]`);
                        if (cb) cb.checked = true;
                    });
                }
                
                if (d.dataentrega) {
                    const dt = d.dataentrega.includes('T') ? d.dataentrega.split('T')[0] : d.dataentrega;
                    update('#baquet-inp-data', dt);
                }

                // Novos campos de agenda
                if (d['data de visita'] || d.datadevisita || d.data_visita) {
                    const dv = d['data de visita'] || d.datadevisita || d.data_visita || '';
                    update('#baquet-inp-data-visita', String(dv).replace(' ', 'T').substring(0, 16));
                }
                if (d['data de instalação'] || d['data de instalacao'] || d.datadeinstalacao || d.data_instalacao) {
                    const di = d['data de instalação'] || d['data de instalacao'] || d.datadeinstalacao || d.data_instalacao || '';
                    update('#baquet-inp-data-instalacao', String(di).replace(' ', 'T').substring(0, 16));
                }
                if (d['endereço'] || d.endereco) {
                    update('#baquet-inp-endereco', d['endereço'] || d.endereco);
                }

                btnCreate.classList.add('baquet-hidden');
                btnSave.classList.remove('baquet-hidden');
                setBanner(`Lead carregado: ${d.etapa || 'Sem etapa'}`, false);
            } else {
                const errorMsg = res?.error || 'Lead não encontrado no banco.';
                log('info', `Reconhecimento: ${errorMsg}`);
                modalState.leadId = null;
                btnCreate.classList.remove('baquet-hidden');
                btnSave.classList.add('baquet-hidden');
                
                // Se o rascunho já preencheu algo, não sobrescrever banner com "não encontrado"
                if (!banner.textContent.includes('Restoring local draft')) {
                    setBanner('Novo lead detectado.', false);
                }
            }
        });
    }

    btnCreate.onclick = () => {
        const payload = readFormPayload(overlay);
        if (!digitsOnly(payload.telefone)) return alert('Telefone inválido');
        
        setLoading(true, "Criando lead no banco...");
        
        // Timeout de segurança para a criação
        const createTimeout = setTimeout(() => {
            if (modalState.loading) {
                setLoading(false);
                setBanner('Erro: A criação do lead demorou demais. Verifique a planilha.', true);
            }
        }, 20000);

        chrome.runtime.sendMessage({ action: 'import_lead', ...payload, openCrm: overlay.querySelector('#baquet-chk-open-crm').checked }, (res) => {
            clearTimeout(createTimeout);
            setLoading(false);
            
            // "duplicate" significa que o backend negou a criação, pois já existia, mas o processo deu certo!
            if (res?.ok || res?.status === 'success' || res?.duplicate) {
                clearLocalDraft(digitsOnly(payload.telefone));
                
                if (res.duplicate) {
                    setBanner('⚠️ Lead já existia na planilha. Dados atualizados.', false);
                } else {
                    setBanner('✅ Lead criado com sucesso!', false);
                }
                
                if (!overlay.querySelector('#baquet-chk-open-crm').checked) {
                    modalState.leadId = res.id;
                    btnCreate.classList.add('baquet-hidden');
                    btnSave.classList.remove('baquet-hidden');
                } else {
                    setTimeout(() => overlay.remove(), 1500);
                }
            } else {
                setBanner(res?.error || 'Falha ao criar lead. Verifique sua conexão.', true);
            }
        });
    };

    btnSave.onclick = () => {
        const payload = readFormPayload(overlay);
        setLoading(true, "Salvando...");
        chrome.runtime.sendMessage({ action: 'update_lead', id: modalState.leadId, ...payload }, (res) => {
            setLoading(false);
            if (res?.ok) {
                clearLocalDraft(digitsOnly(payload.telefone));
                setBanner('Alterações salvas na planilha.', false);
            } else {
                setBanner(res?.error || 'Erro ao salvar', true);
            }
        });
    };

    // STARTUP COM RETRY AUTOMÁTICO PARA LAZY LOAD DO WHATSAPP
    let attempts = 0;
    const maxAttempts = 4;
    
    function tryInitGuess() {
        attempts++;
        const { name, phone } = guessInitialPhoneAndName();
        
        if (phone) {
            log('debug', `Dados encontrados na tentativa ${attempts}: ${phone}`);
            inpNome.value = name === 'Sem Nome (Novo Lead)' ? '' : name;
            inpTel.value = phone;
            restoreLocalDraft(phone, overlay);
            fetchLead(phone);
        } else if (attempts < maxAttempts) {
            log('debug', `Sem telefone na tentativa ${attempts}. Aguardando lazy load...`);
            setTimeout(tryInitGuess, 600); // Tenta novamente
        } else {
            // Desistiu. Mostra vazio e deixa o usuário clicar em Ler Chat.
            log('warn', 'Desistiu de buscar automaticamente o número.');
            inpNome.value = '';
            inpTel.value = '';
        }
    }
    
    tryInitGuess();
}

function criarBotao() {
    if (document.getElementById('btn-baquet-crm')) return;
    const header = document.querySelector('#main header');
    if (!header) return;
    const container = header.querySelector('div:last-child');
    if (!container) return;

    const btn = document.createElement('button');
    btn.id = 'btn-baquet-crm';
    btn.innerHTML = '🎯 Enviar p/ CRM';
    btn.onclick = () => openFullLeadModal();
    container.prepend(btn);
}

setInterval(criarBotao, 2000);
