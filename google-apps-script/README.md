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

Enquanto `sheetUrl` estiver vazio, a confirmação de presença vai pelo WhatsApp
e os presentes físicos aparecem, mas ainda não podem ser escolhidos.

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
