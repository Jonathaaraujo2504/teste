# Masterfy Pix — implantação

## Antes de ativar
- Use PostgreSQL com backup e ambiente de homologação. O deploy aplica migrações aditivas, sem apagar tabelas antigas.
- Na Masterfy, confira que a loja em BRL aceita Pix, o modelo de negócio é autorizado e os saques estão habilitados. Obtenha o token comum e a **API Withdrawal Credential** separada (Integrações). Se houver lista de IPs, autorize o IP de saída estático do servidor.
- Configure a modalidade de saque **bruto**, em que o valor debitado inclui taxas. Não ative o modo líquido: o valor da resposta pode incluir taxas extras. Informe ao cliente as taxas reais antes de enviar os saques.
- Em Railway, serviço Node → Variables, mantenha DATABASE_URL, SESSION_SECRET e credenciais admin existentes. Adicione a partir de env.example: MASTERFY_PUBLIC_URL (origem HTTPS pública do site, sem caminho), MASTERFY_API_TOKEN, MASTERFY_WITHDRAW_TOKEN e MASTERFY_WEBHOOK_TOKEN (segredo aleatório de 32+ caracteres, por exemplo 64 hex; gere com `openssl rand -hex 32`). Nunca publique credenciais no GitHub nem compartilhe o segredo do webhook. O serviço envia notificationUrl automaticamente.
- Após testes em ambiente autorizado, habilite MASTERFY_ENABLE_DEPOSITS=true. Para saques, configure também MASTERFY_GROSS_WITHDRAWALS=true e MASTERFY_ENABLE_WITHDRAWALS=true. Os padrões são false. Sem credencial e URL válidas, o botão fica desativado. Configurado não significa que a chave foi testada.

## Fluxos
- Depósito: cliente informa valor e CPF/CNPJ; API usa identidade da sessão. O QR representa exatamente o `data.copypaste` devolvido pela Masterfy. Somente GET autenticado com status PAID, PIX, BRL, ID, referência e valor correspondentes credita a carteira de depósito. Eventos repetidos não duplicam. Estorno/contestação confirmado reverte o crédito e pode deixar saldo de compras negativo, impedindo novas compras; disputa resolvida exige revisão administrativa.
- Saque: cliente informa valor e chave Pix; reserva atômica no saldo disponível registrado. Administração → Saques: negar devolve a reserva; autorizar, após verificar titularidade e lastro, envia apenas uma transferência. COMPLETED confirma o pagamento; REFUSED/FAILED autenticados liberam o dinheiro; HTTP 422 na criação não cria nem debita e também libera. Demais respostas ambíguas preservam a retenção, sem reenviar automaticamente.
- Operações pendentes com ID conhecido são consultadas em segundo plano; callbacks com o segredo da URL também consultam a API. A URL dinâmica não possui assinatura no modelo oficial; não se confia no corpo do webhook para movimentar valores. Sem ID conhecido, o administrador deve localizar a operação pelo externalRef no painel Masterfy e utilizar Conciliar com seu ID. Nunca reenviar manualmente antes de verificar o painel. Em caso de dúvida, mantenha a retenção e contate suporte da Masterfy.
- O ZIP original tinha saldos e jogos simulados. O cartão agora soma automaticamente o saldo normal registrado (incluindo os créditos internos históricos) com o saldo previamente conciliado, sem formulário de liberação individual. É valor disponível para SOLICITAÇÃO, não comprovação de dinheiro bancário. A reserva separa as fontes no banco, e o painel ADM identifica a origem; o administrador só pode autorizar Pix após verificar lastro real, titularidade e taxas. Negue créditos fictícios ou sem lastro. Não há pagamento automático. O saldo de depósito continua reservado a compras. USDT permanece desativado.
- Consulte o histórico após falhas. Não trate saldo interno como depósito bancário e não ative sem autorização do gateway e revisão contábil/operacional.

## Documentação utilizada
https://app.masterfypagamentos.com/docs/payment/create-payment
https://app.masterfypagamentos.com/docs/payment/find-payment
https://app.masterfypagamentos.com/docs/transfer/create-transfer
https://app.masterfypagamentos.com/docs/transfer/find-transfer
https://app.masterfypagamentos.com/docs/webhooks/payment
https://app.masterfypagamentos.com/docs/webhooks/transfer

## Validação
`npm install` e `npm test`. Os testes são locais e simulados; não efetuam Pix real. Valide o QR com pagamento controlado em sandbox/autorização da Masterfy, confirmação única, retenção, negativa, aprovação, falha/estorno, titularidade e valores/taxas antes de habilitar produção.

## Cartão de saldo disponível
O cartão apresenta o total disponível para solicitar saque: saldo normal anteriormente registrado mais eventual saldo conciliado antigo. O pedido reserva o valor imediatamente e somente após aprovação administrativa da operação o gateway recebe a transferência. A existência de crédito interno não comprova lastro financeiro. O depósito não entra nessa soma. As antigas operações e reservas são preservadas, e a migração adiciona apenas uma coluna para rastrear a origem das novas reservas.
