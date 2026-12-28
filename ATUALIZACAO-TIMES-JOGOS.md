# Just Invest — catálogo por time, jogos e clientes
- Inicialização automática dos oito produtos ilustrativos no PostgreSQL, idempotente por seed_key. Imagens WebP originais no pacote, gravadas no banco.
- Valores em centavos: Nokia 20/4/7 e 80/16/7; Samsung e Apple (cada): 150/10,50/25, 300/21/25 e 850/59,50/25. Total = valor diário × dias; não soma o valor de compra.
- Os oito produtos entram **desativados para revisão**: são modelos de catálogo ilustrativo, não rendimentos comprovados. Estoque inicial configurado em 100 unidades e limite simultâneo de 1 por produto; editáveis no painel. Nenhum produto anterior é desativado ou apagado. Não há afiliação às marcas.
- Jogos > Financeiro: débitos da carteira interna (entrada), créditos (saída), diferença, visão por jogador e jogo. Pontos de fidelidade e créditos históricos de Crash/Arcade não entram nos valores em reais. Não é relatório bancário ou conciliação Pix.
- Crash: novas rodadas usam o mesmo registro de saldo interno de Minas, em centavos; o saldo Pix/depósito não é debitado diretamente. Rodadas antigas ficam registradas na unidade original e créditos antigos não são convertidos. Configuração antiga de entrada mínima/máxima é ajustada para centavos uma única vez.
- Clientes > Ver / editar > Bloquear acesso; impede novo login e invalida sessões existentes. Desbloquear restaura acesso com novo login, sem remover saldos, pedidos ou solicitações.
- Cadastros novos usam IDs numéricos aleatórios de seis dígitos com unicidade garantida pelo banco e tentativas em caso de colisão. Contas antigas preservam seu ID. Clique no ID no perfil ou painel para copiar.
- Execute npm test. Deploy exige banco PostgreSQL já configurado. Nenhuma variável nova da Railway.
- Antes de usar com dinheiro real, valide os lançamentos e as regras aplicáveis em ambiente de homologação. O relatório interno não atesta lastro financeiro, pagamentos reais ou viabilidade dos valores ilustrativos.
