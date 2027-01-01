# Brand Capital — atualização ADM, demonstrações, banners e PWA

## Atualização no Railway
1. Faça backup do PostgreSQL e teste primeiro em ambiente separado.
2. Substitua os arquivos do repositório pelos deste ZIP; mantenha suas variáveis atuais, inclusive DATABASE_URL, SMS, CAPTCHA, Pix e USDT.
3. Railway instala as dependências do package.json. O servidor cria as tabelas novas automaticamente, sem apagar os clientes existentes.
4. Não publique sem testar as operações de pagamento e verificar as permissões no ambiente de homologação.

## Contas DEMO
ADM > Clientes > Criar conta DEMO > escolha Cliente DEMO ou ADM DEMO, nome, e-mail (obrigatoriamente @demo.invalid), senha, time e saldo fictício. Entre com as credenciais no formulário normal, preferencialmente numa janela anônima. O ambiente tem faixa visível de demonstração e dados fictícios isolados; não possui acesso à gateway, dados reais ou administração real. O estado das simulações é local por navegador e conta, não sincronizado. O ADM real pode revogar logins DEMO.

## Imagens
ADM > Banners: Nokia, Apple e Samsung, subdivididos em boas-vindas, loja e equipe. Recomendação 1536 × 512 px. Tela de login e cadastro: 3 imagens globais, recomendação 1024 × 1536 px. PNG/JPG/WebP até 2 MB; restauração dos padrões disponível. O aviso inicial continua editável na aba existente.

## Clientes reais
Nome, sobrenome, e-mail, telefone e senha: use a edição do cliente. Exige senha do ADM e justificativa, invalida sessões e grava auditoria. Mudança de telefone invalida o número verificado; SMS de recuperação volta a depender de verificação. Encerrar conta bloqueia o acesso e mantém o histórico financeiro; recusa se houver saldo, ciclo em aberto ou operação pendente.

## Notificações
Sino no cabeçalho do cliente: notificações internas, marcação de leitura e ativação/desativação de push. O worker verifica mudanças de pagamentos, resgates disponíveis e atividades de indicados a cada minuto. ADM > Comunicados permite envio para todos ou time específico. Push só envia a notificação genérica na tela bloqueada, sem dados financeiros pessoais.

Para ativar push: no computador com Node, execute `npx web-push generate-vapid-keys`. Cadastre as três variáveis BC_VAPID_PUBLIC_KEY, BC_VAPID_PRIVATE_KEY e BC_VAPID_SUBJECT com a chave pública, chave privada e e-mail real de suporte no Railway. Não publique a chave privada no GitHub. Mantenha as chaves estáveis. Depois do deploy, ative no sino do site a permissão do aparelho. No iPhone, a instalação na tela inicial e iOS 16.4+ são necessárias para Web Push. HTTPS e navegador compatível são necessários. A central interna independe dessas chaves. A entrega depende do navegador/rede e da autorização do usuário.

## Limites
O código anterior já aceitava valores acima de R$250; esse valor pode representar o saldo fictício disponível ou uma restrição externa. As regras atuais de mínimo e taxa foram preservadas (não foi removida a restrição de segurança de R$99.999 por solicitação, nem a limitação por saldo confirmado ou por gateway). Confirme o limite real com os provedores.
