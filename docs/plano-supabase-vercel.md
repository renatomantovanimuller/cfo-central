# Life OS na nuvem: Supabase + Vercel + Cloudflare Access

**Decisão:** o banco vai para o Supabase (Postgres), o app e o painel para a Vercel. O endereço fica atrás do Cloudflare Access, com login só pelo e-mail do Renato. Nada disso foi criado ainda: projetos, deploys e domínio dependem da aprovação dele. O código deste PR já funciona nesse desenho e continua rodando no PC como hoje.

Custo previsto: R$ 0 por mês nos planos gratuitos, mais um domínio próprio (cerca de R$ 40 a R$ 60 por ano). O Cloudflare Access só protege domínios cujo DNS está na Cloudflare, e o `*.vercel.app` não serve para isso.

## Componentes

| Peça | Onde | Papel |
| --- | --- | --- |
| Cloudflare Access | Zero Trust, plano Free | Porta de entrada. Só passa o e-mail do Renato, com código por e-mail ou login Google |
| Domínio | DNS na Cloudflare | Ex.: `vida.<dominio>`, apontando (CNAME) para a Vercel |
| Front (React) | Vercel, estático | `frontend/dist`, sem nenhuma chave |
| API (FastAPI) | Vercel, função Python `api/index.py` | Toda a lógica atual: razão, relatórios, Life OS, MCP |
| Banco | Supabase Postgres (São Paulo, `sa-east-1`) | Fonte única de verdade, acessada só pela API |
| Rotinas | Vercel Cron (1 por dia) + `pg_cron`/`pg_net` no Supabase | Sincronização a cada 4 h, mercado, alertas |
| MCP para o Claude | Mesma função, rota `/mcp` | Ferramentas prontas (`resumo_compacto`, `hoje`, `agenda`, `adicionar_tarefa`…) |

## Camadas de segurança

1. **Cloudflare Access** na frente do domínio: política "Allow" com o e-mail do Renato e sessão de 24 h.
2. **O app confere o JWT do Access** (`Cf-Access-Jwt-Assertion`): assinatura pelas chaves do time, audiência (AUD), validade e e-mail permitido. Um acesso direto ao `*.vercel.app` recebe 403 (`app/auth/access.py`).
3. **Senha do próprio app** continua valendo (cookie assinado, `COOKIE_SECURE=true`). Passar pelo Access não dispensa o login.
4. **Banco fechado para a internet:**
   - RLS ligado em todas as tabelas, sem nenhuma política. A API REST do Supabase (papéis `anon` e `authenticated`) não lê nem grava nada.
   - Todos os privilégios desses papéis são revogados, inclusive para tabelas futuras (`app/database/migrate.py: harden`, que roda depois de cada migração).
   - O app conecta com um papel próprio (`lifeos_app`), dono das tabelas, nunca com a `service_role key`.
   - Nenhuma chave do Supabase vai para o front. O front fala só com a API.
5. **Supabase Auth com cadastro desativado** (Authentication → Sign In / Providers → "Allow new users to sign up" desligado). O app não usa o Supabase Auth: isso só fecha uma porta.
6. **Chamadas de máquina com segredo próprio**, fora do Access:
   - `/api/cron/*` exige `Authorization: Bearer CRON_SECRET`.
   - `/mcp` exige `Authorization: Bearer MCP_TOKEN` (32 caracteres ou mais) e só aceita o host do `PUBLIC_URL` (proteção contra DNS rebinding).
   - Pelo MCP remoto, `consulta_sql` e `esquema` ficam desligadas: só ferramentas com resposta pronta.
7. **Segredos só nas variáveis de ambiente da Vercel**, marcadas como *Sensitive*. Nada no repositório, e o `.vercelignore` exclui `.env`, bancos locais e backups.
8. **Cabeçalhos HTTP:** HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer` (`vercel.json`).
9. **Repositório privado:** fazer antes de conectar a Vercel. Isso precisa ser feito pelo Renato em Settings → General.

## Fluxo de autenticação

```
Navegador ──▶ Cloudflare Access (e-mail do Renato + código)
          ──▶ vida.<dominio> (Vercel) ── JWT do Access conferido pela API
          ──▶ tela de login do app (senha) ── cookie de sessão
          ──▶ API ──▶ Supabase (papel lifeos_app, TLS, pooler 6543)

Vercel Cron / pg_cron ──▶ /api/cron/<rotina>   (Bearer CRON_SECRET)
Claude (conector MCP) ──▶ /mcp                 (Bearer MCP_TOKEN)
```

O Access precisa de duas regras de **Bypass**, uma para `/api/cron/*` e outra para `/mcp*`. Esses caminhos têm credencial própria, e máquinas não fazem o login do Access. Se for preciso receber o webhook da Pluggy, entra também `/api/webhooks/pluggy`, que só dispara uma releitura com a chave do app e nunca grava o conteúdo recebido.

## Gastar poucos tokens no dia a dia

- **`resumo_compacto`** (MCP) responde ao "como está meu dia" em poucas linhas, com cerca de 1/4 do tamanho de `hoje` (verificado em teste). É a primeira ferramenta que o Claude deve chamar.
- **Views de resumo no Postgres** (migração 0008), com `security_invoker`: `vw_resumo_mensal`, `vw_gastos_mes_categoria`, `vw_tarefas_abertas`, `vw_aniversarios_30d`. Servem para leitura pronta, sem varrer tabelas inteiras.
- Todas as contas são feitas pelo app. O modelo só lê os números prontos e escreve o texto.

## Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | `postgresql+psycopg://lifeos_app.<ref>:<senha>@aws-0-sa-east-1.pooler.supabase.com:6543/postgres` |
| `SECRET_KEY` | 64 caracteres aleatórios |
| `RUN_MIGRATIONS` | `false` |
| `SCHEDULER_ENABLED` | `false` |
| `COOKIE_SECURE` | `true` |
| `PUBLIC_URL` | `https://vida.<dominio>` |
| `CF_ACCESS_TEAM_DOMAIN` | `<time>.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | AUD da aplicação no Access |
| `CF_ACCESS_EMAILS` | e-mail do Renato |
| `CRON_SECRET` | 40 ou mais caracteres aleatórios (a Vercel o envia sozinha no cron) |
| `MCP_TOKEN` | 40 ou mais caracteres aleatórios |
| `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` | os de hoje |
| `SMTP_*`, VAPID | os de hoje, se for manter e-mail e push |

## Passos de migração (cada um depende de aprovação)

1. **Repositório privado** (GitHub → Settings → General → Change visibility).
2. **Supabase:** criar o projeto na região São Paulo e desligar o cadastro no Auth. No SQL Editor:
   ```sql
   create role lifeos_app login password '<senha forte>';
   grant usage, create on schema public to lifeos_app;
   ```
3. **Migrar o schema** do PC, uma vez, pela conexão direta (porta 5432) com `lifeos_app`:
   `DATABASE_URL=<conexão direta> python -c "from app.database.migrate import migrate; migrate()"`.
   Esse comando aplica as migrações e o `harden` (RLS e revogações) em seguida.
4. **Levar os dados:** `pg_dump --data-only` do Postgres do PC, depois `psql` no Supabase.
5. **Conferir o isolamento:** com a `anon key` (só no teste, nunca no app), `GET https://<ref>.supabase.co/rest/v1/financial_events` precisa voltar vazio ou com erro de permissão.
6. **Vercel:** importar o repositório privado, criar as variáveis da tabela acima e fazer o deploy de preview. Conferir:
   - o tamanho da função (limite de 250 MB descompactado com pandas e numpy; se passar, tirar o scikit-learn e usar `CLASSIFIER_ENABLED=false`);
   - que a reescrita `/api/*` chega ao FastAPI com o caminho original.
7. **Domínio e Access:** DNS na Cloudflare, CNAME para a Vercel. No Zero Trust:
   - criar a aplicação self-hosted no domínio, com a política Allow do e-mail;
   - criar as duas regras Bypass;
   - copiar a AUD para `CF_ACCESS_AUD`.
   Na Vercel, ligar a Deployment Protection para os endereços `*.vercel.app`.
8. **Rotinas:**
   - o Vercel Cron (`/api/cron/daily`, 9h15 UTC = 6h15 em Brasília) já está no `vercel.json`;
   - a sincronização a cada 4 h fica no `pg_cron` com o `CRON_SECRET` guardado no Vault do Supabase:
   ```sql
   select cron.schedule('lifeos-sync', '0 */4 * * *', $$
     select net.http_post(url := 'https://vida.<dominio>/api/cron/sync',
       headers := jsonb_build_object('Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')))
   $$);
   ```
9. **Claude:** adicionar o conector com a URL `https://vida.<dominio>/mcp` e o `MCP_TOKEN` no cabeçalho, no Claude Code ou Desktop. No claude.ai, conectores personalizados pedem OAuth: essa é a próxima etapa (ver Riscos).
10. **Desligar o PC:** `PARAR.bat` e manter o `deploy/puxar-backup.ps1` agendado, apontando para o Supabase.

## Planos gratuitos e limites que importam

| Serviço | Plano | Limite relevante |
| --- | --- | --- |
| Supabase | Free | 500 MB de banco por projeto, 2 projetos ativos. Pausa após 7 dias sem atividade, o que as rotinas evitam. Sem backup automático no Free |
| Vercel | Hobby | Uso pessoal, não comercial. Função de até 300 s. Cron no máximo 1 vez por dia, por isso o `pg_cron` |
| Cloudflare Zero Trust | Free | Até 50 usuários, Access incluso |
| Domínio | Registro | Cerca de R$ 40 a R$ 60 por ano |

Para quando crescer: o Supabase Pro custa US$ 25 por mês, com backup diário e sem pausa. O backup próprio (`pg_dump` agendado) supre a falta no Free.

## Riscos e decisões em aberto

- **claude.ai pede OAuth** para conector personalizado. O token Bearer serve para o Claude Code e o Desktop. Para o Claude Duet e o claude.ai, falta um servidor OAuth de um usuário só (login do app + TOTP). É a próxima tarefa, sem custo.
- **Sincronização longa:** se a Pluggy demorar mais que 300 s, a rotina precisa ser dividida por item.
- **Webhook da Pluggy** dispara uma thread em segundo plano, que não sobrevive numa função serverless. Na nuvem, o `pg_cron` a cada 4 h substitui o webhook.
- **Dados financeiros em terceiros** (Supabase/AWS em São Paulo). O disco é cifrado pelo provedor, e o acesso externo fica bloqueado por RLS e pela ausência de chaves no front.

## Fontes

- [Supabase: preços](https://supabase.com/pricing) e [pausa de projetos no Free](https://supabase.com/docs/guides/platform/free-project-pausing.md)
- [Supabase: limite de 500 MB por projeto](https://supabase.com/changelog/33121-relaxing-database-size-limit-on-free-plan-0-5-gb-database-size-per-project)
- [Vercel: plano Hobby](https://vercel.com/docs/plans/hobby) e [Cron Jobs: uso e limites](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- [Cloudflare Zero Trust: planos](https://www.cloudflare.com/plans/sase-zero-trust.md)

Limites conferidos em dezembro de 2026; confirmar nas páginas oficiais antes de criar as contas.
