# Just Invest — atualização completa
Inclui o bônus de cadastro configurável, carteira Pix preparada para futura integração e aviso inicial editável pelo administrador, além das funções anteriores.

## Atualizar GitHub/Railway
1. Faça backup do banco PostgreSQL e do código atual.
2. Extraia o ZIP. Envie o conteúdo extraído (server.js, package.json, public/, tests/ e demais módulos) para a raiz do repositório, substituindo os arquivos correspondentes. Não envie um ZIP fechado.
3. Preserve DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL e ADMIN_PASSWORD já cadastrados no Railway. Não publique segredos no GitHub.
4. Faça commit. O Railway deve reconstruir o serviço. As novas tabelas são criadas pelo servidor na inicialização; não é necessário apagar o banco antigo.
5. Confira o deploy, acesse a loja e teste as novas telas. A configuração do aviso está em Aviso inicial; o bônus de cadastro está em Administração.

A integração Pix ainda não está ativa. Não há QR Code fictício nem transferência real. Registros anteriores são preservados para consulta; saldos simulados não representam dinheiro conciliado. Veja PAGAMENTOS-PIX.md.
