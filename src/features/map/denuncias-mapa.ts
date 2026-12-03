import type { MapCoordinate, MapScope } from '@/constants/map';
import type { DenunciaMapa } from '@/src/features/profile/utils/score-priorizacao';

/**
 * Posição dos mosquitos no mapa, um por denúncia (POO).
 */
export class DenunciasMapa {
  // Tamanho da bolinha e distância mínima entre duas delas, em pixels.
  public static readonly TAMANHO_PX = 22;
  private static readonly DISTANCIA_PX = 24;

  // Para os cidadãos, o local é arredondado (cerca de 200 m), para não expor o endereço exato.
  private static readonly GRADE_CIDADAO = 0.002;

  // Ângulo áureo: distribui as posições de uma espiral por igual.
  private static readonly ANGULO = Math.PI * (3 - Math.sqrt(5));

  /**
   * Afasta as denúncias que ficariam uma sobre a outra no zoom atual.
   */
  public static posicionar(
    denuncias: DenunciaMapa[],
    scope: MapScope,
    grausPorPixel: number
  ): (DenunciaMapa & { posicao: MapCoordinate })[] {
    const distancia = DenunciasMapa.DISTANCIA_PX * grausPorPixel;
    const ocupadas: MapCoordinate[] = [];

    // A ordem fixa mantém cada mosquito no mesmo lugar quando chegam denúncias novas.
    return [...denuncias]
      .sort((a, b) => a.criadaEm - b.criadaEm || a.id.localeCompare(b.id))
      .map((denuncia) => {
        const origem = scope === 'bairro' ? DenunciasMapa.aproximar(denuncia.posicao) : denuncia.posicao;
        let posicao = origem;

        for (let passo = 1; !DenunciasMapa.livre(posicao, ocupadas, distancia); passo += 1) {
          const raio = distancia * 0.5 * Math.sqrt(passo);
          posicao = {
            latitude: origem.latitude + raio * Math.sin(passo * DenunciasMapa.ANGULO),
            longitude: origem.longitude + raio * Math.cos(passo * DenunciasMapa.ANGULO),
          };
        }

        ocupadas.push(posicao);
        return { ...denuncia, posicao };
      });
  }

  private static livre(ponto: MapCoordinate, ocupadas: MapCoordinate[], distancia: number): boolean {
    return ocupadas.every(
      (outra) => Math.hypot(ponto.latitude - outra.latitude, ponto.longitude - outra.longitude) >= distancia * 0.999
    );
  }

  private static aproximar({ latitude, longitude }: MapCoordinate): MapCoordinate {
    const grade = DenunciasMapa.GRADE_CIDADAO;
    return { latitude: Math.round(latitude / grade) * grade, longitude: Math.round(longitude / grade) * grade };
  }
}
