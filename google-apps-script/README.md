# Planilhas do site (Google Planilhas)

- Confirmações de presença:
  https://docs.google.com/spreadsheets/d/1zFEaOvueodgaRK9Bxsp7E5xCpAbC7f4a74o7Y29QyCc/edit
- Presentes físicos (quem vai dar o quê):
  https://docs.google.com/spreadsheets/d/10sBQh4_PDHzln9tHxmk8b4O1xg2E92Kb05YOSpjjr5I/edit

Um único Apps Script atende as duas. Para ligar o site (uma vez só, ~3 minutos):

1. Abra a planilha **Confirmações de presença** → **Extensões → Apps Script**.
2. Apague o conteúdo do editor e cole o arquivo `Code.gs` desta pasta. Salve.
3. **Implantar → Nova implantação** → tipo **App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
4. Autorize o acesso quando o Google pedir (ele vai pedir acesso às suas planilhas).
5. Copie a URL que termina em `/exec` e cole em `CONFIG.sheetUrl`
   no arquivo `assets/js/main.js`.

Enquanto `sheetUrl` estiver vazio, a confirmação de presença e a escolha dos
presentes físicos ficam indisponíveis.

## Pagamento no cartão (Mercado Pago)

1. No Mercado Pago, em **Suas integrações**, crie uma aplicação com
   **Checkout Pro** e ative as **credenciais de produção**.
2. No Apps Script: **Configurações do projeto → Propriedades do script →
   Adicionar**. Propriedade `MP_ACCESS_TOKEN`, valor = Access Token de produção.
   O token nunca vai para o código, para o site nem para o GitHub.
3. No editor, substitua o conteúdo de `Code.gs` pelo desta pasta. Depois clique
   em **+ → Script**, chame de `Pagamento` e cole o `Pagamento.gs`. Salve.
4. Escolha a função **testarCartao** e clique em **Executar**. Autorize o acesso.
   O registro deve mostrar "Tudo certo!" e um link (criar o link não cobra nada).
5. **Implantar → Gerenciar implantações → editar → Nova versão → Implantar.**
6. Em `assets/js/main.js`, mude `cardPaymentEnabled` para `true` e publique o site.

Mudou o preço de um presente? Mude também em `Pagamento.gs` e publique uma nova
versão do script. Com valores diferentes, o cartão é recusado (o Pix continua).
Para conferir: `node --test tests/*.test.js`.

## Presentes em dinheiro (aba criada sozinha na planilha "Presentes físicos")

Antes do pagamento o site pede o nome (obrigatório) e um recado (opcional).
Cada presente vira uma linha na aba **Presentes em dinheiro**:

- **Pix → "Conferir no extrato"**: o Pix vai direto para a chave e não avisa o
  site. A linha mostra que a pessoa escolheu; confira no extrato se pagou.
- **Cartão → "Aguardando pagamento"**, e depois "Pago", "Em análise", "Recusado"
  ou "Devolvido". Muda sozinho com o aviso do Mercado Pago.
  "Valor diferente, confira" = o valor aprovado é menor que o da linha.

O script aceita um número limitado de envios a cada 10 minutos (`RATE_LIMITS`
em `Code.gs`), para frear robôs. Se muitos convidados responderem juntos e
aparecer "Muitos envios", aumente o número e publique uma nova versão.

Não mude o nome da aba, a ordem das colunas nem a coluna **Código** (é ela que
liga a linha ao pagamento). Se a URL do script mudar, troque também
`WEB_APP_URL` em `Pagamento.gs`.

## Presentes físicos

- Aba **Lista**: ID, presente e quantidade. As colunas "Já vão dar", "Faltam" e
  "Quem vai dar" se calculam sozinhas. Para mudar a quantidade, edite a coluna
  **Quantidade** (o site passa a usar o novo número).
- Aba **Quem vai dar**: cada escolha feita no site vira uma linha, com a
  **Quantidade** (1 para itens comuns; nº de cotas no sofá) e o **Valor** das
  cotas. Para liberar um presente de novo (ex.: alguém desistiu), apague a linha.
- **Sofá**: 20 cotas de R$ 100. A pessoa escolhe quantas cotas, deixa o nome e
  paga por Pix (QR Code com o valor total) ou cartão. A planilha registra a
  escolha antes do pagamento; confira no extrato se o Pix caiu.
- Não mude os IDs (jantar, facas, tacas…): o site usa eles para achar a imagem.
  Para incluir um presente novo, adicione também em `HOME_GIFTS`
  (`assets/js/home-gifts.js`) e uma imagem em `assets/img/presentes/casa/`.

Se editar o `Code.gs` depois, use **Implantar → Gerenciar implantações →
editar → Nova versão** para a URL continuar a mesma.
