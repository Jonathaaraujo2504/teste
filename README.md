## Atualização: três jogos disponíveis e Crash de demonstração

Consulte [JOGOS-ATUALIZADOS.md](JOGOS-ATUALIZADOS.md) para as regras atuais, [RESGATE-MANUAL.md](RESGATE-MANUAL.md) para os resgates diários e [IMAGENS-PRODUTOS.md](IMAGENS-PRODUTOS.md) para o upload de imagens. Estas seções substituem descrições antigas dos mesmos recursos.

## Bônus automático de cadastro

Em Administração → Bônus de cadastro, defina o valor em reais (padrão R$ 10,00), ou desative. O crédito é lançado uma única vez no saldo disponível simulado na mesma transação PostgreSQL da criação de um cliente. Contas existentes e depósitos não são alterados; não há pagamentos reais. A configuração se mantém após novos deploys.

# Just Invest — jogos com saldo disponível de demonstração

Revisão atual: Roleta continua usando pontos de fidelidade. Minas, Caixas misteriosas, Raspadinha, Cara ou coroa, Dados, Plinko e Memória utilizam **exclusivamente o saldo disponível simulado**. O saldo de depósito continua reservado para compras. Nenhum gateway, saque real, aposta monetária real ou pagamento externo está habilitado.

Cada partida tem um valor em reais fictícios entre limites configurados. O valor é debitado no servidor e o prêmio total (incluindo a aposta quando aplicável) é creditado uma única vez, na mesma transação para sorteios instantâneos. Memória credita ao completar a partida. O extrato registra os dois movimentos. No painel Jogos, escolha mínimo/máximo, probabilidades (soma de 100%), multiplicadores e dificuldade da Memória. A configuração inicial mantém as chances anteriores e usa novos multiplicadores de demonstração; ajustes posteriores não alteram partidas iniciadas.

Na instalação, inclua os arquivos atualizados `arcade.js`, `public/arcade-rules.js`, `public/arcade-ui.js`, `public/style.css`, `public/index.html` e `tests/arcade.test.cjs`. As configurações antigas em pontos são guardadas na coluna `legacy_points_config`; rodadas e pontuação anteriores são preservadas, sem conversão para saldo. Rodadas antigas de Memória ficam apenas no histórico. Não há recarga gratuita de saldo pela aba Jogos.

Teste `npm test` em ambiente de demonstração. Os testes usam simulação do banco; antes de qualquer implantação, faça backup e valide em PostgreSQL de teste separado. Nenhuma operação real foi efetuada. As seções abaixo são histórico das revisões anteriores.

---

# Just Invest — central de oito jogos (revisão de demonstração)

Esta revisão acrescenta Caixas misteriosas, Raspadinha, Cara ou coroa, Dados, Plinko e Memória sem substituir Roleta, Minas ou a lógica da loja. O painel Jogos permite configurar cada um separadamente.

Os seis novos jogos utilizam uma pontuação de lazer isolada, sem valor monetário, inicial de 1.000 pontos e recarga gratuita até esse valor. Não há conversão, depósito, transferência, saque ou recompensa em dinheiro nesses seis jogos. As probabilidades publicadas para cinco jogos são editáveis, totalizando 100%; Memória depende de habilidade e tem pares, limite de jogadas e prêmio configuráveis. A configuração é armazenada no servidor; os resultados são calculados no servidor e as animações representam esses resultados. Novas regras não alteram partidas iniciadas.

Na instalação, inclua `arcade.js`, `public/arcade-rules.js`, `public/arcade-ui.js`, os arquivos atualizados e `tests/arcade.test.cjs`. A inicialização cria `arcade_config`, `arcade_scores` e `arcade_rounds` sem migrar as outras carteiras. Testes automatizados passaram usando banco simulado. As seis interfaces e a configuração administrativa foram verificadas na prévia com dados fictícios; ainda não foi realizado deploy ou teste de integração no PostgreSQL real.

---

# Just Invest — revisão completa: Roleta, Minas e duas carteiras

**Ambiente de demonstração:** os saldos, depósitos, saques, compras, resgates e jogos são simulados. Não há transações Pix reais nem integração de gateway ativa. Use um PostgreSQL separado de teste; não use esta revisão para operar dinheiro real.

## Como instalar a atualização
1. Faça backup do PostgreSQL e do repositório atual.
2. Extraia o ZIP e substitua os arquivos na raiz do repositório, mantendo a pasta `public/` (não crie uma pasta extra envolvendo o projeto). Inclua `mines.js` e `public/mines-ui.js`. Não envie o `.env` nem as credenciais ao GitHub.
3. Mantenha as variáveis de ambiente do serviço de teste no Railway (`DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`); Node.js 20 ou superior. A inicialização cria as novas tabelas de forma aditiva.
4. Localmente, `npm install`, `npm test` e `npm start`. No Railway, aguarde o deploy e abra o site; Ctrl+F5 atualiza os recursos do navegador. A rota `/api/version` mantém a identificação `BRL-3.3-cupom-fix` desta base.

## O que está nesta revisão
- Cliente > Jogos: Roleta circular animada, utilizando pontos; Minas, tabuleiro com 25 casas e saldo disponível simulado. As probabilidades são visíveis; cada partida mantém suas regras iniciais.
- Admin > Jogos: configure os prêmios e probabilidades da Roleta e a quantidade de minas, limites e retorno do Minas. Nenhum resultado é escolhido manualmente.
- Carteiras: saldo disponível simulado para resgates, recompensas e pedidos de saque; saldo de depósito para compras, alimentado por depósitos de teste aprovados ou ajuste administrativo autorizado. Os dois saldos permanecem separados. O admin pode ajustar ambos e os pontos no perfil do cliente.
- Compra direta sem desconto; resgates de produtos à meia-noite de Brasília conforme a lógica desta versão. Check-in, cupons, suporte e demais menus anteriores preservados.

## Verificação
`npm test` passou com banco simulado. Roleta, Minas, configuração administrativa e saldos foram conferidos na prévia fictícia. O PostgreSQL real e o deploy no Railway não foram validados nesta revisão. As notas abaixo são histórico das versões anteriores; não substituem esta seção.

---

# Just Invest — BRL 3.1

Versão de catálogo em reais. A interface não exibe créditos ou pontos e as operações de concessão e débito de pontos foram retiradas. Os registros existentes não são apagados nem convertidos em reais. O cartão do cliente lê o saldo histórico em centavos diretamente do banco anterior. Não é confirmação de disponibilidade bancária.

## Atualização no Railway
1. Faça backup do PostgreSQL, mantenha o serviço e as variáveis existentes.
2. Extraia o ZIP. Substitua todos os arquivos correspondentes na raiz do repositório, inclusive server.js, store.js, archive.js, package.json e os arquivos dentro de public/ (não crie uma pasta adicional envolvendo o projeto).
3. Faça commit na branch vinculada ao serviço web e aguarde o deploy ficar ativo.
4. Abra /api/version no domínio do serviço. Deve retornar {"version":"BRL-3"}. Se não aparecer, o novo backend não foi publicado.
5. Atualize o navegador (Ctrl+F5). A identificação BRL 3.1 aparecerá no cabeçalho do cliente e rodapé administrativo.

## Funcionalidades
- Catálogo: preços em R$, editáveis no admin. Produtos antigos com preço zero exigem configuração de preço real; não há conversão de pontos em reais.
- Compra: botão consulta o suporte; não há pagamento automático nem movimentação do saldo histórico. Um checkout real precisaria de integração de pagamento e verificação de confirmação.
- Clientes, categorias, perfis, segurança, suporte e administração mantidos.
- Check-in, Cupons, Saques pendentes, Indique e ganhe, Comissões e Histórico anterior: registros antigos somente para consulta administrativa. Sem novos resgates monetários ou pagamentos.
- Os registros financeiros históricos e tabelas de pontos antigas são preservados. Sem alterações ou conversões dos valores armazenados.
- Testes: npm test, com banco simulado. Valide primeiro em uma cópia do PostgreSQL.

## Configuração
Node.js 20+, PostgreSQL, DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, NODE_ENV=production no Railway. npm install e npm start. O login administrativo permanece no mesmo formulário.

## Correção BRL 3.1
A interface agora exibe R$ 0,00 quando todas as tabelas históricas necessárias estão disponíveis e não há registros da conta. Valores registrados continuam intactos; consultas indisponíveis ou dados incompletos não são tratados como zero. O backend é o mesmo BRL-3 já testado no Railway, portanto /api/version continua retornando BRL-3. Nenhum dado foi alterado.

## BRL 3.2 — pedidos, descontos, check-in e conciliação

A versão preserva a base e layout BRL 3.1. As novas tabelas retail_* são criadas automaticamente na inicialização; não há migração de saldos, nem remoção ou conversão de registros antigos. Teste primeiro em uma cópia do PostgreSQL.

- **Comprar:** cria um pedido em reais com valor calculado pelo servidor. Cupom opcional de desconto fixo, de uso único por cliente, limite global e validade. Cupom fica reservado enquanto o pedido aguarda pagamento; cancelamento libera a reserva. O carrinho não debita o saldo histórico. O cliente consulta instruções no suporte e o pagamento é realizado fora do site. O admin deve conferir o comprovante no provedor de pagamentos, informar o valor exato recebido e referência externa única para confirmar. A confirmação consome estoque e inicia a validade; não há reserva de estoque antes da confirmação. Pedidos não pagos podem ser cancelados. Menus de pedidos antigos continuam consultáveis.
- **Cupons:** formulário de criação/edição/ativação de descontos em reais, com limite, validade, usos e reservas. Cupons da antiga carteira permanecem somente históricos, sem reconversão.
- **Check-in:** início do ciclo, duração em dias, abertura/fechamento no horário de Brasília e ativação. Uma participação por cliente/dia. Sem bônus, resgate ou valor monetário. Histórico antigo preservado.
- **Clientes:** o editor mostra saldo histórico e conciliação de pagamentos de pedidos efetivamente pagos. Corrija valores registrados de recebimento com referência externa e motivo; o registro é imutável, com valores antes/depois, admin e data. Uma correção não sobrescreve saldos antigos, não altera o preço do pedido, não gera dinheiro sacável e não executa estornos.
- Nenhum gateway, conta bancária ou Pix automático foi integrado. A conferência de pagamento e de documentos é manual e depende de confirmação externa real do comerciante.

### Publicação
Faça backup do banco. Substitua os arquivos na raiz e em public, incluindo os novos commerce.js e public/commerce-ui.js. Aguarde o deploy ativo. /api/version deve indicar BRL-3.2 e cabeçalho/rodapé BRL 3.2. Atualize o navegador (Ctrl+F5).
Os testes npm test usam banco simulado e verificações estáticas. Não são um teste real do PostgreSQL, gateway, nem implantação no Railway.

## BRL 3.2 — revisão de cupons, check-in e carteira promocional

Esta revisão mantém o número BRL 3.2 e o layout original. É uma atualização integral: substitua todos os arquivos, incluindo os novos `promo.js` e `public/promo-ui.js`. As tabelas `promo_*` e colunas novas são criadas automaticamente; não alteram saldos ou extratos anteriores. As descrições de limitações das versões antigas acima não se aplicam aos novos créditos promocionais.

- Administração > Cupons: descontos no checkout e cupons de crédito promocional editáveis, com valor fixo (mínimo = máximo) ou aleatório entre dois valores, validade, limite global, um resgate por cliente e histórico.
- Administração > Check-in: ciclo, dias, horário de Brasília e uma recompensa diária configurável em crédito promocional.
- Clientes > Ver / editar: adicione ou retire crédito promocional com motivo e histórico de movimentações. Saldo histórico e registros de pagamentos continuam separados.
- Cliente > Carteira: resgate os cupons de crédito; acompanhe o saldo e o extrato. O crédito é benefício promocional utilizável na loja, não tem saque ou transferência.
- Cliente > Produtos > Comprar: cupom de desconto opcional e opção de usar o crédito promocional disponível, mantendo pelo menos R$ 0,01 pendente para conferência externa. Crédito é reservado no pedido e devolvido no cancelamento; a compra permanece pendente até confirmação manual. Sem integração de pagamentos automáticos.
- Não foram implementados saques ou comissões novas: os registros anteriores permanecem consultáveis.
- npm test valida a lógica por simulação e testes estáticos; o fluxo visual foi verificado em uma prévia com dados fictícios. Não houve teste com PostgreSQL real nem deploy no Railway. Faça backup e valide em banco de teste antes de substituir a produção.

## BRL 3.3 — Jogo de fidelidade e equipe administrativa
Substitua todos os arquivos pela revisão completa (incluindo loyalty.js e public/game-ui.js). O PostgreSQL recebe novas tabelas loyalty_* e colunas sem apagar saldos ou registros anteriores. Backup e teste em banco separado são recomendados. /api/version retorna BRL-3.3.

- Produtos: defina os pontos de fidelidade por compra, inclusive zero. O valor fica registrado no pedido e é creditado uma única vez após confirmação manual do pagamento. Pedidos antigos não recebem pontos retroativos. Não há venda direta de pontos.
- Jogo: a configuração inicia desativada. No admin, aba Jogo, configure custo em pontos, oito caixas com crédito promocional, pontos, cupom percentual individual ou sem prêmio. As chances públicas devem somar 100%, inclusive caixas de chance zero. Uma alteração de regras exige atualizar a tela antes de jogar; o sorteio guarda a configuração usada. O sorteio é feito no servidor; a animação só mostra o resultado. O registro e o consumo de pontos ocorrem na mesma transação, com proteção contra repetição de requisições. Créditos e pontos são benefícios de fidelidade não transferíveis e não sacáveis. Cupons pessoais de jogo podem ser usados uma vez no checkout pelo próprio cliente; pedidos cancelados liberam o cupom. Antes de ativar, confira as regras aplicáveis a promoções de fidelidade na jurisdição da loja.
- Admin: qualquer conta com role=admin pode acessar o painel no mesmo login. ADMIN_EMAIL/ADMIN_PASSWORD continuam identificando o proprietário. Somente ele vê Equipe admin e pode promover/despromover contas já cadastradas. Alterar cargo invalida as sessões antigas. Não se rebaixa o proprietário, nem se aceita autoatribuição via cadastro.
- A opção Ver loja como cliente alterna para uma prévia da loja real, sem permitir compras, jogadas ou alterações. O botão Painel ADM retorna à administração. O modo não cria uma conta de cliente e não troca o usuário conectado. Clientes normais não veem esses botões.
- Dados de saldo antigo e comissões continuam em consulta. Não há gateway ou saque automático.
- Testes: npm test usa banco simulado. Não foi realizado teste de integração com PostgreSQL real ou deploy no Railway.
