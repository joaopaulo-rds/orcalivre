# Política de Segurança — OrçaLivre

A segurança dos dados de obras, clientes e empresas é prioridade no **OrçaLivre**.

---

## Versões Suportadas

| Versão | Suporte de Segurança |
|---|---|
| `1.x` (branch `main`) | ✅ Ativo |
| `< 1.0` | ❌ Não suportado |

---

## Como Reportar uma Vulnerabilidade

Se você encontrar uma vulnerabilidade de segurança (ex.: falha de autenticação, IDOR, path traversal, execução remota, exposição de credenciais ou problema no instalador), **não abra uma issue pública**.

Utilize o canal privado de avisos de segurança do GitHub:

- **GitHub Security Advisories:** https://github.com/joaopaulo-rds/orcalivre/security/advisories/new

Inclua, se possível:
1. Descrição clara da vulnerabilidade e impacto estimado.
2. Modo afetado (`desktop`, `server`/Docker ou `importers`).
3. Passos mínimos para reproduzir (ou prova de conceito).
4. Sugestão de correção, caso tenha identificado.

Faremos a triagem inicial assim que possível e coordenaremos a correção e a publicação de uma versão corrigida antes de divulgar detalhes públicos.

---

## Boas Práticas de Implantação

### Modo Servidor / Rede Interna (`APP_MODE=server` / Docker Compose)
- **Troque imediatamente** `JWT_SECRET` (ex.: `openssl rand -hex 32`) e `POSTGRES_PASSWORD` no arquivo `.env` antes de subir os containers.
- **Nunca exponha** a porta do PostgreSQL (`5432`) diretamente na internet — mantenha o banco isolado na rede interna do Docker.
- Utilize um **proxy reverso com HTTPS** (ex.: Nginx, Caddy ou Traefik) caso o servidor seja acessado fora de `localhost`.
- Crie a conta administradora inicial usando senha forte via `docker compose exec backend node scripts/criarAdmin.js --senha=SuaSenhaForte`.
- Mantenha backups regulares do volume `orcalivre_pgdata` e da pasta de arquivos CUB (`orcalivre_cub_data`).
- Mantenha o aplicativo atualizado para a release mais recente.

### Modo Desktop (`APP_MODE=desktop` / Electron)
- Todos os dados ficam armazenados **localmente** no arquivo SQLite em `%APPDATA%\OrcaLivre\orcalivre.db` (nenhum dado é enviado para servidores externos).
- O servidor interno do app escuta apenas em `127.0.0.1` (loopback local) em porta aleatória.
- Utilize a tela de **Backup** integrada regularmente para salvar cópias do banco `.db` em local seguro.
