# ObrasMais — App de Orçamento de Obras
Conversão da planilha Excel 43MB → Web App moderno

---

## 📁 Estrutura do Projeto

```
orcamentos-app/
├── backend/                  # Node.js + Express + Prisma
│   ├── prisma/
│   │   └── schema.prisma     ← Schema completo do banco de dados
│   ├── src/
│   │   ├── lib/prisma.js     ← Singleton do cliente Prisma
│   │   ├── routes/
│   │   │   ├── clientes.js   ← CRUD completo de clientes
│   │   │   ├── insumos.js    ← Busca na base SINAPI/TCPO
│   │   │   ├── orcamentos.js ← Gestão de orçamentos
│   │   │   ├── bdi.js        ← Cálculo de BDI (TCU)
│   │   │   └── cronograma.js ← Cronograma (Fase 3)
│   │   ├── scripts/
│   │   │   └── importarInsumos.js  ← Importador da aba INSUMO
│   │   └── server.js         ← Entry point Express
│   ├── .env.example
│   └── package.json
│
└── frontend/                 # React + TypeScript + Vite
    ├── src/
    │   ├── lib/api.ts        ← Cliente Axios + tipos TypeScript
    │   └── pages/
    │       └── Clientes.tsx  ← Tela completa de clientes
    └── package.json
```

---

## 🚀 Setup — Passo a Passo

### 1. PostgreSQL local (ou use Railway/Supabase)
```bash
# Com Docker (mais fácil):
docker run --name orcamentos-db \
  -e POSTGRES_PASSWORD=suasenha \
  -e POSTGRES_DB=orcamentos_db \
  -p 5432:5432 -d postgres:16
```

### 2. Backend
```bash
cd backend

# Instalar dependências
npm install

# Configurar variáveis de ambiente
cp .env.example .env
# Edite .env com suas credenciais do PostgreSQL

# Criar tabelas no banco
npx prisma migrate dev --name init

# (Opcional) Visualizar banco no browser
npx prisma studio

# Iniciar servidor de desenvolvimento
npm run dev
# → http://localhost:3001
```

### 3. Frontend
```bash
cd frontend

# Instalar dependências
npm install

# Criar arquivo de ambiente
echo 'VITE_API_URL=http://localhost:3001/api' > .env

# Iniciar dev server
npm run dev
# → http://localhost:5173
```

---

## 📥 Importar Insumos da Planilha Excel

```bash
cd backend

# Uso básico (aba "INSUMO", estado SP)
npm run import:insumos -- --arquivo=../../planilha.xlsx --estado=SP

# Com opções completas
node src/scripts/importarInsumos.js \
  --arquivo=/caminho/para/planilha.xlsx \
  --estado=SP \
  --aba=INSUMO \
  --modo=upsert

# Opções:
#   --arquivo  Caminho para o .xlsx (obrigatório)
#   --estado   UF de referência (default: SP)
#   --aba      Nome da aba (default: INSUMO)
#   --modo     upsert (atualiza existentes) | insert (apenas novos)
#   --header   Linha dos headers, 1-based (default: 1)
```

O script detecta automaticamente as colunas por nome e é tolerante
a variações de nomenclatura (CÓDIGO, CÓD, SINAPI, etc).

---

## 🔌 Endpoints da API

### Clientes
| Método | Endpoint | Descrição |
|--------|----------|-----------|
| GET | `/api/clientes` | Lista com busca e paginação |
| GET | `/api/clientes/:id` | Detalhe + orçamentos |
| POST | `/api/clientes` | Criar cliente |
| PUT | `/api/clientes/:id` | Atualizar cliente |
| DELETE | `/api/clientes/:id` | Excluir (bloqueia se tem orçamentos) |

### Insumos
| Método | Endpoint | Descrição |
|--------|----------|-----------|
| GET | `/api/insumos?busca=&estado=&fonte=` | Busca com filtros |

### BDI
| Método | Endpoint | Descrição |
|--------|----------|-----------|
| POST | `/api/bdi/calcular` | Calcula BDI pela fórmula TCU |
| GET | `/api/bdi/referencias` | Valores de referência TCU |
| POST | `/api/bdi/salvar` | Salva configuração no banco |

---

## 📋 Roadmap das Fases

### ✅ Fase 1 (atual)
- [x] Schema do banco de dados (PostgreSQL + Prisma)
- [x] API REST: Clientes, Insumos, BDI básico
- [x] Importador de insumos da planilha Excel
- [x] Tela de Clientes (React)
- [ ] Tela de Orçamentos (em andamento)
- [ ] Gerador de PDF (Puppeteer)

### 🔜 Fase 2
- [ ] Calculadoras paramétricas: Galpão, Casa, Reforma, Edifício
- [ ] Integração completa base SINAPI
- [ ] Cálculo de BDI + Leis Sociais (ISD/ISE/ICD/CSD/CCD/CSE)

### 🔜 Fase 3
- [ ] Cronograma Gantt (react-gantt-task)
- [ ] Curva S automática
- [ ] Dashboard com gráficos

### 🔜 Fase 4
- [ ] Integração IA (OpenAI) — replica IA_modulo/IA_pergunta
- [ ] Sincronização automática SINAPI (cron job)
- [ ] Autenticação multi-usuário (JWT)
