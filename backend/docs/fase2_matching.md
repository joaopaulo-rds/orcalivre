# Fase 2 - Sistema de Matching Automático de Preços

## Arquivos Implementados

### Backend
- `services/matchingPrecos.js` - Algoritmo de fuzzy matching com Containment Stem-5
- `routes/matching.js` - 5 endpoints REST para pareamento

### Frontend
- `components/ItensOrcamentoTable.tsx` - Interface visual com badges de confiança

## Campos Adicionados ao Schema Prisma

### Model: OrcamentoItem

```prisma
confiancaMatch String?  // 'ALTA', 'MEDIA', 'BAIXA', 'MANUAL'
scoreMatch     Decimal? // 0.0000 a 1.0000
pareadoAuto    Boolean  // true se pareado automaticamente
origemWizard   Boolean  // true se veio do wizard
```

## Níveis de Confiança

- ALTA (>70%): Badge verde pulsante
- MEDIA (50-70%): Badge âmbar
- BAIXA (30-50%): Badge laranja
- MANUAL (<30%): Badge vermelho

## Endpoints da API

### POST /api/matching/parear
Processa lote de itens e retorna sugestões SINAPI

### POST /api/matching/busca-livre
Busca manual com debounce

### POST /api/matching/pareiar-manual
Confirma escolha do usuário

### POST /api/matching/salvar-orcamento
Salva orçamento com itens pareados

### GET /api/matching/stats/:id
Dashboard de cobertura de pareamento

## Próximos Passos

1. Executar migration Prisma: `npx prisma migrate dev --name add_matching_fields`
2. Gerar Prisma Client: `npx prisma generate`
3. Testar endpoints com Postman/Insomnia
4. Integrar componente ItensOrcamentoTable no wizard
