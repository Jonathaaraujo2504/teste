# Produtos e resgates diários

Na inicialização, o servidor adiciona as colunas de valor diário e a visão purchased_cycles ao PostgreSQL. O usuário do banco precisa ter permissão para alterar tabelas e criar a visão. Faça backup antes da atualização e valide primeiro em homologação.

Em Produtos no painel administrativo, crie ou edite o produto. O ciclo é a duração em dias. Digite 3,50 ou 0,50 no resgate por dia. Zero desativa os resgates. Pedidos já cadastrados ficam com zero. Cada novo pedido guarda os valores definidos na criação.

O primeiro crédito ocorre na primeira meia-noite de Brasília após a confirmação do pagamento. Cada mudança de data conta uma diária, até o limite do ciclo. A carteira de teste soma esses créditos ao saldo a partir dos pedidos pagos. Não há tarefa agendada nem necessidade de manter o navegador aberto. Abrir a página novamente não duplica o saldo. Preserve os pedidos pagos para manter o histórico. Não há transferência bancária.

Em Meus produtos, o cliente vê as compras confirmadas e os pedidos antigos feitos com créditos. Em Perfil > Histórico de pedidos, acompanha as pendências e os cancelamentos. A loja continua disponível no menu.

Para validar, crie um produto com ciclo de 2 dias e resgate de R$ 0,50. Confira que o pedido pendente não aparece em Meus produtos. Confirme o pagamento de teste, confira o cronômetro e verifique em duas contas distintas que apenas a compradora vê o pedido. O total após a primeira virada deve ser R$ 0,50 e após a segunda R$ 1,00. A partir da terceira, o total continua em R$ 1,00.
