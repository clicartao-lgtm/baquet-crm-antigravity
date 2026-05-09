# Como testar o seu novo CRM Baquet

Como o chat travou, salvei as instruções aqui para você ler com calma! Tudo já foi conectado ao seu Google Sheets. Siga os dois passos abaixo:

## Passo 1: Testar o Painel Visual (O Kanban)
1. Abra a pasta `C:\Users\clica\.gemini\antigravity\scratch\baquet-crm\frontend` no seu computador.
2. Dê um duplo clique no arquivo `index.html`.
3. Na tela do CRM, clique em "+ Novo Card" lá em cima.
4. Preencha os dados e salve.
5. Agora, abra a sua planilha do Google Sheets e veja a mágica: o contato vai aparecer na aba "Leads"! 
*(Dica: experimente arrastar o card para outra coluna no painel e veja a coluna 'Etapa' atualizando na planilha automaticamente).*

---

## Passo 2: Instalar o Botão no WhatsApp Web
Para colocarmos aquele botão de importar contatos direto no seu WhatsApp:

1. Abra o navegador Chrome e acesse: `chrome://extensions/`
2. No canto superior direito da tela, ative a chave "Modo do desenvolvedor".
3. Clique no botão "Carregar sem compactação" (fica na parte de cima, à esquerda).
4. Selecione a seguinte pasta no seu computador e clique em Selecionar:
   `C:\Users\clica\.gemini\antigravity\scratch\baquet-crm\extension`
5. Pronto, a extensão está instalada!

**Como usar:**
1. Abra o WhatsApp Web (`web.whatsapp.com`) e atualize a página.
2. Clique em qualquer conversa.
3. Olhe no canto superior direito da conversa (perto da lupa de pesquisa). Você verá o botão verde "🎯 Enviar p/ CRM".
4. Clique nele e o contato será enviado para o painel Kanban!

Faça os testes e me diga pelo chat se deu tudo certo!
