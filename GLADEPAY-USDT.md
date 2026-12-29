# Just Invest · GladePay (USDT)

## Ativação no Railway
Configure em **Variables** do serviço web. Não altere as variáveis Masterfy, PostgreSQL, Turnstile ou Resend existentes.

- `GLADEPAY_API_KEY`: chave autenticada da sua conta GladePay. Nunca colocar no JavaScript público.
- `GLADEPAY_ENABLE_DEPOSITS=false`: mude para `true` após confirmar a habilitação e testar um depósito pequeno.
- `GLADEPAY_ENABLE_WITHDRAWALS=false`: mude para `true` após verificar o saldo BRL, custos e permissões de saque.
- `GLADEPAY_USDT_BRL_RATE`: opcional; cotação de referência em BRL por 1 USDT (ex.: 5.40, meramente ilustrativo). Alternativa à cotação de mercado automática quando ela falhar; não fixa o valor liquidado.

A aplicação identifica a operação pelo UUID de referência, consulta a API periodicamente e registra o crédito uma única vez. Não é necessário configurar webhook nesta versão. A consulta administrativa pode forçar a verificação do gateway. A periodicidade automática é aproximadamente 2–3 minutos em baixa carga. Solicitações ambíguas ficam em revisão, sem reenvio automático.

## Entrada
Cliente informa o valor de referência em BRL (mínimo equivalente a 20 USDT), escolhe a rede (TRC20, BEP20, ERC20 ou TON), gera um endereço USDT pelo gateway e recebe a estimativa real em USDT. O crédito, exclusivamente no saldo de depósito para compras, usa o valor efetivamente liquidado em USDT e a cotação original retornada na geração. Ex.: referência R$ 200,00, estimativa de 37,04 USDT, recebimento confirmado de 27,78 USDT -> R$ 150,00. A conversão usa inteiros (oito casas decimais para USDT), arredondando para baixo em centavos. O QR representa o endereço, não o valor. Envie somente USDT na rede mostrada.

## Saída
Cliente informa o valor em BRL a retirar, rede e endereço da carteira. O painel mostra estimativa em USDT se houver taxa indicativa. O saldo disponível em BRL é reservado pelo bruto quando o pedido é registrado (mínimo equivalente a 20 USDT); a gateway recebe o líquido após desconto de 10%. A administração confere titularidade, lastro e custos antes de autorizar. A API de saque aceita amountCents em BRL e converte para USDT na execução. A quantidade USDT efetiva é informada após confirmação. Recusa administrativa libera a reserva; falhas incertas mantêm a reserva até confirmação/revisão.

## Limitação do gateway
A API da GladePay não movimenta o saldo de USDT recebido para a conta em BRL. Os USDT ficam separados na GladePay; a conversão local é somente contábil. Os saques em cripto debitam a conta BRL, que precisa ter fundos próprios suficientes (incluindo tarifas). O sistema não simula nem garante liquidez. Verifique com o gateway como movimentar o saldo cripto antes de expor o serviço a clientes. Não habilite depósitos se não houver uma forma operacional comprovada de disponibilizar os fundos. Não fixe taxas de mercado fictícias. 

## Validação
`npm test` contém testes de conversão, validação de rede, identificação das transações e regressão Pix. Não foram efetuadas transações reais. Antes da produção, faça testes com valores pequenos, uma chave autorizada, uma base de testes e uma carteira própria. Confirme cobranças, saldo disponível, taxas, estornos e os efeitos no extrato real. Estorno parcial exige revisão administrativa.
Documentação: https://app.hubgladepay.com/docs/referencia
