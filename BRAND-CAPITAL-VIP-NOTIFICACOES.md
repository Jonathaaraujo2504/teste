# Brand Capital — VIP e notificações
Atualização aditiva para a versão Node/Express + PostgreSQL/Railway. Preserve o banco e as variáveis de ambiente existentes. Faça backup antes do deploy. Não precisa recriar tabelas.

## Notificações
- As chaves VAPID já configuradas devem ser mantidas. Se ambas estiverem vazias, uma nova dupla é criada e persistida no PostgreSQL. Não divulgue a chave privada. Se apenas uma estiver presente, configure ambas ou retire ambas.
- BC_VAPID_SUBJECT pode ser preenchida com mailto:suporte@brandcapital.store.
- No iPhone (iOS/iPadOS 16.4+), abra o domínio HTTPS no Safari e adicione à tela inicial; abra pelo ícone instalado. No Android use um navegador compatível com Web Push, como Chrome.
- Entre na conta, abra o sino, toque em Ativar no celular e aceite a permissão. O botão Enviar teste verifica a aceitação pelo serviço push; confirme a chegada no próprio aparelho. Desativar remove o vínculo do aparelho. Se a permissão foi negada, altere nas configurações do navegador/sistema.
- Avisos no celular apresentam texto genérico, evitando revelar dados financeiros na tela bloqueada. Os detalhes ficam na caixa de notificações da conta.
- A prévia e contas DEMO NÃO enviam push real nem usam gateways reais.

## VIP
No painel ADM > VIP configure, do VIP 1 ao 7, compras próprias mínimas concluídas, número de indicados diretos qualificados e valor mínimo de compra real registrado por indicado; valores em reais. Níveis em sequência, requisitos crescentes.
- Cada nível tem valor próprio de check-in, substituindo o padrão geral.
- VIP 2+ pode ter taxa de saque menor (ex. 9,50% ou 8,79%). Taxas calculadas em centavos tanto em Pix como em USDT. A taxa não aumenta nos níveis seguintes e fica registrada na solicitação de saque, sem alterações retroativas.
- VIP 4+ admite configuração dos três percentuais de comissão simulada; sem valores próprios, aplica-se a configuração geral. 
- Cupom de desconto exclusivo de uso único por nível atingido. O valor precisa ser menor que o preço do produto. O valor de ciclo simulado é proporcional ao valor efetivamente pago. 
- Recompensa por promoção VIP 2+ é registrada uma vez por nível. No ambiente real não credita saldo sacável sem lastro financeiro verificado; consta no painel ADM como pendente. Na demonstração, o crédito é fictício e imediato. Não há integração automática de saque para essas recompensas.
- Benefícios de nível conquistado são registrados uma vez e não são duplicados nem alterados retroativamente. 
- Perfil: e-mail não aparece no cartão de identificação, mas pode ser editado nas configurações privadas.

## Verificação
npm test executa os testes locais com dados simulados. A entrega real de Web Push e o ambiente PostgreSQL/Railway precisam ser testados no domínio publicado; não foram alterados nesta entrega.
