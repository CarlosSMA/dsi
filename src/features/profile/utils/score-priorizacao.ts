import { areaDoBairro, findBairro, type MapCoordinate } from '@/constants/map';
import { RECIFE_BAIRROS, type RecifeBairro } from '@/constants/recife-bairros';
import { RECIFE_MICRORREGIOES } from '@/constants/recife-microrregioes';
import type { Denuncia } from '@/src/types';

// Score de priorização: indica em quais distritos (as 6 RPAs do Recife) a Vigilância Ambiental deve agir primeiro.
//
// Cada denúncia soma pontos ao distrito onde fica:
// - confirmada nos últimos 30 dias: foco do mosquito confirmado, é o sinal mais forte;
// - pendente: suspeita ainda não avaliada; vale mais quando está esperando há muitos dias;
// - rejeitada: não soma.
// Os pontos viram um risco de 0 a 100 numa curva que cresce rápido no começo e se aproxima de 100 aos poucos,
// para que poucos casos já apareçam e muitos casos não estourem a escala.

export type NivelRisco = 'alto' | 'medio' | 'baixo';

export interface NivelCores {
  cor: string;
  texto: string;
  fundo: string;
  rotulo: string;
}

export interface DistritoScore {
  rpa: string;
  nome: string;
  zona: string;
  confirmadasRecentes: number;
  pendentes: number;
  pendentesAtrasadas: number;
  pontos: number;
  risco: number;
  nivel: NivelRisco;
}

export interface ScorePriorizacao {
  geral: number;
  nivelGeral: NivelRisco;
  distritos: DistritoScore[];
  totalConsideradas: number;
}

// Uma denúncia não rejeitada no mapa, com o nível de risco do bairro dela.
export interface DenunciaMapa {
  id: string;
  bairro: string;
  nivel: NivelRisco;
  posicao: MapCoordinate;
  criadaEm: number;
}

export interface RiscoMapa {
  // Nível de cada uma das 12 regiões do mapa, pelo código da região.
  areas: Map<string, NivelRisco>;
  // Nível de cada bairro com pelo menos uma denúncia não rejeitada, pelo nome do bairro.
  bairros: Map<string, NivelRisco>;
  // Todas as denúncias não rejeitadas, para desenhar um mosquito por denúncia.
  denuncias: DenunciaMapa[];
}

type TipoContagem = 'confirmadasRecentes' | 'pendentes' | 'pendentesAtrasadas';

/**
 * Quantas denúncias de cada tipo um lugar (distrito, região ou bairro) tem,
 * e o cálculo de pontos, risco e nível a partir delas.
 */
export class ContagemRisco {
  public confirmadasRecentes = 0;
  public pendentes = 0;
  public pendentesAtrasadas = 0;

  public adicionar(tipo: TipoContagem): void {
    this[tipo] += 1;
  }

  public get pontos(): number {
    return (
      this.confirmadasRecentes * ScoreManager.PESOS.confirmadaRecente +
      this.pendentes * ScoreManager.PESOS.pendente +
      this.pendentesAtrasadas * ScoreManager.PESOS.pendenteAtrasada
    );
  }

  public get risco(): number {
    return Math.round(100 * (1 - Math.exp(-this.pontos / ScoreManager.PONTOS_ESCALA)));
  }

  public get nivel(): NivelRisco {
    return ScoreManager.nivelDoRisco(this.risco);
  }
}

/**
 * Calcula o score dos distritos e o risco mostrado no mapa a partir das denúncias (POO).
 */
export class ScoreManager {
  public static readonly PESOS = {
    confirmadaRecente: 3,
    pendente: 1,
    pendenteAtrasada: 2,
  };

  public static readonly DIAS_CONFIRMADA_RECENTE = 30;
  public static readonly DIAS_PENDENTE_ATRASADA = 7;
  // Com 10 pontos o distrito chega a 63% de risco; com 20, a 86%.
  public static readonly PONTOS_ESCALA = 10;

  public static readonly LIMITE_RISCO_ALTO = 70;
  public static readonly LIMITE_RISCO_MEDIO = 40;

  // Cores de cada nível de risco no score de priorização.
  public static readonly NIVEL_CORES: Record<NivelRisco, NivelCores> = {
    alto: { cor: '#DC2626', texto: '#B91C1C', fundo: '#FEE2E2', rotulo: 'Alta' },
    medio: { cor: '#60A5FA', texto: '#2563EB', fundo: '#DBEAFE', rotulo: 'Média' },
    baixo: { cor: '#10B981', texto: '#059669', fundo: '#D1FAE5', rotulo: 'Baixa' },
  };

  private static readonly DISTRITOS = [
    { rpa: '1', nome: 'Distrito I', zona: 'Centro' },
    { rpa: '2', nome: 'Distrito II', zona: 'Zona Norte' },
    { rpa: '3', nome: 'Distrito III', zona: 'Zona Noroeste' },
    { rpa: '4', nome: 'Distrito IV', zona: 'Zona Oeste' },
    { rpa: '5', nome: 'Distrito V', zona: 'Zona Sudoeste' },
    { rpa: '6', nome: 'Distrito VI', zona: 'Zona Sul' },
  ];

  private static readonly DIA_MS = 24 * 60 * 60 * 1000;

  private static readonly BAIRRO_POR_NOME = new Map(
    RECIFE_BAIRROS.map((bairro) => [ScoreManager.normalizar(bairro.nome), bairro])
  );

  private static normalizar(texto: string): string {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  }

  // Usa a localização da denúncia; se ela cair fora dos bairros mapeados, tenta pelo nome do bairro informado.
  private static bairroDaDenuncia(denuncia: Denuncia): RecifeBairro | undefined {
    return (
      findBairro(denuncia.localizacao) ??
      ScoreManager.BAIRRO_POR_NOME.get(ScoreManager.normalizar(denuncia.bairro))
    );
  }

  // A microrregião do bairro começa pelo número da RPA (ex.: "3.1" fica na RPA 3).
  private static rpaDaDenuncia(denuncia: Denuncia): string | undefined {
    return ScoreManager.bairroDaDenuncia(denuncia)?.micro.split('.')[0];
  }

  // Em qual contagem a denúncia entra; undefined quando ela não soma pontos.
  private static tipoDaDenuncia(denuncia: Denuncia, agora: number): TipoContagem | undefined {
    const dias = (agora - denuncia.dataCriacao.getTime()) / ScoreManager.DIA_MS;

    if (denuncia.statusDenuncia === 'confirmada') {
      return dias <= ScoreManager.DIAS_CONFIRMADA_RECENTE ? 'confirmadasRecentes' : undefined;
    }
    if (denuncia.statusDenuncia === 'pendente') {
      return dias > ScoreManager.DIAS_PENDENTE_ATRASADA ? 'pendentesAtrasadas' : 'pendentes';
    }
    return undefined;
  }

  public static nivelDoRisco(risco: number): NivelRisco {
    if (risco >= ScoreManager.LIMITE_RISCO_ALTO) return 'alto';
    if (risco >= ScoreManager.LIMITE_RISCO_MEDIO) return 'medio';
    return 'baixo';
  }

  public static calcularScore(denuncias: Denuncia[], agora = Date.now()): ScorePriorizacao {
    const contagemPorRpa = new Map(ScoreManager.DISTRITOS.map(({ rpa }) => [rpa, new ContagemRisco()]));
    let totalConsideradas = 0;

    for (const denuncia of denuncias) {
      const contagem = contagemPorRpa.get(ScoreManager.rpaDaDenuncia(denuncia) ?? '');
      const tipo = ScoreManager.tipoDaDenuncia(denuncia, agora);
      if (!contagem || !tipo) continue;

      totalConsideradas += 1;
      contagem.adicionar(tipo);
    }

    const distritos = ScoreManager.DISTRITOS.map((distrito) => {
      const { confirmadasRecentes, pendentes, pendentesAtrasadas, pontos, risco, nivel } =
        contagemPorRpa.get(distrito.rpa)!;
      return { ...distrito, confirmadasRecentes, pendentes, pendentesAtrasadas, pontos, risco, nivel };
    }).sort((a, b) => b.risco - a.risco || a.rpa.localeCompare(b.rpa));

    // Score geral: média dos seis distritos, para refletir a situação da cidade inteira.
    const geral = Math.round(distritos.reduce((soma, { risco }) => soma + risco, 0) / distritos.length);

    return { geral, nivelGeral: ScoreManager.nivelDoRisco(geral), distritos, totalConsideradas };
  }

  /**
   * Risco das regiões e dos bairros no mapa, com a mesma fórmula e os mesmos pesos do score dos distritos.
   */
  public static calcularRiscoMapa(denuncias: Denuncia[], agora = Date.now()): RiscoMapa {
    const porArea = new Map(RECIFE_MICRORREGIOES.map(({ codigo }) => [codigo, new ContagemRisco()]));
    const porBairro = new Map<string, ContagemRisco>();
    const localizadas: { denuncia: Denuncia; bairro: RecifeBairro }[] = [];

    for (const denuncia of denuncias) {
      const bairro = ScoreManager.bairroDaDenuncia(denuncia);
      if (!bairro || denuncia.statusDenuncia === 'rejeitada') continue;

      const contagemBairro = porBairro.get(bairro.nome) ?? new ContagemRisco();
      porBairro.set(bairro.nome, contagemBairro);
      localizadas.push({ denuncia, bairro });

      const tipo = ScoreManager.tipoDaDenuncia(denuncia, agora);
      if (!tipo) continue;

      contagemBairro.adicionar(tipo);
      porArea.get(areaDoBairro(bairro.nome) ?? '')?.adicionar(tipo);
    }

    return {
      areas: new Map([...porArea].map(([codigo, contagem]) => [codigo, contagem.nivel])),
      bairros: new Map([...porBairro].map(([nome, contagem]) => [nome, contagem.nivel])),
      denuncias: localizadas.map(({ denuncia, bairro }) => ({
        id: denuncia.id,
        bairro: bairro.nome,
        nivel: porBairro.get(bairro.nome)!.nivel,
        // Se o ponto cair fora dos bairros mapeados, usa o centro do bairro informado.
        posicao: findBairro(denuncia.localizacao)
          ? denuncia.localizacao
          : { latitude: bairro.label[1], longitude: bairro.label[0] },
        criadaEm: denuncia.dataCriacao.getTime(),
      })),
    };
  }
}
