# Planejamento Técnico e Operacional: Baquet CRM & ERP

Este é o plano mestre definitivo para transformar seu CRM em um **Mini-ERP de Gestão Produtiva**. O escopo integra captação (WhatsApp), orçamentação, controle financeiro (contas a receber), gestão de compras agregadas, histórico de produção e segmentação de contatos.

---

## 🏭 Visão Geral do Fluxo

**O Novo Funil:** `Novo Lead ➔ Envio de Proposta ➔ Fechado ➔ Compras ➔ Produção ➔ Entregue`

### Decisões Operacionais Consolidadas:
1. **Drive de Imagens:** As referências visuais de contratos "Fechados" serão salvas automaticamente em uma pasta no seu Google Drive.
2. **Alertas Financeiros (Construtoras):** O sistema apenas emitirá alertas visuais (badges vermelhos) quando houver saldo devedor nas etapas de Produção e Entrega, mas **não bloqueará** o movimento do card, permitindo o fluxo B2B (faturamento 28d).
3. **Logística de Suprimentos:** Teremos um painel unificado ("Lista de Compras Consolidada") que fará a varredura automática de todos os projetos que estão na etapa "Compras".
4. **Segmentação de Contatos (Marketing B2B):** Integração de um gerador de listas para disparos focados em públicos específicos (Ex: Arquitetos).

---

## > [!TIP]
## O "Painel de Consolidação" (A Grande Sacada)

Para centralizar a inteligência do seu negócio sem poluir o visual do Kanban, criaremos um botão especial no menu do seu CRM PWA chamado **🛠️ Painel de Consolidação**. Este painel terá duas "abas" incríveis:

### Aba 1: Lista Única de Compras
*   **Como Funciona:** No modal do CRM/WhatsApp, você preenche o campo `Lista de Materiais` (Ex: "10kg Terra", "2 Vasos").
*   **A Mágica:** O PWA fará uma varredura *apenas* nos cards que estão na coluna "Compras". Ele junta todos os materiais numa lista única na tela, cruzando a data limite de entrega de cada projeto. Assim, você decide se compra tudo no atacado ou se segura por fluxo de caixa, com visibilidade total.

### Aba 2: Extrator de Contatos por Etiqueta (Novidade!)
*   **Como Funciona:** Você quer mandar uma novidade só para "Arquitetos" ou "Construtoras". Nesta aba, você seleciona a etiqueta desejada no menu dropdown.
*   **A Mágica:** O sistema varre o CRM inteiro (todas as colunas) e gera uma lista em formato texto com o **Nome e Telefone** de todos os leads que possuem aquela etiqueta. Teremos um botão "Copiar Todos" para facilitar o envio das mensagens no WhatsApp, tornando sua comunicação altamente direcionada.

---

## > [!IMPORTANT]
## Proposed Changes (Plano de Ação Técnico para Implementação)

Quando você for dar o sinal verde para a programação, estes são os passos que seguiremos:

### 1. Banco de Dados (Sua Planilha)
Você adicionará manualmente as seguintes colunas:
*   `Estágio`
*   `Valor Total`, `Valor Recebido`, `Saldo Devedor`
*   `Lista de Materiais`
*   `Imagem Referência`

### 2. Extensão do WhatsApp (`content.js` e `.css`)
*   **[MODIFY] Sincronia Bi-direcional:** Ao abrir o modal no WhatsApp, a extensão consultará a planilha. Se o telefone já existir, ela preencherá o formulário inteiro sozinho, evitando que dados se percam.
*   **[NEW] Abas Dinâmicas:** O modal do WhatsApp ficará muito grande com todas essas informações. Criaremos "abas" internas no modal (ex: *Vendas*, *Produção/Financeiro*) para manter a interface limpa.
*   **[NEW] Seletor de Estágios e Novos Inputs:** Adição do `<select>` do funil e dos campos `Valor Total`, `Valor Recebido` e `Lista de Materiais`.

### 3. Backend (`backend.gs`)
*   **[NEW] Rota GET:** Script para consultar e retornar um Lead pelo Telefone.
*   **[NEW] Upload Endpoint:** Script para receber Base64 da imagem e criar o arquivo no Google Drive ("Referências Baquet").

### 4. Frontend PWA (`app.js`, `index.html`, `style.css`)
*   **[MODIFY] Mapeamento Correto:** Corrigir a perda de dados no modal de edição revisando a captura dos dados `data-*` no DOM.
*   **[NEW] Painel de Consolidação:** Construir o modal duplo com a "Lista de Compras" (parser da coluna *Compras*) e o "Extrator de Contatos" (filtro por etiqueta que junta nome e telefone para copiar).
*   **[NEW] Alertas Financeiros e Imagem:** Exibir badge vermelho no card se o saldo for `< 0` em Produção/Entregue. Mostrar botão para "Ver Referência" (abrir a foto do drive).

---

## > [!WARNING]
## Conclusão do Planejamento

Este documento reflete a versão final do nosso planejamento. O conceito arquitetural e de negócios está redondo e atende 100% da sua esteira produtiva e comercial. 

Como o seu objetivo hoje era apenas planejar (sem codar), este artefato servirá como o nosso "Guia Mestre". O plano está perfeitamente selado!
