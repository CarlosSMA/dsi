import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Directory, Paths } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import MapView, { Marker, Polygon, PROVIDER_DEFAULT, UrlTile, type Region } from 'react-native-maps';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { MapLocateButton } from '@/components/map-locate-button';
import { MosquitoBadge } from '@/components/mosquito-badge';
import {
  areaDoBairro,
  BAIRRO_DETAIL_DELTA,
  BAIRRO_BORDER,
  BAIRRO_FILL,
  BAIRRO_MAX_ZOOM,
  clampRegionToRecife,
  focusForArea,
  isInsideRecife,
  labelFits,
  lonSpanOf,
  MAP_ATTRIBUTION,
  MAP_TILE_URL,
  MICRO_BORDER,
  MICRO_FILL,
  OSM_MAX_ZOOM,
  OUTSIDE_RECIFE_FILL,
  OUTSIDE_RECIFE_MASK,
  RECIFE_BAIRROS,
  RECIFE_MICRORREGIOES,
  RECIFE_FIT_PADDING,
  RECIFE_MIN_ZOOM,
  RECIFE_OUTLINE,
  RECIFE_REGION,
  RISCO_AREA_ESTILO,
  toMapCoordinates,
  type MapFocus,
  type MapScope,
} from '@/constants/map';
import { AppColors } from '@/constants/theme';
import { DenunciasMapa } from '@/src/features/map/denuncias-mapa';
import type { NivelRisco, RiscoMapa } from '@/src/features/profile/utils/score-priorizacao';
import { Gps } from '@/src/lib/gps';

interface MapSurfaceProps {
  focus?: MapFocus | null;
  scope: MapScope;
  // Chamado quando o cidadão toca numa região, para abrir os bairros dela.
  onSelectArea?: (focus: MapFocus) => void;
  // Nível de risco de dengue das regiões e dos bairros; sem ele, as regiões ficam com a cor neutra.
  risco?: RiscoMapa | null;
  // Chamado ao tocar na bolinha do mosquito de um bairro, com o nome dele.
  onSelectRisco?: (bairro: string) => void;
}

const EDGE_PADDING = { top: 140, right: 48, bottom: 220, left: 48 };
const ANIMATION_MS = 600;

// Mapa dos cidadãos: por cima do mapa realista, as regiões do Recife; ao abrir uma região (ou de perto),
// os bairros.
const toShape = (area: { label: [number, number]; rings: [number, number][][] }) => ({
  label: { latitude: area.label[1], longitude: area.label[0] },
  rings: area.rings.map(toMapCoordinates),
  lonSpan: lonSpanOf(area.rings),
});
const MICRO_SHAPES = RECIFE_MICRORREGIOES.map((micro) => ({
  ...toShape(micro),
  id: micro.codigo,
  nome: micro.nome,
  focus: focusForArea(micro),
}));
const BAIRRO_SHAPES = RECIFE_BAIRROS.map((bairro) => ({
  ...toShape(bairro),
  id: bairro.nome,
  nome: bairro.nome,
  area: areaDoBairro(bairro.nome),
}));

// Guarda o zoom em níveis inteiros: os nomes só são recalculados (e os marcadores recriados) quando o
// zoom muda de nível, e não a cada pequeno movimento de pinça.
const zoomOf = (longitudeDelta: number) => Math.round(Math.log2(360 / longitudeDelta));

// As imagens do mapa já baixadas ficam guardadas no cache do app por 7 dias, para voltar a um zoom
// ou área já vistos sem baixar tudo de novo (Android e Apple Maps).
const TILE_CACHE_PATH = new Directory(Paths.cache, 'map-tiles').uri;
const TILE_CACHE_MAX_AGE = 7 * 24 * 60 * 60;
const deltaOf = (zoom: number) => 360 / 2 ** zoom;
export default function MapSurface({ focus, scope, onSelectArea, risco, onSelectRisco }: MapSurfaceProps) {
  const mapRef = useRef<MapView>(null);
  const { width: screenWidth } = useWindowDimensions();
  const [zoom, setZoom] = useState(zoomOf(RECIFE_REGION.longitudeDelta));
  const visibleDelta = deltaOf(zoom);
  const showsBairroDetail = visibleDelta <= BAIRRO_DETAIL_DELTA;
  // Região aberta (tocada ou com um bairro pesquisado): mostra os bairros dela mesmo com o mapa afastado.
  const openArea = focus?.area;
  const visibleBairros = showsBairroDetail
    ? BAIRRO_SHAPES
    : BAIRRO_SHAPES.filter((bairro) => openArea && bairro.area === openArea);
  const mosquitos = DenunciasMapa.posicionar(risco?.denuncias ?? [], scope, visibleDelta / screenWidth);
  const visibleAreas = showsBairroDetail ? [] : MICRO_SHAPES.filter((micro) => micro.id !== openArea);
  const fits = (area: { nome: string; lonSpan: number }) =>
    labelFits(area.nome, (area.lonSpan / visibleDelta) * screenWidth);
  const visibleAreaLabels = visibleAreas.filter(fits);
  const visibleBairroLabels = visibleBairros.filter(fits);

  useEffect(() => {
    if (!focus) {
      return;
    }

    const outline = focus.outline?.flat();
    if (outline?.length) {
      mapRef.current?.fitToCoordinates(outline, { edgePadding: EDGE_PADDING, animated: true });
    } else {
      mapRef.current?.animateToRegion(focus, ANIMATION_MS);
    }
  }, [focus]);

  // Se o usuário arrastar o centro do mapa para fora do Recife, o mapa volta para a cidade.
  function handleRegionChangeComplete(region: Region) {
    setZoom(zoomOf(region.longitudeDelta));

    const clamped = clampRegionToRecife(region);
    if (clamped.latitude !== region.latitude || clamped.longitude !== region.longitude) {
      mapRef.current?.animateToRegion(clamped, ANIMATION_MS);
    }
  }

  // Enquadra o Recife inteiro na tela, descontando a busca e o botão de foto.
  function fitRecife(animated: boolean) {
    mapRef.current?.fitToCoordinates(RECIFE_OUTLINE, { edgePadding: RECIFE_FIT_PADDING, animated });
  }

  async function handleLocateMe() {
    const coords = await Gps.getCurrentLocation();
    if (!coords) {
      return;
    }

    if (!isInsideRecife(coords)) {
      fitRecife(true);
      return;
    }

    const delta = scope === 'rua' ? 0.008 : 0.03;
    mapRef.current?.animateToRegion(
      { latitude: coords.latitude, longitude: coords.longitude, latitudeDelta: delta, longitudeDelta: delta },
      ANIMATION_MS,
    );
  }

  return (
    <>
      <MapView
        ref={mapRef}
        provider={PROVIDER_DEFAULT}
        // Esconde o mapa do sistema por baixo das camadas do OpenStreetMap. No Android, "none" desliga o
        // Google Maps; no iOS não existe "none", e "satellite" é o único tipo do Apple Maps sem nomes de
        // cidades e ruas (que, no "standard", aparecem misturados aos do OpenStreetMap).
        mapType={Platform.OS === 'android' ? 'none' : 'satellite'}
        style={styles.map}
        initialRegion={RECIFE_REGION}
        onMapReady={() => fitRecife(false)}
        minZoomLevel={RECIFE_MIN_ZOOM}
        maxZoomLevel={scope === 'bairro' ? BAIRRO_MAX_ZOOM : OSM_MAX_ZOOM}
        onRegionChangeComplete={handleRegionChangeComplete}
        showsUserLocation
        showsMyLocationButton={false}
        showsCompass={false}
        showsPointsOfInterests={false}
        pitchEnabled={false}
        rotateEnabled={false}
        toolbarEnabled={false}>
        {/* Mapa realista com o entorno do Recife esmaecido, para os dois perfis. */}
        <UrlTile
          urlTemplate={MAP_TILE_URL}
          maximumZ={OSM_MAX_ZOOM}
          shouldReplaceMapContent
          tileCachePath={TILE_CACHE_PATH}
          tileCacheMaxAge={TILE_CACHE_MAX_AGE}
        />
        <Polygon
          coordinates={OUTSIDE_RECIFE_MASK}
          holes={[RECIFE_OUTLINE]}
          fillColor={OUTSIDE_RECIFE_FILL}
          // Sem borda: no iOS, só zerar a espessura ainda desenhava uma linha escura no limite da cidade.
          strokeColor="transparent"
          strokeWidth={0}
          zIndex={1}
        />

        {/* Os dois perfis veem as regiões do Recife (e, de perto ou ao abrir uma região, os bairros).
            A diferença é o zoom: cidadãos vão só até o nível de bairro; a prefeitura chega às ruas. */}
        {/* A cor de cada região segue o risco de dengue: verde (baixo), amarelo (médio) ou vermelho (alto). */}
        {MICRO_SHAPES.flatMap((micro) => {
          const nivel = risco?.areas.get(micro.id);
          return micro.rings.map((ring, index) => (
            <Polygon
              key={`${micro.id}-${index}`}
              coordinates={ring}
              fillColor={nivel ? RISCO_AREA_ESTILO[nivel].fill : MICRO_FILL}
              strokeColor={nivel ? RISCO_AREA_ESTILO[nivel].border : MICRO_BORDER}
              strokeWidth={nivel ? 1.5 : 1}
              zIndex={2}
              tappable
              // Tocar numa região abre os bairros que a compõem.
              onPress={() => onSelectArea?.(micro.focus)}
            />
          ));
        })}

        {visibleBairros.flatMap((bairro) =>
          bairro.rings.map((ring, index) => (
            <Polygon
              key={`${bairro.id}-${index}`}
              coordinates={ring}
              fillColor={BAIRRO_FILL}
              strokeColor={BAIRRO_BORDER}
              strokeWidth={1}
              zIndex={3}
            />
          )),
        )}

        {/* Só mostra o nome das áreas grandes o bastante na tela; as menores ganham nome ao aproximar. */}
        {visibleAreaLabels.map((area) => (
          <Marker key={area.id} coordinate={area.label} tracksViewChanges={false}>
            <Text style={styles.microLabel}>{area.nome}</Text>
          </Marker>
        ))}
        {visibleBairroLabels.map((bairro) => (
          <Marker key={bairro.id} coordinate={bairro.label} tracksViewChanges={false}>
            <Text style={styles.bairroLabel}>{bairro.nome}</Text>
          </Marker>
        ))}

        {/* Cada denúncia vira um mosquito, com a expressão do risco do bairro dela. */}
        {mosquitos.map(({ id, bairro, nivel, posicao }) => (
          // Recria o marcador quando o nível muda, para o mapa redesenhar a imagem nova.
          <RiscoMarker
            key={`risco-${id}-${nivel}`}
            coordinate={posicao}
            nivel={nivel}
            onPress={() => onSelectRisco?.(bairro)}
          />
        ))}

        {focus?.outline?.map((ring, index) => (
          <Polygon
            key={`${focus.title}-${index}`}
            coordinates={ring}
            strokeColor={AppColors.actionBlue}
            strokeWidth={2.5}
            fillColor="rgba(28, 100, 242, 0.16)"
            zIndex={4}
          />
        ))}

        {focus?.scope === 'rua' ? (
          <Marker
            coordinate={{ latitude: focus.latitude, longitude: focus.longitude }}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={false}>
            <View style={styles.pin}>
              <View style={styles.pinHead}>
                <MaterialIcons name="place" size={20} color={AppColors.surface} />
              </View>
              <View style={styles.pinTip} />
            </View>
          </Marker>
        ) : null}
      </MapView>

      <MapLocateButton onPress={handleLocateMe} />

      <Text style={styles.attribution}>{MAP_ATTRIBUTION}</Text>
    </>
  );
}

interface RiscoMarkerProps {
  coordinate: { latitude: number; longitude: number };
  nivel: NivelRisco;
  onPress: () => void;
}

function RiscoMarker({ coordinate, nivel, onPress }: RiscoMarkerProps) {
  // O marcador acompanha a imagem só até ela carregar; depois fica parado, para não pesar no mapa.
  const [tracks, setTracks] = useState(true);
  const [imagemCarregada, setImagemCarregada] = useState(false);

  // Espera um pouco depois de a imagem carregar: parar na hora podia deixar a bolinha vazia.
  // O prazo maior é a garantia caso o aviso de carregamento não chegue.
  useEffect(() => {
    const id = setTimeout(() => setTracks(false), imagemCarregada ? 500 : 5000);
    return () => clearTimeout(id);
  }, [imagemCarregada]);

  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracks}
      zIndex={6}
      onPress={(event) => {
        event.stopPropagation();
        onPress();
      }}>
      <MosquitoBadge nivel={nivel} onLoad={() => setImagemCarregada(true)} />
    </Marker>
  );
}

const styles = StyleSheet.create({
  map: {
    ...StyleSheet.absoluteFill,
  },
  microLabel: {
    color: AppColors.securityBlue,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    // Contorno branco para o nome ficar legível sobre as ruas.
    textShadowColor: 'rgba(255, 255, 255, 0.95)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 3,
  },
  bairroLabel: {
    maxWidth: 96,
    color: AppColors.secondaryText,
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(255, 255, 255, 0.95)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 3,
  },
  pin: {
    alignItems: 'center',
  },
  pinHead: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
    borderColor: AppColors.surface,
    backgroundColor: AppColors.actionBlue,
    shadowColor: AppColors.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  pinTip: {
    width: 0,
    height: 0,
    marginTop: -2,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: AppColors.actionBlue,
  },
  // Crédito obrigatório do mapa (Stadia e OpenStreetMap): pequeno e discreto, mas visível.
  attribution: {
    position: 'absolute',
    right: 8,
    bottom: 4,
    color: '#94A3B8',
    fontSize: 8,
  },
});
