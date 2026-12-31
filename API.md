# API do Castelay Financeiro

Para um assistente (ou qualquer programa) ler e anotar na sua conta. As respostas usam o mesmo cálculo das telas do app.

- **Endereço:** `https://www.controleapp.dev.br/api/v1`
- **Formato:** JSON nos dois sentidos. Valores em reais, como número (`25.9`). Dias em `AAAA-MM-DD`, meses em `AAAA-MM`.
- **"Hoje"** é o dia no horário de Brasília.
- **Nada é apagado pela API.** Para corrigir ou excluir, use o app.

## Token

1. No app: **Ajustes → Assistente (API) → Criar acesso**.
2. Dê um nome e escolha **Só ler** ou **Ler e anotar**.
3. Copie o código. Ele aparece uma vez só.

Mande o código em todo pedido:

```
Authorization: Bearer cst_...
```

Na mesma tela você vê quando cada acesso foi usado pela última vez e pode **revogar**. Revogado, para de funcionar na hora. Cada token abre só a conta de quem criou. Guarde como uma senha.

```bash
curl https://www.controleapp.dev.br/api/v1/saldos -H "Authorization: Bearer $TOKEN"
```

## Repetir um pedido sem anotar duas vezes

Mande um `Idempotency-Key` diferente para cada coisa que quer anotar. Se a internet cair e você repetir o pedido com a mesma chave, a API devolve a primeira resposta e não anota de novo (vale por 7 dias).

```bash
curl -X POST https://www.controleapp.dev.br/api/v1/movimentos \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: padaria-2026-12-31-1" \
  -d '{"tipo":"saida","valor":25.90,"descricao":"Padaria","categoria":"Mercado","conta":"Nubank"}'
```

## Ler

Onde aparece `{id}`, vale o id ou o nome (`/contas/Nubank`).

| Pedido | Devolve |
|---|---|
| `GET /saldos` | Total em contas, guardado, investido, faturas abertas, saldo previsto e a conta do mês |
| `GET /contas` | Contas com o saldo de hoje e o previsto |
| `GET /contas/{id}` | A conta, o que ainda entra e sai, e o histórico |
| `GET /cartoes` e `/cartoes/{id}` | Limite total, usado e livre, fatura aberta, faturas para pagar, próximas e avisos |
| `GET /faturas` | Faturas em aberto e futuras. `?cartao=` escolhe o cartão |
| `GET /faturas?mes=2027-01` | A fatura que **vence** nesse mês, com cada compra |
| `GET /cofrinhos` e `/cofrinhos/{id}` | Saldo, meta (quanto falta e quanto guardar por mês) e histórico |
| `GET /investimentos` e `/investimentos/{id}` | Valor atual, aplicado, quanto rendeu e histórico. No Tesouro, também preço, taxa e quantidade |
| `GET /recorrencias` | O que entra e sai todo mês, e se já aconteceu. `?mes=` |
| `GET /mes-que-vem` | Quanto entra, quanto já está comprometido e quanto fica livre. `?mes=`. O comprometido soma as faturas e, à parte, `recorrenciasNosCartoes` |
| `GET /movimentos` | Extrato do mês, com o `destinatario` de cada Pix que tem um. `?mes=` |
| `GET /historico?ano=2026` | O que cada banco movimentou no ano, mês a mês. `?banco=` escolhe um |
| `GET /tarefas` | Tarefas por fazer. `?feitas=1` traz as feitas |
| `GET /categorias` | Suas categorias, com o tipo e os nomes antigos que levam a cada uma |

Opções:

- `?ate=2027-01-31` em `/saldos` e `/contas`: até que dia vai o saldo previsto (no máximo um ano). Sem ele, vai até o fim do mês.
- `?limite=50` no histórico de conta, cofrinho e investimento (padrão 100, máximo 500).

Na fatura, `total` é o valor oficial, igual ao do banco: compras e parcelas já lançadas. A recorrência que ainda não caiu vem em `recorrenciasPrevistas`, e `totalComRecorrencias` é a soma dos dois. Quando ela é cobrada, sai da previsão e entra no `total`.

O saldo conta o que aconteceu até hoje. O que está anotado com um dia mais para a frente entra no saldo previsto.

## Anotar

Precisa de um token **Ler e anotar**. A resposta (`201`) traz o que foi anotado e como ficou o saldo.

### `POST /movimentos`: gasto ou entrada

| Campo | |
|---|---|
| `tipo` | `"saida"` ou `"entrada"` |
| `valor` | maior que zero |
| `descricao` | opcional |
| `categoria` | no gasto, só pode faltar se o app já conhece a descrição |
| `data` | opcional, padrão hoje |
| `conta` | opcional, id ou nome de conta, cartão ou cofrinho |
| `parcelas` | opcional, no gasto. `valor` é o total da compra |

### `POST /cofrinhos/{id}/movimentos`: guardar ou tirar

```json
{ "tipo": "guardar", "valor": 200, "conta": "Banco", "motivo": "13º" }
```

`tipo` é `"guardar"` ou `"tirar"`. `conta` (opcional) é de onde sai ou para onde vai. `data` e `motivo` são opcionais. Com `"mexeNaSobra": false`, o valor não entra na conta do que sobra no mês.

### `POST /investimentos/{id}/movimentos`: aplicar ou resgatar

Igual ao cofrinho, com `tipo` `"aplicar"` ou `"resgatar"`. No Tesouro, `titulos` (opcional) é a quantidade. Sem ela, o app calcula pelo preço do dia.

### `POST /investimentos/{id}/valor`: quanto vale hoje

```json
{ "valor": 1530.40 }
```

Só para os que não são do Tesouro. O do Tesouro se atualiza sozinho.

### `POST /transferencias`: de um lugar para outro

```json
{ "de": "Banco", "para": "Viagem", "valor": 150, "motivo": "opcional" }
```

Entre contas, cofrinhos e investimentos. É um movimento só: sai de um e entra no outro.

### `POST /contas/{id}/saldo`: acertar o saldo

```json
{ "saldo": 3400 }
```

A diferença entra no histórico como ajuste. Nada é apagado. Vale para cofrinho também.

### `POST /cartoes/{id}/fatura`: acertar o total da fatura

```json
{ "total": 432.10, "mes": "2027-01", "jaInclui": ["Spotify"] }
```

`total` é o que o banco mostra. `mes` é o do vencimento. Sem ele, vale a fatura aberta. As compras lançadas continuam, e a diferença fica guardada à parte.

`jaInclui` (opcional) são as recorrências, por nome ou id, que já foram cobradas e estão nesse valor. Elas saem da previsão. As outras continuam previstas, fora do total.

### `POST /cartoes/{id}/pagamento`: pagar a fatura

`{}` paga o que falta da fatura fechada mais antiga (ou da aberta, se não houver), pela conta escolhida no cadastro do cartão. Opcionais: `valor`, `mes`, `conta`, `data`.

### `POST /recorrencias`: algo que se repete todo mês

```json
{ "tipo": "saida", "nome": "Netflix", "valor": 55.90, "dia": 15, "conta": "Nubank" }
```

Opcionais: `categoria`, `diaUtil` (`true`: `dia` é o quinto dia útil, por exemplo), `ateODia`, `desde` e `fim` (meses).

### `POST /historico`: um mês de um banco

```json
{ "banco": "Nubank", "mes": "2026-01", "entrou": 1500, "saiu": 1420.50, "saldo": 310.20, "observacao": "Entrou o 13º" }
```

É para meses que não estão anotados no app. Aparece em O ano e em Gráficos, e só entra na soma do mês que não tem nenhum lançamento seu. Um pedido por mês. Mandar o mesmo mês de novo troca só os campos que vieram. Pode faltar valor, desde que venha pelo menos um campo. Para o ano inteiro em um número só, `"ano": "2026"` no lugar de `mes`. Para fatura de cartão, `"cartao": true` (não entra na soma). `transferenciasEntrou` e `transferenciasSaiu`, opcionais, dizem quanto daquilo foi dinheiro seu mudando de conta, e saem da soma. `observacao` vai até 140 letras. Em `naoBate` vem a diferença, quando saldo anterior + entrou - saiu não dá o saldo.

### `POST /tarefas`: algo para fazer

```json
{ "titulo": "Pagar o contador", "data": "2027-01-05", "area": "Pessoal" }
```

Opcionais: `descricao` (até 200 letras), `data`, `area` (uma das suas) e `repete` (`"semana"` ou `"mes"`). `titulo` vai até 100 letras. Texto comprido e histórico de banco são recusados: número tem o campo dele.

### `POST /tarefas/{id}/feita`: marcar como feita

`{}`. Se ela se repete, a próxima já fica criada e vem em `proxima`.

## Erros

A resposta traz `{ "error": "o que houve" }`.

| Código | O que é |
|---|---|
| `400` | Falta algo no pedido ou o valor não serve |
| `401` | Token errado, revogado ou vencido |
| `403` | O token só pode ler |
| `404` | Endereço, conta, cartão, cofrinho ou tarefa não encontrado |
| `409` | Não dá para fazer agora: cofrinho sem esse dinheiro, nome repetido, chave já usada em outro pedido |
| `502`, `503`, `504` | Algo fora do ar. Tente de novo com o mesmo `Idempotency-Key` |

## Como funciona por dentro

- `api/v1/index.js` recebe o pedido. `api/_lib/app.js` roda os próprios arquivos do app no servidor, e `api/_lib/livro.js` responde com as funções das telas. Um ambiente novo por pedido.
- O token é a sessão do Firebase de quem criou, cifrada (AES-256-GCM). A chave sai da variável `CASTELAY_CHAVE` (32 bytes em base64) misturada com o `PLUGGY_CLIENT_SECRET`, as duas só na Vercel. O token não é guardado em lugar nenhum. Trocar uma das duas desliga todos, e aí é só criar outros.
- A lista de acessos fica em `users/{uid}/data/acessos`. O servidor age como a pessoa, então valem as regras do Firestore. Elas precisam deixar a pessoa usar os documentos dela:

```
match /users/{uid}/{document=**} {
  allow read, write: if request.auth != null && request.auth.uid == uid;
}
```

- Cada gravação confere se a conta mudou desde a leitura. Se mudou, a API lê de novo e refaz, para não passar por cima do que você anotou no celular.
- `GET /api/tesouro` (sem token) traz os preços públicos do Tesouro Direto que o app usa.
