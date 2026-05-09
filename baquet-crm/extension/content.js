// Baquet CRM - Content Script - v5.0.0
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
    let name = 'Desconhecido';
    
    // 1. Título do Chat / Header
    const nameEl = document.querySelector('#main header span[dir="auto"]') || 
                   document.querySelector('[data-testid="conversation-info-header"] span[dir="auto"]');
    if (nameEl) {
        name = nameEl.innerText.trim();
    }

    // 2. Busca Cirúrgica por JID (@c.us) no Cabeçalho do Chat
    const mainHeader = document.querySelector('#main header') || document.querySelector('[data-testid="conversation-info-header"]');
    if (mainHeader) {
        const imgContainer = mainHeader.querySelector('div[role="button"]');
        const possibleJid = imgContainer?.getAttribute('data-id') || mainHeader.getAttribute('data-id');
        
        if (possibleJid && possibleJid.includes('@c.us')) {
            phone = digitsOnly(possibleJid.split('@')[0]);
            log('info', `JID detectado no cabeçalho: ${phone}`);
        }
    }

    // 3. Fallback: Painel Lateral Direito (Muito confiável)
    if (!phone) {
        phone = extractPhoneFromRightDrawer();
    }

    // 4. Se o nome parece um telefone e ainda não temos o telefone, extrair dele
    if (!phone && /^\+?\d/.test(name)) {
        phone = digitsOnly(name);
    }

    // 5. Se o nome é igual ao telefone (ou parece um telefone), resetar para "Novo Lead"
    if (phone && (name.includes(phone) || /^\+?\d{10,}/.test(name.replace(/\D/g, '')))) {
        // Tenta pegar um nome real no painel lateral se disponível
        const panelName = document.querySelector('section h2 span[dir="auto"], section h2, [data-testid="contact-info-drawer"] h2')?.innerText?.trim();
        if (panelName && !/^\+?\d/.test(panelName)) {
            name = panelName;
        } else {
            name = 'Sem Nome (Novo Lead)';
        }
    }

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
        imagem_referencia: getVal('#baquet-inp-imagem-referencia')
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
        <h2>Baquet CRM & ERP</h2>
        <button id="baquet-btn-diag" class="baquet-diag-btn" title="Ver logs de diagnóstico">⚙️</button>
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
          <label class="baquet-crm-label">Data Entrega</label>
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

    // Initial Guess
    const { name, phone } = guessInitialPhoneAndName();
    overlay.querySelector('#baquet-inp-nome').value = name === 'Desconhecido' ? '' : name;
    overlay.querySelector('#baquet-inp-tel').value = phone;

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
        const total = parseFloat(unformatFromBRL(overlay.querySelector('#baquet-inp-orcamento').value)) || 0;
        const sub = parseFloat(unformatFromBRL(overlay.querySelector('#baquet-inp-valor-recebido').value)) || 0;
        overlay.querySelector('#baquet-inp-saldo-devedor').value = formatToBRL(total - sub);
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
        setLoading(true, "Verificando lead...");
        
        const safety = setTimeout(() => {
            if (modalState.loading) {
                log('warn', 'Fetch timeout. Releasing UI.');
                setLoading(false);
                setBanner('Timeout - Usando rascunho local.', true);
            }
        }, modalState.safetyTimeout);

        chrome.runtime.sendMessage({ action: 'get_lead_by_phone', telefone: phone }, (res) => {
            clearTimeout(safety);
            setLoading(false);

            if (chrome.runtime.lastError) {
                log('error', `Runtime error: ${chrome.runtime.lastError.message}`);
                setBanner('Erro de conexão. Tente F5.', true);
                return;
            }

            if (res?.status === 'success' && res.data) {
                const d = res.data;
                // Busca o ID em qualquer variação de caixa (id, ID, Id) ou como primeiro campo
                const leadId = d.id || d.ID || d.Id || Object.values(d)[0];
                
                log('info', `Lead found. ID detectado: ${leadId}`);
                modalState.leadId = leadId;
                
                // Populate fields
                const update = (id, val, isMoney = false) => {
                    const el = overlay.querySelector(id);
                    if (el && document.activeElement !== el) el.value = isMoney ? formatToBRL(val) : (val || '');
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

                // Checkboxes: Serviços Orçados
                if (d.servicos) {
                    overlay.querySelectorAll('input[name="servico"]').forEach(cb => cb.checked = false); // Reset
                    d.servicos.split(',').forEach(s => {
                        const cb = overlay.querySelector(`input[name="servico"][value="${s.trim()}"]`);
                        if (cb) cb.checked = true;
                    });
                }

                // Checkboxes: Etiquetas
                if (d.etiquetas) {
                    overlay.querySelectorAll('input[name="etiqueta"]').forEach(cb => cb.checked = false); // Reset
                    d.etiquetas.split(',').forEach(e => {
                        const cb = overlay.querySelector(`input[name="etiqueta"][value="${e.trim()}"]`);
                        if (cb) cb.checked = true;
                    });
                }
                
                if (d.dataentrega) {
                    const dt = d.dataentrega.includes('T') ? d.dataentrega.split('T')[0] : d.dataentrega;
                    update('#baquet-inp-data', dt);
                }

                btnCreate.classList.add('baquet-hidden');
                btnSave.classList.remove('baquet-hidden');
                setBanner('Lead carregado do CRM.', false);
            } else {
                log('info', 'Lead not found in cloud.');
                modalState.leadId = null;
                btnCreate.classList.remove('baquet-hidden');
                btnSave.classList.add('baquet-hidden');
            }
        });
    }

    btnCreate.onclick = () => {
        const payload = readFormPayload(overlay);
        if (!digitsOnly(payload.telefone)) return alert('Telefone inválido');
        
        setLoading(true, "Criando lead...");
        chrome.runtime.sendMessage({ action: 'import_lead', ...payload, openCrm: overlay.querySelector('#baquet-chk-open-crm').checked }, (res) => {
            setLoading(false);
            if (res?.ok) {
                clearLocalDraft(digitsOnly(payload.telefone));
                setBanner('Lead criado com sucesso!', false);
                if (res.duplicate) setBanner('Lead já existia. Atualizado.', false);
                if (!overlay.querySelector('#baquet-chk-open-crm').checked) {
                    modalState.leadId = res.id;
                    btnCreate.classList.add('baquet-hidden');
                    btnSave.classList.remove('baquet-hidden');
                } else {
                    overlay.remove();
                }
            } else {
                setBanner(res?.error || 'Erro ao criar', true);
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

    // STARTUP
    if (phone) {
        restoreLocalDraft(phone, overlay);
        fetchLead(phone);
    }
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
