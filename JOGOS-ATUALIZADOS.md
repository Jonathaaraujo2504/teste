# Jogos disponíveis nesta versão

No menu Jogos, apenas Roleta, Minas e Crash aparecem como opções de novas partidas. Caixas misteriosas, Raspadinha, Cara ou coroa, Dados, Plinko e Memória estão desativados também no servidor. As configurações e os registros anteriores são preservados. Uma partida antiga de Memória que já estava aberta pode ser concluída, mas não será possível iniciar outra.

## Crash
Configuração em Painel ADM > Jogos > Crash: estado, entradas mínima e máxima em créditos virtuais, retorno teórico e multiplicador máximo. As probabilidades calculadas são mostradas para clientes e administradores. O ponto de parada é sorteado no servidor antes da rodada; cada rodada é independente, e as regras não são alteradas durante a partida. Não existe manipulação de resultados por conta ou quantidade de partidas, nem vitórias garantidas nas primeiras rodadas.

Resgate manual e resgate automático com multiplicador escolhido. O resultado é registrado em uma conta isolada de créditos virtuais, inicialmente 1.000, sem valor monetário e sem saque, depósito, transferência ou uso para compras. As probabilidades exibidas indicam a chance de alcançar o multiplicador, não um retorno individual garantido; o prêmio virtual é arredondado para créditos inteiros. As partidas são individuais; não existe rodada sincronizada entre todos os jogadores. Uma rodada desconectada é liquidada quando a conta retoma a partida.

Roleta e Minas conservam os modos de simulação anteriores. O gateway Pix continua desativado. A migração aditiva e os testes automatizados devem ser conferidos em cópia do PostgreSQL antes de publicar no Railway. Não foram realizados testes no banco de produção.
