# TESTE — Plataforma de vendas

Aplicação web full-stack em Node.js + Express + PostgreSQL, preparada para GitHub e Railway.

## Funcionalidades incluídas
- Login e cadastro de clientes com senha criptografada.
- Painel com indicadores de vendas, pedidos, clientes e comissões.
- Catálogo de produtos com cadastro/edição/estoque (administrador).
- Criação de pedidos e baixa de estoque.
- Gestão de clientes e atualização de estado dos pedidos (administrador).
- Link individual de indicação e atribuição de referência no cadastro.
- Comissão automática inicial de **5%** em pedidos de clientes indicados.
- Perfil do cliente e sessão persistida no PostgreSQL.

## Rodar localmente
Requer Node.js 20+ e PostgreSQL.

1. Copie `.env.example` para `.env`.
2. Configure `DATABASE_URL` e `SESSION_SECRET`.
3. Defina `ADMIN_EMAIL` e `ADMIN_PASSWORD` com credenciais fortes.
4. Execute:
   ```bash
   npm install
   npm start
   ```
5. Acesse `http://localhost:3000`.

O administrador inicial é criado automaticamente na primeira inicialização. Use o e-mail e senha configurados nas variáveis de ambiente.

## Publicar no GitHub e Railway
1. Crie um repositório no GitHub e envie todos os arquivos deste projeto.
2. No Railway, crie um projeto e escolha **Deploy from GitHub Repo**.
3. Adicione um serviço **PostgreSQL** ao mesmo projeto Railway.
4. No serviço da aplicação, configure as variáveis:
   - `DATABASE_URL`: referência à variável `DATABASE_URL` do serviço PostgreSQL (Railway permite selecionar a referência).
   - `SESSION_SECRET`: string aleatória longa e exclusiva.
   - `ADMIN_EMAIL`: e-mail do administrador.
   - `ADMIN_PASSWORD`: senha forte do administrador.
   - `ADMIN_NAME`: nome exibido do administrador.
   - `NODE_ENV`: `production`.
5. O Railway detecta Node e executa `npm start`. O `railway.json` define health check em `/api/health`.
6. Gere um domínio público em **Settings → Networking → Generate Domain**.

## Importante antes de vender de verdade
- O fluxo de pedido atual registra o pedido e reduz estoque; **não processa pagamentos**. Integre um gateway (ex.: Stripe ou Mercado Pago) e confirme pagamentos por webhook antes de marcar como pago ou liberar produtos.
- A comissão de 5% é uma regra inicial demonstrativa. Ajuste taxa, estornos, prazo de aprovação e regras antifraude conforme o seu negócio.
- Não existe solicitação/pagamento de saque de comissão nesta versão.
- Configure política de privacidade, termos, cookies e obrigações fiscais/consumidor aplicáveis antes de operar comercialmente.
- Use HTTPS, credenciais fortes e faça backups do PostgreSQL.
- O primeiro administrador é criado apenas se `ADMIN_EMAIL` ainda não existir. Para trocar credenciais, altere-as por fluxo seguro de administração/DB; não exponha senhas no repositório.

## Estrutura
```text
teste-vendas/
├── public/
│   ├── app.js
│   ├── index.html
│   └── style.css
├── .env.example
├── .gitignore
├── package.json
├── Procfile
├── railway.json
├── server.js
└── README.md
```
