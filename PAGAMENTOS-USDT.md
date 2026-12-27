# Pré-integração USDT

Na carteira, selecione **Pix** ou **USDT**, depois **Depositar** ou **Sacar**. As telas de USDT possuem espaço para valor, rede, endereço e QR Code de recebimento. O saque prevê endereço de destino e aprovação administrativa.

**Estado atual:** gateway não conectado. Os campos e ações USDT estão desativados. A API informa a disponibilidade e bloqueia as rotas de criação com HTTP 503. Não há endereços, códigos QR, transferências, solicitações ou alterações de saldo fictícias. Pix permanece no mesmo estado anterior.

## Contrato de pré-integração
- GET /api/payments/status: chaves Pix anteriores e objeto `usdt` com provider, status, deposit_enabled, withdraw_enabled e networks, atualmente vazio.
- POST /api/payments/usdt/deposits e POST /api/payments/usdt/withdrawals: autenticação e autorização de cliente obrigatórias; indisponíveis até integração e conciliação verificadas.
- O saldo original permanece em BRL. A cotação fixa USD/BRL de exibição não é uma cotação de liquidação USDT. Antes de ativar, o gateway precisa fornecer a cotação efetiva, a rede, as taxas, os limites e a confirmação.
- Integração futura depende do provedor, documentação, credenciais privadas, redes suportadas, validação de endereços, autenticação de webhooks, idempotência e conciliação. Saques exigirão aprovação administrativa.

Dados de testes não representam pagamentos reais. Não é necessário alterar a base nesta revisão.
