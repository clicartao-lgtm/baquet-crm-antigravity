const app = {
  data: [],
  vendasData: [],
  filtered: [],
  // URL fixa da planilha publicada como CSV (FINANCEIRO)
  url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSG2gOzaxAo_MALul8eOh1jKGmy1uceh6bhn-deWzQqUc8feCbuxEIbEmphyHGwl2RXFzDE9N_0Hacq/pub?gid=1674929399&single=true&output=csv',
  // URL fixa da planilha publicada como CSV (VENDAS)
  urlVendas: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSG2gOzaxAo_MALul8eOh1jKGmy1uceh6bhn-deWzQqUc8feCbuxEIbEmphyHGwl2RXFzDE9N_0Hacq/pub?gid=1428688728&single=true&output=csv',

  init() {
    this.setupTabs();
    this.loadData();
    // Auto-refresh a cada 5 minutos
    setInterval(() => this.loadData(), 5 * 60 * 1000);
  },

  setupTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        e.target.classList.add('active');
        document.getElementById(e.target.dataset.tab).classList.add('active');
        if(e.target.dataset.tab === 'resumo') this.renderResumo();
        if(e.target.dataset.tab === 'cdp') this.renderCDP();
      });
    });
  },

  async loadData(force = false) {
    const btn = document.getElementById('refresh-btn');
    if(btn) btn.classList.add('loading');
    document.getElementById('last-update').textContent = 'Carregando...';
    
    try {
      const [textFinanceiro, textVendas] = await Promise.all([
        this.fetchCSV(this.url).catch(e => { console.warn('Erro Financeiro:', e); return ''; }),
        this.fetchCSV(this.urlVendas).catch(e => { console.warn('Erro Vendas:', e); return ''; })
      ]);
      
      this.data = textFinanceiro ? this.parseCSV(textFinanceiro) : [];
      this.vendasData = textVendas ? this.parseCSV(textVendas) : [];
      
      if (this.data.length === 0 && this.vendasData.length === 0) throw new Error('Ambos CSVs vazios ou falharam');
      
      // Salva cache no navegador para não perder dados
      try { 
        if(textFinanceiro) localStorage.setItem('baquet_cache', textFinanceiro); 
        if(textVendas) localStorage.setItem('baquet_cache_vendas', textVendas); 
      } catch(e) {}
      
      this.populateFilters();
      this.renderResumo();
      this.renderCDP();
      this.applyFilters();
      
      const time = new Date().toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit'});
      document.getElementById('last-update').textContent = `✓ ${time} (Fin: ${this.data.length} | Ven: ${this.vendasData.length})`;
      document.getElementById('last-update').style.color = 'var(--green)';
    } catch(e) {
      console.error('[Baquet] Erro:', e);
      
      // Tenta usar cache salvo anteriormente
      const cachedFin = localStorage.getItem('baquet_cache');
      const cachedVen = localStorage.getItem('baquet_cache_vendas');
      if ((cachedFin || cachedVen) && (!this.data.length && !this.vendasData.length)) {
        this.data = cachedFin ? this.parseCSV(cachedFin) : [];
        this.vendasData = cachedVen ? this.parseCSV(cachedVen) : [];
        this.populateFilters();
        this.renderResumo();
        this.renderCDP();
        this.applyFilters();
        document.getElementById('last-update').textContent = `Cache (Fin: ${this.data.length} | Ven: ${this.vendasData.length})`;
        document.getElementById('last-update').style.color = 'var(--yellow)';
      } else if (this.data.length || this.vendasData.length) {
        // Já tinha dados carregados, mantém e re-renderiza tudo
        this.populateFilters();
        this.renderResumo();
        this.renderCDP();
        this.applyFilters();
        document.getElementById('last-update').textContent = 'Offline (dados anteriores)';
        document.getElementById('last-update').style.color = 'var(--yellow)';
      } else {
        document.getElementById('last-update').textContent = 'Erro de Conexão';
        document.getElementById('last-update').style.color = 'var(--red)';
      }
    } finally {
      if(btn) btn.classList.remove('loading');
    }
  },

  async fetchCSV(url) {
    const proxies = [
      (u) => `/api/proxy?url=${encodeURIComponent(u)}`,
      (u) => u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(),
      (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
      (u) => `https://corsproxy.io/?${encodeURIComponent(u)}`,
    ];
    
    for (let i = 0; i < proxies.length; i++) {
      try {
        const fetchUrl = proxies[i](url);
        console.log(`[Baquet] Tentativa ${i+1}:`, fetchUrl.substring(0, 60) + '...');
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 12000);
        const res = await fetch(fetchUrl, { signal: ctrl.signal });
        clearTimeout(timeout);
        if (res.ok) {
          const text = await res.text();
          if (text && text.includes(',') && text.length > 100) {
            console.log(`[Baquet] ✓ Tentativa ${i+1} OK (${text.length} chars)`);
            return text;
          }
        }
      } catch(e) {
        console.warn(`[Baquet] Tentativa ${i+1} falhou:`, e.message);
      }
    }
    throw new Error('Todas as tentativas falharam');
  },

  // ---- PARSERS ----
  parseCSV(text) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if(lines.length < 2) return [];
    // Normaliza headers: "Sub-categoria" → "Subcategoria"
    const rawHeaders = this.splitCSV(lines[0]);
    const headers = rawHeaders.map(h => h.trim().replace('Sub-categoria', 'Subcategoria'));
    return lines.slice(1).map(line => {
      const vals = this.splitCSV(line);
      const obj = {};
      headers.forEach((h, i) => obj[h] = vals[i] ? vals[i].trim() : '');
      return obj;
    }).filter(o => o.Data && o.Valor);
  },
  
  splitCSV(line) {
    const res = []; let cur = '', inQ = false;
    for (let i=0; i<line.length; i++) {
      if (line[i] === '"' && !inQ) { inQ = true; continue; }
      if (line[i] === '"' && inQ) {
        if (line[i+1] === '"') { cur += '"'; i++; } else { inQ = false; }
        continue;
      }
      if (line[i] === ',' && !inQ) { res.push(cur); cur = ''; continue; }
      cur += line[i];
    }
    res.push(cur); return res;
  },

  parseVal(str) {
    if(!str) return 0;
    let s = str.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
    return parseFloat(s) || 0;
  },

  parseMes(dataStr) {
    if(!dataStr) return '';
    const p = dataStr.split('/');
    if(p.length === 2) {
      const mes = p[0].padStart(2, '0');
      const ano = p[1].trim().slice(-4);
      return `${mes}/${ano}`;
    }
    if(p.length < 3) return dataStr;
    // Normaliza: '2/2026' e '02/2026' viram '02/2026'
    const mes = p[1].padStart(2, '0');
    // Força 4 dígitos pro ano para corrigir erros de digitação (ex: 052026 -> 2026)
    const ano = p[2].trim().slice(-4);
    return `${mes}/${ano}`;
  },

  mesPtBr(mesKey) {
    const nomes = {'01':'Jan','02':'Fev','03':'Mar','04':'Abr','05':'Mai','06':'Jun','07':'Jul','08':'Ago','09':'Set','10':'Out','11':'Nov','12':'Dez'};
    const [m, a] = mesKey.split('/');
    return `${nomes[m] || m}/${a}`;
  },

  fmt(val) {
    return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  },
  
  fmtShort(val) {
    const v = Math.abs(val);
    if (v >= 1000) return (val < 0 ? '-' : '') + (v/1000).toFixed(1).replace('.0','') + 'k';
    return (val < 0 ? '-' : '') + v.toFixed(0);
  },

  createLineChartSVG(pointsArr) {
    if (pointsArr.length === 0) return '<div class="empty-state">Sem dados</div>';
    
    const vals = pointsArr.map(p => p.val);
    let minVal = Math.min(...vals, 0); 
    let maxVal = Math.max(...vals, 0);
    const diff = (maxVal - minVal) || 1;
    
    // Adiciona 10% de folga no topo e fundo para as curvas bezier não cortarem
    minVal -= diff * 0.1;
    maxVal += diff * 0.1;
    const range = (maxVal - minVal);
    
    const w = 800; 
    const h = 180; 
    const padX = 40;
    const padY = 25;
    const stepX = pointsArr.length > 1 ? (w - 2*padX) / (pointsArr.length - 1) : 0;
    
    const getY = (v) => h - padY - ((v - minVal) / range) * (h - 2*padY);
    
    let pathD = "";
    let areaD = "";
    let zeroY = getY(0);
    
    let pointsHtml = "";
    let labelsHtml = "";
    
    pointsArr.forEach((p, i) => {
      const cx = padX + i * stepX;
      const cy = getY(p.val);
      const color = p.val >= 0 ? 'var(--green)' : 'var(--red)';
      
      if (i === 0) {
        pathD += `M ${cx} ${cy}`;
        areaD += `M ${cx} ${zeroY} L ${cx} ${cy}`;
      } else {
        const prevCx = padX + (i - 1) * stepX;
        const prevCy = getY(pointsArr[i - 1].val);
        const midX = (prevCx + cx) / 2;
        // Curvas Bezier suaves
        pathD += ` C ${midX} ${prevCy}, ${midX} ${cy}, ${cx} ${cy}`;
        areaD += ` C ${midX} ${prevCy}, ${midX} ${cy}, ${cx} ${cy}`;
      }
      
      pointsHtml += `<circle cx="${cx}" cy="${cy}" r="4" class="svg-point" stroke="${color}">
                       <title>${p.label}: ${this.fmt(p.val)}</title>
                     </circle>`;
      labelsHtml += `<text x="${cx}" y="${h - 2}" class="svg-label">${p.label}</text>`;
    });
    
    if (pointsArr.length > 0) {
        areaD += ` L ${padX + (pointsArr.length-1)*stepX} ${zeroY} Z`;
    }
    
    return `
      <div class="svg-chart-container">
        <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
          <line x1="${padX}" y1="${zeroY}" x2="${w-padX}" y2="${zeroY}" stroke="var(--border)" stroke-dasharray="4" />
          <path d="${areaD}" class="svg-area" fill="var(--blue)" />
          <path d="${pathD}" class="svg-line" stroke="var(--blue)" />
          ${pointsHtml}
          ${labelsHtml}
        </svg>
      </div>
    `;
  },

  // Categorias válidas para cálculo (exclui transferências internas)
  CATS_VALIDAS: ['Receitas','CDP','Despesas Fixas','Despesas Variaveis','DAF','Retirada','Investimentos'],
  
  isTransferencia(r) {
    const cat = (r.Categoria || '').toLowerCase();
    const rev = (r.Revisão || r['Revisão'] || '');
    
    // Se o usuário explicitamente colocou uma categoria válida (ex: Receitas),
    // a categoria tem prioridade sobre o emoji de revisão 🔁
    if (this.CATS_VALIDAS.some(c => c.toLowerCase() === cat) && !cat.includes('transferencia')) {
      return false; 
    }
    
    return cat.includes('transferencia') || rev.includes('🔁');
  },

  // ---- RENDER RESUMO ----
  renderResumo() {
    const mesFiltro = document.getElementById('dash-mes-filter').value;
    const base = mesFiltro ? this.data.filter(r => this.parseMes(r.Data) === mesFiltro) : this.data;
    
    // Exclui transferências internas dos cálculos
    const limpo = base.filter(r => !this.isTransferencia(r));
    
    const rec = limpo.filter(r => r.Categoria === 'Receitas');
    const desp = limpo.filter(r => r.Categoria && r.Categoria !== 'Receitas' && this.parseVal(r.Valor) < 0);
    
    const totRec = rec.reduce((s,r) => s + this.parseVal(r.Valor), 0);
    const totDesp = Math.abs(desp.reduce((s,r) => s + this.parseVal(r.Valor), 0));
    const cdpVal = Math.abs(base.filter(r => r.Categoria === 'CDP').reduce((s,r) => s + this.parseVal(r.Valor), 0));
    
    const saldo = totRec - totDesp;
    const mb = totRec > 0 ? ((totRec - cdpVal) / totRec * 100) : 0;

    document.getElementById('kpi-resumo').innerHTML = `
      <div class="kpi-card green">
        <div class="kpi-label">Receitas</div>
        <div class="kpi-value">${this.fmt(totRec)}</div>
      </div>
      <div class="kpi-card red">
        <div class="kpi-label">Despesas Totais</div>
        <div class="kpi-value">${this.fmt(totDesp)}</div>
      </div>
      <div class="kpi-card ${saldo >= 0 ? 'blue' : 'red'}">
        <div class="kpi-label">Saldo Líquido</div>
        <div class="kpi-value">${this.fmt(saldo)}</div>
      </div>
      <div class="kpi-card yellow">
        <div class="kpi-label">Margem Bruta (Receita - CDP)</div>
        <div class="kpi-value">${mb.toFixed(1)}%</div>
      </div>
    `;

    // Gráfico Categorias
    const byCat = {};
    desp.forEach(r => byCat[r.Categoria] = (byCat[r.Categoria] || 0) + Math.abs(this.parseVal(r.Valor)));
    const catArr = Object.entries(byCat).sort((a,b) => b[1]-a[1]);
    const maxCat = catArr[0]?.[1] || 1;
    const colors = { 'CDP':'#60a5fa', 'Despesas Fixas':'#fbbf24', 'Despesas Variaveis':'#f87171', 'DAF':'#c084fc', 'Retirada':'#ff7b72' };
    
    document.getElementById('chart-cat').innerHTML = catArr.map(([c,v]) => `
      <div class="bar-row">
        <div class="bar-label">${c}</div>
        <div class="bar-outer"><div class="bar-inner" style="width:0; background:${colors[c]||'#8c9e8c'};" data-w="${(v/maxCat*100).toFixed(1)}%"></div></div>
        <div class="bar-val" style="color:${colors[c]||'#8c9e8c'}">${this.fmt(v)}</div>
      </div>
    `).join('') || '<div style="color:var(--muted)">Sem dados</div>';

    // Gráfico de Comportamento de Caixa (Linha de Saldo Líquido)
    const isMensal = !mesFiltro;
    const byTime = {};
    limpo.forEach(r => {
      const val = this.parseVal(r.Valor);
      let key = '';
      if (isMensal) {
         key = this.parseMes(r.Data);
      } else {
         const p = r.Data.split('/');
         key = p[0]; // Agrupa por Dia
      }
      if(!key) return;
      if(!byTime[key]) byTime[key] = {r:0, d:0};
      if(r.Categoria === 'Receitas') byTime[key].r += val;
      else if(val < 0) byTime[key].d += Math.abs(val);
    });

    const keys = Object.keys(byTime).sort((a,b) => {
      if (isMensal) {
        const [ma, ya] = a.split('/');
        const [mb, yb] = b.split('/');
        return (ya + ma).localeCompare(yb + mb);
      }
      return a.localeCompare(b); // Dias (01, 02, etc)
    });

    const pointsMensal = [];
    if (isMensal) {
      let acc = 0;
      keys.forEach(k => {
        acc += (byTime[k].r - byTime[k].d);
        pointsMensal.push({ label: this.mesPtBr(k), val: acc });
      });
    } else {
      // Quando filtrado por mês (isMensal = false), o acumulado começa do zero
      // para refletir exatamente o saldo líquido daquele mês (igual ao card).
      let acc = 0;
      keys.forEach(k => {
        acc += (byTime[k].r - byTime[k].d);
        pointsMensal.push({ label: k, val: acc });
      });
    }

    document.getElementById('chart-mensal').innerHTML = this.createLineChartSVG(pointsMensal) +
      `<div style="display:flex;gap:16px;justify-content:center;margin-top:12px;font-size:0.75rem">
        <span style="color:var(--text)">● Saldo Líquido (Receitas - Despesas)</span>
      </div>`;

    // Gráfico de Vendas (Pipeline de Projeção de Caixa Acumulada)
    // 1. Calcula o Saldo Real Histórico (Todas as datas, sem filtro de mês)
    let saldoHistorico = 0;
    this.data.filter(r => !this.isTransferencia(r)).forEach(r => {
      const val = this.parseVal(r.Valor);
      if(r.Categoria === 'Receitas') saldoHistorico += val;
      else if(val < 0) saldoHistorico -= Math.abs(val);
    });

    // 2. Agrupa Vendas Futuras
    const byVendas = {};
    this.vendasData.forEach(r => {
      const m = this.parseMes(r.Data);
      if(!m) return;
      if(!byVendas[m]) byVendas[m] = 0;
      byVendas[m] += this.parseVal(r.Valor);
    });
    
    const mesesVendas = Object.keys(byVendas).sort((a,b) => {
        const [ma, ya] = a.split('/');
        const [mb, yb] = b.split('/');
        return (ya + ma).localeCompare(yb + mb);
    });

    // 3. Monta os pontos empilhando o saldo
    let currentAcc = saldoHistorico;
    const pointsVendas = [{ label: 'Hoje', val: saldoHistorico }];
    
    mesesVendas.forEach(m => {
       currentAcc += byVendas[m];
       pointsVendas.push({ label: this.mesPtBr(m), val: currentAcc });
    });

    document.getElementById('chart-vendas').innerHTML = this.createLineChartSVG(pointsVendas) +
      `<div style="display:flex;gap:16px;justify-content:center;margin-top:12px;font-size:0.75rem">
        <span style="color:var(--blue)">● Projeção Acumulada de Caixa</span>
      </div>`;

    setTimeout(() => {
      document.querySelectorAll('.bar-inner').forEach(el => el.style.width = el.dataset.w);
      document.querySelectorAll('.vchart-bar').forEach(el => el.style.height = el.dataset.h);
    }, 50);

    this.renderEvolucaoCategoria();
  },

  // ---- RENDER EVOLUÇÃO CATEGORIA ----
  renderEvolucaoCategoria() {
    const catAlvo = document.getElementById('dash-cat-filter').value;
    const isReceita = catAlvo === 'Receitas';
    const color = isReceita ? 'var(--green)' : 'var(--yellow)';
    
    // Ignora transferências
    const limpo = this.data.filter(r => !this.isTransferencia(r));
    
    const byMes = {};
    limpo.forEach(r => {
      if (r.Categoria === catAlvo) {
        const m = this.parseMes(r.Data);
        if(!m) return;
        if(!byMes[m]) byMes[m] = 0;
        byMes[m] += Math.abs(this.parseVal(r.Valor));
      }
    });

    const meses = Object.keys(byMes).sort();
    const maxVal = Math.max(...meses.map(m => byMes[m])) || 1;

    document.getElementById('chart-evolucao').innerHTML = `
      <div class="vchart-container" style="height: 180px;">
        ${meses.map(m => {
          const h = (byMes[m] / maxVal * 100).toFixed(1);
          return `
          <div class="vchart-group">
            <div class="vchart-values">
              <span style="color:${color};font-size:0.65rem">${this.fmt(byMes[m])}</span>
            </div>
            <div class="vchart-bars" style="justify-content:center;">
              <div class="vchart-bar" style="height:0; background:linear-gradient(180deg, ${color}, transparent); border-radius:4px 4px 0 0;" data-h="${h}%" title="${catAlvo}: ${this.fmt(byMes[m])}"></div>
            </div>
            <div class="vchart-label">${this.mesPtBr(m)}</div>
          </div>`;
        }).join('')}
      </div>
      <div style="display:flex;gap:16px;justify-content:center;margin-top:12px;font-size:0.75rem">
        <span style="color:${color}">● Evolução de ${catAlvo}</span>
      </div>
    ` || `<div style="color:var(--muted)">Sem dados para ${catAlvo}</div>`;

    setTimeout(() => {
      document.getElementById('chart-evolucao').querySelectorAll('.vchart-bar').forEach(el => el.style.height = el.dataset.h);
    }, 50);
  },

  // ---- RENDER CDP ----
  renderCDP() {
    // Coleta TODOS os projetos da coluna Projeto no FINANCEIRO (não de vendas)
    const byProj = {};
    this.data.forEach(r => {
      const p = (r.Projeto || '').trim();
      if(!p) return;
      if(!byProj[p]) byProj[p] = { cdp: 0, rec: 0, lastDate: '' };
      
      // Receitas do projeto
      if(r.Categoria === 'Receitas') byProj[p].rec += this.parseVal(r.Valor);
      // CDP (custos diretos do projeto) - qualquer gasto com projeto atribuído que NÃO seja receita
      if(r.Categoria === 'CDP' || (r.Projeto && r.Categoria !== 'Receitas' && this.parseVal(r.Valor) < 0)) {
        byProj[p].cdp += Math.abs(this.parseVal(r.Valor));
      }
      
      // Rastreia a data mais recente para ordenar
      if(r.Data > byProj[p].lastDate) byProj[p].lastDate = r.Data;
    });

    const allProjs = Object.keys(byProj);
    const totCdp = Object.values(byProj).reduce((s,v) => s + v.cdp, 0);
    const totRec = Object.values(byProj).reduce((s,v) => s + v.rec, 0);

    // KPIs
    const mbGlobal = totRec > 0 ? ((totRec - totCdp) / totRec * 100) : 0;
    const resultado = totRec - totCdp;

    document.getElementById('kpi-cdp').innerHTML = `
      <div class="kpi-card blue">
        <div class="kpi-label">Total CDP Global</div>
        <div class="kpi-value">${this.fmt(totCdp)}</div>
      </div>
      <div class="kpi-card green">
        <div class="kpi-label">Receita dos Projetos</div>
        <div class="kpi-value">${this.fmt(totRec)}</div>
      </div>
      <div class="kpi-card ${resultado >= 0 ? 'yellow' : 'red'}">
        <div class="kpi-label">Resultado (Receita - CDP)</div>
        <div class="kpi-value">${this.fmt(resultado)}</div>
      </div>
      <div class="kpi-card yellow">
        <div class="kpi-label">Margem Bruta Global</div>
        <div class="kpi-value">${mbGlobal.toFixed(1)}%</div>
      </div>
    `;

    // Top 5 projetos mais recentes (por data da última transação)
    const projArr = Object.entries(byProj)
      .filter(([p, v]) => v.cdp > 0 || v.rec > 0)
      .sort((a,b) => {
        // Ordena por data mais recente (descendente)
        const da = a[1].lastDate || '';
        const db = b[1].lastDate || '';
        if(da !== db) return db.localeCompare(da);
        return (b[1].rec + b[1].cdp) - (a[1].rec + a[1].cdp);
      })
      .slice(0, 5);
    
    const maxVal = Math.max(...projArr.map(([p,v]) => Math.max(v.rec, v.cdp)), 1);
    
    document.getElementById('chart-proj').innerHTML = projArr.map(([p, v]) => {
      const mb = v.rec > 0 ? ((v.rec - v.cdp)/v.rec*100).toFixed(0) : '—';
      const resultado = v.rec - v.cdp;
      const resColor = resultado >= 0 ? 'var(--green)' : 'var(--red)';
      
      return `
      <div class="proj-row" onclick="document.getElementById('cdp-proj-select').value='${p}'; app.renderProjectDetail();" style="cursor:pointer">
        <div class="proj-header">
          <div class="proj-name" title="${p}">${p}</div>
          <div class="proj-stats">
            <span style="color:${resColor}; font-weight:700">${this.fmt(resultado)}</span>
            <span style="color:var(--muted); font-size:0.7rem">MB: ${mb}%</span>
          </div>
        </div>
        <div class="dual-bar-container">
          <div class="dual-bar-row">
            <div class="dual-bar-label" style="color:var(--green)">Rec</div>
            <div class="bar-outer"><div class="bar-inner" style="width:0; background:var(--green);" data-w="${(v.rec/maxVal*100).toFixed(1)}%"></div></div>
            <div class="dual-bar-val" style="color:var(--green)">${this.fmt(v.rec)}</div>
          </div>
          <div class="dual-bar-row">
            <div class="dual-bar-label" style="color:var(--blue)">CDP</div>
            <div class="bar-outer"><div class="bar-inner" style="width:0; background:var(--blue);" data-w="${(v.cdp/maxVal*100).toFixed(1)}%"></div></div>
            <div class="dual-bar-val" style="color:var(--blue)">${this.fmt(v.cdp)}</div>
          </div>
        </div>
      </div>
    `}).join('') || '<div style="color:var(--muted)">Sem projetos registrados</div>';

    // Popula o dropdown de projetos
    const sel = document.getElementById('cdp-proj-select');
    const currentVal = sel.value;
    sel.innerHTML = '<option value="">Selecione um projeto</option>' + 
      allProjs.sort().map(p => `<option value="${p}">${p}</option>`).join('');
    sel.value = currentVal;

    setTimeout(() => {
      document.querySelectorAll('#chart-proj .bar-inner').forEach(el => el.style.width = el.dataset.w);
    }, 50);
  },

  // ---- DETALHE DO PROJETO ----
  renderProjectDetail() {
    const proj = document.getElementById('cdp-proj-select').value;
    const container = document.getElementById('project-detail');
    
    if(!proj) {
      container.innerHTML = '<div class="empty-state" style="padding:40px"><div class="icon">📋</div>Selecione um projeto para ver o detalhamento</div>';
      return;
    }

    // Filtra todas as transações deste projeto
    const txns = this.data.filter(r => (r.Projeto || '').trim() === proj);
    
    if(txns.length === 0) {
      container.innerHTML = `<div class="empty-state" style="padding:40px">Nenhuma transação encontrada para "${proj}"</div>`;
      return;
    }

    // Separa entradas (receitas) e saídas (custos)
    const entradas = txns.filter(r => this.parseVal(r.Valor) > 0);
    const saidas = txns.filter(r => this.parseVal(r.Valor) < 0);
    
    const totEntradas = entradas.reduce((s,r) => s + this.parseVal(r.Valor), 0);
    const totSaidas = Math.abs(saidas.reduce((s,r) => s + this.parseVal(r.Valor), 0));
    const resultado = totEntradas - totSaidas;
    const mb = totEntradas > 0 ? ((totEntradas - totSaidas) / totEntradas * 100) : 0;

    // Agrupa saídas por subcategoria
    const bySubcat = {};
    saidas.forEach(r => {
      const sub = r.Subcategoria || r.Categoria || 'Outros';
      if(!bySubcat[sub]) bySubcat[sub] = 0;
      bySubcat[sub] += Math.abs(this.parseVal(r.Valor));
    });
    const subcatArr = Object.entries(bySubcat).sort((a,b) => b[1] - a[1]);
    const maxSub = subcatArr[0]?.[1] || 1;
    
    const subcatColors = {
      'Materiais':'#60a5fa', 'Placas':'#38bdf8', 'Plantas Artificiais':'#22d3ee',
      'Plantas Natu':'#34d399', 'Plantas Preservadas':'#a78bfa', 'Mão De Obra':'#fb923c',
      'Transporte':'#fbbf24', 'Gasolina':'#f59e0b', 'Vasos':'#e879f9', 'Musgo':'#6ee7b7',
      'Substrato':'#a3e635', 'Rt':'#f87171', 'Taxa Cartão':'#94a3b8', 'Alimentação':'#fdba74',
      'Comissões Sobre Vendas':'#fb7185', 'Hospedajem':'#c084fc'
    };

    container.innerHTML = `
      <div class="proj-detail-header">
        <div class="proj-detail-kpis">
          <div class="proj-detail-kpi">
            <span class="proj-detail-kpi-label">Receita</span>
            <span class="proj-detail-kpi-val" style="color:var(--green)">${this.fmt(totEntradas)}</span>
          </div>
          <div class="proj-detail-kpi">
            <span class="proj-detail-kpi-label">CDP</span>
            <span class="proj-detail-kpi-val" style="color:var(--blue)">${this.fmt(totSaidas)}</span>
          </div>
          <div class="proj-detail-kpi">
            <span class="proj-detail-kpi-label">Resultado</span>
            <span class="proj-detail-kpi-val" style="color:${resultado >= 0 ? 'var(--green)' : 'var(--red)'}">${this.fmt(resultado)}</span>
          </div>
          <div class="proj-detail-kpi">
            <span class="proj-detail-kpi-label">Margem</span>
            <span class="proj-detail-kpi-val" style="color:var(--yellow)">${mb.toFixed(1)}%</span>
          </div>
        </div>
      </div>

      <div style="font-size:0.8rem; color:var(--text); font-weight:600; margin: 16px 0 10px; text-transform:uppercase; letter-spacing:0.5px">
        Composição dos Custos
      </div>
      <div class="bar-chart">
        ${subcatArr.map(([sub, val]) => {
          const color = subcatColors[sub] || '#8c9e8c';
          const pct = (val / totSaidas * 100).toFixed(0);
          return `
          <div class="bar-row">
            <div class="bar-label" title="${sub}">${sub}</div>
            <div class="bar-outer"><div class="bar-inner" style="width:${(val/maxSub*100).toFixed(1)}%; background:${color};"></div></div>
            <div class="bar-val" style="color:${color}">${this.fmt(val)} <span style="color:var(--muted);font-size:0.65rem">(${pct}%)</span></div>
          </div>`;
        }).join('')}
      </div>

      <div style="font-size:0.8rem; color:var(--text); font-weight:600; margin: 20px 0 10px; text-transform:uppercase; letter-spacing:0.5px">
        Transações (${txns.length})
      </div>
      <div class="table-wrap" style="max-height:300px; overflow-y:auto;">
        <table>
          <thead><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Subcategoria</th></tr></thead>
          <tbody>
            ${txns.sort((a,b) => (a.Data||'').localeCompare(b.Data||'')).map(r => {
              const v = this.parseVal(r.Valor);
              return `<tr>
                <td>${r.Data}</td>
                <td>${r.Descrição || '—'}</td>
                <td class="${v >= 0 ? 'val-pos' : 'val-neg'}">${r.Valor}</td>
                <td>${r.Subcategoria || r.Categoria || '—'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  },

  // ---- FILTERS (CONSULTAR) ----
  populateFilters() {
    const setOptions = (id, arr) => {
      const sel = document.getElementById(id);
      const val = sel.value;
      sel.innerHTML = '<option value="">Todos</option>' + arr.sort().map(x => `<option value="${x}">${x}</option>`).join('');
      sel.value = val;
    };
    
    const meses = [...new Set(this.data.map(r => this.parseMes(r.Data)).filter(Boolean))];
    const cats = [...new Set(this.data.map(r => r.Categoria).filter(Boolean))];
    const projs = [...new Set(this.data.map(r => r.Projeto).filter(Boolean))];
    
    setOptions('f-mes', meses);
    setOptions('dash-mes-filter', meses);
    setOptions('f-cat', cats);
    setOptions('f-proj', projs);
    this.updateSubcatFilter();
  },

  updateSubcatFilter() {
    const cat = document.getElementById('f-cat').value;
    const subcats = [...new Set(this.data.filter(r => (!cat || r.Categoria === cat)).map(r => r.Subcategoria).filter(Boolean))];
    const sel = document.getElementById('f-subcat');
    sel.innerHTML = '<option value="">Todas</option>' + subcats.sort().map(x => `<option value="${x}">${x}</option>`).join('');
  },

  clearFilters() {
    ['f-mes','f-cat','f-subcat','f-proj','f-busca'].forEach(id => document.getElementById(id).value = '');
    this.applyFilters();
  },

  // Ordenação da tabela
  sortCol: '',
  sortAsc: true,

  applyFilters() {
    const fMes = document.getElementById('f-mes').value;
    const fCat = document.getElementById('f-cat').value;
    const fSub = document.getElementById('f-subcat').value;
    const fProj = document.getElementById('f-proj').value;
    const fBusca = document.getElementById('f-busca').value.toLowerCase();

    this.filtered = this.data.filter(r => {
      if(fMes && this.parseMes(r.Data) !== fMes) return false;
      if(fCat && r.Categoria !== fCat) return false;
      if(fSub && r.Subcategoria !== fSub) return false;
      if(fProj && r.Projeto !== fProj) return false;
      if(fBusca && !(r['Descrição']||'').toLowerCase().includes(fBusca) && !(r.Subcategoria||'').toLowerCase().includes(fBusca)) return false;
      return true;
    });

    this.renderTable();
  },

  sortTable(col) {
    if(this.sortCol === col) {
      this.sortAsc = !this.sortAsc;
    } else {
      this.sortCol = col;
      this.sortAsc = true;
    }
    this.renderTable();
  },

  renderTable() {
    const area = document.getElementById('table-area');
    const summary = document.getElementById('results-summary');
    
    if(!this.filtered.length) {
      area.innerHTML = '<div class="empty-state">Nenhum registro encontrado.</div>';
      summary.innerHTML = '';
      return;
    }

    // Totalização
    const totPos = this.filtered.filter(r => this.parseVal(r.Valor) > 0).reduce((s,r) => s + this.parseVal(r.Valor), 0);
    const totNeg = this.filtered.filter(r => this.parseVal(r.Valor) < 0).reduce((s,r) => s + this.parseVal(r.Valor), 0);
    const totLiq = totPos + totNeg;

    summary.innerHTML = `
      <div class="summary-items">
        <span class="summary-count">${this.filtered.length} registros</span>
        <span class="summary-sep">|</span>
        <span style="color:var(--green)">Entradas: ${this.fmt(totPos)}</span>
        <span class="summary-sep">|</span>
        <span style="color:var(--red)">Saídas: ${this.fmt(Math.abs(totNeg))}</span>
        <span class="summary-sep">|</span>
        <span style="color:${totLiq >= 0 ? 'var(--green)' : 'var(--red)'}; font-weight:700">Líquido: ${this.fmt(totLiq)}</span>
      </div>
    `;

    // Ordenação
    let sorted = [...this.filtered];
    if(this.sortCol) {
      sorted.sort((a,b) => {
        let va, vb;
        if(this.sortCol === 'Valor') {
          va = this.parseVal(a.Valor);
          vb = this.parseVal(b.Valor);
        } else {
          va = (a[this.sortCol] || '').toLowerCase();
          vb = (b[this.sortCol] || '').toLowerCase();
        }
        if(va < vb) return this.sortAsc ? -1 : 1;
        if(va > vb) return this.sortAsc ? 1 : -1;
        return 0;
      });
    }

    const cols = [
      { key: 'Data', label: 'Data' },
      { key: 'Descrição', label: 'Descrição' },
      { key: 'Valor', label: 'Valor' },
      { key: 'Categoria', label: 'Categoria' },
      { key: 'Subcategoria', label: 'Subcategoria' },
      { key: 'Projeto', label: 'Projeto' }
    ];

    const arrow = (col) => {
      if(this.sortCol !== col) return '<span class="sort-icon">⇅</span>';
      return this.sortAsc ? '<span class="sort-icon active">↑</span>' : '<span class="sort-icon active">↓</span>';
    };

    let html = `<table><thead><tr>${cols.map(c => 
      `<th class="sortable" onclick="app.sortTable('${c.key}')">${c.label} ${arrow(c.key)}</th>`
    ).join('')}</tr></thead><tbody>`;
    
    html += sorted.map(r => {
      const v = this.parseVal(r.Valor);
      let catClass = '';
      if(r.Categoria === 'Receitas') catClass = 'tag-receita';
      else if(r.Categoria === 'CDP') catClass = 'tag-cdp';
      else if(r.Categoria === 'DAF') catClass = 'tag-daf';
      else catClass = 'tag-desp';

      return `<tr>
        <td>${r.Data}</td>
        <td>${r['Descrição'] || ''}</td>
        <td class="${v >= 0 ? 'val-pos' : 'val-neg'}">${r.Valor}</td>
        <td><span class="tag ${catClass}">${r.Categoria || ''}</span></td>
        <td>${r.Subcategoria || ''}</td>
        <td>${r.Projeto || '—'}</td>
      </tr>`;
    }).join('');
    
    html += `</tbody></table>`;
    area.innerHTML = html;
  },

  // ---- CONFIG MODAL ----
  openConfig() {
    document.getElementById('sheet-url-input').value = this.url;
    document.getElementById('config-modal').classList.add('active');
  },
  closeConfig() {
    document.getElementById('config-modal').classList.remove('active');
  },
  saveConfig() {
    const val = document.getElementById('sheet-url-input').value.trim();
    if(val && !val.includes('output=csv')) {
      alert('A URL precisa terminar com output=csv.\nPor favor, publique como CSV.');
      return;
    }
    this.url = val;
    localStorage.setItem('baquet_csv_url', val);
    this.closeConfig();
    this.loadData(true);
  }
};

document.addEventListener('DOMContentLoaded', () => app.init());
