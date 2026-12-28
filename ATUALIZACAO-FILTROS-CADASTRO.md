# Cadastro e financeiro dos jogos
- Catálogo ordenado pelo preço em BRL, do menor ao maior, com ID como desempate.
- Filtros do relatório administrativo: hoje, semana (segunda a domingo), mês e total; horário de Brasília. Débitos e créditos respeitam a data de cada lançamento. Resultado = entradas menos saídas da carteira interna, não movimentações Pix.
- Probabilidades permanecem consultáveis em Regras e chances, recolhidas na tela inicial.
- Nome completo em campo único, sem alterar nomes antigos.
- Verificação por Cloudflare Turnstile validada no servidor; proteção adicional por IP.
- Para habilitar novos cadastros, crie um widget Cloudflare Turnstile para o domínio e configure TURNSTILE_SITE_KEY e TURNSTILE_SECRET_KEY no Railway.
- Para código por e-mail, configure RESEND_API_KEY e REGISTRATION_EMAIL_FROM (remetente autorizado pelo Resend). O código é obrigatório no cadastro quando as duas variáveis existem; expira em 10 minutos. Não há SMS configurado.
- A prévia tem verificação simulada, sem envio de mensagens e sem pagamentos reais.
- Documentação: https://developers.cloudflare.com/turnstile/get-started/ ; https://resend.com/docs/api-reference/emails/send-email
