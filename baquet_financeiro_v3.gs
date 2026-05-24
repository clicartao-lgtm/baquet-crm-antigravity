/**
 * ============================================================
 *  BAQUET JARDIM VERTICAL — Sistema Financeiro (v3.7)
 *  Atualizado: Abril 2026
 * ============================================================
 *  ✅ Suporte PagSeguro + Infinity
 *  ✅ APPEND com dedup: UTC dates + extractNumber normalization
 *  ✅ Dropdown subcategoria por bloco contíguo (sem bug RangeList)
 *  ✅ Se dúvida na sub-cat → deixa VAZIO
 *  ✅ DICIONÁRIO de overrides com prioridade máxima
 * ============================================================
 */

const ABA_NOME     = "FINANCEIRO";
const ABA_IMPORTAR = "IMPORTAR";

const SUBCATS = {
  "Receitas": [
    "Musgo","Plantas Artificiais","Plantas Natu",
    "Plantas Preservadas","Vasos","Outras","Financeiras"
  ],
  "CDP": [
    "Tercerizados","Transporte","Gasolina","Hospedajem",
    "Alimentação","Plantas Artificiais","Plantas Natu",
    "Plantas Preservadas","Vasos","Outros","Musgo",
    "Casca de pinus","Substrato"
  ],
  "Despesas Fixas": [
    "Telefone E Internet","Marketing","Aluguel","Seguro carro",
    "Salarios e Encargos","Comissão","Água E Energia","Limpeza"
  ],
  "Despesas Variaveis": [
    "Alimentação","Gasolina","Estacionamento"
  ],
  "DAF": [
    "Plano de saude","Cursos","Emprestimo","Contador",
    "Advogado","Software","Comissoes","RT","Taxas",
    "Notas Imposto","Multas transito"
  ],
  "Investimentos": ["Reforma","Equipamentos","Ferramentas"],
  "Retirada":      ["Pro-Labore","Lucros","Outros Gastos"]
};

const REV_SOCIO   = "⚠️ Pix sócio — verificar tipo";
const REV_RECEITA = "⚠️ Receita — identificar projeto";
const REV_SEM_CAT = "⚠️ Sem categoria — classificar";
const REV_FATURA  = "🔁 Pagamento fatura — ignorar";
const REV_INTERNA = "🔁 Transferência interna — ignorar";

// ══════════════════════════════════════════════════════════════════════════════
//  onEdit — atualiza sub-cat ao trocar categoria
// ══════════════════════════════════════════════════════════════════════════════
function onEdit(e) {
  try {
    const sheet = e.range.getSheet();
    if (!sheet.getName().toLowerCase().includes("financeiro")) return;
    if (e.range.getColumn() !== 5 || e.range.getRow() < 2) return;
    const cat  = safeString(e.value);
    const cell = sheet.getRange(e.range.getRow(), 6);
    cell.clearDataValidations();
    cell.clearContent();
    const subcats = SUBCATS[cat];
    if (subcats && subcats.length > 0) {
      cell.setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList(subcats, true).setAllowInvalid(true).build()
      );
    }
  } catch (err) { Logger.log("onEdit: " + err.message); }
}

// ══════════════════════════════════════════════════════════════════════════════
//  UTILITÁRIOS
// ══════════════════════════════════════════════════════════════════════════════
function getAbaInsensivel(ss, nome) {
  const n = nome.toLowerCase().trim();
  for (const s of ss.getSheets()) {
    if (s.getName().toLowerCase().trim().includes(n)) return s;
  }
  return null;
}

function safeString(val) {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    // Usa local time para exibição
    return ('0'+val.getDate()).slice(-2)+'/'+('0'+(val.getMonth()+1)).slice(-2)+'/'+val.getFullYear();
  }
  return String(val).trim();
}

function extractNumber(v) {
  if (typeof v === "number") return v;
  let s = String(v).replace(/"/g,'').replace(/R\$\s*/g,'').trim();
  s = s.replace(/\s/g, '');

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  } else if (lastDot > -1) {
    const parts = s.split('.');
    if (parts[parts.length - 1].length !== 2 && parts[parts.length - 1].length !== 1) {
      s = s.replace(/\./g, '');
    }
  }
  
  s = s.replace(/[^\d.+\-]/g,'');
  return parseFloat(s) || 0;
}

/**
 * Chave de deduplicação — usa UTC para a data para evitar bug de timezone.
 * No Brasil (UTC-3), meia-noite UTC = 21h do dia anterior no horário local,
 * então getDate() retornaria o dia errado. getUTCDate() resolve isso.
 */
function chaveDedup(dataVal, descVal, valorVal) {
  let dataStr;
  if (dataVal instanceof Date) {
    dataStr = ('0'+dataVal.getUTCDate()).slice(-2)+'/'+
              ('0'+(dataVal.getUTCMonth()+1)).slice(-2)+'/'+
              dataVal.getUTCFullYear();
  } else {
    dataStr = String(dataVal).trim();
  }
  const descStr = String(descVal).toLowerCase().trim();
  const numVal  = Math.round(extractNumber(valorVal) * 100); // centavos
  return `${dataStr}|${descStr}|${numVal}`;
}

// ══════════════════════════════════════════════════════════════════════════════
//  DICIONÁRIO
// ══════════════════════════════════════════════════════════════════════════════
function carregarDicionario(ss) {
  const aba = getAbaInsensivel(ss,"DICIONARIO") || getAbaInsensivel(ss,"DICIONÁRIO");
  if (!aba) return [];
  const vals = aba.getDataRange().getValues();
  const mapa = [];
  for (let i = 1; i < vals.length; i++) {
    const chave  = safeString(vals[i][0]).toLowerCase().trim();
    const cat    = safeString(vals[i][1]).trim();
    const subcat = safeString(vals[i][2]).trim();
    if (chave && cat) mapa.push({chave, cat, subcat});
  }
  Logger.log("DICIONÁRIO: "+mapa.length+" regras");
  return mapa;
}

function buscarNoDicionario(desc, dic) {
  const d = desc.toLowerCase();
  for (const item of dic) { if (d.includes(item.chave)) return [item.cat, item.subcat||"",""]; }
  return null;
}

function criarDicionario() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba  = getAbaInsensivel(ss,"DICIONARIO")||getAbaInsensivel(ss,"DICIONÁRIO");
  if (!aba) aba = ss.insertSheet("DICIONÁRIO");

  aba.getRange("A1:C1").setValues([["Palavra-chave (contém)","Categoria","Sub-categoria"]]);
  aba.getRange("A1:C1").setBackground("#1a1a2e").setFontColor("#fff").setFontWeight("bold");
  [300,200,220].forEach((w,i) => aba.setColumnWidth(i+1,w));

  const ex = [
    ["fernando antonio marsicano","Retirada","Pro-Labore"],
    ["maria lourdes baquet","Retirada","Pro-Labore"],
    ["angela candelaria marsicano","Despesas Fixas","Salarios e Encargos"],
    ["franco antonio marsicano","Despesas Fixas","Salarios e Encargos"],
    ["escola sementinha","Retirada","Outros Gastos"],
    ["airbnb","Retirada","Outros Gastos"],
    ["hotmart","DAF","Cursos"],
    ["d l ramos leal","Despesas Fixas","Limpeza"],
    ["lwsa","DAF","Software"],
    ["celeste maria de souza","Despesas Fixas","Aluguel"],
    ["copel","Despesas Fixas","Água E Energia"],
    ["sanepar","Despesas Fixas","Água E Energia"],
    ["innon telecom","Despesas Fixas","Telefone E Internet"],
    ["adm cobranca","Despesas Fixas","Seguro carro"],
    ["grow fast marketing","Despesas Fixas","Marketing"],
    ["ruli maeda","Despesas Fixas","Marketing"],
    ["receita federal","DAF","Notas Imposto"],
    ["euro grass","CDP","Musgo"],
    ["jardins preservados","CDP","Plantas Preservadas"],
    ["mc flores","CDP","Plantas Artificiais"],
    ["arqi9","DAF","RT"],
    ["arqi 9","DAF","RT"],
    ["metal muller","CDP","Transporte"],
    ["parana banco","DAF","Emprestimo"],
    ["numo cobrancas","CDP","Vasos"],
    ["alexandro marques franco","CDP","Vasos"],
    ["google cloud","Despesas Fixas","Marketing"],
    ["baquet jardim vertical","",""],
  ];

  if (aba.getLastRow() <= 1) aba.getRange(2,1,ex.length,3).setValues(ex);
  const f = aba.getFilter(); if (f) f.remove();
  aba.getRange(1,1,aba.getLastRow(),3).createFilter();
  ss.setActiveSheet(aba);
  ui.alert("✅ DICIONÁRIO criado!",
    "Coluna A: palavra-chave na descrição\nColuna B: Categoria\nColuna C: Sub-categoria\n\n"+
    "Regras aqui têm PRIORIDADE sobre o automático.",ui.ButtonSet.OK);
}

// ══════════════════════════════════════════════════════════════════════════════
//  IMPORTAR DADOS — função principal
// ══════════════════════════════════════════════════════════════════════════════
function importarDados() {
  const ui = SpreadsheetApp.getUi();
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const abaImp = getAbaInsensivel(ss, ABA_IMPORTAR);
    if (!abaImp) { ui.alert("❌ Erro",'Aba "IMPORTAR" não encontrada.',ui.ButtonSet.OK); return; }

    const rows = abaImp.getDataRange().getValues();
    if (rows.length < 2) { ui.alert("⚠️ Aviso",'Aba "IMPORTAR" está vazia.',ui.ButtonSet.OK); return; }

    const resp = ui.alert("⏳ Processando...",
      "Categorizando e atualizando PROJETOS. Aguarde.",ui.ButtonSet.OK_CANCEL);
    if (resp !== ui.Button.OK) return;

    const dic = carregarDicionario(ss);
    const {dados, projetos, banco} = processarDados(ss, rows, dic);
    Logger.log("Processadas: "+dados.length+" | Banco: "+banco);

    if (dados.length === 0) {
      ui.alert("⚠️ Atenção",
        "Nenhuma transação importada.\nBanco detectado: "+banco+
        "\n\nPagSeguro: CODIGO;DATA;TIPO;DESCRICAO;VALOR"+
        "\nInfinity: Data,Hora,Tipo de transação,Nome,Detalhe,Valor",
        ui.ButtonSet.OK);
      return;
    }

    salvarNaPlanilha(ss, dados, projetos, banco);

  } catch(e) {
    ui.alert("❌ Erro",e.message+"\n(Linha "+(e.lineNumber||"?")+")",ui.ButtonSet.OK);
    Logger.log("ERRO: "+e.message);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
//  DETECÇÃO DE FORMATO
// ══════════════════════════════════════════════════════════════════════════════
function detectarBanco(rows) {
  const h = safeString(rows[0].join(",")).toLowerCase();
  if (h.includes("codigo")||h.includes("código")) return "PagSeguro";
  if (h.includes("tipo de transa")||(h.includes("hora")&&h.includes("detalhe"))) return "Infinity";
  return "Manual";
}

// ══════════════════════════════════════════════════════════════════════════════
//  PROCESSAMENTO
// ══════════════════════════════════════════════════════════════════════════════
function processarDados(ss, rows, dic) {
  const resultado = [];
  const projSet   = new Set();
  const banco     = detectarBanco(rows);
  const isPag     = banco === "PagSeguro";
  const isInf     = banco === "Infinity";

  const projecoesList = carregarProjecoes(ss);

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || !cols.length || safeString(cols[0]) === "") continue;

    let data="", desc="", valorRaw="", bancoDado=banco, clienteRaw="";

    if (isPag) {
      // ── PagSeguro: CODIGO;DATA;TIPO;DESCRICAO;VALOR ──────────────────────
      let p = cols;
      if (cols.length===1 || safeString(cols[1])==="") p = safeString(cols[0]).split(/[;,]/);
      if (p.length < 5) continue;
      data       = safeString(p[1]);
      clienteRaw = safeString(p[3]);
      desc       = safeString(p[2]) + (clienteRaw ? " - "+clienteRaw : "");
      valorRaw   = safeString(p[4]);
      bancoDado  = "PagSeguro";

    } else if (isInf) {
      // ── Infinity: Data,Hora,Tipo,Nome,Detalhe,Valor ──────────────────────
      let p = cols;
      if (cols.length < 6) p = safeString(cols[0]).split(",");
      if (p.length < 6) continue;
      const tipo   = safeString(p[2]);
      const nome   = safeString(p[3]);
      const det    = safeString(p[4]);
      if (tipo.toLowerCase().includes("tipo")) continue; // linha de cabeçalho interna
      data       = safeString(p[0]);
      clienteRaw = tipo.toLowerCase().includes("depósito") ? "InfinitePay" : nome;
      desc       = tipo + (nome ? " - "+nome : "") + (det && det!==nome ? " | "+det : "");
      valorRaw   = safeString(p[5]).replace(/"/g,"").trim();
      bancoDado  = "Infinity";

    } else {
      // ── Controle manual ──────────────────────────────────────────────────
      data      = safeString(cols[0]);
      desc      = safeString(cols[1]);
      valorRaw  = safeString(cols[2]);
      bancoDado = safeString(cols[3]) || "Manual";
    }

    if (!data || !valorRaw || data.toLowerCase()==="data") continue;

    const numValor   = extractNumber(valorRaw);
    const isPositivo = isInf
      ? valorRaw.trim().startsWith("+")
      : (numValor >= 0 && !valorRaw.trim().startsWith("-"));
    const descLow    = desc.toLowerCase();
    const isTransf   = ["resgate","saque","transferencia","transferência",
                        "pagamento de fatura","pagamento fatura"].some(x => descLow.includes(x));

    if (numValor === 0 && ["pagseguro","infinity"].includes(descLow)) continue;

    // Tentativa de Conciliação
    let conciliado = null;
    if (isPositivo && !isTransf) {
      conciliado = tentarConciliacao(data, Math.abs(numValor), bancoDado, desc, projecoesList);
    }

    if (conciliado) {
      const proj = conciliado.proj;
      const metodo = conciliado.metodo;
      const isAmbiguo = conciliado.isAmbiguo;
      
      // Marca projeção como reconciliada (em memória) para evitar duplo match
      proj.status = "Recebido";
      
      // Nome do projeto
      const projetoNome = proj.projeto || proj.nomeCliente || "Sem Projeto";
      if (projetoNome) projSet.add(projetoNome);
      
      // Comentário da revisão
      let revComment = isAmbiguo ? "⚠️ Revisar Conciliação — Ambíguo no CRM" : "";
      
      if (metodo === "Pix") {
        // Pix: Lança apenas a receita
        resultado.push([
          data,
          desc + " | Reconciliado Pix " + proj.nomeCliente,
          proj.valorEsperado,
          bancoDado,
          "Receitas",
          "Outras",
          projetoNome,
          revComment,
          proj
        ]);
      } else if (metodo === "Boleto") {
        // Boleto: Lança receita bruta + despesa de taxa de R$ 4,00
        resultado.push([
          data,
          desc + " | Reconciliado Boleto " + proj.nomeCliente,
          proj.valorEsperado,
          bancoDado,
          "Receitas",
          "Outras",
          projetoNome,
          revComment,
          proj
        ]);
        
        resultado.push([
          data,
          "Taxa de Boleto - " + proj.nomeCliente + " | " + projetoNome,
          -4.00,
          bancoDado,
          "DAF",
          "Taxas",
          projetoNome,
          revComment,
          null
        ]);
      } else if (metodo === "Cartão de Crédito") {
        // Cartão: Lança receita bruta + despesa de taxa real
        const taxaReal = proj.valorEsperado - Math.abs(numValor);
        resultado.push([
          data,
          desc + " | Reconciliado Cartão " + proj.nomeCliente,
          proj.valorEsperado,
          bancoDado,
          "Receitas",
          "Outras",
          projetoNome,
          revComment,
          proj
        ]);
        
        resultado.push([
          data,
          "Taxa de Cartão Infinity - " + projetoNome,
          -Math.abs(taxaReal),
          bancoDado,
          "DAF",
          "Taxas",
          projetoNome,
          revComment,
          null
        ]);
      }
    } else {
      // Comportamento original se não for conciliado
      let projeto = "";
      if (isPositivo && !isTransf) {
        projeto = clienteRaw || desc;
        if (projeto) projSet.add(projeto);
      }

      const finalNumber = isPositivo ? Math.abs(numValor) : -Math.abs(numValor);
      const valorTexto = finalNumber; // Passa como número nativo para a planilha

      // Dicionário tem prioridade
      const dictRes = buscarNoDicionario(desc, dic);
      let [cat, subcat, rev] = dictRes
        ? dictRes
        : mapearCategoria(desc, numValor, isPositivo, isTransf);

      // Dicionário com cat vazia = transferência interna
      if (dictRes && !cat) rev = REV_INTERNA;

      resultado.push([data, desc, valorTexto, bancoDado, cat, subcat, projeto, rev, null]);
    }
  }

  return {dados: resultado, projetos: projSet, banco};
}

// ══════════════════════════════════════════════════════════════════════════════
//  REGRAS DE MAPEAMENTO
// ══════════════════════════════════════════════════════════════════════════════
function mapearCategoria(descricao, numValor, isPositivo, isTransf) {
  const d = descricao.toLowerCase();

  if (isTransf) return ["","",REV_FATURA];

  if (isPositivo) {
    if (d.includes("rendimento")||d.includes("credito da conta")) return ["Receitas","Financeiras",""];
    if (d.includes("depósito infinitepay")||d.includes("deposito infinitepay")||
        d.includes("depósito de vendas")) return ["Receitas","Outras",REV_RECEITA];
    if (d.includes("baquet jardim vertical")) return ["","",REV_INTERNA];
    return ["Receitas","Outras",REV_RECEITA];
  }

  // SÓCIOS → Retirada
  if (d.includes("fernando antonio marsicano")||d.includes("fernando marsicano"))
    return ["Retirada","Pro-Labore",REV_SOCIO];
  if (d.includes("maria lourdes baquet"))
    return ["Retirada","Pro-Labore",REV_SOCIO];

  // FUNCIONÁRIOS → Despesas Fixas
  if (d.includes("angela candelaria")||d.includes("angela marsicano"))
    return ["Despesas Fixas","Salarios e Encargos",REV_SOCIO];
  if (d.includes("franco antonio marsicano")||d.includes("franco marsicano"))
    return ["Despesas Fixas","Salarios e Encargos",REV_SOCIO];

  // RETIRADAS PESSOAIS
  if (d.includes("escola sementinha")) return ["Retirada","Outros Gastos",""];
  if (d.includes("airbnb"))            return ["Retirada","Outros Gastos",""];
  if (d.includes("seichonoie"))        return ["Retirada","Outros Gastos",""];
  if (d.includes("baquet jardim vertical")) return ["","",REV_INTERNA];

  // DESPESAS FIXAS
  if (d.includes("celeste maria de souza")||d.includes("aluguel"))
    return ["Despesas Fixas","Aluguel",""];
  if (d.includes("claro")||d.includes("innon telecom")||d.includes("compass servicos")||
      d.includes("tim s")||d.includes("vivo"))
    return ["Despesas Fixas","Telefone E Internet",""];
  if (d.includes("copel")) return ["Despesas Fixas","Água E Energia",""];
  if (d.includes("sanepar")) return ["Despesas Fixas","Água E Energia",""];
  if (d.includes("adm cobranca")||d.includes("adm,cobranca")||d.includes("bem protege"))
    return ["Despesas Fixas","Seguro carro",""];
  if (d.includes("d l ramos leal")||d.includes("contabilidade"))
    return ["DAF","Contador",""];
  if (d.includes("lwsa")||d.includes("bling")) return ["DAF","Software",""];
  if (d.includes("canva")||d.includes("zul digital")) return ["DAF","Software",""];
  if (d.includes("grow fast marketing")||d.includes("ruli maeda kohatsu"))
    return ["Despesas Fixas","Marketing",""];
  if (d.includes("google cloud")||d.includes("google ads")||
      d.includes("meta platforms")||d.includes("facebook"))
    return ["Despesas Fixas","Marketing",""];
  if (d.includes("andreza aparecida bueno")) return ["Despesas Fixas","Limpeza",""];

  // DAF
  if (d.includes("hotmart")||d.includes("kiwify")||d.includes("udemy")||
      d.includes("hora de codar")||d.includes("zoop brasil"))
    return ["DAF","Cursos",""];
  if (d.includes("receita federal")) return ["DAF","Notas Imposto",""];
  if (d.includes("cef matriz")) return ["Despesas Fixas","Salarios e Encargos",""];
  if (d.includes("detran")||d.includes("departamento de transito")||
      d.includes("fundo da justica")||d.includes("municipio de colombo")||
      d.includes("boleto - detran"))
    return ["DAF","Multas transito",""];
  if (d.includes("governo do parana")&&numValor<0) return ["DAF","Notas Imposto",""];
  if (d.includes("solumedi")||d.includes("qualymed")||
      d.includes("farmacia")||d.includes("hiperfarma"))
    return ["DAF","Plano de saude",""];
  if (d.includes("parana banco")) return ["DAF","Emprestimo",""];

  // INSUMOS DE PROJETO → CDP
  if (d.includes("mc flores")||d.includes("dama distribuidora")||d.includes("albergoni flores"))
    return ["CDP","Plantas Artificiais",""];
  if (d.includes("o&t plantas ornamentais")||d.includes("mayk abel felisberto")||
      d.includes("marcos boscheco lissa")||d.includes("j&m comercio de flores")||
      d.includes("j m f mudas florestais")||d.includes("henrry de quadros moura")||
      d.includes("gerson honorio alves")||d.includes("alexandre kaled"))
    return ["CDP","Plantas Natu",""];
  if (d.includes("jardins preservados")) return ["CDP","Plantas Preservadas",""];
  if (d.includes("d3 distribuidora de acabamentos")) return ["CDP","Substrato",""];
  if (d.includes("euro grass")) return ["CDP","Musgo",""];
  if (d.includes("britador volta grande")||d.includes("valdinei lopes carvalho"))
    return ["CDP","Substrato",""];
  if (d.includes("numo cobrancas")||d.includes("alexandro marques franco")||
      d.includes("innoform industria")||d.includes("wmc embalagens")||
      d.includes("wmc comercio de embalagens"))
    return ["CDP","Vasos",""];
  if (d.includes("arqi 9")||d.includes("arqi9")||d.includes("petillo arq")||
      d.includes("ds arquitetura e interiores")||d.includes("thais guides tiemann")||
      d.includes("daniela martins sanches"))
    return ["DAF","RT",""];
  if (d.includes("alda rabello campos")||d.includes("odiclei vicente")||
      d.includes("claudenir luiz schaedler")||d.includes("atividade jardim")||
      d.includes("green ville limpeza"))
    return ["CDP","Tercerizados",""];
  if (d.includes("l b log transportes")||d.includes("lmv transportes")||
      d.includes("vanderlei dos santos depetris")||d.includes("danilo aparecido brandolim")||
      d.includes("trans grand")||d.includes("marcelo ribeiro fonseca")||
      d.includes("roseli batista bordinhao"))
    return ["CDP","Transporte",""];
  if (d.includes("metal muller")) return ["CDP","Transporte",""];
  if (d.includes("valdeci a ferragens")||d.includes("hidra com mat")||
      d.includes("hidra comercio de materiais")||d.includes("hidrelt instalacao")||
      d.includes("glavan osasco")||d.includes("nort colombo")||
      d.includes("jctm embalagens")||d.includes("comercial andres")||
      d.includes("madeireira jatoba")||d.includes("eletro sao marcos")||
      d.includes("balaroti")||d.includes("pix marketplace")||
      d.includes("papelaria star")||d.includes("bucco irrigacao")||
      d.includes("nossol comercio"))
    return ["CDP","Outros",""];

  // DESPESAS VARIAVEIS (pessoais)
  if (d.includes("restaurante")||d.includes("rest ")||d.includes("padoca")||
      d.includes("panificadora")||d.includes("buffet")||d.includes("ifood")||
      d.includes("ifood.com")||d.includes("if com agencia")||d.includes("subway")||
      d.includes("chb alimentos")||d.includes("hortifruti")||d.includes("supermercado")||
      d.includes("giganteata")||d.includes("gigante atacadista")||d.includes("ms supermercado")||
      d.includes("muffato")||d.includes("condor")||d.includes("carrefour")||
      d.includes("farmacia ponto popular")||d.includes("joao do gas")||
      d.includes("rodrigo gas")||d.includes("festval")||d.includes("jim.com")||
      d.includes("aviario osasco")||d.includes("mercado")||
      d.includes("garante distribuidora")||d.includes("pescados gabriel")||
      d.includes("rede burn gas")||d.includes("99 food")||d.includes("irmaos muffato"))
    return ["Despesas Variaveis","Alimentação",""];
  if (d.includes("auto posto")||d.includes("posto de servicos")||d.includes("posto ")||
      d.includes("combust")||d.includes("gasolina")||d.includes("rede fukami")||
      d.includes("com combustiveis rubi")||d.includes("combustiveis rubi"))
    return ["Despesas Variaveis","Gasolina",""];
  if (d.includes("mais vagas")||d.includes("park show")||
      d.includes("estacionamento")||d.includes("estapar"))
    return ["Despesas Variaveis","Estacionamento",""];
  if (d.includes("on tecnologia de mobilidade")||d.includes("uber")||d.includes("99app"))
    return ["CDP","Transporte",""];

  return ["","",REV_SEM_CAT];
}

// ══════════════════════════════════════════════════════════════════════════════
//  SALVAR NA PLANILHA (APPEND com dedup ou SUBSTITUIR)
// ══════════════════════════════════════════════════════════════════════════════
function salvarNaPlanilha(ss, dados, projSet, banco) {
  const ui  = SpreadsheetApp.getUi();
  const cab = ["Data","Descrição","Valor","Banco","Categoria","Sub-categoria","Projeto","Revisão"];
  let aba   = getAbaInsensivel(ss, ABA_NOME);

  // Cria aba se não existe
  if (!aba) {
    aba = ss.insertSheet("FINANCEIRO");
    aba.getRange(1,1,1,cab.length).setValues([cab]);
    _formatarCabecalho(aba, cab.length);
    _gravarLinhas(aba, dados, projSet, 2, false);
    
    // Atualiza status das projeções reconciliadas
    const matchedEfetivos = dados.map(r => r[8]).filter(p => p !== null && p !== undefined);
    atualizarStatusProjecoes(ss, matchedEfetivos);
    
    ui.alert("✅ Concluído!",_resumo(dados,projSet.size,banco,dados.length,0),ui.ButtonSet.OK);
    return;
  }

  const ultimaLinha = aba.getLastRow();

  // Aba vazia
  if (ultimaLinha <= 1) {
    if (ultimaLinha === 0) {
      aba.getRange(1,1,1,cab.length).setValues([cab]);
      _formatarCabecalho(aba, cab.length);
    }
    _gravarLinhas(aba, dados, projSet, 2, false);
    
    const matchedEfetivos = dados.map(r => r[8]).filter(p => p !== null && p !== undefined);
    atualizarStatusProjecoes(ss, matchedEfetivos);
    
    ui.alert("✅ Concluído!",_resumo(dados,projSet.size,banco,dados.length,0),ui.ButtonSet.OK);
    return;
  }

  // Aba tem dados → pergunta com opções claras
  const existentes = ultimaLinha - 1;
  const resposta = ui.alert(
    "📋 FINANCEIRO já tem " + existentes + " lançamentos",
    "Como deseja importar os " + dados.length + " registros do IMPORTAR?\n\n" +
    "▶ SIM = AGREGAR a continuação\n" +
    "   (mantém tudo, ignora duplicatas, ordena por data)\n\n" +
    "▶ NÃO = SUBSTITUIR tudo\n" +
    "   (apaga os " + existentes + " existentes e reimporta)\n\n" +
    "▶ CANCELAR = Não fazer nada",
    ui.ButtonSet.YES_NO_CANCEL
  );

  if (resposta === ui.Button.CANCEL) return;

  if (resposta === ui.Button.NO) {
    // SUBSTITUIR
    aba.clearContents();
    aba.getDataRange().clearDataValidations();
    aba.getDataRange().clearFormat();
    aba.getRange(1,1,1,cab.length).setValues([cab]);
    _formatarCabecalho(aba, cab.length);
    _gravarLinhas(aba, dados, projSet, 2, false);
    
    const matchedEfetivos = dados.map(r => r[8]).filter(p => p !== null && p !== undefined);
    atualizarStatusProjecoes(ss, matchedEfetivos);
    
    ui.alert("✅ Substituído!",_resumo(dados,projSet.size,banco,dados.length,0),ui.ButtonSet.OK);
    return;
  }

  // AGREGAR — detecta duplicatas com chaveDedup (UTC + extractNumber)
  const leitura = aba.getRange(2, 1, existentes, 3).getValues();
  const chaves  = new Set();
  for (const r of leitura) chaves.add(chaveDedup(r[0], r[1], r[2]));

  const novos = dados.filter(r => !chaves.has(chaveDedup(r[0], r[1], r[2])));
  const ignorados = dados.length - novos.length;

  if (novos.length === 0) {
    ui.alert("ℹ️ Sem novidades",
      "Todos os " + dados.length + " lançamentos já existem na planilha.\n" +
      "Nenhum registro foi adicionado.\n\n" +
      "🔁 " + ignorados + " duplicatas detectadas e ignoradas.",ui.ButtonSet.OK);
    return;
  }

  const primeiraVazia = ultimaLinha + 1;
  _gravarLinhas(aba, novos, projSet, primeiraVazia, true);
  
  const matchedEfetivos = novos.map(r => r[8]).filter(p => p !== null && p !== undefined);
  atualizarStatusProjecoes(ss, matchedEfetivos);
  
  ui.alert("✅ Agregado!",_resumo(novos,projSet.size,banco,novos.length,ignorados),ui.ButtonSet.OK);
}

// ── Grava linhas + formatação + validações ────────────────────────────────────
function _gravarLinhas(aba, dados, projSet, primeiraLinha, isAppend) {
  if (!dados.length) return;
  const cab = ["Data","Descrição","Valor","Banco","Categoria","Sub-categoria","Projeto","Revisão"];

  const dadosGravar = dados.map(r => r.slice(0, 8));
  aba.getRange(primeiraLinha, 1, dados.length, cab.length).setValues(dadosGravar);
  
  // Força o formato de Moeda com 2 casas decimais na coluna Valor (coluna C)
  aba.getRange(primeiraLinha, 3, dados.length, 1).setNumberFormat('"R$" #,##0.00');

  if (!isAppend) _formatarCabecalho(aba, cab.length);

  // Filtro cobrindo todas as linhas
  const total = aba.getLastRow();
  const flt   = aba.getFilter();
  if (flt) flt.remove();
  aba.getRange(1, 1, total, cab.length).createFilter();

  // Categoria (col E)
  aba.getRange(primeiraLinha, 5, dados.length, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(Object.keys(SUBCATS),true).setAllowInvalid(true).build()
  );

  // Sub-categoria (col F) — bloco contíguo por categoria
  _validacaoSubcat(aba, dados, primeiraLinha);

  // Projeto (col G)
  _atualizarProjetos(aba, projSet, dados.length, primeiraLinha);

  // Cores
  _colorir(aba, dados, primeiraLinha);
}

function _formatarCabecalho(aba, ncols) {
  aba.getRange(1,1,1,ncols)
     .setBackground("#1a1a2e").setFontColor("#ffffff")
     .setFontWeight("bold").setFontSize(11);
  [100,380,120,100,180,180,200,260].forEach((w,i)=>aba.setColumnWidth(i+1,w));
  aba.setFrozenRows(1);
}

// Sub-categoria por bloco contíguo (1 API call por bloco de mesma categoria)
function _validacaoSubcat(aba, dados, offset) {
  const regras = {};
  for (const [cat, subs] of Object.entries(SUBCATS)) {
    regras[cat] = SpreadsheetApp.newDataValidation()
      .requireValueInList(subs,true).setAllowInvalid(true).build();
  }
  let i = 0;
  while (i < dados.length) {
    const cat = dados[i][4];
    if (!cat || !regras[cat]) { i++; continue; }
    let j = i+1;
    while (j < dados.length && dados[j][4] === cat) j++;
    aba.getRange(offset+i, 6, j-i, 1).setDataValidation(regras[cat]);
    i = j;
  }
}

function _atualizarProjetos(abaFin, projSet, nLinhas, offset) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let abaPrj = getAbaInsensivel(ss,"PROJETOS");
  if (!abaPrj) {
    abaPrj = ss.insertSheet("PROJETOS");
    abaPrj.getRange("A1").setValue("Projetos Ativos").setFontWeight("bold");
    abaPrj.setColumnWidth(1,280);
  }
  const col = abaPrj.getRange("A:A").getValues();
  let lastRow=0;
  const exist = new Set();
  for (let i=0;i<col.length;i++) {
    const v=String(col[i][0]).trim();
    if(v){lastRow=i+1; exist.add(v.toLowerCase());}
  }
  if(lastRow<1){abaPrj.getRange("A1").setValue("Projetos Ativos").setFontWeight("bold");lastRow=1;}
  const novos=[];
  projSet.forEach(p=>{p=String(p).trim();if(p&&!exist.has(p.toLowerCase())){novos.push([p]);exist.add(p.toLowerCase());}});
  if(novos.length) abaPrj.getRange(lastRow+1,1,novos.length,1).setValues(novos);
  abaFin.getRange(offset,7,nLinhas,1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInRange(abaPrj.getRange("A2:A"),true).setAllowInvalid(true).build()
  );
}

function _colorir(aba, dados, offset) {
  const cores={
    "Receitas":          {bg:"#d4edda",fg:"#155724"},
    "Retirada":          {bg:"#d6eaf8",fg:"#1a5276"},
    "Despesas Fixas":    {bg:"#cce5ff",fg:"#004085"},
    "Despesas Variaveis":{bg:"#ffe0b2",fg:"#7f4000"},
    "DAF":               {bg:"#f8d7da",fg:"#721c24"},
    "CDP":               {bg:"#e2f7e9",fg:"#1a5c2e"},
    "Investimentos":     {bg:"#e2d9f3",fg:"#3d1a78"}
  };
  const amBg="#fff9c4", amFg="#6b5900";
  const grupos={}, boldH=[];
  for(let i=0;i<dados.length;i++){
    const cat=dados[i][4], rev=safeString(dados[i][7]), linha=offset+i;
    let bg,fg;
    if (rev.indexOf("Ambíguo") > -1 || rev.indexOf("Divergência") > -1) {
      bg = "#ffe0cc";
      fg = "#7f2000";
      boldH.push(`H${linha}`);
    } else if(rev.startsWith("⚠️")||rev.startsWith("🔁")){
      bg=amBg;fg=amFg;boldH.push(`H${linha}`);
    } else{
      bg=(cores[cat]||{bg:"#ffffff"}).bg;fg=(cores[cat]||{fg:"#000000"}).fg;
    }
    const k=`${bg}|${fg}`;
    if(!grupos[k])grupos[k]={bg,fg,ranges:[]};
    grupos[k].ranges.push(`A${linha}:H${linha}`);
  }
  for(const{bg,fg,ranges}of Object.values(grupos))
    aba.getRangeList(ranges).setBackground(bg).setFontColor(fg);
  if(boldH.length)aba.getRangeList(boldH).setFontWeight("bold");
}

function _resumo(dados, nProjetos, banco, adicionados, ignorados) {
  const cont={};
  let rev=0;
  for(const r of dados){const g=r[4]||"A Classificar";cont[g]=(cont[g]||0)+1;if(safeString(r[7]).startsWith("⚠️"))rev++;}
  let msg=`✅ ${adicionados} lançamentos importados (${banco})\n`;
  if(ignorados>0)     msg+=`🔁 ${ignorados} duplicatas ignoradas\n`;
  if(nProjetos>0)     msg+=`📌 ${nProjetos} projetos atualizados\n`;
  if(rev>0)           msg+=`🟡 ${rev} linhas amarelas para revisar\n`;
  msg+="\n";
  for(const[g,c]of Object.entries(cont).sort())msg+=`${g}: ${c}\n`;
  return msg;
}

// ══════════════════════════════════════════════════════════════════════════════
//  CORRIGIR CATEGORIAS
// ══════════════════════════════════════════════════════════════════════════════
function corrigirCategorias() {
  const ui=SpreadsheetApp.getUi();
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  const aba=getAbaInsensivel(ss,ABA_NOME);
  if(!aba){ui.alert("❌ Erro","Aba FINANCEIRO não encontrada.",ui.ButtonSet.OK);return;}
  const dados=aba.getDataRange().getValues();
  if(dados.length<2){ui.alert("⚠️ Aviso","Sem dados.",ui.ButtonSet.OK);return;}

  const rev={};
  for(const[cat,subs]of Object.entries(SUBCATS))
    for(const s of subs) rev[s.toLowerCase().trim()]=cat;

  let ok=0, nao=0;
  const laranja=[];
  for(let i=1;i<dados.length;i++){
    const cat=safeString(dados[i][4]);   // col E (índice 4)
    const sub=safeString(dados[i][5]);   // col F (índice 5)
    if(!sub) continue;
    const subL=sub.toLowerCase().trim();
    const subsL=(SUBCATS[cat]||[]).map(s=>s.toLowerCase().trim());
    if(subsL.includes(subL)) continue;
    const catCorr=rev[subL];
    if(catCorr){
      aba.getRange(i+1,5).setValue(catCorr); // col E = Categoria
      ok++;
    } else {
      laranja.push(i+1);
      aba.getRange(i+1,8).setValue("⚠️ Sub-categoria não corresponde — revisar");
      nao++;
    }
  }
  if(laranja.length)
    aba.getRangeList(laranja.map(r=>`A${r}:H${r}`)).setBackground("#ffe0cc").setFontColor("#7f2000");
  ui.alert("✅ Correção",`Corrigidos: ${ok}\nNão resolvidos (laranja): ${nao}`,ui.ButtonSet.OK);
}

// ══════════════════════════════════════════════════════════════════════════════
//  MENU
// ══════════════════════════════════════════════════════════════════════════════
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("🌿 Baquet Financeiro")
    .addItem("▶ Importar / Atualizar Dados",            "importarDados")
    .addSeparator()
    .addItem("🔧 Corrigir Categorias Automaticamente",  "corrigirCategorias")
    .addSeparator()
    .addItem("📖 Criar / Abrir DICIONÁRIO de Regras",   "criarDicionario")
    .addToUi();
}

// ══════════════════════════════════════════════════════════════════════════════
//  CONCILIAÇÃO INTELIGENTE (Ponte CRM -> Financeiro)
// ══════════════════════════════════════════════════════════════════════════════

function carregarProjecoes(ss) {
  try {
    const aba = ss.getSheetByName("PROJECOES");
    if (!aba) return [];
    const vals = aba.getDataRange().getValues();
    const projecoes = [];
    // Cabeçalhos: ID Projeção (0), Data de Vencimento (1), Nome do Cliente (2), Valor Esperado (3), Método Esperado (4), Projeto (5), Status (6)
    for (let i = 1; i < vals.length; i++) {
      const id = String(vals[i][0]).trim();
      const dataVencRaw = vals[i][1];
      const nomeCliente = String(vals[i][2]).trim();
      const valorEsperado = extractNumber(vals[i][3]);
      const metodoEsperado = String(vals[i][4]).trim();
      const projeto = String(vals[i][5]).trim();
      const status = String(vals[i][6]).trim();
      
      if (id && status === "Pendente") {
        projecoes.push({
          rowNum: i + 1,
          id: id,
          dataVenc: parseData(dataVencRaw),
          nomeCliente: nomeCliente,
          valorEsperado: valorEsperado,
          metodoEsperado: metodoEsperado,
          projeto: projeto,
          status: status
        });
      }
    }
    Logger.log("PROJECOES: " + projecoes.length + " pendentes carregadas");
    return projecoes;
  } catch (err) {
    Logger.log("Erro em carregarProjecoes: " + err.toString());
    return [];
  }
}

function parseData(val) {
  if (val instanceof Date) return val;
  if (!val) return null;
  const s = String(val).trim();
  
  // dd/MM/yyyy
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  }
  // yyyy-MM-dd
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const parsed = Date.parse(s);
  if (!isNaN(parsed)) return new Date(parsed);
  return null;
}

function diferencaEmDias(d1, d2) {
  if (!d1 || !d2) return 9999;
  // Zera as horas para comparar apenas os dias
  const date1 = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate());
  const date2 = new Date(d2.getFullYear(), d2.getMonth(), d2.getDate());
  const diffTime = Math.abs(date1.getTime() - date2.getTime());
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

function tentarConciliacao(dataTrans, valorTrans, bancoDado, descTrans, projecoesList) {
  const dataT = parseData(dataTrans);
  if (!dataT) return null;
  
  const candidatos = [];
  
  for (let proj of projecoesList) {
    if (proj.status !== "Pendente") continue;
    
    // 1. Pix Match: exato valor e data (+/- 5 dias)
    if (proj.metodoEsperado === "Pix") {
      const diffDias = diferencaEmDias(dataT, proj.dataVenc);
      if (diffDias <= 5) {
        if (Math.abs(valorTrans - proj.valorEsperado) < 0.01) {
          candidatos.push({ proj: proj, diffDias: diffDias, metodo: "Pix" });
        }
      }
    }
    
    // 2. Boleto Match: esperado - R$ 4,00 e data (+/- 5 dias)
    else if (proj.metodoEsperado === "Boleto") {
      const diffDias = diferencaEmDias(dataT, proj.dataVenc);
      if (diffDias <= 5) {
        if (Math.abs(valorTrans - (proj.valorEsperado - 4.00)) < 0.01) {
          candidatos.push({ proj: proj, diffDias: diffDias, metodo: "Boleto" });
        }
      }
    }
    
    // 3. Cartão de Crédito Match (Infinity): sem comparar nomes, apenas valor com taxas de 1.5% a 13% e data (+/- 7 dias)
    else if (proj.metodoEsperado === "Cartão de Crédito" || bancoDado === "Infinity") {
      const diffDias = diferencaEmDias(dataT, proj.dataVenc);
      if (diffDias <= 7) {
        const taxaMin = proj.valorEsperado * 0.87;    // 13% de taxa máxima
        const taxaMax = proj.valorEsperado * 0.985;   // 1.5% de taxa mínima
        if (valorTrans >= taxaMin - 0.01 && valorTrans <= taxaMax + 0.01) {
          candidatos.push({ proj: proj, diffDias: diffDias, metodo: "Cartão de Crédito" });
        }
      }
    }
  }
  
  if (candidatos.length === 0) return null;
  
  // Ordena os candidatos pela proximidade de data (diferença em dias)
  candidatos.sort((a, b) => a.diffDias - b.diffDias);
  
  const escolhido = candidatos[0];
  const isAmbiguo = candidatos.length > 1;
  
  return {
    proj: escolhido.proj,
    metodo: escolhido.metodo,
    isAmbiguo: isAmbiguo
  };
}

function atualizarStatusProjecoes(ss, matchedProjs) {
  if (!matchedProjs || matchedProjs.length === 0) return;
  const abaProj = ss.getSheetByName("PROJECOES");
  if (!abaProj) return;
  
  for (let m of matchedProjs) {
    if (m.rowNum) {
      abaProj.getRange(m.rowNum, 7).setValue("Recebido");
    }
  }
  Logger.log("Atualizados status de " + matchedProjs.length + " projeções para Recebido");
}
