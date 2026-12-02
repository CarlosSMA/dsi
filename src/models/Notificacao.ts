import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { RECIFE_BAIRROS } from '@/constants/recife-bairros';
import { AppColors } from '@/constants/theme';
import {
  NOTIFICACOES_DATASET,
  calcularResumoBairro,
} from '@/src/data/bairros-notificacoes-dataset';
import type {
  CategoriaNotificacao,
  NivelRiscoEpidemiologico,
  NotificacaoBairro as INotificacaoBairro,
  ResumoBairroEpidemiologico as IResumoBairroEpidemiologico,
} from '@/src/types';

export interface BairroOpcao {
  nome: string;
  rpa: string;
  micro: string;
  totalAlertas: number;
}

export interface EstatisticasGeraisNotificacoes {
  totalAlertas: number;
  totalBairrosComAlerta: number;
  bairrosEmRiscoAlto: number;
  mutiroesAtivos: number;
}

export interface NotificacaoConfigVisual {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  accent: string;
  bg: string;
}

export interface RiskBadgeConfig {
  bg: string;
  color: string;
  rotulo: string;
}

/**
 * Classe de Domínio: Notificacao
 *
 * Encapsula os dados e regras de exibição de um alerta epidemiológico por bairro,
 * seguindo os princípios de Programação Orientada a Objetos (POO).
 */
export class Notificacao implements INotificacaoBairro {
  public readonly id: string;
  public readonly bairro: string;
  public readonly rpa: string;
  public readonly micro: string;
  public readonly categoria: CategoriaNotificacao;
  public readonly nivelRisco: NivelRiscoEpidemiologico;
  public readonly titulo: string;
  public readonly descricao: string;
  public readonly meta: string;
  public readonly dataIso: string;
  public readonly recomendacao?: string;
  public readonly casosRecentes?: number;
  public readonly indiceInfestacao?: string;
  public readonly badge?: string;

  private static readonly VISUAL_POR_CATEGORIA: Record<
    CategoriaNotificacao,
    NotificacaoConfigVisual
  > = {
    alerta_foco: {
      icon: 'warning-amber',
      label: 'Foco de Mosquito',
      accent: '#EF4444',
      bg: '#FEE2E2',
    },
    mutirao_saude: {
      icon: 'campaign',
      label: 'Mutirão de Saúde',
      accent: AppColors.actionBlue,
      bg: '#E0EAFF',
    },
    caso_confirmado: {
      icon: 'medical-services',
      label: 'Casos Notificados',
      accent: '#DC2626',
      bg: '#FEE2E2',
    },
    orientacao_sanitaria: {
      icon: 'water-drop',
      label: 'Prevenção Sanitária',
      accent: '#059669',
      bg: '#D1FAE5',
    },
    fumace_bloqueio: {
      icon: 'cloud-queue',
      label: 'Aplicação de Fumacê',
      accent: '#7C3AED',
      bg: '#EDE9FE',
    },
  };

  constructor(dados: INotificacaoBairro) {
    this.id = dados.id;
    this.bairro = dados.bairro.trim();
    this.rpa = dados.rpa;
    this.micro = dados.micro;
    this.categoria = dados.categoria;
    this.nivelRisco = dados.nivelRisco;
    this.titulo = dados.titulo;
    this.descricao = dados.descricao;
    this.meta = dados.meta;
    this.dataIso = dados.dataIso;
    this.recomendacao = dados.recomendacao;
    this.casosRecentes = dados.casosRecentes;
    this.indiceInfestacao = dados.indiceInfestacao;
    this.badge = dados.badge;
  }

  public get timestamp(): number {
    return new Date(this.dataIso).getTime();
  }

  public ehRiscoAlto(): boolean {
    return this.nivelRisco === 'alto';
  }

  public ehMutirao(): boolean {
    return this.categoria === 'mutirao_saude';
  }

  public pertenceAoBairro(nomeBairro: string): boolean {
    return this.bairro.toLowerCase() === nomeBairro.trim().toLowerCase();
  }

  public possuiCategoria(categoria: CategoriaNotificacao): boolean {
    return this.categoria === categoria;
  }

  public obterConfigVisual(): NotificacaoConfigVisual {
    return (
      Notificacao.VISUAL_POR_CATEGORIA[this.categoria] ?? {
        icon: 'notifications',
        label: 'Alerta Sanitário',
        accent: AppColors.securityBlue,
        bg: '#E7ECFF',
      }
    );
  }
}

/**
 * Classe de Domínio: ResumoBairro
 *
 * Representa o panorama epidemiológico consolidado de um bairro do Recife,
 * encapsulando classificação de risco e apresentação visual.
 */
export class ResumoBairro implements IResumoBairroEpidemiologico {
  public readonly bairro: string;
  public readonly rpa: string;
  public readonly micro: string;
  public readonly nivelRisco: NivelRiscoEpidemiologico;
  public readonly totalAlertas: number;
  public readonly casosEstimados: number;
  public readonly indiceInfestacaoPredial: number;
  public readonly temMutiraoAgendado: boolean;
  public readonly statusDescricao: string;

  private static readonly BADGE_POR_NIVEL: Record<NivelRiscoEpidemiologico, RiskBadgeConfig> = {
    alto: { bg: '#FEF2F2', color: '#EF4444', rotulo: 'Risco Alto' },
    medio: { bg: '#FEF3C7', color: '#D97706', rotulo: 'Risco Médio' },
    baixo: { bg: '#ECFDF5', color: '#059669', rotulo: 'Risco Baixo' },
  };

  constructor(dados: IResumoBairroEpidemiologico) {
    this.bairro = dados.bairro;
    this.rpa = dados.rpa;
    this.micro = dados.micro;
    this.nivelRisco = dados.nivelRisco;
    this.totalAlertas = dados.totalAlertas;
    this.casosEstimados = dados.casosEstimados;
    this.indiceInfestacaoPredial = dados.indiceInfestacaoPredial;
    this.temMutiraoAgendado = dados.temMutiraoAgendado;
    this.statusDescricao = dados.statusDescricao;
  }

  public obterBadgeRisco(): RiskBadgeConfig {
    return ResumoBairro.BADGE_POR_NIVEL[this.nivelRisco];
  }
}

/**
 * Classe Gerenciadora: NotificacaoManager
 *
 * Centraliza a consulta, filtragem e agregação de alertas epidemiológicos por bairro.
 */
export class NotificacaoManager {
  private static criarInstancias(): Notificacao[] {
    return NOTIFICACOES_DATASET.map((item) => new Notificacao(item));
  }

  public static async listar(
    filtroBairro?: string | null,
    filtroCategoria?: CategoriaNotificacao | null
  ): Promise<Notificacao[]> {
    let alertas = NotificacaoManager.criarInstancias();

    if (filtroBairro && filtroBairro.trim().length > 0) {
      alertas = alertas.filter((item) => item.pertenceAoBairro(filtroBairro));
    }

    if (filtroCategoria) {
      alertas = alertas.filter((item) => item.possuiCategoria(filtroCategoria));
    }

    return alertas.sort((a, b) => b.timestamp - a.timestamp);
  }

  public static async obterResumoBairro(nomeBairro: string): Promise<ResumoBairro> {
    return new ResumoBairro(calcularResumoBairro(nomeBairro));
  }

  public static listarBairrosRecife(): BairroOpcao[] {
    const alertas = NotificacaoManager.criarInstancias();

    return RECIFE_BAIRROS.map((b) => {
      const rpa = `RPA ${b.micro.split('.')[0] || '4'}`;
      const totalAlertas = alertas.filter((n) => n.pertenceAoBairro(b.nome)).length;

      return {
        nome: b.nome,
        rpa,
        micro: b.micro,
        totalAlertas,
      };
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  public static obterEstatisticasGerais(): EstatisticasGeraisNotificacoes {
    const alertas = NotificacaoManager.criarInstancias();
    const bairrosComAlerta = new Set(alertas.map((n) => n.bairro));
    const bairrosRiscoAlto = new Set(alertas.filter((n) => n.ehRiscoAlto()).map((n) => n.bairro));
    const mutiroes = alertas.filter((n) => n.ehMutirao()).length;

    return {
      totalAlertas: alertas.length,
      totalBairrosComAlerta: bairrosComAlerta.size,
      bairrosEmRiscoAlto: bairrosRiscoAlto.size,
      mutiroesAtivos: mutiroes,
    };
  }
}
