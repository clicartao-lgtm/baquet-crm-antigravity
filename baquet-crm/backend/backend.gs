// Baquet CRM & ERP - Google Apps Script Backend (API) - v16.0 - ERP Stable
// ==========================================
// Estrutura da planilha "Leads":
// A=ID, B=Data, C=Nome, D=Telefone, E=Etapa, F=Notas,
// G=Local, H=Ambiente, I=DataEntrega, J=Orcamento, K=Servicos, L=Medidas, M=Etiquetas
// N=ValorRecebido, O=SaldoDevedor, P=ListaMateriais, Q=ImagemReferencia, R=Atendente, S=JSON_Orcamento

const SHEET_NAME = 'Leads';

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.getSheets()[0];
  return sheet;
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
// Setup de Abas e Colunas Automático
// ==========================================
function ensureSetup_(ss) {
  let sheetLeads = getSheet();
  if (sheetLeads.getRange(1, 19).getValue() === '') {
    sheetLeads.getRange(1, 19).setValue('JSON_Orcamento');
  }

  let sheetConfig = ss.getSheetByName('Configuracoes');
  if (!sheetConfig) {
    sheetConfig = ss.insertSheet('Configuracoes');
    sheetConfig.getRange('A1:B1').setValues([['Chave', 'Valor']]).setFontWeight('bold');
    sheetConfig.getRange('A2:B4').setValues([
      ['Taxa Cartao', '12'],
      ['RT', '10'],
      ['Custo Placa Primavera', '40']
    ]);
  }

  let sheetForn = ss.getSheetByName('Fornecedores');
  if (!sheetForn) {
    sheetForn = ss.insertSheet('Fornecedores');
    sheetForn.getRange('A1:B1').setValues([['Nome', 'Categoria']]).setFontWeight('bold');
    sheetForn.getRange('A2:B2').setValues([['Fornecedor Exemplo', 'Materiais']]);
  }
}

// ==========================================
// Verificar duplicidade — retorna { isDuplicate, existingId }
// ==========================================
function normalizePhoneDigits_(tel) {
  if (!tel) return '';
  var s = tel.toString().replace(/\D/g, '');
  // Se for Brasil e tiver DDI 55, opcionalmente remover para facilitar comparação interna
  return s;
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

function applyUpdateData_(sheet, postData) {
  var id = postData.id;
  if (!id) return buildErrorResponse('id obrigatório');

  var dataRows = sheet.getDataRange().getValues();
  for (var i = 1; i < dataRows.length; i++) {
    if (dataRows[i][0] === id) {
      var telefoneEdit = postData.telefone || '';
      if (telefoneEdit && (telefoneEdit.toString().indexOf('+') === 0 || telefoneEdit.toString().indexOf('=') === 0)) {
        telefoneEdit = "'" + telefoneEdit;
      }

      var row = i + 1;
      sheet.getRange(row, 3).setValue(postData.nome || '');
      sheet.getRange(row, 4).setValue(telefoneEdit);
      sheet.getRange(row, 5).setValue(postData.etapa || '');
      sheet.getRange(row, 6).setValue(postData.notas || '');
      sheet.getRange(row, 7).setValue(postData.local || '');
      sheet.getRange(row, 8).setValue(postData.ambiente || '');
      sheet.getRange(row, 9).setValue(postData.data_entrega || '');
      sheet.getRange(row, 10).setValue(postData.orcamento || '');
      sheet.getRange(row, 11).setValue(postData.servicos || '');
      sheet.getRange(row, 12).setValue(postData.medidas || '');
      sheet.getRange(row, 13).setValue(postData.etiquetas || '');
      sheet.getRange(row, 14).setValue(postData.valor_recebido || '');
      sheet.getRange(row, 15).setValue(postData.saldo_devedor || '');
      sheet.getRange(row, 16).setValue(postData.lista_materiais || '');
      sheet.getRange(row, 17).setValue(postData.imagem_referencia || '');
      if (postData.atendente) sheet.getRange(row, 18).setValue(postData.atendente);
      sheet.getRange(row, 19).setValue(postData.json_orcamento || '');
      return buildSuccessResponse({ id: id });
    }
  }
  return buildErrorResponse('Lead não encontrado.');
}

function doGet(e) {
  try {
    const sheet = getSheet();
    const action = e.parameter.action;

    // --- Novas Rotas para Orçamento Híbrido ---
    if (action === 'get_config') {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      ensureSetup_(ss);
      const sheetConfig = ss.getSheetByName('Configuracoes');
      const data = sheetConfig.getDataRange().getValues();
      const config = {};
      for (let i = 1; i < data.length; i++) {
        if (data[i][0]) config[data[i][0]] = data[i][1];
      }
      return buildSuccessResponse(config);
    }

    if (action === 'get_fornecedores') {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      ensureSetup_(ss);
      const sheetForn = ss.getSheetByName('Fornecedores');
      const data = sheetForn.getDataRange().getValues();
      const fornecedores = [];
      for (let i = 1; i < data.length; i++) {
        if (data[i][0]) fornecedores.push({ nome: data[i][0], categoria: data[i][1] });
      }
      return buildSuccessResponse(fornecedores);
    }

    if (action === 'get_by_phone') {
      const tel = e.parameter.telefone || '';
      if (!tel) return buildErrorResponse('Telefone obrigatório');
      
      console.log('Buscando lead por telefone:', tel);
      
      const dataRows = sheet.getDataRange().getValues();
      const headers = dataRows[0];
      
      for (let i = 1; i < dataRows.length; i++) {
        var sheetTel = dataRows[i][3];
        if (phonesMatchDuplicate_(tel, sheetTel)) {
          console.log('Lead encontrado na linha:', i + 1);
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
      console.warn('Lead não encontrado para o telefone:', tel);
      return buildErrorResponse('Lead não encontrado', { not_found: true });
    }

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

    // Listar todos
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const leads = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[0]) continue;
      let lead = {};
      for (let j = 0; j < headers.length; j++) {
        let val = row[j];
        if (val instanceof Date) {
          val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        lead[headers[j].toString().toLowerCase().trim()] = val;
      }
      leads.push(lead);
    }
    return buildSuccessResponse(leads);
  } catch (err) {
    return buildErrorResponse(err.toString());
  }
}

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSetup_(ss);

    const sheet = getSheet();
    const postData = JSON.parse(e.postData.contents);
    const action = postData.action;

    if (action === 'create') {
      const nome = postData.nome || 'Sem Nome';
      const telefone = postData.telefone || '';

      // Check duplicate
      const dataRows = sheet.getDataRange().getValues();
      let existingId = null;
      for (let i = 1; i < dataRows.length; i++) {
        if (phonesMatchDuplicate_(telefone, dataRows[i][3])) {
          existingId = dataRows[i][0];
          break;
        }
      }

      if (existingId) {
        return buildErrorResponse('duplicated', { id: existingId });
      }

      const id = Utilities.getUuid();
      const agora = new Date();
      const dataStr = Utilities.formatDate(agora, 'America/Sao_Paulo', 'dd/MM/yyyy');
      
      let telText = telefone;
      if (telText.startsWith('+')) telText = "'" + telText;

      sheet.insertRowBefore(2);
      sheet.getRange(2, 1, 1, 19).setValues([[
        id, dataStr, nome, telText, postData.etapa || 'Novo lead',
        postData.notas || '', postData.local || '', postData.ambiente || '',
        postData.data_entrega || '', postData.orcamento || '', postData.servicos || '',
        postData.medidas || '', postData.etiquetas || '', postData.valor_recebido || '',
        postData.saldo_devedor || '', postData.lista_materiais || '', postData.imagem_referencia || '', postData.atendente || 'Desconhecido', postData.json_orcamento || ''
      ]]);
      
      return buildSuccessResponse({ id: id, nome: nome });
    }

    if (action === 'update_stage') {
      const id = postData.id;
      const stage = postData.etapa;
      const dataRows = sheet.getDataRange().getValues();
      for (let i = 1; i < dataRows.length; i++) {
        if (dataRows[i][0] === id) {
          sheet.getRange(i + 1, 5).setValue(stage);
          return buildSuccessResponse({ id: id, etapa: stage });
        }
      }
      return buildErrorResponse('Lead não encontrado');
    }

    if (action === 'update_data') {
      return applyUpdateData_(sheet, postData);
    }

    if (action === 'delete') {
      const id = postData.id;
      const dataRows = sheet.getDataRange().getValues();
      for (let i = 1; i < dataRows.length; i++) {
        if (dataRows[i][0] === id) {
          sheet.deleteRow(i + 1);
          return buildSuccessResponse({ deleted: true });
        }
      }
      return buildErrorResponse('Lead não encontrado');
    }

    if (action === 'get_by_phone') {
      const tel = postData.telefone || '';
      if (!tel) return buildErrorResponse('Telefone obrigatório');
      
      console.log('Buscando lead por telefone (POST):', tel);
      
      const dataRows = sheet.getDataRange().getValues();
      const headers = dataRows[0];
      
      for (let i = 1; i < dataRows.length; i++) {
        var sheetTel = dataRows[i][3];
        if (phonesMatchDuplicate_(tel, sheetTel)) {
          console.log('Lead encontrado na linha:', i + 1);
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
      console.warn('Lead não encontrado para o telefone:', tel);
      return buildErrorResponse('Lead não encontrado', { not_found: true });
    }

    if (action === 'get_by_id') {
      const id = postData.id || '';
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

    return buildErrorResponse('Ação inválida.');
  } catch (err) {
    return buildErrorResponse(err.toString());
  }
}
