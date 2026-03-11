// lib/prisma.js — Singleton do cliente Prisma com retry automático para falhas de conexão
'use strict';
const { PrismaClient } = require('@prisma/client');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Códigos de erro Prisma e mensagens de rede que justificam nova tentativa
const ERROS_RETENTAVEIS = new Set(['P2024']); // P2024 = pool timeout
function ehRetentavel(err) {
  return (
    ERROS_RETENTAVEIS.has(err.code) ||
    err.message?.includes('ECONNRESET') ||
    err.message?.includes('Connection pool timeout')
  );
}

function buildPrisma() {
  const base = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

  // Middleware de query: tenta até 3 vezes com 1s de intervalo em caso de falha de conexão
  return base.$extends({
    query: {
      async $allOperations({ operation, model, args, query }) {
        const MAX_TENTATIVAS = 3;
        for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
          try {
            return await query(args);
          } catch (err) {
            if (ehRetentavel(err) && tentativa < MAX_TENTATIVAS) {
              console.warn(
                `[prisma] ${model ?? '?'}.${operation} → tentativa ${tentativa}/${MAX_TENTATIVAS} falhou ` +
                `(${err.code ?? err.message?.slice(0, 60)}). Retentando em 1s...`
              );
              await sleep(1000);
              continue;
            }
            throw err;
          }
        }
      },
    },
  });
}

const prisma = global.prisma ?? buildPrisma();

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

module.exports = prisma;
