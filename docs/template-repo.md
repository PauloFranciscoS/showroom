# Guia do Projeto Template e Estratégia de Multi-Instância

Este documento define a estratégia de versionamento, higienização, CI/CD e duplicação (template) para subir novas instâncias/ambientes do produto **GradeVivo (Signage)** a partir do repositório core (`showroom`).

---

## 1. Estratégia de Versionamento e Evolução

A estratégia adotada para gerenciar múltiplos ambientes de clientes (onde cada cliente possui seu próprio repositório e deploy isolado no Coolify) é o modelo de **GitHub Template Repository**.

### Por que GitHub Template?
1. **Isolamento Absoluto**: Cada cliente possui seu próprio repositório privado no GitHub (`org/cliente-abc`) e seu próprio recurso de stack no Coolify. Falhas, dados ou configurações de um cliente nunca afetam outro.
2. **Facilidade de Instanciação**: Com o repositório marcado como *Template* (`is_template: true`), criar um novo ambiente para um novo cliente leva segundos via botão *"Use this template"* no GitHub ou via CLI (`gh repo create --template`).
3. **Evolução Contínua e Atualizações (Upstream Sync)**:
   - Melhorias e correções no core são desenvolvidas no repositório template central.
   - Para atualizar uma instância de cliente existente com as novas melhorias do core, o repositório do cliente pode manter o template original configurado como `upstream`:
     ```bash
     git remote add upstream https://github.com/PauloFranciscoS/showroom.git
     git fetch upstream
     git merge upstream/main
     ```
   - Isso permite receber atualizações de código sem perder as especificidades de ambiente de cada cliente.

---

## 2. Higienização: O que entra no Template vs. O que é de Ambiente

Por ser um template limpo e padronizado, **nenhuma particularidade de cliente ou ambiente de produção** pode ser versionada no código-fonte.

| Categoria | No Template (Código Base) | No Cliente / Ambiente (Coolify / Variáveis) |
|---|---|---|
| **Credenciais e Segredos** | ❌ Nunca | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DATA_ENCRYPTION_KEY`, `ADMIN_PASSWORD` |
| **Identidade / Marca** | Valores genéricos (`Signage`, `GradeVivo`) | `BRAND_NAME` (ex: `Padaria Bella Vista`) |
| **Domínios e URLs** | Vazio / Placeholders | `CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`, domínios no Coolify |
| **Armazenamento de Mídia** | Provider configurável via env | `MEDIA_PROVIDER=cloudflare`, `MEDIA_FOLDER=bella-vista`, chaves R2 |
| **Banco de Dados** | Postgres 16 limpo (migrações automáticas) | `POSTGRES_DB`, `POSTGRES_PASSWORD`, volume dedicado |

---

## 3. Pipeline de CI/CD e Testes Automatizados

O repositório conta com um workflow robusto no GitHub Actions (`.github/workflows/ci.yml`) que é executado a cada `push` e `pull_request`. Ele valida automaticamente:
1. **Instalação e Build do Shared Package** (`npm ci`, `npm run build:shared`).
2. **Typecheck e Lint** (`npm run typecheck`, `npm run lint` no workspace da API).
3. **Testes Unitários** (`npm test`).
4. **Testes de Integração com Banco Real** (Sobe um serviço Postgres ephemeral no GitHub Actions, executa migrações do Prisma e testes de concorrência).
5. **Build completo de todos os Apps** (API, Admin, TV).
6. **Testes E2E com Playwright** (`npm run test:e2e` cobrindo fluxos de admin, TV e controle).
7. **Auditoria de Segurança de Dependências** (`npm audit`).

---

## 4. Passo a Passo para Subir um Novo Ambiente (Instância)

1. **Criar Novo Repositório**:
   - No GitHub, clique em **"Use this template"** a partir do repositório template, ou use a CLI:
     ```bash
     gh repo create nome-do-cliente --private --template PauloFranciscoS/showroom
     ```
2. **Configurar o Stack no Coolify**:
   - Crie um novo recurso do tipo **Docker Compose** apontando para o novo repositório GitHub.
   - Utilize o arquivo padrão de deploy genérico `docker-compose.coolify.yml`.
3. **Configurar as Variáveis de Ambiente no Coolify**:
   - Defina os segredos (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `DATA_ENCRYPTION_KEY`, `ADMIN_PASSWORD`).
   - Defina as variáveis de personalização do cliente:
     - `BRAND_NAME` (Nome comercial da marca)
     - `ESTABLISHMENT_NAME` (Nome da unidade/estabelecimento)
     - `ESTABLISHMENT_SLUG` (Identificador único ex: `bellavista`)
     - `MEDIA_FOLDER` (Pasta isolada no R2 ex: `bellavista`)
     - Credenciais do Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_BUCKET`, etc.)
4. **Definir Domínios no Coolify**:
   - Gateway (Painel Admin): `cliente.pfstech.com.br` (HTTPS, subdomínio de 1 nível).
   - TV (Vitrine): `tv-cliente.pfstech.com.br` (HTTPS, subdomínio de 1 nível).
5. **Realizar o Deploy (Deploy / Rebuild)**:
   - Dispare o deploy no Coolify. As migrações do banco rodarão automaticamente no boot, criando o estabelecimento inicial e a playlist padrão "Vitrine".
