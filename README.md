# TESTE — BRL 3.1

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
