# Cupons percentuais e VIP — Brand Capital
- No painel ADM > Cupons, há duas seções independentes: desconto percentual e premiação em saldo.
- Crie código, desconto de 0,01% a 99,99%, limite total de resgates, validade e estado. Até um uso por cliente por código.
- No checkout, o cliente digita o código, toca em Aplicar cupom e vê preço original, desconto e total antes de confirmar. Pode, em vez disso, selecionar um cupom VIP desbloqueado. Não é permitido acumular cupons.
- Após configurar o percentual no painel ADM > VIP, futuras promoções de nível geram um cupom de uso único, em vez de novo crédito monetário de promoção. Valores antigos já registrados e cupons fixos já concedidos permanecem inalterados; percentuais novos não são retroativos. Os benefícios semanais/mensais anteriores, check-in e taxas de saque não foram modificados.
- O desconto arredonda ao centavo. O ciclo simulado usa o valor efetivamente pago como base.
- Migrações aditivas no PostgreSQL são executadas na inicialização; não redefina o banco. Faça backup antes do deploy.
- Todos os testes locais passaram; ambiente Railway de produção e gateways não foram acionados.
