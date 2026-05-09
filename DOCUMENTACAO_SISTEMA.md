# Documentação Técnica: Baquet CRM & ERP (Arquitetura Robusta v5.0.0)

Este documento detalha a arquitetura do sistema Baquet CRM, projetada para alta resiliência, persistência de dados e estabilidade em múltiplos terminais.

## 1. Visão Geral da Arquitetura
O sistema utiliza um modelo de **Sincronização em Tempo Real** com fallback local, garantindo que o usuário nunca perca informações de leads, mesmo em falhas de rede ou atualizações de sistema.

- **Interface:** Extensão Chrome injetada no WhatsApp Web.
- **Banco de Dados:** Google Sheets (Central de Verdade).
- **Processamento:** Google Apps Script (Backend API).
- **Gestão Visual:** PWA Kanban (Vercel).

---

## 2. Componentes e Gerenciamento de Estado

### 2.1 Gestão de Estado Centralizada (`modalState`)
Em vez de variáveis globais dispersas, a extensão utiliza um objeto `modalState` para controlar:
- `loading`: Bloqueio de UI durante operações assíncronas.
- `leadId`: Identificador único do lead atual.
- `activeTab`: Controle visual das abas (Vendas vs Produção).

### 2.2 Sistema de Rascunho Local (Anti-Loss)
- **Persistência:** Cada alteração nos campos do modal é salva instantaneamente no `chrome.storage.local`.
- **TTL (Time-To-Live):** Rascunhos expiram após **2 horas** para evitar confusão com dados antigos.
- **Ciclo de Vida:** O rascunho é limpo apenas após a confirmação de sucesso pelo Backend.

### 2.3 Camada de Comunicação Robusta (`apiRequest`)
O script de background implementa um wrapper de API com:
- **Timeout:** Limite de 10 segundos para resposta do Google.
- **Retries:** Até 2 tentativas automáticas em caso de falha de rede.
- **AbortController:** Cancela requisições pendentes para evitar race conditions.

---

## 3. Funcionalidades e Regras de Negócio

### A. Ordenação Prioritária (Novo Lead no Topo)
Diferente do comportamento padrão de anexar ao fim da lista, novos leads são inseridos na **Linha 2** da planilha (`insertRowBefore(2)`).
- **Benefício:** No Kanban do PWA, os leads mais recentes aparecem sempre no topo da coluna.

### B. Nova Etapa: "Negociação"
Foi introduzida a etapa intermediária **Negociação** entre "Novo lead" e "Envio de Proposta", permitindo um acompanhamento mais granular do funil de vendas.

### C. Sistema de Diagnóstico (Logs Circulares)
A extensão mantém um buffer circular de 200 logs no storage local.
- **Acesso:** Botão de engrenagem (⚙️) no modal do WhatsApp.
- **Utilidade:** Permite identificar rapidamente erros como `Context Invalidated` ou falhas de autenticação.

---

## 4. Guia de Manutenção e Troubleshooting

### Erro: "Extension context invalidated"
- **Causa:** Atualização da extensão sem recarregar o WhatsApp.
- **Solução:** O sistema agora detecta e exibe um banner solicitando **F5**.

### Falha de Sincronização
1. Verifique os logs via botão de diagnóstico (⚙️).
2. Certifique-se de que a `API_URL` no `background.js` coincide com o link de implantação atual do Apps Script.

---
*Atualizado em 06/05/2026 para Baquet CRM & ERP v5.0.0.*
