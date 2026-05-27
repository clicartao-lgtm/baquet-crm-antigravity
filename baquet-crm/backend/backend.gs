// Baquet CRM & ERP - Google Apps Script Backend (API) - v16.0 - ERP Stable
// ==========================================
// Estrutura da planilha "Leads":
// A=ID, B=Data, C=Nome, D=Telefone, E=Etapa, F=Notas,
// G=Local, H=Ambiente, I=DataEntrega, J=Orcamento, K=Servicos, L=Medidas, M=Etiquetas
// N=ValorRecebido, O=SaldoDevedor, P=ListaMateriais, Q=ImagemReferencia, R=Atendente, S=JSON_Orcamento
// T=DataVisita, U=DataInstalacao, V=Endereco, W=IDEventoVisita, X=IDEventoInstalacao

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
  let headers = sheetLeads.getRange(1, 19, 1, 7).getValues()[0];
  
  let needsUpdate = false;
  if (headers[0] !== 'JSON_Orcamento') needsUpdate = true;
  if (headers[1] !== 'ID do Evento') needsUpdate = true;
  if (headers[2] !== 'Data de Visita') needsUpdate = true;
  if (headers[3] !== 'Data de Instalação') needsUpdate = true;
  if (headers[4] !== 'Endereço') needsUpdate = true;
  if (headers[5] !== 'ID Evento Visita') needsUpdate = true;
  if (headers[6] !== 'ID Evento Instalação') needsUpdate = true;
  
  if (needsUpdate) {
    let rowValues = sheetLeads.getRange(1, 1, 1, 25).getValues()[0];
    rowValues[18] = 'JSON_Orcamento';
    rowValues[19] = 'ID do Evento';
    rowValues[20] = 'Data de Visita';
    rowValues[21] = 'Data de Instalação';
    rowValues[22] = 'Endereço';
    rowValues[23] = 'ID Evento Visita';
    rowValues[24] = 'ID Evento Instalação';
    sheetLeads.getRange(1, 1, 1, 25).setValues([rowValues]);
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

      // Novos campos de agenda (deslocados a partir de U = 21)
      var dataVisitaAnterior = sheet.getRange(row, 21).getValue();
      var dataInstalacaoAnterior = sheet.getRange(row, 22).getValue();
      sheet.getRange(row, 21).setValue(postData.data_visita || '');
      sheet.getRange(row, 22).setValue(postData.data_instalacao || '');
      sheet.getRange(row, 23).setValue(postData.endereco || '');

      // Sincroniza com Google Calendar
      if (postData.hasOwnProperty('data_visita') || postData.hasOwnProperty('data_instalacao')) {
        syncLeadToCalendar_(id, sheet, row, dataVisitaAnterior, dataInstalacaoAnterior);
      }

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
              val = Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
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
              val = Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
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
          val = Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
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
      sheet.getRange(2, 1, 1, 25).setValues([[
        id, dataStr, nome, telText, postData.etapa || 'Novo lead',
        postData.notas || '', postData.local || '', postData.ambiente || '',
        postData.data_entrega || '', postData.orcamento || '', postData.servicos || '',
        postData.medidas || '', postData.etiquetas || '', postData.valor_recebido || '',
        postData.saldo_devedor || '', postData.lista_materiais || '', postData.imagem_referencia || '',
        postData.atendente || 'Desconhecido', postData.json_orcamento || '',
        '', // Coluna 20 (T): ID do Evento legado
        postData.data_visita || '', // Coluna 21 (U): Data de Visita
        postData.data_instalacao || '', // Coluna 22 (V): Data de Instalação
        postData.endereco || '', // Coluna 23 (W): Endereço
        '', // Coluna 24 (X): ID Evento Visita
        ''  // Coluna 25 (Y): ID Evento Instalação
      ]]);
      
      if (postData.data_visita || postData.data_instalacao) {
        syncLeadToCalendar_(id, sheet, 2, '', '');
      }
      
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
          // Excluir eventos associados no Google Calendar
          const idEventoVisita = dataRows[i][23]; // Coluna X
          const idEventoInstalacao = dataRows[i][24]; // Coluna Y
          
          try {
            const calendar = CalendarApp.getDefaultCalendar();
            if (idEventoVisita) {
              const evVisita = calendar.getEventById(String(idEventoVisita).trim());
              if (evVisita) evVisita.deleteEvent();
            }
            if (idEventoInstalacao) {
              const evInst = calendar.getEventById(String(idEventoInstalacao).trim());
              if (evInst) evInst.deleteEvent();
            }
          } catch (e) {
            console.log('Erro ao deletar evento da agenda: ' + e);
          }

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

// ==============================================================================
//  Integração CRM ⇆ Google Calendar (v2.0)
//  Sincroniza Visitas Técnicas e Instalações com eventos coloridos.
//  - Visita Técnica: PALE_GREEN (Sage / Verde Claro)
//  - Instalação: GREEN (Basil / Verde Escuro)
//  Anti-duplicata via colunas 23 (ID Evento Visita) e 24 (ID Evento Instalação).
// ==============================================================================

function parseDateTime_(raw) {
  if (!raw) return null;
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return null;
    return raw;
  }
  var s = String(raw).trim();
  if (!s) return null;
  // Formato datetime-local do HTML5: yyyy-MM-ddTHH:mm
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) {
    return new Date(parseInt(m[1]), parseInt(m[2]) - 1, parseInt(m[3]), parseInt(m[4]), parseInt(m[5]));
  }
  // Formato somente data: yyyy-MM-dd
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return new Date(parseInt(m[1]), parseInt(m[2]) - 1, parseInt(m[3]), 9, 0); // Default 9h
  }
  // Formato BR: dd/MM/yyyy
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) {
    return new Date(parseInt(m[3]), parseInt(m[2]) - 1, parseInt(m[1]), 9, 0);
  }
  Logger.log('Calendar: formato de data não reconhecido: ' + s);
  return null;
}

function syncOneEvent_(calendar, sheet, rowNum, dateRaw, dateAnterior, eventIdCol, nome, telefone, endereco, medidas, notas, tipoEvento, corEvento, duracaoHoras) {
  try {
    var eventoIdAtual = sheet.getRange(rowNum, eventIdCol).getValue();
    eventoIdAtual = eventoIdAtual ? String(eventoIdAtual).trim() : '';

    var eventDate = parseDateTime_(dateRaw);

    // ---- Data removida → deletar evento ----
    if (!eventDate) {
      if (eventoIdAtual) {
        try {
          var evDel = calendar.getEventById(eventoIdAtual);
          if (evDel) {
            evDel.deleteEvent();
            Logger.log('Calendar: ' + tipoEvento + ' deletado por ID: ' + eventoIdAtual);
          }
        } catch (e) {
          Logger.log('Calendar: erro ao deletar ' + tipoEvento + ' por ID: ' + e.toString());
        }
        sheet.getRange(rowNum, eventIdCol).setValue('');
      }
      // Contingência: buscar pelo título antigo na data anterior
      if (dateAnterior) {
        try {
          var oldDate = parseDateTime_(dateAnterior);
          if (oldDate) {
            var evs = calendar.getEventsForDay(oldDate);
            for (var k = 0; k < evs.length; k++) {
              var t = evs[k].getTitle();
              if (t.indexOf(nome) > -1 && (t.indexOf(tipoEvento) > -1 || t.indexOf('[Baquet]') > -1)) {
                evs[k].deleteEvent();
                Logger.log('Calendar (contingência): evento legado deletado: ' + t);
              }
            }
          }
        } catch (e2) { Logger.log('Calendar: contingência deleção falhou: ' + e2.toString()); }
      }
      return;
    }

    // ---- Determinar Timezone e data local de Dia Inteiro (Anti-deslocamento) ----
    var year = eventDate.getFullYear();
    var month = eventDate.getMonth();
    var day = eventDate.getDate();
    
    // Define a data ao meio-dia local para blindar contra qualquer shift de fuso horário/horário de verão
    var allDayDate = new Date(year, month, day, 12, 0, 0);

    // ---- Título e Descrição (Opção 2: Dia Inteiro com Hora no Título) ----
    var titulo = '';
    var temHora = false;
    var sRaw = String(dateRaw).trim();
    if (sRaw.indexOf('T') > -1 || sRaw.indexOf(':') > -1) {
      temHora = true;
    }
    
    var tz = calendar.getTimeZone() || Session.getScriptTimeZone() || "America/Sao_Paulo";
    if (temHora) {
      var horaStr = Utilities.formatDate(eventDate, tz, 'HH:mm');
      if (horaStr !== '00:00' || sRaw.indexOf('00:00') > -1) {
        titulo = horaStr + ' - ' + nome + ' | ' + tipoEvento;
      } else {
        titulo = nome + ' | ' + tipoEvento;
      }
    } else {
      titulo = nome + ' | ' + tipoEvento;
    }

    var descricao = [
      nome      ? '👤 Cliente/Projeto: ' + nome      : '',
      telefone  ? '📞 Telefone: '        + telefone  : '',
      endereco  ? '📍 Endereço: '        + endereco  : '',
      medidas   ? '📐 Medidas/Qtd:\n'    + medidas   : '',
      notas     ? '📝 Notas:\n'          + notas     : ''
    ].filter(Boolean).join('\n\n');

    // ---- Upsert: atualizar ou criar ----
    var novoEventoId = '';
    if (eventoIdAtual) {
      try {
        var evExistente = calendar.getEventById(eventoIdAtual);
        if (evExistente) {
          evExistente.setTitle(titulo);
          evExistente.setDescription(descricao);
          evExistente.setLocation(endereco || '');
          evExistente.setAllDayDate(allDayDate);
          evExistente.setColor(corEvento);
          novoEventoId = eventoIdAtual;
          Logger.log('Calendar: ' + tipoEvento + ' atualizado como Dia Inteiro, id=' + novoEventoId);
        } else {
          throw new Error('Evento não encontrado pelo ID, recriando.');
        }
      } catch (errUpd) {
        Logger.log('Calendar: erro ao atualizar ' + tipoEvento + ', criando novo: ' + errUpd.toString());
        // Tenta deletar o antigo pela data anterior como contingência
        if (dateAnterior) {
          try {
            var oldD = parseDateTime_(dateAnterior);
            if (oldD) {
              var evsOld = calendar.getEventsForDay(oldD);
              for (var j = 0; j < evsOld.length; j++) {
                var tOld = evsOld[j].getTitle();
                if (tOld.indexOf(nome) > -1 && (tOld.indexOf(tipoEvento) > -1 || tOld.indexOf('[Baquet]') > -1)) {
                  evsOld[j].deleteEvent();
                  Logger.log('Calendar (contingência atualização): deletado: ' + tOld);
                }
              }
            }
          } catch (e3) { Logger.log('Calendar: contingência atualização falhou: ' + e3.toString()); }
        }
        var novoEv = calendar.createAllDayEvent(titulo, allDayDate, { description: descricao, location: endereco || '' });
        novoEv.setColor(corEvento);
        novoEventoId = novoEv.getId();
        Logger.log('Calendar: ' + tipoEvento + ' criado como Dia Inteiro (após falha de update), id=' + novoEventoId);
      }
    } else {
      // Novo evento
      var ev = calendar.createAllDayEvent(titulo, allDayDate, { description: descricao, location: endereco || '' });
      ev.setColor(corEvento);
      novoEventoId = ev.getId();
      Logger.log('Calendar: ' + tipoEvento + ' criado como Dia Inteiro, id=' + novoEventoId);
    }

    // Salva o ID do evento na planilha
    if (novoEventoId && novoEventoId !== eventoIdAtual) {
      sheet.getRange(rowNum, eventIdCol).setValue(novoEventoId);
    }
  } catch (err) {
    Logger.log('Erro em syncOneEvent_ (' + tipoEvento + '): ' + err.toString());
  }
}

function syncLeadToCalendar_(id, sheet, rowNum, dataVisitaAnterior, dataInstalacaoAnterior) {
  try {
    if (!sheet) sheet = getSheet();
    var dataRows = sheet.getDataRange().getValues();

    // Se rowNum não foi passado, busca pela ID
    if (!rowNum) {
      for (var i = 1; i < dataRows.length; i++) {
        if (dataRows[i][0] === id) { rowNum = i + 1; break; }
      }
    }
    if (!rowNum) { Logger.log('Calendar: lead não encontrado, id=' + id); return; }

    var rowData = dataRows[rowNum - 1];

    var nome     = String(rowData[2]  || '').trim(); // Col C
    var telefone = String(rowData[3]  || '').trim(); // Col D
    var medidas  = String(rowData[11] || '').trim(); // Col L
    var notas    = String(rowData[5]  || '').trim(); // Col F
    var endereco = String(rowData[22] || '').trim(); // Col W (23-1 = index 22)
    var dataVisitaRaw      = rowData[20] || ''; // Col U (21-1 = index 20)
    var dataInstalacaoRaw  = rowData[21] || ''; // Col V (22-1 = index 21)

    var calendar = CalendarApp.getDefaultCalendar();

    // Sincronizar Visita Técnica (col 24 = ID evento, PALE_GREEN = '2', duração 2h)
    syncOneEvent_(calendar, sheet, rowNum, dataVisitaRaw, dataVisitaAnterior, 24, nome, telefone, endereco, medidas, notas, 'Visita Técnica', CalendarApp.EventColor.PALE_GREEN, 2);

    // Sincronizar Instalação (col 25 = ID evento, GREEN = '10', duração 4h)
    syncOneEvent_(calendar, sheet, rowNum, dataInstalacaoRaw, dataInstalacaoAnterior, 25, nome, telefone, endereco, medidas, notas, 'Instalação', CalendarApp.EventColor.GREEN, 4);

  } catch (err) {
    Logger.log('Erro em syncLeadToCalendar_: ' + err.toString());
  }
}
