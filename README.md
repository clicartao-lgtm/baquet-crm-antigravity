# Baquet CRM & ERP - Ecossistema Integrado (v1.0)

**Versão:** 1.0.0-stable
**Data da Estabilização:** Maio de 2026

Este repositório contém o ecossistema completo do **Baquet CRM**, projetado para sincronizar leads diretamente do WhatsApp Web para o Google Sheets (Backend) e posteriormente geridos no PWA Kanban.

## Arquitetura Atual (v1.0)

A integração atingiu estabilidade total com fluxo bi-direcional através da seguinte arquitetura:

### 1. Extensão do WhatsApp Web (`/baquet-crm/extension/`)
* **Manifest V3:** Compatível com os padrões modernos do Chrome.
* **Scraper Inteligente (`content.js`):** Extrai nome e telefone de forma estrita a partir do painel lateral direito ("Dados do Contato"), evitando capturas falsas de conversas ocultas. Possui *retry automático* (Lazy Load resolver) para aguardar o WhatsApp carregar os dados.
* **Background Worker (`background.js`):** Gerencia a comunicação com a API usando o método `POST` exclusivamente, evitando os infames bloqueios de CORS e HTTP 404 em redirecionamentos.
* **Cache Local:** Rascunhos do usuário são salvos localmente e atrelados ao número de telefone para não perder os dados preenchidos acidentalmente.

### 2. Backend API (Google Apps Script) (`/baquet-crm/backend/`)
* **Base de Dados:** Google Sheets (`Leads`).
* **Protocolo Universal POST:** O arquivo `backend.gs` foi adaptado para processar todas as interações (CRUD e Buscas) via Payload JSON no método `doPost()`. 
* **Funções Suportadas:**
  - `create`: Cria um novo lead na planilha, checando duplicidade inteligente (baseada nos últimos 10 dígitos do telefone).
  - `update_data`: Atualiza um lead existente em todos os campos.
  - `update_stage`: Move o lead no funil do Kanban.
  - `get_by_phone`: Busca o lead via telefone. Retorna dados formatados para repovoar a extensão.

### 3. Frontend PWA (`/baquet-crm/dashboard/` ou PWA)
* Interface Kanban em React conectada ao mesmo Backend para manipulação visual das etapas.

## Resumo das Correções Aplicadas na v1.0
1. **Loop de Criação ("Criando lead..." travado):** Resolvido ao parar de usar exceções (`throw`) para tratar mensagens lógicas da API (ex: "Lead não encontrado").
2. **"Falha ao criar lead" em duplicados:** O frontend da extensão agora reconhece a mensagem de `duplicated` da API como um sucesso de atualização e exibe o aviso "Lead já existia".
3. **Erros 404 (Busca `get_by_phone`):** As antigas rotas `GET` que o Chrome Extension Service Worker rejeitava ao seguir redirecionamentos (302) foram transformadas em chamadas seguras de `POST`.

## Próximos Passos
* Expandir a PWA (Dashboard Kanban) e conectar ao Backend com a mesma estabilidade da extensão.
* Implementar a camada de ERP financeiro na aba "Produção & Financeiro" da extensão.
