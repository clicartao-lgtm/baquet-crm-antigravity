// Baquet CRM — App Logic v2.0
// Fases implementadas:
//   Fase 1: Novos campos + badges + alerta de prazo + valor por coluna
//   Fase 2: Auto-refresh (polling 45s + recebe push da extensão)
//   Fase 3: Deep link via ?open=<id> para abrir card direto

const API_URL = "https://script.google.com/macros/s/AKfycbwDVb2_w3OZVmjr8C20kfKk_lCNw0a33fsiqJmMBVfHffIs5b_4nw8s7Wcmz803n6a8/exec";

// Cores dos badges de serviço
const SERVICE_COLORS = {
    'Vertical':   { bg: '#14532d', color: '#4ade80', emoji: '🌿' },
    'Vasos':      { bg: '#1e3a5f', color: '#60a5fa', emoji: '🪴' },
    'Manutenção': { bg: '#451a03', color: '#fb923c', emoji: '🔧' },
    'Paisagismo': { bg: '#2d1b4e', color: '#c084fc', emoji: '🌸' },
    'Plantas':    { bg: '#14451a', color: '#86efac', emoji: '🌱' },
};

// Cores dos badges de etiqueta
const LABEL_COLORS = {
    'Arquiteto':       { bg: '#312e81', color: '#a5b4fc' },
    'Construtora':     { bg: '#1e3a5f', color: '#7dd3fc' },
    'Fornecedor':      { bg: '#431407', color: '#fdba74' },
    'Tem projeto':     { bg: '#134e4a', color: '#5eead4' },
    'Lead importante': { bg: '#713f12', color: '#fde68a' },
    'Residencial':     { bg: '#1f2937', color: '#d1d5db' },
    'Comercial':       { bg: '#1e1b4b', color: '#c7d2fe' },
};

/** Normaliza cabeçalho da planilha para comparação estável (acentos, espaços). */
function normSheetHeader(s) {
    return String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\s_-]/g, '');
}

/** Busca valor por nomes alternativos de coluna (exato com fallback controlado). */
function resolveSheetField(leadData, ...candidates) {
    if (!leadData || typeof leadData !== 'object') return '';
    const keys = Object.keys(leadData);
    const byNorm = new Map(keys.map((k) => [normSheetHeader(k), k]));
    for (const cand of candidates) {
        const orig = byNorm.get(normSheetHeader(cand));
        if (orig !== undefined) {
            const v = leadData[orig];
            if (v === null || v === undefined) return '';
            if (v instanceof Date) return v.toISOString().slice(0, 10);
            return String(v);
        }
    }
    // Fallback: inclui apenas quando não houve match exato
    for (const cand of candidates) {
        const n = normSheetHeader(cand);
        const orig = keys.find((k) => normSheetHeader(k).includes(n));
        if (orig !== undefined) {
            const v = leadData[orig];
            if (v === null || v === undefined) return '';
            if (v instanceof Date) return v.toISOString().slice(0, 10);
            return String(v);
        }
    }
    return '';
}

// ==========================================
// Variáveis e Lógica do Orçamento Híbrido (Fase 2)
// ==========================================
let globalConfig = {};
let globalFornecedores = [];
let currentBudgetItems = [];

async function loadConfigAndSuppliers() {
    try {
        const resConfig = await fetch(`${API_URL}?action=get_config`).then(r=>r.json());
        if (resConfig.status === 'success') globalConfig = resConfig.data;

        const resForn = await fetch(`${API_URL}?action=get_fornecedores`).then(r=>r.json());
        if (resForn.status === 'success') {
            globalFornecedores = resForn.data;
            const selectForn = document.getElementById('budget-item-supplier');
            if (selectForn) {
                selectForn.innerHTML = '<option value="">-- Avulso / S/ Fornecedor --</option>';
                globalFornecedores.forEach(f => {
                    selectForn.innerHTML += `<option value="${f.nome}">${f.nome} (${f.categoria})</option>`;
                });
            }
        }
    } catch (e) { console.error("Erro ao carregar configs:", e); }
}

document.addEventListener('DOMContentLoaded', () => {

    // ==========================================
    // 1. Drag & Drop (SortableJS)
    // ==========================================
    // Inicializa o arrastar e soltar (Kanban) APENAS em telas de PC (desativa totalmente no celular)
    if (window.innerWidth >= 1024) {
        document.querySelectorAll('.column-content').forEach(col => {
            new Sortable(col, {
                group: 'shared',
                animation: 150,
                ghostClass: 'sortable-ghost',
                dragClass: 'sortable-drag',
                onEnd: function (evt) {
                    if (evt.from !== evt.to) {
                        const newStage = evt.to.closest('.kanban-column').getAttribute('data-stage');
                        updateCardStage(evt.item.getAttribute('data-id'), newStage);
                        updateCountersAndValues();
                    }
                },
            });
        });
    }

    // ==========================================
    // 2. Elementos da UI
    // ==========================================
    const modal        = document.getElementById('modal-add');
    const modalEdit    = document.getElementById('modal-edit');
    const btnAdd       = document.getElementById('btn-add-lead');
    const btnClose     = document.getElementById('btn-close-modal');
    const btnCloseEdit = document.getElementById('btn-close-edit');
    const formAdd      = document.getElementById('form-add-lead');
    const formEdit     = document.getElementById('form-edit-lead');
    const btnDelete    = document.getElementById('btn-delete');
    const syncStatus   = document.getElementById('sync-status');

    function recalcEditSaldoDevedor() {
        const totEl = document.getElementById('edit-orcamento');
        const recEl = document.getElementById('edit-valor-recebido');
        const salEl = document.getElementById('edit-saldo-devedor');
        if (!totEl || !recEl || !salEl) return;
        const tot = parseFloat(totEl.value) || 0;
        const rec = parseFloat(recEl.value) || 0;
        salEl.value = (tot - rec).toFixed(2);
    }
    document.getElementById('edit-orcamento')?.addEventListener('input', recalcEditSaldoDevedor);
    document.getElementById('edit-valor-recebido')?.addEventListener('input', recalcEditSaldoDevedor);

    // ==========================================
    // Construtor de Orçamento (UI Logic)
    // ==========================================
    loadConfigAndSuppliers(); // Inicia o fetch na carga da página

    const btnAddBudget = document.getElementById('btn-add-budget-item');
    if (btnAddBudget) {
        btnAddBudget.addEventListener('click', () => {
            const name = document.getElementById('budget-item-name').value;
            const supplier = document.getElementById('budget-item-supplier').value;
            const qtd = parseFloat(document.getElementById('budget-item-qtd').value) || 1;
            const cost = parseFloat(document.getElementById('budget-item-cost').value) || 0;
            const price = parseFloat(document.getElementById('budget-item-price').value) || 0;

            if (!name) { alert('Digite o nome do item/serviço!'); return; }

            currentBudgetItems.push({
                id: Date.now().toString(),
                name: name,
                supplier: supplier,
                qtd: qtd,
                cost: cost,
                price: price
            });

            // Limpa form
            document.getElementById('budget-item-name').value = '';
            document.getElementById('budget-item-supplier').value = '';
            document.getElementById('budget-item-qtd').value = '1';
            document.getElementById('budget-item-cost').value = '';
            document.getElementById('budget-item-price').value = '';

            renderBudgetTable();
        });
    }

    window.removeBudgetItem = function(id) {
        currentBudgetItems = currentBudgetItems.filter(i => i.id !== id);
        renderBudgetTable();
    };

    window.renderBudgetTable = function() {
        const tbody = document.getElementById('budget-tbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        let totalCost = 0;
        let totalPrice = 0;

        currentBudgetItems.forEach(item => {
            const cTotal = item.cost * item.qtd;
            const pTotal = item.price * item.qtd;
            totalCost += cTotal;
            totalPrice += pTotal;

            tbody.innerHTML += `
                <tr style="border-bottom: 1px solid #e5e7eb;">
                    <td style="padding: 5px;">${item.name}</td>
                    <td style="padding: 5px;">${item.supplier || '-'}</td>
                    <td style="padding: 5px;">${item.qtd}</td>
                    <td style="padding: 5px; color: #dc2626;">R$ ${cTotal.toFixed(2)}</td>
                    <td style="padding: 5px; color: #10b981;">R$ ${pTotal.toFixed(2)}</td>
                    <td style="padding: 5px;">
                        <button type="button" onclick="removeBudgetItem('${item.id}')" style="background: none; border: none; color: #ef4444; cursor: pointer;">❌</button>
                    </td>
                </tr>
            `;
        });

        document.getElementById('budget-total-custo').textContent = `R$ ${totalCost.toFixed(2)}`;
        document.getElementById('budget-total-venda').textContent = `R$ ${totalPrice.toFixed(2)}`;
        document.getElementById('edit-json-orcamento').value = JSON.stringify(currentBudgetItems);
        document.getElementById('edit-orcamento').value = totalPrice.toFixed(2);
        recalcEditSaldoDevedor();
    }

    // Elementos Consolidação
    const modalConsol    = document.getElementById('modal-consolidacao');
    const btnConsol      = document.getElementById('btn-consolidation');
    const btnCloseConsol = document.getElementById('btn-close-consolidacao');

    // Controles do modal de adição
    btnAdd.addEventListener('click', () => modal.classList.remove('hidden'));
    btnClose.addEventListener('click', () => modal.classList.add('hidden'));
    btnCloseEdit.addEventListener('click', () => modalEdit.classList.add('hidden'));
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden'); });
    modalEdit.addEventListener('click', e => { if (e.target === modalEdit) modalEdit.classList.add('hidden'); });

    // Controles Modal Consolidação
    if (btnConsol) {
        btnConsol.addEventListener('click', () => {
            modalConsol.classList.remove('hidden');
            document.querySelector('.btn-tab-consol[data-tab="tab-compras"]').click();
        });
    }
    if (btnCloseConsol) btnCloseConsol.addEventListener('click', () => modalConsol.classList.add('hidden'));
    if (modalConsol) modalConsol.addEventListener('click', e => { if (e.target === modalConsol) modalConsol.classList.add('hidden'); });

    // Lógica das Abas do Modal Consolidação
    document.querySelectorAll('.btn-tab-consol').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.btn-tab-consol').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content-consol').forEach(c => c.style.display = 'none');
            btn.classList.add('active');
            const targetId = btn.getAttribute('data-tab');
            document.getElementById(targetId).style.display = 'block';

            if (targetId === 'tab-compras') gerarListaCompras();
        });
    });

    function gerarListaCompras() {
        const container = document.getElementById('lista-compras-container');
        container.innerHTML = '';
        let html = '';
        document.querySelectorAll('.kanban-column[data-stage="Compras"] .kanban-card').forEach(card => {
            const titulo = card.querySelector('.card-title').textContent;
            let materiais = card.getAttribute('data-lista-materiais') || '';
            materiais = materiais.trim() ? materiais.replace(/\n/g, '<br>') : '<i>Nenhum material listado</i>';
            html += `<div style="background:#fff; padding:10px; border-radius:6px; margin-bottom:10px; box-shadow:0 1px 3px rgba(0,0,0,0.1);">
                <strong style="color:#111b21;">${titulo}</strong>
                <p style="margin:5px 0 0; font-size:13px; color:#4b5563;">${materiais}</p>
            </div>`;
        });
        if (!html) html = '<p style="color:#6b7280; font-size:13px; text-align:center;">Nenhum projeto na coluna Compras no momento.</p>';
        container.innerHTML = html;
    }

    const btnGerarContatos = document.getElementById('btn-gerar-contatos');
    const txtContatos = document.getElementById('txt-consol-contatos');
    if (btnGerarContatos) {
        btnGerarContatos.addEventListener('click', () => {
            const etiqueta = document.getElementById('sel-consol-etiqueta').value;
            if (!etiqueta) {
                alert('Selecione uma etiqueta primeiro.');
                return;
            }
            let lista = [];
            document.querySelectorAll('.kanban-card').forEach(card => {
                const etiqCard = card.getAttribute('data-etiquetas') || '';
                if (etiqCard.split(',').map(e => e.trim()).includes(etiqueta)) {
                    const nome = card.querySelector('.card-title').textContent;
                    const tel = card.getAttribute('data-telefone') || '';
                    if (tel) lista.push(`${nome}\t${tel}`);
                }
            });
            if (lista.length === 0) {
                txtContatos.value = 'Nenhum contato encontrado com essa etiqueta.';
            } else {
                txtContatos.value = lista.join('\n');
            }
        });
    }

    const btnCopyContatos = document.getElementById('btn-copy-contatos');
    if (btnCopyContatos) {
        btnCopyContatos.addEventListener('click', async () => {
            if (!txtContatos.value || txtContatos.value.startsWith('Nenhum')) return;
            try {
                await navigator.clipboard.writeText(txtContatos.value);
                const originalText = btnCopyContatos.innerHTML;
                btnCopyContatos.innerHTML = '✅ Copiado!';
                setTimeout(() => btnCopyContatos.innerHTML = originalText, 2000);
            } catch (err) {
                alert('Erro ao copiar.');
            }
        });
    }

    // ==========================================
    // 3. Filtro por Etiqueta (barra superior)
    // ==========================================
    let activeFilter = '';

    document.querySelectorAll('.filter-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeFilter = chip.getAttribute('data-label');
            applyFilter();
        });
    });

    function applyFilter() {
        document.querySelectorAll('.kanban-card').forEach(card => {
            if (!activeFilter) {
                card.style.display = '';
            } else {
                const etiquetas = card.getAttribute('data-etiquetas') || '';
                const temEtiqueta = etiquetas.split(',').map(e => e.trim()).includes(activeFilter);
                card.style.display = temEtiqueta ? '' : 'none';
            }
        });
        updateCountersAndValues();
    }

    // Etiqueta personalizada: adiciona checkbox dinamicamente no modal
    document.getElementById('btn-add-label').addEventListener('click', () => {
        const input = document.getElementById('custom-label-input');
        const novaEtiqueta = input.value.trim();
        if (!novaEtiqueta) return;

        // Verifica se já existe
        const existe = document.querySelector(`input[name="etiqueta"][value="${novaEtiqueta}"]`);
        if (existe) {
            existe.checked = true;
            input.value = '';
            return;
        }

        // Cria novo checkbox
        const container = document.getElementById('label-checkboxes');
        const label = document.createElement('label');
        label.className = 'check-item check-label';
        label.innerHTML = `<input type="checkbox" name="etiqueta" value="${novaEtiqueta}" checked> <span>🏷️ ${novaEtiqueta}</span>`;
        container.appendChild(label);

        // Adiciona também na barra de filtro
        const filterBar = document.getElementById('filter-bar');
        const chip = document.createElement('button');
        chip.className = 'filter-chip';
        chip.setAttribute('data-label', novaEtiqueta);
        chip.textContent = `🏷️ ${novaEtiqueta}`;
        chip.addEventListener('click', () => {
            document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeFilter = novaEtiqueta;
            applyFilter();
        });
        filterBar.appendChild(chip);

        input.value = '';
    });

    // ==========================================
    // 3. Salvar Novo Lead (modal simples)
    // ==========================================
    formAdd.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btnSave = document.getElementById('btn-save');
        btnSave.textContent = 'Salvando...';
        btnSave.disabled = true;

        try {
            await fetch(API_URL, {
                method: 'POST', mode: 'no-cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'create',
                    nome:     document.getElementById('input-nome').value,
                    telefone: document.getElementById('input-telefone').value,
                    notas:    document.getElementById('input-notas').value,
                    etapa:    'Novo lead'
                })
            });
            modal.classList.add('hidden');
            formAdd.reset();
            await loadLeads();
        } catch (err) {
            console.error("Erro ao criar lead:", err);
            alert("Erro ao salvar. Verifique a conexão.");
        } finally {
            btnSave.textContent = 'Salvar Card';
            btnSave.disabled = false;
        }
    });

    // Helper: Reduz qualidade e tamanho da imagem antes do upload
    function resizeAndCompressImage(file, maxWidth, maxHeight, quality) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = event => {
                const img = new Image();
                img.src = event.target.result;
                img.onload = () => {
                    let width = img.width;
                    let height = img.height;
                    if (width > height) {
                        if (width > maxWidth) {
                            height *= maxWidth / width;
                            width = maxWidth;
                        }
                    } else {
                        if (height > maxHeight) {
                            width *= maxHeight / height;
                            height = maxHeight;
                        }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', quality)); // Converte para JPEG com qualidade menor
                };
                img.onerror = error => reject(error);
            };
            reader.onerror = error => reject(error);
        });
    }

    // ==========================================
    // 4. Salvar Edição Completa
    // ==========================================
    formEdit.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btnSaveEdit = document.getElementById('btn-save-edit');
        btnSaveEdit.textContent = 'Salvando...';
        btnSaveEdit.disabled = true;

        // Coleta serviços marcados
        const servicosSelecionados = Array.from(
            document.querySelectorAll('input[name="servico"]:checked')
        ).map(cb => cb.value).join(', ');

        // Coleta etiquetas marcadas
        const etiquetasSelecionadas = Array.from(
            document.querySelectorAll('input[name="etiqueta"]:checked')
        ).map(cb => cb.value).join(', ');

        try {
            let finalImageUrl = document.getElementById('edit-img-url').value;
            const fileInput = document.getElementById('edit-img-upload');

            // 1. Faz o upload da(s) imagem(ns) primeiro (se houver)
            if (fileInput && fileInput.files.length > 0) {
                const totalFiles = fileInput.files.length;
                let errorCount = 0;
                
                for (let i = 0; i < totalFiles; i++) {
                    btnSaveEdit.textContent = `Enviando Imagem ${i + 1} de ${totalFiles}...`;
                    try {
                        const file = fileInput.files[i];
                        const compressedBase64 = await resizeAndCompressImage(file, 1200, 1200, 0.75);
                        const base64Data = compressedBase64.split(',')[1];
                        const formData = new FormData();
                        formData.append('image', base64Data);
                        
                        const imgbbResponse = await fetch('https://api.imgbb.com/1/upload?key=ac53cb2e7b418d4f4e007525731664a9', {
                            method: 'POST',
                            body: formData
                        });
                        
                        const imgbbResult = await imgbbResponse.json();
                        if (imgbbResult.success) {
                            const newUrl = imgbbResult.data.url;
                            // Concatenar com vírgula para não quebrar o input text do HTML
                            finalImageUrl = finalImageUrl ? finalImageUrl + ', ' + newUrl : newUrl;
                            document.getElementById('edit-img-url').value = finalImageUrl;
                        } else {
                            console.error('ImgBB Error na img', i, imgbbResult);
                            errorCount++;
                        }
                        
                        // Delay de 1500ms para evitar Rate Limit e bloqueios da API gratuita na 3a imagem em diante
                        if (i < totalFiles - 1) await new Promise(r => setTimeout(r, 1500));
                        
                    } catch(e) {
                        console.error("Erro upload ImgBB img", i, e);
                        errorCount++;
                    }
                }
                
                if (errorCount > 0) {
                    alert(`Houve falha em ${errorCount} das ${totalFiles} imagens, pois o limite da API gratuita foi atingido. As fotos que não subiram precisarão ser adicionadas em uma nova tentativa. Prosseguindo com o salvamento...`);
                }
            }

            // 2. Salva todos os dados na Planilha
            btnSaveEdit.textContent = 'Salvando...';
            await fetch(API_URL, {
                method: 'POST', mode: 'no-cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action:       'update_data',
                    id:           document.getElementById('edit-id').value,
                    nome:         document.getElementById('edit-nome').value,
                    telefone:     document.getElementById('edit-telefone').value,
                    etapa:        document.getElementById('edit-etapa').value,
                    notas:        document.getElementById('edit-notas').value,
                    local:        document.getElementById('edit-local').value,
                    ambiente:     document.getElementById('edit-ambiente').value,
                    data_entrega: document.getElementById('edit-data-entrega').value,
                    orcamento:    document.getElementById('edit-orcamento').value,
                    json_orcamento: document.getElementById('edit-json-orcamento').value,
                    servicos:     servicosSelecionados,
                    medidas:      document.getElementById('edit-medidas').value,
                    etiquetas:    etiquetasSelecionadas,
                    valor_recebido: document.getElementById('edit-valor-recebido').value,
                    saldo_devedor: document.getElementById('edit-saldo-devedor').value,
                    imagem_referencia: finalImageUrl,
                    data_visita:  document.getElementById('edit-data-visita').value,
                    data_instalacao: document.getElementById('edit-data-instalacao').value,
                    endereco:     document.getElementById('edit-endereco').value
                })
            });

            modalEdit.classList.add('hidden');
            await loadLeads();
        } catch (err) {
            console.error("Erro ao editar lead:", err);
            alert("Erro ao salvar edição.");
        } finally {
            btnSaveEdit.textContent = 'Salvar Alterações';
            btnSaveEdit.disabled = false;
        }
    });

    // ==========================================
    // 5. Excluir Lead
    // ==========================================
    btnDelete.addEventListener('click', async () => {
        if (!confirm('Tem certeza que deseja excluir este card?')) return;
        btnDelete.textContent = 'Excluindo...';
        btnDelete.disabled = true;

        try {
            await fetch(API_URL, {
                method: 'POST', mode: 'no-cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'delete', id: document.getElementById('edit-id').value })
            });
            modalEdit.classList.add('hidden');
            await loadLeads();
        } catch (err) {
            console.error("Erro ao excluir:", err);
            alert("Erro ao excluir.");
        } finally {
            btnDelete.textContent = 'Excluir Card';
            btnDelete.disabled = false;
        }
    });

    // ==========================================
    // 6. Criar Elemento Visual do Card
    // ==========================================
    function createCardElement(leadData) {
        const template = document.getElementById('card-template');
        const clone    = template.content.cloneNode(true);
        const card     = clone.querySelector('.kanban-card');

        const id = resolveSheetField(leadData, 'ID', 'Id') || Object.values(leadData)[0];
        const nome =
            resolveSheetField(leadData, 'Nome', 'Nome / Projeto', 'Cliente', 'Projeto') || 'Sem nome';
        const telefone =
            resolveSheetField(leadData, 'Telefone', 'Celular', 'Phone', 'WhatsApp') || '';
        const notas = resolveSheetField(
            leadData,
            'Notas',
            'Notas e Histórico',
            'Notas e Historico',
            'Nota',
            'Observações',
            'Historico'
        );
        const local = resolveSheetField(leadData, 'Local', 'Status do Local', 'Status Local');
        const ambiente = resolveSheetField(leadData, 'Ambiente');
        const dataEntrega = resolveSheetField(
            leadData,
            'Data Entrega',
            'DataEntrega',
            'Data_Prevista',
            'Data prevista para entrega'
        );
        const orcamento = resolveSheetField(leadData, 'Orçamento', 'Orcamento', 'Valor', 'Budget');
        const servicos = resolveSheetField(leadData, 'Serviços', 'Servicos', 'Serviço');
        const etiquetas = resolveSheetField(leadData, 'Etiquetas', 'Etiqueta', 'Tags');
        const medidas = resolveSheetField(leadData, 'Medidas', 'Medida');
        const dataCriacao = resolveSheetField(leadData, 'Data', 'Criado em', 'Data criação');
        const etapa =
            resolveSheetField(leadData, 'Etapa', 'Fase', 'Status', 'Estágio') || 'Novo lead';
        const valorRecebido = resolveSheetField(
            leadData,
            'Valor Recebido',
            'ValorRecebido',
            'Valor_recebido'
        );
        const saldoDevedor = resolveSheetField(
            leadData,
            'Saldo Devedor',
            'SaldoDevedor',
            'Saldo_devedor'
        );
        const listaMateriais = resolveSheetField(
            leadData,
            'Lista Materiais',
            'ListaMateriais',
            'Lista_materiais',
            'Materiais'
        );
        const imagemReferencia = resolveSheetField(
            leadData,
            'Imagem Referencia',
            'ImagemReferencia',
            'Imagem_referencia',
            'Imagem Referência',
            'Link Imagem',
            'Foto',
            'Imagem',
            'Anexo'
        );
        const jsonOrcamento = resolveSheetField(leadData, 'json_orcamento', 'JSON_Orcamento', 'JSON Orcamento');
        const atendente = resolveSheetField(leadData, 'Atendente', 'Origem');
        const dataVisita = resolveSheetField(leadData, 'data_visita', 'Data de Visita', 'datadevisita', 'Data Visita');
        const dataInstalacao = resolveSheetField(leadData, 'data_instalacao', 'Data de Instalação', 'datadeinstalacao', 'Data Instalacao');
        const endereco = resolveSheetField(leadData, 'endereco', 'Endereço', 'Endereco');

        card.setAttribute('data-id', id);
        card.setAttribute('data-etapa', etapa);
        card.setAttribute('data-orcamento', orcamento);
        card.setAttribute('data-servicos', servicos);
        card.setAttribute('data-local', local);
        card.setAttribute('data-ambiente', ambiente);
        card.setAttribute('data-data-entrega', dataEntrega);
        card.setAttribute('data-notas', notas);
        card.setAttribute('data-medidas', medidas);
        card.setAttribute('data-telefone', telefone);
        card.setAttribute('data-etiquetas', etiquetas);
        card.setAttribute('data-valor-recebido', valorRecebido);
        card.setAttribute('data-saldo-devedor', saldoDevedor);
        card.setAttribute('data-lista-materiais', listaMateriais);
        card.setAttribute('data-imagem-referencia', imagemReferencia);
        card.setAttribute('data-json-orcamento', jsonOrcamento);
        card.setAttribute('data-data-visita', dataVisita);
        card.setAttribute('data-data-instalacao', dataInstalacao);
        card.setAttribute('data-endereco', endereco);

        card.querySelector('.card-title').textContent = nome;
        card.querySelector('.card-phone').textContent = telefone;

        // Badge de Alerta Financeiro
        const alertBadge = card.querySelector('#alert-badge');
        if (alertBadge) {
            if (parseFloat(saldoDevedor) > 0 && (etapa === 'Produção' || etapa === 'Entregue' || etapa === 'Fechado' || etapa === 'Compras')) {
                alertBadge.style.display = 'block';
                alertBadge.textContent = `Pendência: R$ ${saldoDevedor}`;
            } else {
                alertBadge.style.display = 'none';
            }
        }

        // Nota truncada
        const notasEl = card.querySelector('.card-notes');
        notasEl.textContent = notas ? notas.substring(0, 60) + (notas.length > 60 ? '…' : '') : '';

        // Atendente
        if (atendente && atendente !== 'Desconhecido') {
            const atEl = card.querySelector('.card-atendente');
            if (atEl) atEl.textContent = `👤 ${atendente}`;
        }

        // Badges de serviços
        const tagsEl = card.querySelector('.card-tags');
        if (servicos) {
            servicos.split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
                const c = SERVICE_COLORS[s] || { bg: '#374151', color: '#9ca3af', emoji: '📌' };
                const tag = document.createElement('span');
                tag.className = 'service-badge';
                tag.style.cssText = `background:${c.bg};color:${c.color}`;
                tag.textContent = `${c.emoji} ${s}`;
                tagsEl.appendChild(tag);
            });
        }

        // Badges de etiquetas
        if (etiquetas) {
            etiquetas.split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
                const c = LABEL_COLORS[s] || { bg: '#1f2937', color: '#9ca3af' };
                const tag = document.createElement('span');
                tag.className = 'label-badge';
                tag.style.cssText = `background:${c.bg};color:${c.color}`;
                tag.textContent = s;
                tagsEl.appendChild(tag);
            });
        }

        // Alerta de prazo de entrega
        const deadlineEl = card.querySelector('.card-deadline');
        if (dataEntrega) {
            const hoje       = new Date(); hoje.setHours(0,0,0,0);
            const entrega    = new Date(dataEntrega + 'T00:00:00');
            const diffDias   = Math.round((entrega - hoje) / (1000 * 60 * 60 * 24));

            if (diffDias < 0) {
                card.classList.add('deadline-overdue');
                deadlineEl.textContent = `⚠️ Vencido há ${Math.abs(diffDias)}d`;
                deadlineEl.className = 'card-deadline deadline-overdue-text';
            } else if (diffDias <= 7) {
                card.classList.add('deadline-soon');
                deadlineEl.textContent = `🔔 ${diffDias}d para entrega`;
                deadlineEl.className = 'card-deadline deadline-soon-text';
            } else {
                deadlineEl.textContent = `📅 ${entrega.toLocaleDateString('pt-BR')}`;
                deadlineEl.className = 'card-deadline';
            }
        }

        // Evento de clique → abre modal de edição
        card.addEventListener('click', (e) => {
            if (card.classList.contains('sortable-drag')) return;
            openEditModal(card);
        });

        // Insere na coluna correta
        let targetCol = document.getElementById('col-novo-lead');
        document.querySelectorAll('.kanban-column').forEach(col => {
            if (col.getAttribute('data-stage') === etapa) {
                targetCol = col.querySelector('.column-content');
            }
        });
        targetCol.appendChild(card);
    }

    // ==========================================
    // 7. Abrir Modal de Edição (também usado pelo deep link)
    // ==========================================
    function openEditModal(card) {
        document.getElementById('edit-id').value       = card.getAttribute('data-id');
        document.getElementById('edit-nome').value     = card.querySelector('.card-title').textContent;
        document.getElementById('edit-telefone').value = card.getAttribute('data-telefone') || '';
        document.getElementById('edit-etapa').value    = card.getAttribute('data-etapa') || 'Novo lead';
        document.getElementById('edit-notas').value    = card.getAttribute('data-notas') || '';
        document.getElementById('edit-local').value    = card.getAttribute('data-local') || '';
        document.getElementById('edit-ambiente').value = card.getAttribute('data-ambiente') || '';
        document.getElementById('edit-medidas').value  = card.getAttribute('data-medidas') || '';
        document.getElementById('edit-orcamento').value = card.getAttribute('data-orcamento') || '';
        document.getElementById('edit-valor-recebido').value = card.getAttribute('data-valor-recebido') || '';
        document.getElementById('edit-saldo-devedor').value = card.getAttribute('data-saldo-devedor') || '';
        document.getElementById('edit-img-url').value = card.getAttribute('data-imagem-referencia') || '';
        document.getElementById('edit-json-orcamento').value = card.getAttribute('data-json-orcamento') || '';
        document.getElementById('edit-endereco').value = card.getAttribute('data-endereco') || '';
        
        // datetime-local input requires format like yyyy-MM-ddTHH:mm
        const formatDateTimeLocal = (val) => {
            if (!val) return '';
            if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return val.substring(0, 16);
            
            let normalized = val.replace(' ', 'T');
            if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(normalized)) return normalized.substring(0, 16);
            
            try {
                let d = new Date(val);
                if (!isNaN(d.getTime())) {
                    const pad = (n) => String(n).padStart(2, '0');
                    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                }
            } catch(e) {}
            return '';
        };

        document.getElementById('edit-data-visita').value = formatDateTimeLocal(card.getAttribute('data-data-visita'));
        document.getElementById('edit-data-instalacao').value = formatDateTimeLocal(card.getAttribute('data-data-instalacao'));
        
        // Setup Budget Builder
        const jsonOrc = card.getAttribute('data-json-orcamento');
        try {
            currentBudgetItems = jsonOrc ? JSON.parse(jsonOrc) : [];
        } catch(e) {
            currentBudgetItems = [];
        }
        renderBudgetTable();

        // Limpar file input e preview
        document.getElementById('edit-img-upload').value = '';
        const preview = document.getElementById('edit-img-preview');
        // Função global para renderizar e recarregar miniaturas
        window.renderPreviewImages = function() {
            const preview = document.getElementById('edit-img-preview');
            const urlInput = document.getElementById('edit-img-url');
            preview.innerHTML = '';
            
            let urlRef = urlInput.value || '';
            if (!urlRef) return;
            
            let urls = urlRef.split(/,|\n/).map(u => u.trim()).filter(Boolean);
            urls.forEach(u => {
                let imgUrl = u;
                // Usa API de Thumbnail do Google Drive para furar bloqueios de cookies
                if (imgUrl.includes('/file/d/')) {
                    const idMatch = imgUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
                    if (idMatch && idMatch[1]) {
                        imgUrl = `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w1000`;
                    }
                }
                
                preview.innerHTML += `
                    <div style="margin-top: 10px; margin-right: 10px; border: 1px solid #3d4f58; padding: 4px; border-radius: 6px; display: inline-block; background: #111b21; position: relative;">
                        <button type="button" onclick="removeImageFromGallery('${u}')" style="position: absolute; top: -8px; right: -8px; background: #ef4444; color: white; border: none; border-radius: 50%; width: 22px; height: 22px; cursor: pointer; font-size: 12px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 4px rgba(0,0,0,0.5);">✖</button>
                        <a href="${u}" target="_blank" title="Clique para abrir a imagem" style="text-decoration:none;">
                            <img src="${imgUrl}" alt="Referência" style="max-height: 120px; max-width: 100%; object-fit: contain; cursor: pointer; border-radius: 4px;" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-block';">
                            <span style="display:none; color:#3b82f6; text-decoration:underline; font-size:12px; padding:4px;">🖼️ Ver Imagem</span>
                        </a>
                    </div>
                `;
            });
        };
        
        // Função global para deletar a imagem
        window.removeImageFromGallery = function(urlToRemove) {
            if (!confirm('Deseja realmente remover esta imagem deste Card? (Você precisará salvar as alterações no final)')) return;
            const urlInput = document.getElementById('edit-img-url');
            let urls = urlInput.value.split(/,|\n/).map(u => u.trim()).filter(Boolean);
            urls = urls.filter(u => u !== urlToRemove);
            urlInput.value = urls.join(', ');
            window.renderPreviewImages();
        };

        // Renderização inicial
        window.renderPreviewImages();

        recalcEditSaldoDevedor();

        // Etiquetas: desmarca todas e depois marca as salvas
        document.querySelectorAll('input[name="etiqueta"]').forEach(cb => { cb.checked = false; });
        const etiquetasSalvas = card.getAttribute('data-etiquetas') || '';
        etiquetasSalvas.split(',').map(s => s.trim()).forEach(s => {
            const cb = document.querySelector(`input[name="etiqueta"][value="${s}"]`);
            if (cb) cb.checked = true;
        });

        // Data de entrega (converte dd/MM/yyyy para yyyy-MM-dd para o input type=date)
        const dataEntrega = card.getAttribute('data-data-entrega') || '';
        if (dataEntrega) {
            let isoDate = dataEntrega;
            if (dataEntrega.includes('/')) {
                const parts = dataEntrega.split('/');
                isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
            document.getElementById('edit-data-entrega').value = isoDate.split('T')[0];
        } else {
            document.getElementById('edit-data-entrega').value = '';
        }

        // Serviços: desmarca todos e depois marca os salvos
        document.querySelectorAll('input[name="servico"]').forEach(cb => {
            cb.checked = false;
        });
        const servicosSalvos = card.getAttribute('data-servicos') || '';
        servicosSalvos.split(',').map(s => s.trim()).forEach(s => {
            const cb = document.querySelector(`input[name="servico"][value="${s}"]`);
            if (cb) cb.checked = true;
        });

        // Botão WhatsApp
        const telefone = card.getAttribute('data-telefone') || '';
        const waLink   = document.getElementById('btn-wa-link');
        if (telefone) {
            const cleanPhone = telefone.replace(/\D/g, '');
            if (cleanPhone.length >= 8) {
                waLink.onclick = async () => {
                    try {
                        await navigator.clipboard.writeText(cleanPhone);
                        waLink.textContent = '✅ Copiado!';
                        setTimeout(() => { waLink.textContent = '💬 Copiar Número'; }, 2000);
                    } catch {
                        waLink.textContent = '❌ Erro';
                    }
                };
                waLink.style.display = 'inline-block';
            } else {
                waLink.style.display = 'none';
            }
        } else {
            waLink.style.display = 'none';
        }

        // Botão Exportar Financeiro
        const btnSendFinanceiro = document.getElementById('btn-send-financeiro');
        const etapa = card.getAttribute('data-etapa') || '';
        
        if (etapa === 'Fechamento' || etapa === 'Entregue') {
            btnSendFinanceiro.style.display = 'inline-block';
            btnSendFinanceiro.onclick = async () => {
                const nome = document.getElementById('edit-nome').value;
                const orcamento = document.getElementById('edit-orcamento').value;
                
                if (!confirm(`Deseja exportar este fechamento para o Financeiro?\n\nProjeto: ${nome}\nValor: R$ ${orcamento}`)) return;
                
                btnSendFinanceiro.textContent = 'Enviando...';
                btnSendFinanceiro.disabled = true;
                
                try {
                    await fetch(API_URL, {
                        method: 'POST', mode: 'no-cors',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            action: 'export_financeiro',
                            id: document.getElementById('edit-id').value,
                            nome: nome,
                            orcamento: orcamento
                        })
                    });
                    alert('💰 Fechamento enviado com sucesso para a aba Financeiro da sua Planilha!');
                    btnSendFinanceiro.style.display = 'none';
                } catch (err) {
                    console.error("Erro ao exportar:", err);
                    alert("Erro ao exportar para o Financeiro.");
                } finally {
                    btnSendFinanceiro.textContent = '💰 Fechamento';
                    btnSendFinanceiro.disabled = false;
                }
            };
        } else {
            btnSendFinanceiro.style.display = 'none';
        }


        document.getElementById('modal-edit').classList.remove('hidden');
    }
    // Expõe globalmente para uso pelo deep link
    window._openEditModalById = function(id) {
        if (!id) return;
        const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : String(id).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const card = document.querySelector(`.kanban-card[data-id="${esc}"]`);
        if (card) openEditModal(card);
    };

    // ==========================================
    // 8. Atualizar Estágio (drag & drop)
    // ==========================================
    async function updateCardStage(cardId, newStage) {
        setSyncStatus('Sincronizando...', 'yellow');
        try {
            await fetch(API_URL, {
                method: 'POST', mode: 'no-cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'update_stage', id: cardId, etapa: newStage })
            });
            const cardElement = document.querySelector(`.kanban-card[data-id="${cardId}"]`);
            if (cardElement) {
                cardElement.setAttribute('data-etapa', newStage);
            }
            setSyncStatus('Sincronizado', 'green');
        } catch (err) {
            console.error("Erro ao atualizar etapa:", err);
            setSyncStatus('Erro de Sincronia', 'red');
        }
    }

    // ==========================================
    // 9. Carregar Leads da API
    // ==========================================
    async function loadLeads(silent = false) {
        if (!silent) setSyncStatus('Carregando...', 'yellow');
        try {
            const response = await fetch(API_URL + "?t=" + Date.now());
            const result   = await response.json();

            document.querySelectorAll('.column-content').forEach(col => col.innerHTML = '');

            if (result.status === 'success' && result.data) {
                result.data.forEach(lead => createCardElement(lead));
                updateCountersAndValues();
                setSyncStatus('Sincronizado', 'green');

                // Processar criação vinda do WhatsApp via Deep Link URL
                const urlParams = new URLSearchParams(window.location.search);
                const action = urlParams.get('action');
                if (action === 'create') {
                    const nome = urlParams.get('nome') || 'Sem Nome';
                    const telefone = urlParams.get('telefone') || '';
                    const notas = urlParams.get('notas') || '';

                    // Remove os parâmetros imediatamente da URL sem recarregar para não duplicar no F5
                    window.history.replaceState({}, '', window.location.pathname);

                    setSyncStatus('Importando do WhatsApp...', 'yellow');
                    try {
                        // Faz a requisição POST com mode: no-cors que é 100% imune a erros de CORS
                        fetch(API_URL, {
                            method: 'POST', mode: 'no-cors',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'create', nome, telefone, notas, etapa: 'Novo lead' })
                        });

                        // Espera 1.5 segundos para garantir que o Apps Script processe
                        setTimeout(async () => {
                            await loadLeads(true); // Recarrega silencioso
                            
                            // Encontra o card pelo Telefone ou pelo Nome (escape = evita seletor quebrado / falso positivo)
                            let card = null;
                            if (telefone) {
                                const escFone = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(telefone) : String(telefone).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                                card = document.querySelector(`.kanban-card[data-telefone="${escFone}"]`);
                            }
                            if (!card && nome) {
                                const allCards = document.querySelectorAll('.kanban-card');
                                for (let c of allCards) {
                                    if (c.querySelector('.card-title').textContent.trim().toLowerCase() === nome.trim().toLowerCase()) {
                                        card = c;
                                        break;
                                    }
                                }
                            }

                            alert(`Lead "${nome}" adicionado com sucesso!`);
                        }, 1500);

                    } catch (err) {
                        console.error("Erro ao criar via deep link:", err);
                        await loadLeads(true);
                    }
                    return;
                }

                // Fase 3: Deep Link — abre card se ?open=<id> estiver na URL
                const openId = urlParams.get('open');
                if (openId) {
                    setTimeout(() => {
                        if (window._openEditModalById) window._openEditModalById(openId);
                        // Remove parâmetro da URL sem recarregar
                        window.history.replaceState({}, '', window.location.pathname);
                    }, 100);
                }
            } else {
                console.error("Erro da API:", result.message);
                setSyncStatus('Erro na Planilha', 'red');
            }
        } catch (err) {
            console.error("Erro ao carregar:", err);
            setSyncStatus('Modo Offline', 'red');
        }
    }

    // ==========================================
    // 10. Contadores e Valores por Coluna
    // ==========================================
    function updateCountersAndValues() {
        document.querySelectorAll('.kanban-column').forEach(col => {
            const cards = col.querySelectorAll('.kanban-card');
            col.querySelector('.card-count').textContent = cards.length;

            // Soma orçamentos
            let total = 0;
            cards.forEach(card => {
                const val = parseFloat(card.getAttribute('data-orcamento')) || 0;
                total += val;
            });
            const valueEl = col.querySelector('.column-value');
            if (total > 0) {
                valueEl.textContent = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                valueEl.style.display = 'block';
            } else {
                valueEl.style.display = 'none';
            }
        });
    }

    // ==========================================
    // 11. Status de Sincronização
    // ==========================================
    function setSyncStatus(text, color) {
        syncStatus.innerHTML = `<span class="dot ${color}"></span> ${text}`;
    }

    // ==========================================
    // 12. FASE 2A: Polling automático (45s)
    // ==========================================
    let pollingTimer = setInterval(() => loadLeads(true), 45000);

    // ==========================================
    // 12B: Recebe push da extensão Chrome
    // A extensão, após importar, envia uma mensagem para o CRM atualizar
    // ==========================================
    window.addEventListener('message', (event) => {
        if (event.data && event.data.action === 'baquet_crm_refresh') {
            console.log('[Baquet CRM] Refresh solicitado pela extensão.');
            loadLeads(true);
        }
    });

    // Checker de 1 segundo para capturar alterações na URL da aba já aberta
    setInterval(() => {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('action') === 'create') {
            loadLeads();
        }
    }, 1000);

    // ==========================================
    // Iniciar
    // ==========================================
    loadLeads();
});
