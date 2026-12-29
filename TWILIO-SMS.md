# Just Invest · verificação SMS com Twilio Verify
Configure em Railway / Variables:
- TWILIO_ACCOUNT_SID: Account SID (AC…).
- TWILIO_AUTH_TOKEN: Auth Token. Nunca enviar por chat nem incluir no código.
- TWILIO_VERIFY_SERVICE_SID: Service SID (VA…).
- TWILIO_ENABLE_SMS: true para ativar a obrigação SMS. Mantenha false até testar.
- Mantenha TURNSTILE_SITE_KEY e TURNSTILE_SECRET_KEY da versão atual.
- Não retire variáveis Masterfy, GladePay, banco ou sessão.
- A configuração de e-mail antiga continua disponível quando SMS está desativado; quando está ativado, SMS substitui a etapa de código por e-mail no cadastro.

Cadastros novos: informar nome, e-mail, senha, telefone com DDI (+55, +351 etc.), CAPTCHA e código SMS de 6 dígitos. O servidor só cria a conta após confirmação na Twilio. Um telefone verificado é exclusivo de uma conta.
Alteração de senha: Perfil > Segurança, informe senha atual, solicite SMS, insira código, nova senha e confirme. Contas antigas sem verificação precisam estar autenticadas, possuir senha atual e telefone em formato internacional cadastrado; a primeira alteração verifica e vincula esse número. Telefones verificados não são editáveis diretamente. Recuperação: Esqueci minha senha, e-mail e telefone já verificado, CAPTCHA, SMS, nova senha. Contas antigas ainda não verificadas devem utilizar a recuperação assistida pelo suporte; não liberar reset para número sem prova. Proprietário administrador mantém ADMIN_PASSWORD no Railway. Quando SMS está ativo, senha de clientes não pode ser modificada diretamente via edição administrativa.
Segurança: expiração local 5 minutos, máximo 5 checagens por desafio, limitação de pedidos por IP e telefone e intervalo mínimo de 60 s entre reenvios; desafios vinculados à sessão, finalidade e conta, consumo atômico, sessões antigas revogadas na troca de senha. Se Twilio estiver indisponível em modo obrigatório, não há bypass.
Teste apenas com número autorizado pela Twilio; trial restringe destinos e geografia. Não ative para público geral antes de remover as limitações e testar os fluxos reais com sua conta. Testes automatizados não enviam SMS.
