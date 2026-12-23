// src/pages/Clientes.tsx
// Tela de Listagem e Gestão de Clientes
// Design: industrial/profissional, inspirado em software de engenharia

import { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Search, Plus, Building2, Home, Warehouse, HardHat,
  Phone, Mail, MapPin, MoreHorizontal, Pencil, Trash2,
  ChevronLeft, ChevronRight, FileText, X, User, AlertTriangle,
  CheckCircle2, Loader2, RefreshCw,
} from 'lucide-react';
import { clientesApi, type Cliente, type TipoObra } from '../lib/api';

// ─── Schema de Validação ───────────────────────────────────
const clienteSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  email: z.string().email('Email inválido').optional().or(z.literal('')),
  telefone: z.string().optional(),
  celular: z.string().optional(),
  endereco: z.string().optional(),
  cnpjCpf: z.string().optional(),
  tipoObra: z.enum(['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO']),
});
type ClienteForm = z.infer<typeof clienteSchema>;

// ─── Utilitários ───────────────────────────────────────────
const TIPO_OBRA_LABELS: Record<TipoObra, string> = {
  GALPAO: 'Galpão',
  CASA: 'Casa / Residencial',
  REFORMA: 'Reforma',
  EDIFICIO: 'Edifício',
  NAO_DEFINIDO: 'Não Definido',
};

const TIPO_OBRA_ICONS: Record<TipoObra, React.ElementType> = {
  GALPAO: Warehouse,
  CASA: Home,
  REFORMA: HardHat,
  EDIFICIO: Building2,
  NAO_DEFINIDO: User,
};

const TIPO_OBRA_COLORS: Record<TipoObra, string> = {
  GALPAO: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60',
  CASA: 'bg-green-100 text-green-800 border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-800/60',
  REFORMA: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-300 dark:border-yellow-800/60',
  EDIFICIO: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
  NAO_DEFINIDO: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

function TipoObraBadge({ tipo }: { tipo: TipoObra }) {
  const Icon = TIPO_OBRA_ICONS[tipo];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium ${TIPO_OBRA_COLORS[tipo]}`}>
      <Icon size={11} />
      {TIPO_OBRA_LABELS[tipo]}
    </span>
  );
}

function ClienteAvatar({ nome }: { nome: string }) {
  const iniciais = nome
    .split(' ')
    .slice(0, 2)
    .map(n => n[0])
    .join('')
    .toUpperCase();

  const colors = [
    'bg-brand-600', 'bg-emerald-600', 'bg-cyan-600',
    'bg-rose-600', 'bg-amber-600', 'bg-teal-600',
  ];
  const color = colors[nome.charCodeAt(0) % colors.length];

  return (
    <div className={`${color} text-white rounded-lg w-10 h-10 flex items-center justify-center font-bold text-sm flex-shrink-0`}>
      {iniciais}
    </div>
  );
}

// ─── MODAL DE FORMULÁRIO ───────────────────────────────────
function ClienteModal({
  aberto,
  cliente,
  onFechar,
  onSalvar,
}: {
  aberto: boolean;
  cliente: Cliente | null;
  onFechar: () => void;
  onSalvar: (data: ClienteForm) => void;
}) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<ClienteForm>({
    resolver: zodResolver(clienteSchema),
    defaultValues: { tipoObra: 'NAO_DEFINIDO' },
  });

  // Preenche o formulário com os dados do cliente ao abrir para edição,
  // ou limpa os campos ao abrir para criação.
  useEffect(() => {
    if (!aberto) return;
    reset(
      cliente
        ? {
            nome:     cliente.nome,
            email:    cliente.email     ?? '',
            telefone: cliente.telefone  ?? '',
            celular:  cliente.celular   ?? '',
            endereco: cliente.endereco  ?? '',
            cnpjCpf:  cliente.cnpjCpf   ?? '',
            tipoObra: cliente.tipoObra,
          }
        : { nome: '', email: '', telefone: '', celular: '', endereco: '', cnpjCpf: '', tipoObra: 'NAO_DEFINIDO' }
    );
  }, [aberto, cliente, reset]);

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onFechar} />
      <div className="relative bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-transparent dark:border-slate-700 w-full max-w-lg mx-4 overflow-hidden">
        {/* Header */}
        <div
          className="text-white px-6 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center">
              <User size={16} className="text-white" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-white">
                {cliente ? 'Editar Cliente' : 'Novo Cliente'}
              </h2>
              <p className="text-white/80 text-xs">Preencha os dados do cliente</p>
            </div>
          </div>
          <button onClick={onFechar} className="text-white/80 hover:text-white transition-colors">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSalvar)} className="p-6 space-y-4">
          {/* Nome */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">
              Nome / Razão Social *
            </label>
            <input
              {...register('nome')}
              className={`w-full px-3 py-2.5 rounded-lg border text-sm transition-colors bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100
                ${errors.nome ? 'border-red-400 bg-red-50 dark:bg-red-950/40 dark:border-red-700' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500'}
                focus:outline-none focus:ring-2 focus:ring-brand-500/20`}
              placeholder="Nome completo ou razão social"
            />
            {errors.nome && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.nome.message}</p>}
          </div>

          {/* Grid 2 colunas */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">Email</label>
              <input {...register('email')} type="email"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-sm transition-colors"
                placeholder="email@exemplo.com" />
              {errors.email && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">CPF / CNPJ</label>
              <input {...register('cnpjCpf')}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-sm transition-colors"
                placeholder="000.000.000-00" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">Telefone</label>
              <input {...register('telefone')}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-sm transition-colors"
                placeholder="(00) 0000-0000" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">Celular</label>
              <input {...register('celular')}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-sm transition-colors"
                placeholder="(00) 9 0000-0000" />
            </div>
          </div>

          {/* Endereço */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">Endereço</label>
            <input {...register('endereco')}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-sm transition-colors"
              placeholder="Rua, número, bairro, cidade - UF" />
          </div>

          {/* Tipo de Obra */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">Tipo de Obra Principal</label>
            <select {...register('tipoObra')}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-sm transition-colors bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              <option value="NAO_DEFINIDO">Não Definido</option>
              <option value="GALPAO">Galpão / Industrial</option>
              <option value="CASA">Casa / Residencial</option>
              <option value="EDIFICIO">Edifício / Comercial</option>
              <option value="REFORMA">Reforma</option>
            </select>
          </div>

          {/* Botões */}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onFechar}
              className="flex-1 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              Cancelar
            </button>
            <button type="submit" disabled={isSubmitting}
              className="flex-1 px-4 py-2.5 rounded-lg bg-[#0588A6] text-white text-sm font-medium hover:bg-[#025a6e] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {cliente ? 'Salvar Alterações' : 'Criar Cliente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── MODAL DE CONFIRMAÇÃO DE EXCLUSÃO ─────────────────────
function ConfirmacaoExclusao({
  cliente,
  onConfirmar,
  onCancelar,
}: {
  cliente: Cliente;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onCancelar} />
      <div className="relative bg-white dark:bg-slate-900 border border-transparent dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-sm mx-4 p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-red-100 dark:bg-red-950/60 rounded-full flex items-center justify-center flex-shrink-0">
            <AlertTriangle size={20} className="text-red-600 dark:text-red-400" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 dark:text-slate-100">Excluir Cliente</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">Esta ação não pode ser desfeita</p>
          </div>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">
          Tem certeza que deseja excluir o cliente <strong>{cliente.nome}</strong>?
        </p>
        <div className="flex gap-3">
          <button onClick={onCancelar}
            className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            Cancelar
          </button>
          <button onClick={onConfirmar}
            className="flex-1 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors">
            Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── TOAST SIMPLES ─────────────────────────────────────────
function Toast({ message, type }: { message: string; type: 'success' | 'error' }) {
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-white text-sm font-medium
      ${type === 'success' ? 'bg-emerald-600' : 'bg-red-600'}`}>
      {type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
      {message}
    </div>
  );
}

// ─── PÁGINA PRINCIPAL ──────────────────────────────────────
export default function PaginaClientes() {
  const navigate = useNavigate();
  const [busca, setBusca] = useState('');
  const [buscaAtiva, setBuscaAtiva] = useState('');
  const [page, setPage] = useState(1);
  const [modalAberto, setModalAberto] = useState(false);
  const [clienteEditando, setClienteEditando] = useState<Cliente | null>(null);
  const [clienteExcluindo, setClienteExcluindo] = useState<Cliente | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  // Portal do dropdown ⋯ — posição fixed calculada no onClick, renderizado em document.body
  // para escapar do overflow:hidden do container da tabela.
  const [menuPortal, setMenuPortal] = useState<{
    cliente: Cliente;
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);

  const queryClient = useQueryClient();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce: atualiza buscaAtiva 400ms após o usuário parar de digitar
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setBuscaAtiva(busca.trim());
      setPage(1);
    }, 400);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [busca]);

  const mostrarToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ─── Queries ──────────────────────────────────────────────
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['clientes', page, buscaAtiva],
    queryFn: () => clientesApi.listar({ page, busca: buscaAtiva }),
  });

  // ─── Mutations ────────────────────────────────────────────
  const criarMutation = useMutation({
    mutationFn: clientesApi.criar,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clientes'] });
      setModalAberto(false);
      mostrarToast('Cliente criado com sucesso!', 'success');
    },
    onError: (err: Error) => mostrarToast(err.message, 'error'),
  });

  const atualizarMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Cliente> }) =>
      clientesApi.atualizar(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clientes'] });
      setModalAberto(false);
      setClienteEditando(null);
      mostrarToast('Cliente atualizado!', 'success');
    },
    onError: (err: Error) => mostrarToast(err.message, 'error'),
  });

  const excluirMutation = useMutation({
    mutationFn: clientesApi.excluir,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clientes'] });
      setClienteExcluindo(null);
      mostrarToast('Cliente excluído.', 'success');
    },
    onError: (err: Error) => mostrarToast(err.message, 'error'),
  });

  // ─── Handlers ─────────────────────────────────────────────
  const handleBusca = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    setBuscaAtiva(busca);
    setPage(1);
  }, [busca]);

  const handleSalvar = (formData: ClienteForm) => {
    if (clienteEditando) {
      atualizarMutation.mutate({ id: clienteEditando.id, data: formData });
    } else {
      criarMutation.mutate(formData as any);
    }
  };

  const handleEditar = (cliente: Cliente) => {
    setClienteEditando(cliente);
    setMenuPortal(null);
    setModalAberto(true);
  };

  // Fecha o dropdown ao pressionar Escape
  useEffect(() => {
    if (!menuPortal) return;
    const handle = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuPortal(null); };
    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [menuPortal]);

  const abrirNovoCliente = () => {
    setClienteEditando(null);
    setModalAberto(true);
  };

  const clientes = data?.data || [];
  const meta = data?.meta;

  return (
    <div className="bg-slate-50 dark:bg-slate-950 font-sans flex flex-col min-h-full">
      {/* ─── Topbar padrão ───────────────────────────────── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Principal</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Clientes</div>
          {meta && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full whitespace-nowrap">
              {meta.total} {meta.total === 1 ? 'cadastro' : 'cadastros'}
            </span>
          )}
        </div>
        <div className="topbar-actions">
          <button onClick={() => refetch()} className="btn btn-ghost btn-sm">
            <RefreshCw size={14} />
            Atualizar
          </button>
          <button onClick={abrirNovoCliente} className="btn btn-primary btn-sm">
            <Plus size={15} />
            Novo Cliente
          </button>
        </div>
      </div>

      {/* ─── Conteúdo Principal ──────────────────────────── */}
      <div className="w-full max-w-7xl mx-auto px-6 py-6">

        {/* Barra de Busca */}
        <form onSubmit={handleBusca} className="flex gap-3 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder="Buscar por nome, email ou telefone..."
              className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
            {busca && (
              <button type="button" onClick={() => { setBusca(''); setBuscaAtiva(''); setPage(1); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X size={14} />
              </button>
            )}
          </div>
          <button type="submit"
            className="px-4 py-2.5 bg-[#0588A6] text-white rounded-lg text-sm font-medium hover:bg-[#025a6e] transition-colors">
            Buscar
          </button>
        </form>

        {/* ─── Estados ────────────────────────────────────── */}
        {isLoading && (
          <div className="flex items-center justify-center py-24">
            <div className="text-center">
              <Loader2 size={32} className="animate-spin text-slate-400 mx-auto mb-3" />
              <p className="text-slate-500 text-sm">Carregando clientes...</p>
            </div>
          </div>
        )}

        {isError && (
          <div className="flex items-center justify-center py-24">
            <div className="text-center">
              <AlertTriangle size={32} className="text-red-400 mx-auto mb-3" />
              <p className="text-slate-700 dark:text-slate-200 font-medium mb-1">Erro ao carregar clientes</p>
              <p className="text-slate-500 dark:text-slate-400 text-sm mb-4">Verifique a conexão com o servidor</p>
              <button onClick={() => refetch()}
                className="px-4 py-2 bg-[#0588A6] hover:bg-[#025a6e] text-white rounded-lg text-sm font-medium transition-colors">
                Tentar novamente
              </button>
            </div>
          </div>
        )}

        {/* ─── Tabela de Clientes ─────────────────────────── */}
        {!isLoading && !isError && (
          <>
            {clientes.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 py-24 text-center">
                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <User size={28} className="text-slate-400" />
                </div>
                <h3 className="font-bold text-slate-900 dark:text-slate-100 mb-2">
                  {buscaAtiva ? 'Nenhum resultado encontrado' : 'Nenhum cliente cadastrado'}
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
                  {buscaAtiva
                    ? `Não encontramos clientes para "${buscaAtiva}"`
                    : 'Comece adicionando o primeiro cliente ao sistema'}
                </p>
                {!buscaAtiva && (
                  <button onClick={abrirNovoCliente}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#0588A6] hover:bg-[#025a6e] text-white rounded-lg text-sm font-medium transition-colors">
                    <Plus size={16} /> Adicionar Primeiro Cliente
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                {/* Cabeçalho da tabela */}
                <div className="grid grid-cols-[1fr_160px_180px_140px_120px_60px] gap-4 px-6 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
                  {['Cliente', 'Tipo de Obra', 'Contato', 'Orçamentos', 'Cadastro', ''].map(col => (
                    <div key={col} className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      {col}
                    </div>
                  ))}
                </div>

                {/* Linhas */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {clientes.map(cliente => (
                    <div key={cliente.id}
                      className="grid grid-cols-[1fr_160px_180px_140px_120px_60px] gap-4 px-6 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors items-center group">

                      {/* Nome + Endereço */}
                      <div className="flex items-center gap-3 min-w-0">
                        <ClienteAvatar nome={cliente.nome} />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{cliente.nome}</p>
                          {cliente.endereco && (
                            <p className="text-xs text-slate-400 truncate flex items-center gap-1 mt-0.5">
                              <MapPin size={10} />
                              {cliente.endereco}
                            </p>
                          )}
                          {cliente.cnpjCpf && (
                            <p className="text-xs text-slate-400 mt-0.5">{cliente.cnpjCpf}</p>
                          )}
                        </div>
                      </div>

                      {/* Tipo de Obra */}
                      <div>
                        <TipoObraBadge tipo={cliente.tipoObra} />
                      </div>

                      {/* Contato */}
                      <div className="space-y-1">
                        {cliente.email && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <Mail size={11} className="flex-shrink-0" />
                            <span className="truncate">{cliente.email}</span>
                          </div>
                        )}
                        {(cliente.telefone || cliente.celular) && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <Phone size={11} className="flex-shrink-0" />
                            {cliente.celular || cliente.telefone}
                          </div>
                        )}
                      </div>

                      {/* Qtd. Orçamentos */}
                      <div>
                        {cliente._count !== undefined && (
                          <button
                            onClick={() => navigate(`/orcamentos?clienteId=${cliente.id}&clienteNome=${encodeURIComponent(cliente.nome)}`)}
                            className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300 hover:text-[#0588A6] dark:hover:text-[#36adc6] transition-colors"
                          >
                            <FileText size={14} />
                            <span>{cliente._count.orcamentos}</span>
                            <span className="text-xs text-slate-400">orçamento{cliente._count.orcamentos !== 1 ? 's' : ''}</span>
                          </button>
                        )}
                      </div>

                      {/* Data */}
                      <div className="text-xs text-slate-400">
                        {new Date(cliente.createdAt).toLocaleDateString('pt-BR')}
                      </div>

                      {/* Ações — botão ⋯ abre dropdown via portal para escapar do overflow:hidden */}
                      <div>
                        <button
                          onClick={e => {
                            if (menuPortal?.cliente.id === cliente.id) { setMenuPortal(null); return; }
                            const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
                            const spaceBelow = window.innerHeight - rect.bottom;
                            setMenuPortal(
                              spaceBelow < 150
                                ? { cliente, bottom: window.innerHeight - rect.top + 4, right: window.innerWidth - rect.right }
                                : { cliente, top: rect.bottom + 4, right: window.innerWidth - rect.right }
                            );
                          }}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors opacity-0 group-hover:opacity-100">
                          <MoreHorizontal size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Paginação */}
                {meta && meta.totalPages > 1 && (
                  <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Mostrando {((page - 1) * (meta.limit || 20)) + 1}–{Math.min(page * (meta.limit || 20), meta.total)} de {meta.total} clientes
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setPage(p => Math.max(1, p - 1))}
                        disabled={page === 1}
                        className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                        <ChevronLeft size={16} />
                      </button>
                      {Array.from({ length: Math.min(5, meta.totalPages) }, (_, i) => {
                        const p = i + Math.max(1, page - 2);
                        if (p > meta.totalPages) return null;
                        return (
                          <button key={p} onClick={() => setPage(p)}
                            className={`w-8 h-8 rounded-lg text-sm transition-colors
                              ${p === page ? 'bg-[#0588A6] text-white' : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                            {p}
                          </button>
                        );
                      })}
                      <button
                        onClick={() => setPage(p => Math.min(meta.totalPages, p + 1))}
                        disabled={page === meta.totalPages}
                        className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ─── Modals ──────────────────────────────────────── */}
      <ClienteModal
        aberto={modalAberto}
        cliente={clienteEditando}
        onFechar={() => { setModalAberto(false); setClienteEditando(null); }}
        onSalvar={handleSalvar}
      />

      {clienteExcluindo && (
        <ConfirmacaoExclusao
          cliente={clienteExcluindo}
          onConfirmar={() => excluirMutation.mutate(clienteExcluindo.id)}
          onCancelar={() => setClienteExcluindo(null)}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} />}

      {/* ─── Portal do dropdown ⋯ ────────────────────────── */}
      {/* Renderizado em document.body para escapar do overflow:hidden da tabela */}
      {menuPortal && createPortal(
        <>
          {/* Backdrop invisível — fecha ao clicar fora */}
          <div className="fixed inset-0 z-[100]" onClick={() => setMenuPortal(null)} />
          {/* Menu dropdown com posição fixed calculada */}
          <div
            className="fixed z-[101] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg py-1 w-44"
            style={menuPortal.top !== undefined
              ? { top: menuPortal.top, right: menuPortal.right }
              : { bottom: menuPortal.bottom, right: menuPortal.right }
            }
          >
            <button
              onClick={() => handleEditar(menuPortal.cliente)}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              <Pencil size={14} />
              Editar dados
            </button>
            <button
              onClick={() => {
                navigate(`/orcamentos?clienteId=${menuPortal.cliente.id}&clienteNome=${encodeURIComponent(menuPortal.cliente.nome)}`);
                setMenuPortal(null);
              }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              <FileText size={14} />
              Ver orçamentos
            </button>
            <div className="border-t border-slate-100 dark:border-slate-800 my-1" />
            <button
              onClick={() => { setClienteExcluindo(menuPortal.cliente); setMenuPortal(null); }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors">
              <Trash2 size={14} />
              Excluir
            </button>
          </div>
        </>,
        document.body
      )}
    </div>
  );
}
