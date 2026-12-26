# Correção — erro PostgreSQL 42703 ao resgatar cupom

O log do Railway indica `column "valid_until" does not exist` em promo.js:41. A tabela antiga promo_coupons já existia no banco e CREATE TABLE IF NOT EXISTS não adicionava a coluna de validade.

## Atualização
1. Faça backup do PostgreSQL antes do deploy.
2. Substitua os arquivos na raiz do repositório GitHub e na pasta public. Preserve DATABASE_URL, SESSION_SECRET e demais variáveis. Não apague o banco, não rode DROP TABLE e não crie outro serviço PostgreSQL.
3. Faça commit e aguarde o Railway iniciar. A rota /api/version deve mostrar {"version":"BRL-3.3-cupom-fix"}.
4. Abra Painel Admin > Cupons. Cupons anteriores sem validade aparecem desativados e com “Definir validade”: edite a data, confira os valores/limites, selecione Ativo e salve se quiser disponibilizar o código novamente.
5. Confira o resgate de um cupom de crédito válido com uma conta cliente. O saldo promocional deverá ser creditado uma única vez. Um cupom de desconto retorna o valor de desconto e não credita a carteira.

## Compatibilidade e preservação
- Na inicialização, o servidor cria tabelas operacionais store_credit_coupons, store_credit_redemptions e store_credit_migrations e importa uma vez os códigos e usos das tabelas anteriores disponíveis.
- Tabelas antigas permanecem intactas. Não recredita resgates anteriores; os usos importados contam para impedir resgates repetidos. Créditos promocionais continuam não sacáveis.
- Cupons com data válida já configurada mantêm essa configuração. Cupons antigos sem validade ficam inativos; não são automaticamente reativados. Códigos antigos com variantes de capitalização conflitantes ficam inativos para revisão. Dados incompatíveis com os requisitos mínimos permanecem na tabela histórica original.
- Toda a migração roda em uma transação e é marcada para não se repetir.
- O resto do projeto é o ZIP recebido do usuário, incluindo check-in, suporte, carteira demonstrativa e ciclos de produtos. Não foi feita integração financeira real.
- Os testes npm test passam usando dados simulados. A migração precisa ser validada no seu PostgreSQL do Railway após backup.
