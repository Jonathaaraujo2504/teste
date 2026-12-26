# Resgate diário manual — simulação

Em Meus produtos, a imagem atual cadastrada é exibida inclusive para produtos desativados já adquiridos. O acesso às imagens de produtos desativados permanece restrito ao comprador e administradores.

À primeira meia-noite de Brasília após a compra, o botão Resgatar agora aparece. Se houve dias elegíveis não resgatados, o clique resgata todos os dias disponíveis, limitado ao ciclo contratado. Após o resgate, a interface volta a contar para a próxima meia-noite, ou encerra o ciclo. O servidor usa a data de Brasília e uma transação que impede resgates repetidos. O saldo disponível de simulação é calculado pelos dias efetivamente resgatados; o saldo de depósito não é alterado.

A migração preserva os valores que já eram contabilizados automaticamente até a data da atualização. Novas compras começam com zero dias resgatados. Nenhuma movimentação Pix é realizada. Faça backup e teste em uma cópia do PostgreSQL antes de publicar.
