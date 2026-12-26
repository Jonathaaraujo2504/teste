# Preparação para integração Pix

As telas Carteira → Depositar e Sacar estão prontas. As operações financeiras permanecem indisponíveis até implementar e validar um provedor real.

- GET /api/payments/status: capacidades e estado do serviço, atualmente `unconfigured`, ambos desativados.
- POST /api/payments/deposits: endpoint reservado, retorna 503. Futuro contrato de resposta: identificador da cobrança, `qr_image` (data URI PNG), `copy_paste` (payload retornado pelo provedor), `expires_at` e estado. Não gerar Pix fictício.
- POST /api/payments/withdrawals: endpoint reservado, retorna 503. O futuro fluxo deve validar valor e titularidade do Pix, reservar fundos verificadamente disponíveis, aguardar análise administrativa e reconciliar transferência.
- Credenciais devem ficar no servidor. Nunca na interface do usuário. Definir idempotência e verificação de assinatura dos webhooks, confirmação de valor/identificador e liquidação atômica no ledger antes de habilitar o serviço.
- Os registros simulados anteriores e os saldos existentes continuam como históricos internos; não são dinheiro conciliado. O antigo POST /api/demo-wallet e aprovação administrativa foram bloqueados. Nenhuma migração converte saldos simulados em valores pagáveis. Pedidos históricos pendentes precisam de reconciliação separada antes de operação real.
