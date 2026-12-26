# Imagem de produtos
Painel ADM → Produtos → Novo produto ou Editar produto → Imagem do produto.
Selecione JPG, PNG ou WEBP (até 15 MB de origem). O navegador redimensiona a foto e prepara uma versão JPEG de até 600 KB para envio. A prévia é exibida antes de salvar; é possível remover a imagem ou desfazer a alteração. Produtos existentes sem imagem continuam com ícone padrão.

A foto é armazenada no PostgreSQL e servida por uma rota autenticada. O catálogo carrega somente a URL da foto e a imagem é carregada separadamente. A migração aditiva cria as colunas automaticamente; não é necessário recriar o banco.
