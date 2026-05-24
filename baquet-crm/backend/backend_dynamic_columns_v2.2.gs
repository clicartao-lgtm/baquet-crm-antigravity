// Baquet CRM - Google Apps Script Backend (API) - v2.2 - 100% Dynamic Columns
// ==========================================
// Estrutura da planilha "Leads" é detectada dinamicamente com base nos cabeçalhos da linha 1.
// Nomes de colunas suportados incluem acentos, maiúsculas/minúsculas e o sufixo "(R$)" (ex: "Orçamento (R$)").

const SHEET_NAME = 'Leads';

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('Leads');
  if (!sheet) sheet = ss.getSheets()[0];
  return sheet;
}

// Função criada exclusivamente para você rodar e autorizar o Google a conectar as planilhas!
function autorizarScript() {
  try {
    SpreadsheetApp.openById('1i2Qm72KfPP56YP0MKzZ6ON-k681-hG2qiTQ2qREfXOYg');
    Logger.log("Autorizado com sucesso!");
  } catch (e) {
    Logger.log("Erro: " + e.toString());
  }
}

function buildSuccessResponse(data) {
  return ContentService.createTextOutput(JSON.stringify({ status: 'success', data: data }))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildErrorResponse(errorMsg, extraData) {
  const payload = { status: 'error', message: errorMsg };
  if (extraData) Object.assign(payload, extraData);
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doOptions(e) {
  return ContentService.createTextOutput("")
    .setMimeType(ContentService.MimeType.TEXT);
}

// ==========================================
// Mapeamento Dinâmico de Colunas
// ==========================================
function getColumnIndices(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return {};
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const indices = {};
  
  // Normalization helper
  function normalize(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  const normHeaders = headers.map(h => normalize(h));

  const fieldCandidates = {
    id: ['id'],
    data: ['data', 'criadoem', 'datacriacao'],
    nome: ['nome', 'nomeprojeto', 'cliente', 'projeto'],
    telefone: ['telefone', 'celular', 'phone', 'whatsapp'],
    etapa: ['etapa', 'fase', 'status', 'estagio'],
    notas: ['notas', 'notasehistorico', 'nota', 'observacoes', 'historico'],
    local: ['local', 'statusdolocal', 'statuslocal'],
    ambiente: ['ambiente'],
    data_entrega: ['dataentrega', 'dataprevista', 'dataprevistaparaentrega', 'data_prevista'],
    orcamento: ['orcamento', 'valor', 'budget', 'orcamentor'],
    servicos: ['servicos', 'servico'],
    medidas: ['medidas', 'medida', 'medidasquantidades'],
    etiquetas: ['etiquetas', 'etiqueta', 'tags'],
    valor_recebido: ['valorrecebido', 'adiantamento', 'recebido', 'valor_recebido', 'valorrecebidor'],
    saldo_devedor: ['saldodevedor', 'saldo', 'saldo_devedor', 'saldodevedorr'],
    lista_materiais: ['listamateriais', 'materiais', 'lista_materiais', 'listademateriais'],
    imagem_referencia: ['imagemreferencia', 'linkimagem', 'foto', 'imagem', 'anexo', 'imagem_referencia', 'imagemdereferencia'],
    id_evento_agenda: ['ideventoagenda', 'id_evento', 'ideventocalendario', 'eventoid', 'calendarid', 'idevento', 'iddoevento', 'iddevento', 'idoevento']
  };

  for (const [field, candidates] of Object.entries(fieldCandidates)) {
    let foundCol = -1;
    // 1. Exact match
    for (const cand of candidates) {
      const idx = normHeaders.indexOf(normalize(cand));
      if (idx !== -1) {
        foundCol = idx + 1;
        break;
      }
    }
    // 2. Substring match
    if (foundCol === -1) {
      for (const cand of candidates) {
        const normCand = normalize(cand);
        const idx = normHeaders.findIndex(h => h.includes(normCand) || normCand.includes(h));
        if (idx !== -1) {
          foundCol = idx + 1;
          break;
        }
      }
    }
    indices[field] = foundCol;
  }
  
  return indices;
}

function buildRowArray_(cols, fieldValues, numCols) {
  var rowArr = new Array(numCols);
  for (var i = 0; i < numCols; i++) {
    rowArr[i] = "";
  }
  for (var field in cols) {
    var colIdx = cols[field];
    if (colIdx > 0 && colIdx <= numCols) {
      rowArr[colIdx - 1] = fieldValues[field] !== undefined ? fieldValues[field] : "";
    }
  }
  return rowArr;
}

// ==========================================
// Verificar duplicidade — retorna { isDuplicate, existingId }
// ==========================================
function normalizePhoneDigits_(tel) {
  return (tel || '').toString().replace(/\D/g, '');
}

function phonesMatchDuplicate_(a, b) {
  var x = normalizePhoneDigits_(a);
  var y = normalizePhoneDigits_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  
  var xClean = x.startsWith('55') ? x.substring(2) : x;
  var yClean = y.startsWith('55') ? y.substring(2) : y;
  
  if (xClean.length >= 10 && yClean.length >= 10) {
    return xClean.substring(xClean.length - 10) === yClean.substring(yClean.length - 10);
  }
  
  return false;
}

function checkDuplicate(sheet, nome, telefone) {
  const dataRows = sheet.getDataRange().getValues();
  const nomeLower = (nome || '').toLowerCase().trim();
  const cols = getColumnIndices(sheet);

  for (let i = 1; i < dataRows.length; i++) {
    const rowId = dataRows[i][0];
    if (!rowId) continue;

    // 1. Telefone
    if (telefone && cols.telefone > 0 && phonesMatchDuplicate_(telefone, dataRows[i][cols.telefone - 1])) {
      return { isDuplicate: true, existingId: rowId };
    }

    // 2. Nome
    if (nomeLower && nomeLower !== 'sem nome (novo lead)' && nomeLower !== 'desconhecido' && nomeLower !== 'sem nome') {
      const existingName = cols.nome > 0 ? (dataRows[i][cols.nome - 1] || '').toString().toLowerCase().trim() : '';
      if (existingName === nomeLower) {
        return { isDuplicate: true, existingId: rowId };
      }
    }
  }
  return { isDuplicate: false, existingId: null };
}

// ==========================================
// Atualiza colunas do lead (usado por doPost e doGet update_data)
// ==========================================
function applyUpdateData_(sheet, postData) {
  var id = postData.id;
  if (!id) return buildErrorResponse('id obrigatório');

  var dataRows = sheet.getDataRange().getValues();
  var cols = getColumnIndices(sheet);

  for (var i = 1; i < dataRows.length; i++) {
    if (dataRows[i][0] === id) {
      var telefoneEdit = postData.telefone || '';
      if (telefoneEdit && (telefoneEdit.toString().indexOf('+') === 0 || telefoneEdit.toString().indexOf('=') === 0)) {
        telefoneEdit = "'" + telefoneEdit;
      }

      var row = i + 1;
      var dataEntregaAnterior = cols.data_entrega > 0 ? sheet.getRange(row, cols.data_entrega).getValue() : '';
      if (cols.nome > 0) sheet.getRange(row, cols.nome).setValue(postData.nome || '');
      if (cols.telefone > 0) sheet.getRange(row, cols.telefone).setValue(telefoneEdit);
      if (cols.etapa > 0) sheet.getRange(row, cols.etapa).setValue(postData.etapa || '');
      if (cols.notas > 0) sheet.getRange(row, cols.notas).setValue(postData.notas || '');
      if (cols.local > 0) sheet.getRange(row, cols.local).setValue(postData.local || '');
      if (cols.ambiente > 0) sheet.getRange(row, cols.ambiente).setValue(postData.ambiente || '');
      if (cols.data_entrega > 0) sheet.getRange(row, cols.data_entrega).setValue(postData.data_entrega || '');
      if (cols.orcamento > 0) sheet.getRange(row, cols.orcamento).setValue(postData.orcamento || '');
      if (cols.servicos > 0) sheet.getRange(row, cols.servicos).setValue(postData.servicos || '');
      if (cols.medidas > 0) sheet.getRange(row, cols.medidas).setValue(postData.medidas || '');
      if (cols.etiquetas > 0) sheet.getRange(row, cols.etiquetas).setValue(postData.etiquetas || '');
      if (cols.valor_recebido > 0) sheet.getRange(row, cols.valor_recebido).setValue(postData.valor_recebido || '');
      if (cols.saldo_devedor > 0) sheet.getRange(row, cols.saldo_devedor).setValue(postData.saldo_devedor || '');
      if (cols.lista_materiais > 0) sheet.getRange(row, cols.lista_materiais).setValue(postData.lista_materiais || '');
      if (cols.imagem_referencia > 0) sheet.getRange(row, cols.imagem_referencia).setValue(postData.imagem_referencia || '');
      
      // Auto-sync se etapa for Fechado → Projeções Financeiras
      if (postData.etapa === 'Fechado') {
        syncLeadToProjecao(id, sheet);
      }

      // Sincroniza com Google Calendar se o campo estiver presente na atualização (permite criar, atualizar ou cancelar se apagado)
      if (postData.hasOwnProperty('data_entrega')) {
        syncLeadToCalendar_(id, sheet, dataEntregaAnterior);
      }
      
      return buildSuccessResponse({ id: id });
    }
  }
  return buildErrorResponse('Lead não encontrado.');
}

// ==========================================
// doGet — Lê leads ou cria via GET (extensão Chrome)
// ==========================================
function doGet(e) {
  try {
    const sheet = getSheet();
    const action = e.parameter.action;

    // Criação via GET (para driblar CORS da extensão)
    if (action === 'create') {
      const nome     = e.parameter.nome || 'Sem Nome';
      const telefone = e.parameter.telefone || '';
      const dup = checkDuplicate(sheet, nome, telefone);
      if (dup.isDuplicate) {
        return buildErrorResponse('duplicated', { id: dup.existingId });
      }

      const id    = Utilities.getUuid();
      const agora = new Date();
      const data  = Utilities.formatDate(agora, 'America/Sao_Paulo', 'dd/MM/yyyy');
      const etapa = e.parameter.etapa || 'Novo lead';

      let telefoneText = telefone;
      if (telefoneText.startsWith('+') || telefoneText.startsWith('=')) {
        telefoneText = "'" + telefoneText;
      }

      const fieldValues = {
        id: id,
        data: data,
        nome: nome,
        telefone: telefoneText,
        etapa: etapa,
        notas: e.parameter.notas || '',
        local: e.parameter.local || '',
        ambiente: e.parameter.ambiente || '',
        data_entrega: e.parameter.data_entrega || '',
        orcamento: e.parameter.orcamento || '',
        servicos: e.parameter.servicos || '',
        medidas: e.parameter.medidas || '',
        etiquetas: e.parameter.etiquetas || '',
        valor_recebido: e.parameter.valor_recebido || '',
        saldo_devedor: e.parameter.saldo_devedor || '',
        lista_materiais: e.parameter.lista_materiais || '',
        imagem_referencia: e.parameter.imagem_referencia || ''
      };

      const cols = getColumnIndices(sheet);
      const numCols = sheet.getLastColumn() || 17;
      const rowArr = buildRowArray_(cols, fieldValues, numCols);
      sheet.appendRow(rowArr);
      return buildSuccessResponse({ id: id, nome: nome });
    }

    // Atualização via GET
    if (action === 'update_data') {
      var fields = {
        id: e.parameter.id,
        nome: e.parameter.nome || '',
        telefone: e.parameter.telefone || '',
        etapa: e.parameter.etapa || '',
        notas: e.parameter.notas || '',
        local: e.parameter.local || '',
        ambiente: e.parameter.ambiente || '',
        data_entrega: e.parameter.data_entrega || '',
        orcamento: e.parameter.orcamento || '',
        servicos: e.parameter.servicos || '',
        medidas: e.parameter.medidas || '',
        etiquetas: e.parameter.etiquetas || '',
        valor_recebido: e.parameter.valor_recebido || '',
        saldo_devedor: e.parameter.saldo_devedor || '',
        lista_materiais: e.parameter.lista_materiais || '',
        imagem_referencia: e.parameter.imagem_referencia || ''
      };
      return applyUpdateData_(sheet, fields);
    }

    // Busca lead por telefone
    if (action === 'get_by_phone') {
      const tel = e.parameter.telefone || '';
      if (!tel) return buildErrorResponse('Telefone obrigatório');
      
      const dataRows = sheet.getDataRange().getValues();
      const headers = dataRows[0];
      const cols = getColumnIndices(sheet);
      
      for (let i = 1; i < dataRows.length; i++) {
        if (cols.telefone > 0 && phonesMatchDuplicate_(tel, dataRows[i][cols.telefone - 1])) {
          let lead = {};
          for (let j = 0; j < headers.length; j++) {
            let key = headers[j].toString().toLowerCase().trim();
            let val = dataRows[i][j];
            if (val instanceof Date) {
              val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
            }
            lead[key] = val;
          }
          return buildSuccessResponse(lead);
        }
      }
      return buildErrorResponse('Lead não encontrado', { not_found: true });
    }

    // Busca lead por ID
    if (action === 'get_by_id') {
      const id = e.parameter.id || '';
      if (!id) return buildErrorResponse('ID obrigatório');
      
      const dataRows = sheet.getDataRange().getValues();
      const headers = dataRows[0];
      
      for (let i = 1; i < dataRows.length; i++) {
        if (dataRows[i][0] === id) {
          let lead = {};
          for (let j = 0; j < headers.length; j++) {
            let key = headers[j].toString().toLowerCase().trim();
            let val = dataRows[i][j];
            if (val instanceof Date) {
              val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
            }
            lead[key] = val;
          }
          return buildSuccessResponse(lead);
        }
      }
      return buildErrorResponse('Lead não encontrado', { not_found: true });
    }

    // Leitura padrão: retorna todos os leads
    const data    = sheet.getDataRange().getValues();
    const headers = data[0];
    const leads   = [];

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[0]) continue;
      let lead = {};
      for (let j = 0; j < headers.length; j++) {
        let val = row[j];
        if (val instanceof Date) {
          val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        lead[headers[j]] = val;
      }
      leads.push(lead);
    }

    return buildSuccessResponse(leads);
  } catch (err) {
    return buildErrorResponse(err.toString());
  }
}

// ==========================================
// doPost — Cria / Atualiza / Exclui via POST (PWA)
// ==========================================
function doPost(e) {
  try {
    const sheet    = getSheet();
    const postData = JSON.parse(e.postData.contents);
    const action   = postData.action;

    // ------ CREATE ------
    if (action === 'create') {
      const nome     = postData.nome || 'Sem Nome';
      const telefone = postData.telefone || '';

      const dup = checkDuplicate(sheet, nome, telefone);
      if (dup.isDuplicate) {
        return buildErrorResponse('duplicated', { id: dup.existingId });
      }

      const id    = Utilities.getUuid();
      const agora = new Date();
      const data  = Utilities.formatDate(agora, 'America/Sao_Paulo', 'dd/MM/yyyy');
      const etapa = postData.etapa || 'Novo lead';

      let telefoneText = telefone;
      if (telefoneText.startsWith('+') || telefoneText.startsWith('=')) {
        telefoneText = "'" + telefoneText;
      }

      const fieldValues = {
        id: id,
        data: data,
        nome: nome,
        telefone: telefoneText,
        etapa: etapa,
        notas: postData.notas        || '',
        local: postData.local        || '',
        ambiente: postData.ambiente     || '',
        data_entrega: postData.data_entrega || '',
        orcamento: postData.orcamento    || '',
        servicos: postData.servicos     || '',
        medidas: postData.medidas      || '',
        etiquetas: postData.etiquetas    || '',
        valor_recebido: postData.valor_recebido || '',
        saldo_devedor: postData.saldo_devedor || '',
        lista_materiais: postData.lista_materiais || '',
        imagem_referencia: postData.imagem_referencia || ''
      };

      const cols = getColumnIndices(sheet);
      const numCols = sheet.getLastColumn() || 17;
      const rowArr = buildRowArray_(cols, fieldValues, numCols);

      sheet.insertRowBefore(2);
      sheet.getRange(2, 1, 1, numCols).setValues([rowArr]);
      return buildSuccessResponse({ id: id, nome: nome });

    // ------ UPDATE STAGE ------
    } else if (action === 'update_stage') {
      const id = postData.id;
      const novaEtapa = postData.etapa;
      const dataRows = sheet.getDataRange().getValues();
      const cols = getColumnIndices(sheet);

      for (let i = 1; i < dataRows.length; i++) {
        if (dataRows[i][0] === id) {
          if (cols.etapa > 0) {
            sheet.getRange(i + 1, cols.etapa).setValue(novaEtapa);
          } else {
            sheet.getRange(i + 1, 5).setValue(novaEtapa); // fallback
          }
          
          // Auto-sync se etapa for Fechado
          if (novaEtapa === 'Fechado') {
            syncLeadToProjecao(id, sheet);
          }
          
          return buildSuccessResponse({ id: id, etapa: novaEtapa });
        }
      }
      return buildErrorResponse('Lead não encontrado.');

    // ------ UPDATE DATA ------
    } else if (action === 'update_data') {
      return applyUpdateData_(sheet, postData);

    // ------ DELETE ------
    } else if (action === 'delete') {
      const id = postData.id;
      const dataRows = sheet.getDataRange().getValues();
      for (let i = 1; i < dataRows.length; i++) {
        if (dataRows[i][0] === id) {
          sheet.deleteRow(i + 1);
          return buildSuccessResponse({ deleted: true });
        }
      }
      return buildErrorResponse('Lead não encontrado.');

    // ------ EXPORT FINANCEIRO ------
    } else if (action === 'export_financeiro') {
      const id = postData.id;
      const nome = postData.nome || 'Fechamento';
      const valor = postData.orcamento || 0;
      
      let finSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Financeiro');
      if (!finSheet) {
        finSheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet('Financeiro');
        finSheet.appendRow(['Data', 'Descrição/Projeto', 'Valor', 'Categoria', 'Status']);
      }
      
      const agora = new Date();
      const dataStr = Utilities.formatDate(agora, 'America/Sao_Paulo', 'dd/MM/yyyy');
      
      finSheet.appendRow([dataStr, nome, valor, 'Receita de Projeto', 'Recebido']);
      return buildSuccessResponse({ exported: true });
      
    // ------ UPLOAD DE IMAGEM ------
    } else if (action === 'upload_image') {
      const base64Data = postData.image;
      const fileName = postData.filename || 'Referencia_Baquet.png';
      const leadId = postData.id;
      
      if (!base64Data) return buildErrorResponse('Nenhuma imagem enviada.');
      
      let folder;
      const folders = DriveApp.getFoldersByName('Referências Baquet');
      if (folders.hasNext()) {
        folder = folders.next();
      } else {
        folder = DriveApp.createFolder('Referências Baquet');
      }
      
      const blob = Utilities.newBlob(Utilities.base64Decode(base64Data.split(',')[1] || base64Data), 'image/png', fileName);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const fileUrl = file.getUrl();
      
      if (leadId) {
        const dataRows = sheet.getDataRange().getValues();
        const cols = getColumnIndices(sheet);
        for (let i = 1; i < dataRows.length; i++) {
          if (dataRows[i][0] === leadId) {
            if (cols.imagem_referencia > 0) {
              sheet.getRange(i + 1, cols.imagem_referencia).setValue(fileUrl);
            } else {
              sheet.getRange(i + 1, 17).setValue(fileUrl); // fallback
            }
            break;
          }
        }
      }
      
      return buildSuccessResponse({ fileUrl: fileUrl });
    }

    return buildErrorResponse('Ação inválida.');
  } catch (err) {
    return buildErrorResponse(err.toString());
  }
}

// ==============================================================================
//  Sincronização de Lead para Aba PROJECOES (Ponte CRM -> Financeiro)
// ==============================================================================
function syncLeadToProjecao(id, sheet) {
  try {
    if (!sheet) sheet = getSheet();
    const dataRows = sheet.getDataRange().getValues();
    let rowIdx = -1;
    for (let i = 1; i < dataRows.length; i++) {
      if (dataRows[i][0] === id) {
        rowIdx = i;
        break;
      }
    }
    if (rowIdx === -1) return;

    const rowData = dataRows[rowIdx];
    const cols = getColumnIndices(sheet);

    const nome = cols.nome > 0 ? rowData[cols.nome - 1] : "";
    const etapa = cols.etapa > 0 ? rowData[cols.etapa - 1] : "";
    const saldoDevedor = cols.saldo_devedor > 0 ? extractNumber_(rowData[cols.saldo_devedor - 1]) : 0;
    const notas = cols.notas > 0 ? rowData[cols.notas - 1] : "";
    const dataEntregaRaw = cols.data_entrega > 0 ? rowData[cols.data_entrega - 1] : "";
    
    // Só sincroniza se a etapa for "Fechado"
    if (etapa !== 'Fechado') return;

    // Métodos suportados: Pix, Boleto ou Cartão de Crédito
    const notasLower = String(notas || '').toLowerCase();
    let metodoEsperado = 'Cartão de Crédito'; // Default
    if (notesMatch_(notasLower, 'pix')) {
      metodoEsperado = 'Pix';
    } else if (notesMatch_(notasLower, 'boleto')) {
      metodoEsperado = 'Boleto';
    } else if (notesMatch_(notasLower, 'cartao', 'cartão', 'credito', 'crédito')) {
      metodoEsperado = 'Cartão de Crédito';
    }

    let dataVencimentoStr = '';
    if (dataEntregaRaw instanceof Date) {
      dataVencimentoStr = ('0'+dataEntregaRaw.getDate()).slice(-2)+'/'+('0'+(dataEntregaRaw.getMonth()+1)).slice(-2)+'/'+dataEntregaRaw.getFullYear();
    } else if (dataEntregaRaw) {
      dataVencimentoStr = String(dataEntregaRaw);
    } else {
      const vencDefault = new Date();
      vencDefault.setDate(vencDefault.getDate() + 15);
      dataVencimentoStr = ('0'+vencDefault.getDate()).slice(-2)+'/'+('0'+(vencDefault.getMonth()+1)).slice(-2)+'/'+vencDefault.getFullYear();
    }

    // Conexão com a Planilha Financeira
    const FINANCEIRO_ID = '1i2Qm72KfPP56YP0MKzZ6ON-k681-hG2qiTQ2qREfXOYg';
    let ssFin;
    try {
      ssFin = SpreadsheetApp.openById(FINANCEIRO_ID);
    } catch (e) {
      Logger.log("Aviso: Não foi possível abrir a Planilha Financeira pelo ID. Usando planilha ativa. Erro: " + e.toString());
      ssFin = SpreadsheetApp.getActiveSpreadsheet();
    }

    let projSheet = ssFin.getSheetByName('PROJECOES');
    if (!projSheet) {
      projSheet = ssFin.insertSheet('PROJECOES');
      projSheet.appendRow(['ID Projeção', 'Data de Vencimento', 'Nome do Cliente', 'Valor Esperado', 'Método Esperado', 'Projeto', 'Status']);
      projSheet.getRange('A1:G1').setBackground('#1a1a2e').setFontColor('#ffffff').setFontWeight('bold');
      projSheet.setFrozenRows(1);
      projSheet.setColumnWidths(1, 7, [150, 150, 200, 120, 150, 200, 100]);
    }

    const projRows = projSheet.getDataRange().getValues();
    const projId = 'CRM-PROJ-' + id.substring(0, 8); // ID amigável curto
    let foundProjIdx = -1;
    for (let j = 1; j < projRows.length; j++) {
      if (projRows[j][0] === projId) {
        foundProjIdx = j;
        break;
      }
    }

    const newValues = [projId, dataVencimentoStr, nome, saldoDevedor, metodoEsperado, nome, 'Pendente'];

    if (foundProjIdx !== -1) {
      // Se já existe, atualiza os dados apenas se o status atual for Pendente
      const statusAtual = projRows[foundProjIdx][6];
      if (statusAtual === 'Pendente') {
        projSheet.getRange(foundProjIdx + 1, 1, 1, 7).setValues([newValues]);
      }
    } else {
      // Adiciona nova projeção se o saldo devedor for maior que 0
      if (saldoDevedor > 0) {
        projSheet.appendRow(newValues);
      }
    }
  } catch (err) {
    Logger.log("Erro em syncLeadToProjecao: " + err.toString());
  }
}

function notesMatch_(text, ...keywords) {
  for (let kw of keywords) {
    if (text.indexOf(kw) > -1) return true;
  }
  return false;
}

// Extrai números de forma limpa para Apps Script
function extractNumber_(v) {
  if (typeof v === "number") return v;
  if (!v) return 0;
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
  }
  s = s.replace(/[^\d.+\-]/g,'');
  return parseFloat(s) || 0;
}

// ==============================================================================
//  Integração CRM ⇆ Google Calendar
//  Cria ou atualiza (upsert) um evento de Dia Inteiro quando a data de entrega
//  é preenchida no modal do CRM ou do WhatsApp. Anti-duplicata via coluna
//  "ID do Evento" na planilha Leads.
// ==============================================================================
function syncLeadToCalendar_(id, sheet, dataEntregaAnterior) {
  try {
    if (!sheet) sheet = getSheet();
    const dataRows = sheet.getDataRange().getValues();
    const cols = getColumnIndices(sheet);

    // Encontra a linha do lead pelo ID
    let rowIdx = -1;
    for (let i = 1; i < dataRows.length; i++) {
      if (dataRows[i][0] === id) { rowIdx = i; break; }
    }
    if (rowIdx === -1) { Logger.log('Calendar: lead não encontrado, id=' + id); return; }

    const rowData = dataRows[rowIdx];

    // ---- Leitura dos campos ----
    const nome     = cols.nome     > 0 ? String(rowData[cols.nome - 1]     || '').trim() : '';
    const telefone = cols.telefone > 0 ? String(rowData[cols.telefone - 1] || '').trim() : '';
    const medidas  = cols.medidas  > 0 ? String(rowData[cols.medidas - 1]  || '').trim() : '';
    const notas    = cols.notas    > 0 ? String(rowData[cols.notas - 1]    || '').trim() : '';
    const dataEntregaRaw = cols.data_entrega > 0 ? rowData[cols.data_entrega - 1] : null;

    // ---- Sem data ou data removida → deleta o evento do calendário se existir e limpa o ID na planilha ----
    if (!dataEntregaRaw || String(dataEntregaRaw).trim() === "") {
      const eventoIdAtual = cols.id_evento_agenda > 0
        ? String(rowData[cols.id_evento_agenda - 1] || '').trim()
        : '';
      
      if (eventoIdAtual || dataEntregaAnterior) {
        let deletado = false;
        try {
          const calendar = CalendarApp.getDefaultCalendar();
          
          // 1. Tenta deletar por ID
          if (eventoIdAtual) {
            const evento = calendar.getEventById(eventoIdAtual);
            if (evento) {
              evento.deleteEvent();
              deletado = true;
              Logger.log('Calendar: data apagada, evento correspondente deletado por ID. id=' + eventoIdAtual);
            }
          }
          
          // 2. Se não deletou por ID (ou não achou), mas temos a data antiga, deleta por busca de título na data antiga
          if (!deletado && dataEntregaAnterior) {
            let oldDate;
            if (dataEntregaAnterior instanceof Date) {
              oldDate = dataEntregaAnterior;
            } else {
              const s = String(dataEntregaAnterior).trim();
              let p;
              if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
                p = s.substring(0, 10).split('-');
                oldDate = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
              } else if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
                p = s.split('/');
                oldDate = new Date(parseInt(p[2]), parseInt(p[1]) - 1, parseInt(p[0]));
              }
            }
            
            if (oldDate && !isNaN(oldDate.getTime())) {
              const termoBusca = '[Baquet] ' + nome;
              const eventos = calendar.getEventsForDay(oldDate);
              for (let ev of eventos) {
                if (ev.getTitle().indexOf(termoBusca) > -1) {
                  ev.deleteEvent();
                  deletado = true;
                  Logger.log('Calendar (Contingência): evento deletado por data e título. Título: ' + ev.getTitle());
                }
              }
            }
          }
        } catch (errDel) {
          Logger.log('Calendar: erro ao deletar evento associado: ' + errDel.toString());
        }
        
        // Zera o ID do evento na planilha
        if (cols.id_evento_agenda > 0) {
          sheet.getRange(rowIdx + 1, cols.id_evento_agenda).setValue('');
        }
      }
      return;
    }

    // ---- Conversão robusta de data → objeto Date em São Paulo ----
    //  Aceita: Date (do Sheets), 'yyyy-MM-dd' (input HTML), 'dd/MM/yyyy' (planilha BR)
    let eventDate;
    if (dataEntregaRaw instanceof Date) {
      // O Sheets pode retornar um objeto Date com UTC midnight; extraímos ano/mês/dia no TZ do script
      const formatted = Utilities.formatDate(dataEntregaRaw, 'America/Sao_Paulo', 'yyyy-MM-dd');
      const p = formatted.split('-');
      eventDate = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
    } else {
      const s = String(dataEntregaRaw).trim();
      let p;
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        // ISO: yyyy-MM-dd
        p = s.substring(0, 10).split('-');
        eventDate = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
      } else if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
        // BR: dd/MM/yyyy
        p = s.split('/');
        eventDate = new Date(parseInt(p[2]), parseInt(p[1]) - 1, parseInt(p[0]));
      } else {
        Logger.log('Calendar: formato de data não reconhecido: ' + s);
        return;
      }
    }
    if (isNaN(eventDate.getTime())) { Logger.log('Calendar: data inválida para id=' + id); return; }

    // ---- Conteúdo do evento ----
    const titulo = '[Baquet] ' + nome + (telefone ? ' | ' + telefone : '');
    const descricao = [
      nome      ? '👤 Cliente/Projeto: ' + nome      : '',
      telefone  ? '📞 Telefone: '        + telefone  : '',
      medidas   ? '📐 Medidas/Qtd:\n'    + medidas   : '',
      notas     ? '📝 Notas:\n'          + notas     : ''
    ].filter(Boolean).join('\n\n');

    // ---- Calendário padrão do usuário ----
    const calendar = CalendarApp.getDefaultCalendar();

    // ---- Upsert: cria ou atualiza ----
    const eventoIdAtual = cols.id_evento_agenda > 0
      ? String(rowData[cols.id_evento_agenda - 1] || '').trim()
      : '';

    let eventoIdNovo = eventoIdAtual;

    if (eventoIdAtual) {
      // Tenta encontrar e atualizar o evento existente
      try {
        const evento = calendar.getEventById(eventoIdAtual);
        if (evento) {
          evento.setTitle(titulo);
          evento.setDescription(descricao);
          // Atualiza a data (recria como AllDay requer deletar e recriar no Calendar API simples)
          const dataAtualStr = Utilities.formatDate(evento.getAllDayStartDate(), 'America/Sao_Paulo', 'yyyy-MM-dd');
          const dataNovaStr  = Utilities.formatDate(eventDate, 'America/Sao_Paulo', 'yyyy-MM-dd');
          if (dataAtualStr !== dataNovaStr) {
            evento.deleteEvent();
            const novoEvento = calendar.createAllDayEvent(titulo, eventDate, { description: descricao });
            eventoIdNovo = novoEvento.getId();
          }
          Logger.log('Calendar: evento atualizado, id=' + eventoIdNovo);
        } else {
          throw new Error('Evento não encontrado pelo ID salvo, recriando.');
        }
      } catch (errUpd) {
        Logger.log('Calendar: erro ao atualizar, criando novo. ' + errUpd.toString());
        // Se a exclusão falhou por ID, mas temos a data anterior, tentamos deletar o antigo por data e título!
        if (dataEntregaAnterior) {
          try {
            let oldDate;
            if (dataEntregaAnterior instanceof Date) {
              oldDate = dataEntregaAnterior;
            } else {
              const s = String(dataEntregaAnterior).trim();
              let p;
              if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
                p = s.substring(0, 10).split('-');
                oldDate = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
              } else if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
                p = s.split('/');
                oldDate = new Date(parseInt(p[2]), parseInt(p[1]) - 1, parseInt(p[0]));
              }
            }
            
            if (oldDate && !isNaN(oldDate.getTime())) {
              const termoBusca = '[Baquet] ' + nome;
              const eventos = calendar.getEventsForDay(oldDate);
              for (let ev of eventos) {
                if (ev.getTitle().indexOf(termoBusca) > -1) {
                  ev.deleteEvent();
                  Logger.log('Calendar (Contingência na Atualização): evento antigo deletado por data e título: ' + ev.getTitle());
                }
              }
            }
          } catch (e) {
            Logger.log('Calendar: falha na contingência de deleção da atualização: ' + e.toString());
          }
        }
        const novoEvento = calendar.createAllDayEvent(titulo, eventDate, { description: descricao });
        eventoIdNovo = novoEvento.getId();
      }
    } else {
      // Nenhum evento registrado → cria novo
      const novoEvento = calendar.createAllDayEvent(titulo, eventDate, { description: descricao });
      eventoIdNovo = novoEvento.getId();
      Logger.log('Calendar: evento criado, id=' + eventoIdNovo);
    }

    // ---- Salva o ID do evento na coluna "ID do Evento" da planilha ----
    if (cols.id_evento_agenda > 0) {
      if (eventoIdNovo !== eventoIdAtual) {
        sheet.getRange(rowIdx + 1, cols.id_evento_agenda).setValue(eventoIdNovo);
      }
    } else {
      Logger.log('Calendar: coluna "ID do Evento" não encontrada na planilha. Criando automaticamente...');
      try {
        const lastCol = sheet.getLastColumn();
        sheet.getRange(1, lastCol + 1).setValue("ID do Evento");
        cols.id_evento_agenda = lastCol + 1;
        sheet.getRange(rowIdx + 1, cols.id_evento_agenda).setValue(eventoIdNovo);
        Logger.log('Calendar: coluna "ID do Evento" criada na coluna ' + (lastCol + 1));
      } catch (e) {
        Logger.log('Calendar: erro ao criar coluna ID do Evento: ' + e.toString());
      }
    }

  } catch (err) {
    Logger.log('Erro em syncLeadToCalendar_: ' + err.toString());
  }
}
