# Check-in, cupons e suporte

Atualize os arquivos do servidor e da pasta public juntos e reinicie a aplicação. As configurações existentes são preservadas.

- Em Check-in no painel administrativo, confira o período e a recompensa. Se precisar iniciar um novo ciclo, escolha Ativar a partir de hoje e salve. Isso configura o período diário das 00h00 às 23h59 de Brasília. A recompensa entra no crédito promocional uma vez por dia.
- Em Cupons, use Novo cupom de crédito para saldo promocional ou Novo desconto para abatimento na compra. O cliente encontra Resgatar cupom no início, no perfil e na carteira. O desconto é preenchido na próxima compra da sessão. O servidor confere o código novamente ao criar o pedido.
- Para testar o chat, use uma conta de cliente e uma de administrador em sessões separadas. A conversa aparece no painel de suporte após a primeira mensagem. A tela consulta novas mensagens a cada dois segundos. Enter envia e Shift + Enter quebra a linha.
- O modo Ver loja como cliente do administrador continua sendo somente leitura. Use uma conta de cliente para registrar check-in, enviar mensagens e resgatar códigos.
- A prévia privada usa dados de demonstração locais e não se conecta ao PostgreSQL da loja. O cupom Just Invest10 existe na prévia. Na loja crie seu próprio código.
