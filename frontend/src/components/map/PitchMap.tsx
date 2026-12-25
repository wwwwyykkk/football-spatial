import { useEffect, useRef, useCallback } from 'react';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable';
import type { EventsKey } from 'ol/events';
import GeoJSON from 'ol/format/GeoJSON';
import MVT from 'ol/format/MVT';
import View from 'ol/View';
import { Vector as VectorLayer, VectorTile as VectorTileLayer } from 'ol/layer';
import { Vector as VectorSource, VectorTile as VectorTileSource } from 'ol/source';
import { Polygon, Point, LineString } from 'ol/geom';
import { Style, Fill, Stroke, Circle as CircleStyle, Text } from 'ol/style';
import { createXYZ } from 'ol/tilegrid';
import Feature from 'ol/Feature';
import proj4 from 'proj4';
import { register } from 'ol/proj/proj4';
import { get as getProjection } from 'ol/proj';
import { buildCollectionTileUrl, type GeoJsonFeature } from '../../services/api';

proj4.defs(
  'FOOTBALL',
  '+proj=ortho +lat_0=0 +lon_0=0 +x_0=0 +y_0=0 +units=m +no_defs'
);
register(proj4);

const PITCH_PROJECTION = 'FOOTBALL';
const PITCH_EXTENT: [number, number, number, number] = [0, 0, 120, 80];
const PITCH_CENTER: [number, number] = [60, 40];

interface PlayerData {
  playerId: number;
  x: number;
  y: number;
  teamType: 'home' | 'away';
  isKeeper: boolean;
  isStarter: boolean;
  playerName: string;
}

interface VoronoiCellData {
  playerId: number;
  playerName: string;
  teamType: 'home' | 'away';
  area: number;
  coordinates: number[][][];
}

interface PitchMapProps {
  players: PlayerData[];
  voronoiCells: VoronoiCellData[];
  showVoronoi: boolean;
  showPassNetwork?: boolean;
  showEventTiles?: boolean;
  tileMatchId?: number | null;
  passNetworkNodes?: GeoJsonFeature[];
  passNetworkEdges?: GeoJsonFeature[];
  passNetworkTeam?: 'home' | 'away' | 'both';
}

const TOOLTIP_STYLE =
  'position:absolute;background:rgba(10,14,23,0.92);color:#fff;padding:6px 12px;border-radius:8px;font-size:11px;pointer-events:none;z-index:100;white-space:nowrap;border:1px solid rgba(255,255,255,0.1);backdrop-filter:blur(8px);';

function getTeamColor(teamType: 'home' | 'away'): string {
  return teamType === 'home' ? '#e74c3c' : '#3498db';
}

const HOME_COLORS = [
  '#e74c3c', '#c0392b', '#9b59b6', '#8e44ad', '#e67e22',
  '#d35400', '#1abc9c', '#16a085', '#f39c12', '#e74c3c'
];

const AWAY_COLORS = [
  '#3498db', '#2980b9', '#2ecc71', '#27ae60', '#1abc9c',
  '#16a085', '#9b59b6', '#8e44ad', '#f1c40f', '#f39c12'
];

function getUniqueColor(playerId: number, teamType: 'home' | 'away'): string {
  const colors = teamType === 'home' ? HOME_COLORS : AWAY_COLORS;
  return colors[playerId % colors.length];
}

function getUniqueVoronoiColor(playerId: number, teamType: 'home' | 'away'): string {
  const baseColor = getUniqueColor(playerId, teamType);
  const hexToRgb = (hex: string) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? [
      parseInt(result[1], 16),
      parseInt(result[2], 16),
      parseInt(result[3], 16)
    ] : [0, 0, 0];
  };
  const [r, g, b] = hexToRgb(baseColor);
  return `rgba(${r},${g},${b},0.6)`;
}

function generateCirclePoints(cx: number, cy: number, radius: number, segments: number = 64): number[][] {
  const points: number[][] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * 2 * Math.PI;
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  return points;
}

function generateArcPoints(cx: number, cy: number, radius: number, startAngle: number, endAngle: number, segments: number = 32): number[][] {
  const points: number[][] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = startAngle + (i / segments) * (endAngle - startAngle);
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  return points;
}

export function PitchMap({
  players,
  voronoiCells,
  showVoronoi,
  showPassNetwork = false,
  showEventTiles = false,
  tileMatchId = null,
  passNetworkNodes = [],
  passNetworkEdges = [],
  passNetworkTeam = 'both',
}: PitchMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<Map | null>(null);
  const voronoiLayerRef = useRef<any>(null);
  const playerLayerRef = useRef<any>(null);
  const passEdgeLayerRef = useRef<any>(null);
  const passNodeLayerRef = useRef<any>(null);
  const eventTileLayerRef = useRef<any>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const voronoiPointerKeyRef = useRef<EventsKey | null>(null);
  const passPointerKeyRef = useRef<EventsKey | null>(null);

  const createPitchLayer = useCallback(() => {
    const features: Feature[] = [];

    const grassFill = new Feature(
      new Polygon([[
        [0, 0], [120, 0], [120, 80], [0, 80], [0, 0]
      ]])
    );
    grassFill.setStyle(new Style({
      fill: new Fill({ color: 'rgba(27, 94, 32, 0.6)' }),
      stroke: new Stroke({ color: 'rgba(255,255,255,0.4)', width: 2 }),
    }));
    features.push(grassFill);

    for (let i = 0; i < 12; i++) {
      const stripe = new Feature(
        new Polygon([[
          [i * 10, 0], [(i + 0.5) * 10, 0], [(i + 0.5) * 10, 80], [i * 10, 80], [i * 10, 0]
        ]])
      );
      stripe.setStyle(new Style({
        fill: new Fill({ color: 'rgba(27, 94, 32, 0.7)' }),
        stroke: new Stroke({ color: 'transparent', width: 0 }),
      }));
      features.push(stripe);
    }

    const halfLine = new Feature(
      new LineString([[60, 0], [60, 80]])
    );
    halfLine.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.45)', width: 1.5 }),
    }));
    features.push(halfLine);

    const centerCirclePoints = generateCirclePoints(60, 40, 9.15);
    const centerCircle = new Feature(
      new Polygon([centerCirclePoints])
    );
    centerCircle.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.45)', width: 1.5 }),
      fill: new Fill({ color: 'transparent' }),
    }));
    features.push(centerCircle);

    const centerSpot = new Feature(
      new Point([60, 40])
    );
    centerSpot.setStyle(new Style({
      image: new CircleStyle({
        radius: 1.2,
        fill: new Fill({ color: 'rgba(255,255,255,0.6)' }),
      }),
    }));
    features.push(centerSpot);

    const leftGoalArea = new Feature(
      new Polygon([[
        [0, 30], [5.5, 30], [5.5, 50], [0, 50], [0, 30]
      ]])
    );
    leftGoalArea.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.4)', width: 1 }),
      fill: new Fill({ color: 'transparent' }),
    }));
    features.push(leftGoalArea);

    const rightGoalArea = new Feature(
      new Polygon([[
        [114.5, 30], [120, 30], [120, 50], [114.5, 50], [114.5, 30]
      ]])
    );
    rightGoalArea.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.4)', width: 1 }),
      fill: new Fill({ color: 'transparent' }),
    }));
    features.push(rightGoalArea);

    const leftPenalty = new Feature(
      new Polygon([[
        [0, 18], [16.5, 18], [16.5, 62], [0, 62], [0, 18]
      ]])
    );
    leftPenalty.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.45)', width: 1.5 }),
      fill: new Fill({ color: 'transparent' }),
    }));
    features.push(leftPenalty);

    const rightPenalty = new Feature(
      new Polygon([[
        [103.5, 18], [120, 18], [120, 62], [103.5, 62], [103.5, 18]
      ]])
    );
    rightPenalty.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.45)', width: 1.5 }),
      fill: new Fill({ color: 'transparent' }),
    }));
    features.push(rightPenalty);

    const leftPenaltySpot = new Feature(
      new Point([12, 40])
    );
    leftPenaltySpot.setStyle(new Style({
      image: new CircleStyle({
        radius: 1.2,
        fill: new Fill({ color: 'rgba(255,255,255,0.5)' }),
      }),
    }));
    features.push(leftPenaltySpot);

    const rightPenaltySpot = new Feature(
      new Point([108, 40])
    );
    rightPenaltySpot.setStyle(new Style({
      image: new CircleStyle({
        radius: 1.2,
        fill: new Fill({ color: 'rgba(255,255,255,0.5)' }),
      }),
    }));
    features.push(rightPenaltySpot);

    const leftArcPoints = generateArcPoints(16.5, 40, 9.15, -Math.PI / 2, Math.PI / 2);
    const leftArc = new Feature(
      new LineString(leftArcPoints)
    );
    leftArc.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.4)', width: 1 }),
    }));
    features.push(leftArc);

    const rightArcPoints = generateArcPoints(103.5, 40, 9.15, Math.PI / 2, -Math.PI / 2);
    const rightArc = new Feature(
      new LineString(rightArcPoints)
    );
    rightArc.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.4)', width: 1 }),
    }));
    features.push(rightArc);

    const cornerRadius = 1;
    const corners: [number, number][] = [
      [0, 0], [120, 0], [120, 80], [0, 80]
    ];
    const cornerStarts = [0, Math.PI / 2, Math.PI, 1.5 * Math.PI];

    corners.forEach(([cx, cy], i) => {
      const startAngle = cornerStarts[i];
      const endAngle = startAngle + Math.PI / 2;
      const quarterPoints = generateArcPoints(cx, cy, cornerRadius, startAngle, endAngle, 16);
      const arcLine = new Feature(
        new LineString(quarterPoints)
      );
      arcLine.setStyle(new Style({
        stroke: new Stroke({ color: 'rgba(255,255,255,0.4)', width: 1 }),
      }));
      features.push(arcLine);
    });

    const leftGoal = new Feature(
      new LineString([[0, 35], [0, 45]])
    );
    leftGoal.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.55)', width: 2.5 }),
    }));
    features.push(leftGoal);

    const rightGoal = new Feature(
      new LineString([[120, 35], [120, 45]])
    );
    rightGoal.setStyle(new Style({
      stroke: new Stroke({ color: 'rgba(255,255,255,0.55)', width: 2.5 }),
    }));
    features.push(rightGoal);

    const fieldNumberLabels = [
      { text: '1', x: 10, y: 40 },
      { text: '2', x: 110, y: 40 },
    ];
    fieldNumberLabels.forEach(({ text, x, y }) => {
      const label = new Feature(
        new Point([x, y])
      );
      label.setStyle(new Style({
        text: new Text({
          text,
          fill: new Fill({ color: 'rgba(255,255,255,0.15)' }),
          font: 'bold 28px sans-serif',
        }),
      }));
      features.push(label);
    });

    const source = new VectorSource({ features });
    return new VectorLayer({ source });
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;

    const projection = getProjection(PITCH_PROJECTION);
    if (!projection) {
      console.error('FOOTBALL projection not registered');
      return;
    }

    mapInstance.current = new Map({
      target: mapRef.current,
      layers: [createPitchLayer()],
      view: new View({
        projection,
        center: PITCH_CENTER,
        zoom: 1,
        extent: PITCH_EXTENT,
        showFullExtent: true,
      }),
      controls: [],
      interactions: [],
    });

    return () => {
      if (voronoiPointerKeyRef.current) {
        unByKey(voronoiPointerKeyRef.current);
        voronoiPointerKeyRef.current = null;
      }
      if (passPointerKeyRef.current) {
        unByKey(passPointerKeyRef.current);
        passPointerKeyRef.current = null;
      }
      if (tooltipRef.current) {
        tooltipRef.current.remove();
        tooltipRef.current = null;
      }
      if (mapInstance.current) {
        mapInstance.current.dispose();
        mapInstance.current = null;
      }
    };
  }, [createPitchLayer]);

  useEffect(() => {
    const map = mapInstance.current;

    const removeVoronoiLayer = () => {
      if (voronoiLayerRef.current) {
        map?.removeLayer(voronoiLayerRef.current);
        voronoiLayerRef.current = null;
      }
    };

    const removePointerListener = () => {
      if (voronoiPointerKeyRef.current) {
        unByKey(voronoiPointerKeyRef.current);
        voronoiPointerKeyRef.current = null;
      }
    };

    removeVoronoiLayer();
    removePointerListener();

    if (!map || !showVoronoi || showPassNetwork) {
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      return;
    }

    if (voronoiCells.length > 0) {
      const features = voronoiCells.map((cell) => {
        const coordinates = cell.coordinates;
        const polygon = new Polygon(coordinates);

        const feature = new Feature({
          geometry: polygon,
          playerId: cell.playerId,
          playerName: cell.playerName,
          teamType: cell.teamType,
          area: cell.area,
        });

        return feature;
      });

      const source = new VectorSource({ features });
      voronoiLayerRef.current = new VectorLayer({
        source,
        style: (feature: any) => {
          const props = feature.getProperties();
          const fillColor = getUniqueVoronoiColor(props.playerId, props.teamType);

          return new Style({
            fill: new Fill({ color: fillColor }),
            stroke: new Stroke({ 
              color: 'rgba(255, 255, 255, 0.5)', 
              width: 1.5 
            }),
            text: new Text({
              text: props.playerName,
              fill: new Fill({ color: '#fff' }),
              font: 'bold 10px sans-serif',
              stroke: new Stroke({ color: 'rgba(0,0,0,0.7)', width: 3 }),
            }),
          });
        },
      });

      voronoiPointerKeyRef.current = map.on('pointermove', (evt) => {
        const hit = map.hasFeatureAtPixel(evt.pixel, { layerFilter: (l) => l === voronoiLayerRef.current });
        const target = map.getTargetElement();

        if (!tooltipRef.current) {
          const div = document.createElement('div');
          div.className = 'voronoi-tooltip';
          div.style.cssText = TOOLTIP_STYLE;
          target.appendChild(div);
          tooltipRef.current = div;
        }

        if (!hit) {
          tooltipRef.current.style.display = 'none';
          return;
        }

        map.forEachFeatureAtPixel(evt.pixel, (f: any) => {
          const p = f.getProperties();
          const areaNum = parseFloat(p.area) || 0;
          tooltipRef.current!.innerHTML = `<strong>${p.playerName}</strong><br/>控制面积: ${areaNum.toFixed(0)} m²`;
          tooltipRef.current!.style.display = 'block';
          tooltipRef.current!.style.left = `${evt.pixel[0] + 14}px`;
          tooltipRef.current!.style.top = `${evt.pixel[1] + 14}px`;
        }, { layerFilter: (l) => l === voronoiLayerRef.current });
      });

      map.addLayer(voronoiLayerRef.current);
    }

    return () => {
      removePointerListener();
      removeVoronoiLayer();
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
    };
  }, [voronoiCells, showVoronoi, showPassNetwork]);

  useEffect(() => {
    if (!mapInstance.current) return;

    if (playerLayerRef.current) {
      mapInstance.current.removeLayer(playerLayerRef.current);
      playerLayerRef.current = null;
    }

    if (players.length > 0 && !showPassNetwork) {
      const features = players.map(player => {
        const point = new Point([player.x, player.y]);
        const feature = new Feature({
          geometry: point,
          playerId: player.playerId,
          playerName: player.playerName,
          teamType: player.teamType,
          isKeeper: player.isKeeper,
          isStarter: player.isStarter,
        });
        return feature;
      });

      const source = new VectorSource({ features });
      playerLayerRef.current = new VectorLayer({
        source,
        style: (feature: any) => {
          const props = feature.getProperties();
          const color = getUniqueColor(props.playerId, props.teamType);
          const size = props.isKeeper ? 11 : 9;
          const isStarter = props.isStarter !== false;

          return new Style({
            image: new CircleStyle({
              radius: size,
              fill: new Fill({ color }),
              stroke: new Stroke({ 
                color: isStarter ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.6)', 
                width: isStarter ? 2 : 2,
                lineDash: isStarter ? undefined : [4, 3],
              }),
            }),
            text: new Text({
              text: props.playerName,
              fill: new Fill({ color: '#fff' }),
              font: 'bold 10px sans-serif',
              stroke: new Stroke({ color: 'rgba(0,0,0,0.7)', width: 3 }),
              offsetY: -16,
            }),
          });
        },
      });

      mapInstance.current.addLayer(playerLayerRef.current);
    }
  }, [players, showPassNetwork]);

  // 传球网络要素图层：直接渲染 /collections/pass_network_nodes|edges 返回的 GeoJSON 要素
  useEffect(() => {
    const map = mapInstance.current;

    const removeLayers = () => {
      if (passEdgeLayerRef.current) {
        map?.removeLayer(passEdgeLayerRef.current);
        passEdgeLayerRef.current = null;
      }
      if (passNodeLayerRef.current) {
        map?.removeLayer(passNodeLayerRef.current);
        passNodeLayerRef.current = null;
      }
    };

    const removePointerListener = () => {
      if (passPointerKeyRef.current) {
        unByKey(passPointerKeyRef.current);
        passPointerKeyRef.current = null;
      }
    };

    removeLayers();
    removePointerListener();

    if (!map || !showPassNetwork) {
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      return;
    }

    if (passNetworkNodes.length === 0 && passNetworkEdges.length === 0) {
      return;
    }

    const format = new GeoJSON();
    const readOptions = {
      dataProjection: PITCH_PROJECTION,
      featureProjection: PITCH_PROJECTION,
    };

    // 边与节点在要素表中的几何已是球场局部米制坐标（SRID 0），无需再投影转换
    const edgeFeatures = format
      .readFeatures({ type: 'FeatureCollection', features: passNetworkEdges } as any, readOptions)
      .filter((feature) => {
        if (passNetworkTeam === 'both') return true;
        const props = feature.getProperties();
        return props.from_team_type === passNetworkTeam && props.to_team_type === passNetworkTeam;
      });

    const nodeFeatures = format
      .readFeatures({ type: 'FeatureCollection', features: passNetworkNodes } as any, readOptions)
      .filter((feature) => passNetworkTeam === 'both' || feature.getProperties().team_type === passNetworkTeam);

    const maxPassCount = edgeFeatures.reduce(
      (max, feature) => Math.max(max, Number(feature.get('pass_count')) || 0),
      1
    );
    const maxTotalPasses = nodeFeatures.reduce(
      (max, feature) => Math.max(max, Number(feature.get('total_passes')) || 0),
      1
    );
    const getNodeSize = (totalPasses: number) => 6 + (totalPasses / maxTotalPasses) * 6;

    if (edgeFeatures.length > 0) {
      passEdgeLayerRef.current = new VectorLayer({
        source: new VectorSource({ features: edgeFeatures }),
        zIndex: 10,
        style: (feature: any) => {
          const props = feature.getProperties();
          const count = Number(props.pass_count) || 0;
          return new Style({
            stroke: new Stroke({
              color: getTeamColor(props.from_team_type),
              width: 1 + (count / maxPassCount) * 4,
              lineCap: 'round',
            }),
          });
        },
      });
      map.addLayer(passEdgeLayerRef.current);
    }

    if (nodeFeatures.length > 0) {
      passNodeLayerRef.current = new VectorLayer({
        source: new VectorSource({ features: nodeFeatures }),
        zIndex: 20,
        style: (feature: any) => {
          const props = feature.getProperties();
          const totalPasses = Number(props.total_passes) || 0;
          const size = getNodeSize(totalPasses);
          const isStarter = props.is_starter !== false;
          return [
            new Style({
              image: new CircleStyle({
                radius: size,
                fill: new Fill({ color: getTeamColor(props.team_type) }),
                stroke: new Stroke({
                  color: isStarter ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.6)',
                  width: 1.5,
                  lineDash: isStarter ? undefined : [4, 3],
                }),
              }),
              text: new Text({
                text: String(props.pass_count ?? ''),
                fill: new Fill({ color: '#fff' }),
                font: 'bold 10px sans-serif',
              }),
            }),
            new Style({
              text: new Text({
                text: props.player_name || '',
                fill: new Fill({ color: 'rgba(255,255,255,0.9)' }),
                font: 'bold 10px sans-serif',
                stroke: new Stroke({ color: 'rgba(0,0,0,0.7)', width: 3 }),
                offsetY: -(size + 8),
                textBaseline: 'bottom',
              }),
            }),
          ];
        },
      });
      map.addLayer(passNodeLayerRef.current);
    }

    passPointerKeyRef.current = map.on('pointermove', (evt) => {
      let hitFeature: any = null;
      let hitLayer: any = null;

      map.forEachFeatureAtPixel(
        evt.pixel,
        (feature, layer) => {
          if (layer === passNodeLayerRef.current || layer === passEdgeLayerRef.current) {
            hitFeature = feature;
            hitLayer = layer;
            return true;
          }
          return false;
        },
        { hitTolerance: 4 }
      );

      const target = map.getTargetElement();
      if (!tooltipRef.current) {
        const div = document.createElement('div');
        div.className = 'voronoi-tooltip';
        div.style.cssText = TOOLTIP_STYLE;
        target.appendChild(div);
        tooltipRef.current = div;
      }

      if (!hitFeature) {
        tooltipRef.current.style.display = 'none';
        return;
      }

      const props = hitFeature.getProperties();
      if (hitLayer === passNodeLayerRef.current) {
        tooltipRef.current.innerHTML = `<strong>${props.player_name}</strong>${props.is_starter === false ? ' (替补)' : ''}<br/>传球: ${props.pass_count} · 接球: ${props.receive_count}`;
      } else {
        const successRate = Number(props.success_rate) || 0;
        tooltipRef.current.innerHTML = `<strong>${props.from_player_name} → ${props.to_player_name}</strong><br/>${props.pass_count} 次传球 · 成功率 ${successRate.toFixed(1)}%`;
      }
      tooltipRef.current.style.display = 'block';
      tooltipRef.current.style.left = `${evt.pixel[0] + 14}px`;
      tooltipRef.current.style.top = `${evt.pixel[1] + 14}px`;
    });

    return () => {
      removePointerListener();
      removeLayers();
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
    };
  }, [showPassNetwork, passNetworkNodes, passNetworkEdges, passNetworkTeam]);

  // 事件矢量瓦片：通过 PostGIS ST_AsMVT 切片（/collections/events/tiles/{z}/{x}/{y}.mvt）加载当前比赛事件
  useEffect(() => {
    const map = mapInstance.current;
    if (eventTileLayerRef.current) {
      map?.removeLayer(eventTileLayerRef.current);
      eventTileLayerRef.current = null;
    }
    if (!map || !showEventTiles || !tileMatchId || showPassNetwork) return;

    const tileGrid = createXYZ({ extent: PITCH_EXTENT, maxZoom: 3, tileSize: 512 });
    const source = new VectorTileSource({
      format: new MVT(),
      projection: PITCH_PROJECTION,
      tileGrid,
      tileUrlFunction: (tileCoord) => {
        if (!tileCoord || tileCoord.length < 3) return undefined;
        const [z, x, y] = tileCoord;
        if (x === undefined || y === undefined || x < 0 || y < 0) return undefined;
        return buildCollectionTileUrl('events', { z, x, y }, { match_id: tileMatchId });
      },
    });

    const layer = new VectorTileLayer({
      source,
      zIndex: 5,
      style: (feature: any) => {
        const eventType = feature.get('event_type');
        if (eventType === 'Shot') {
          return new Style({
            image: new CircleStyle({
              radius: 7,
              fill: new Fill({ color: 'rgba(241, 196, 15, 0.95)' }),
              stroke: new Stroke({ color: '#fff', width: 1.5 }),
            }),
          });
        }
        if (eventType === 'Pass') {
          return new Style({
            image: new CircleStyle({
              radius: 2.5,
              fill: new Fill({ color: 'rgba(255, 255, 255, 0.55)' }),
              stroke: new Stroke({ color: 'rgba(46, 204, 113, 0.85)', width: 1 }),
            }),
          });
        }
        return new Style({
          image: new CircleStyle({
            radius: 4,
            fill: new Fill({ color: 'rgba(174, 214, 241, 0.85)' }),
            stroke: new Stroke({ color: 'rgba(0, 0, 0, 0.45)', width: 1 }),
          }),
        });
      },
    });

    eventTileLayerRef.current = layer;
    map.addLayer(layer);

    return () => {
      if (eventTileLayerRef.current) {
        map.removeLayer(eventTileLayerRef.current);
        eventTileLayerRef.current = null;
      }
    };
  }, [showEventTiles, tileMatchId, showPassNetwork]);

  return (
    <div className="pitch-map-container">
      <div ref={mapRef} className="map-view" />

      <style>{`
        .pitch-map-container {
          position: relative;
          width: 100%;
          height: 100%;
          min-height: 0;
          overflow: hidden;
          background: linear-gradient(135deg, #0d1b0f 0%, #0a0e17 100%);
        }

        .map-view {
          width: 100%;
          height: 100%;
        }

        .ol-viewport {
          background: transparent !important;
        }
      `}</style>
    </div>
  );
}
