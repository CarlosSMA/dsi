import type { Denuncia, StatusDenuncia } from '@/src/types';

export interface DashboardStats {
  total: number;
  pendentes: number;
  confirmadas: number;
  rejeitadas: number;
}

export interface TrendPoint {
  key: string;
  label: string;
  total: number;
}

export interface BairroRanking {
  nome: string;
  total: number;
}

export interface Prioridade {
  id: string;
  bairro: string;
  tempo: string;
}

/**
 * Calcula os indicadores do dashboard da prefeitura a partir das denúncias (POO).
 */
export class DashboardManager {
  public static readonly INITIAL_STATS: DashboardStats = {
    total: 0,
    pendentes: 0,
    confirmadas: 0,
    rejeitadas: 0,
  };

  public static readonly PERIOD_OPTIONS = [
    { label: '7 dias', days: 7 },
    { label: '30 dias', days: 30 },
    { label: '90 dias', days: 90 },
    { label: 'Tudo', days: null },
  ] as const;

  public static calcularStats(denuncias: Denuncia[]): DashboardStats {
    const contar = (status: StatusDenuncia) =>
      denuncias.filter(({ statusDenuncia }) => statusDenuncia === status).length;

    return {
      total: denuncias.length,
      pendentes: contar('pendente'),
      confirmadas: contar('confirmada'),
      rejeitadas: contar('rejeitada'),
    };
  }

  public static criarEvolucao(denuncias: Denuncia[], periodo: number | null): TrendPoint[] {
    const limite =
      periodo === null ? null : new Date(Date.now() - periodo * 24 * 60 * 60 * 1000);
    const porDia = new Map<string, number>();

    denuncias.forEach((denuncia) => {
      if (limite && denuncia.dataCriacao < limite) return;

      const data = denuncia.dataCriacao;
      const chave = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(
        data.getDate()
      ).padStart(2, '0')}`;
      porDia.set(chave, (porDia.get(chave) ?? 0) + 1);
    });

    return [...porDia.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, total]) => ({
        key,
        total,
        label: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(
          new Date(`${key}T12:00:00`)
        ),
      }));
  }

  public static evolucaoMaximo(evolucao: TrendPoint[]): number {
    return Math.max(...evolucao.map(({ total }) => total), 1);
  }

  public static criarRankingBairros(denuncias: Denuncia[]): BairroRanking[] {
    const totais = new Map<string, number>();
    denuncias.forEach(({ bairro }) => totais.set(bairro, (totais.get(bairro) ?? 0) + 1));

    return [...totais.entries()]
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome))
      .slice(0, 5);
  }

  public static criarPrioridades(denuncias: Denuncia[]): Prioridade[] {
    return [...denuncias]
      .filter(({ statusDenuncia }) => statusDenuncia === 'pendente')
      .sort((a, b) => a.dataCriacao.getTime() - b.dataCriacao.getTime())
      .slice(0, 3)
      .map(({ id, bairro, dataCriacao }) => ({
        id,
        bairro,
        tempo: DashboardManager.tempoDeEspera(dataCriacao),
      }));
  }

  private static tempoDeEspera(data: Date): string {
    const dias = Math.max(0, Math.floor((Date.now() - data.getTime()) / 86_400_000));
    return dias === 0 ? 'Recebida hoje' : `Aguardando há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  }
}
