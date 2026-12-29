import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import LoadingSpinner from './LoadingSpinner';
import {
  apiService,
  type BlynkReadingPoint,
  type BlynkReadingsRange,
  type IotDeviceTankConfig,
  type IotTelemetryPoint,
  type IotUptimePoint,
} from '../api';
import { useAuth } from './AuthContext';
import './WaterTankLevelMonitor.css';
import './WaterTankMain.css';

interface MeterGraphReading {
  timestamp: string;
  v1?: number;
  v2?: number;
  v3?: number;
  v4?: number;
  v6?: number;
  v9?: number;
}

interface MainTankReading {
  timestamp: string;
  v10?: number;
  v14?: number;
  v13?: number;
}

const BLYNK_HISTORY_RANGES: { value: BlynkReadingsRange; label: string }[] = [
  { value: '1h', label: '1h' },
  { value: '2h', label: '2h' },
  { value: '3h', label: '3h' },
  { value: '6h', label: '6h' },
  { value: '1d', label: '1d' },
  { value: '1week', label: '1 week' },
  { value: '15days', label: '15 days' },
  { value: '1month', label: '1 month' },
  { value: '6months', label: '6 months' },
];

const IOT_HISTORY_RANGES: { value: BlynkReadingsRange; label: string }[] = [
  { value: '3h', label: '3h' },
  { value: '5h', label: '5h' },
  { value: '1d', label: '1d' },
  { value: '3d', label: '3d' },
  { value: '5d', label: '5d' },
  { value: '1week', label: '1w' },
  { value: '15days', label: '15d' },
  { value: '1month', label: '1m' },
  { value: '3months', label: '3m' },
  { value: '6months', label: '6m' },
];

const IOT_UPTIME_RANGES: { value: BlynkReadingsRange; label: string }[] = [
  { value: '1h', label: '1h' },
  { value: '3h', label: '3h' },
  { value: '6h', label: '6h' },
  { value: '1d', label: '1d' },
  { value: '3d', label: '3d' },
  { value: '5d', label: '5d' },
  { value: '1week', label: '1w' },
  { value: '1month', label: '1m' },
];

type TankLevelSelection = 'both' | 'mainTank' | 'sintex';
type TankLevelMetric = 'percentage' | 'feet';
type IotTelemetryMetric = 'waterLevel' | 'tankPercentage' | 'availableLitres' | 'wifiSignal' | 'uptime';

const IOT_TELEMETRY_METRICS: { value: IotTelemetryMetric; label: string; unit: string }[] = [
  { value: 'waterLevel', label: 'Water Level', unit: 'cm' },
  { value: 'tankPercentage', label: 'Tank Level', unit: '%' },
  { value: 'availableLitres', label: 'Available Water', unit: 'L' },
  { value: 'wifiSignal', label: 'Wi-Fi Signal', unit: '' },
  { value: 'uptime', label: 'Uptime', unit: 'h' },
];

const DEFAULT_IOT_TANK_CONFIG: Omit<IotDeviceTankConfig, 'deviceId'> = {
  displayName: 'Overhead Water Tank',
  tankShape: 'rectangular',
  lengthCm: 225,
  widthCm: 130,
  heightCm: 77,
  diameterCm: null,
  sensorHeightCm: 83,
  capacityLitres: null,
};

const getTankCapacityLitres = (config: IotDeviceTankConfig): number =>
  config.capacityLitres
  ?? (config.tankShape === 'cylindrical' && config.diameterCm !== null
    ? (Math.PI * (config.diameterCm / 2) ** 2 * config.heightCm) / 1000
    : ((config.lengthCm ?? 0) * (config.widthCm ?? 0) * config.heightCm) / 1000);

const getTankDimensionsLabel = (config: IotDeviceTankConfig): string =>
  config.tankShape === 'cylindrical'
    ? `Diameter ${config.diameterCm} × height ${config.heightCm} cm`
    : `${config.lengthCm} × ${config.widthCm} × ${config.heightCm} cm`;

const mergeLatestDeviceReadings = (
  current: IotTelemetryPoint[],
  updates: IotTelemetryPoint[],
): IotTelemetryPoint[] => {
  const readingsByDevice = new Map(current.map((reading) => [reading.deviceId, reading]));
  updates.forEach((reading) => readingsByDevice.set(reading.deviceId, reading));
  return Array.from(readingsByDevice.values());
};
const IOT_TIMELINE_RANGE_MS: Record<BlynkReadingsRange, number> = {
  '1h': 60 * 60 * 1000,
  '2h': 2 * 60 * 60 * 1000,
  '3h': 3 * 60 * 60 * 1000,
  '5h': 5 * 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '3d': 3 * 24 * 60 * 60 * 1000,
  '5d': 5 * 24 * 60 * 60 * 1000,
  '1week': 7 * 24 * 60 * 60 * 1000,
  '15days': 15 * 24 * 60 * 60 * 1000,
  '1month': 30 * 24 * 60 * 60 * 1000,
  '3months': 90 * 24 * 60 * 60 * 1000,
  '6months': 180 * 24 * 60 * 60 * 1000,
};
const IOT_TIMELINE_BUCKET_MS: Record<BlynkReadingsRange, number> = {
  '1h': 1 * 60 * 1000,
  '2h': 2 * 60 * 1000,
  '3h': 3 * 60 * 1000,
  '5h': 5 * 60 * 1000,
  '6h': 5 * 60 * 1000,
  '1d': 15 * 60 * 1000,
  '3d': 30 * 60 * 1000,
  '5d': 60 * 60 * 1000,
  '1week': 120 * 60 * 1000,
  '15days': 240 * 60 * 1000,
  '1month': 360 * 60 * 1000,
  '3months': 720 * 60 * 1000,
  '6months': 24 * 60 * 60 * 1000,
};

const getIotTimelineStartTime = (range: BlynkReadingsRange, endTime: number): number => {
  const months = range === '1month' ? 1 : range === '3months' ? 3 : range === '6months' ? 6 : null;
  if (months === null) {
    return endTime - IOT_TIMELINE_RANGE_MS[range];
  }

  const endDate = new Date(endTime);
  const startDate = new Date(endDate);
  const dayOfMonth = startDate.getUTCDate();
  startDate.setUTCDate(1);
  startDate.setUTCMonth(startDate.getUTCMonth() - months);
  const lastDayOfMonth = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0)).getUTCDate();
  startDate.setUTCDate(Math.min(dayOfMonth, lastDayOfMonth));
  startDate.setUTCHours(endDate.getUTCHours(), endDate.getUTCMinutes(), endDate.getUTCSeconds(), endDate.getUTCMilliseconds());
  return startDate.getTime();
};

const formatTelemetryUptime = (uptimeMs: number | null | undefined): string => {
  if (uptimeMs === null || uptimeMs === undefined) {
    return '—';
  }

  const totalSeconds = Math.max(0, Math.floor(uptimeMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${minutes}m ${seconds}s`;
};

const formatHistoryTime = (timestamp: string, range: BlynkReadingsRange): string => {
  const date = new Date(timestamp);
  if (range === '1h' || range === '2h' || range === '3h' || range === '5h' || range === '6h' || range === '1d') {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

interface OtherPinSeries {
  deviceId: number;
  pinName: string;
  label: string;
  unit: string;
  color: string;
  scale?: number;
}

const OTHER_PIN_SERIES: OtherPinSeries[] = [
  { deviceId: 1, pinName: 'V1', label: 'V1 Water Level', unit: 'cm', color: '#16a34a' },
  { deviceId: 1, pinName: 'V2', label: 'V2 Volume', unit: 'L', color: '#7c3aed' },
  { deviceId: 1, pinName: 'V3', label: 'V3 Volume', unit: 'L', color: '#0891b2' },
  { deviceId: 1, pinName: 'V6', label: 'V6 Uptime', unit: 'h', color: '#ca8a04', scale: 1 / 3600000 },
  { deviceId: 2, pinName: 'V13', label: 'V13 Reading', unit: '', color: '#db2777' },
];

function OtherPinHistoryChart({
  readings,
  range,
  series,
}: {
  readings: BlynkReadingPoint[];
  range: BlynkReadingsRange;
  series: OtherPinSeries;
}) {
  const [hoveredTimestamp, setHoveredTimestamp] = useState<number | null>(null);
  const points = readings
    .filter((reading) => reading.deviceId === series.deviceId && reading.pinName === series.pinName)
    .map((reading) => ({
      timestamp: new Date(reading.timestamp).getTime(),
      value: reading.value * (series.scale ?? 1),
    }))
    .sort((first, second) => first.timestamp - second.timestamp);

  if (points.length === 0) {
    return <p className="blynk-other-pin-empty">No readings for this pin in the selected range.</p>;
  }

  const chart = { width: 720, height: 360, left: 64, right: 702, top: 28, bottom: 276 };
  const startTime = points[0].timestamp;
  const endTime = points[points.length - 1].timestamp;
  const maxValue = Math.max(0, ...points.map((point) => point.value));
  const chartMaxValue = maxValue > 0 ? maxValue * 1.1 : 1;
  const formatValue = (value: number) =>
    `${value.toLocaleString([], { maximumFractionDigits: 2 })}${series.unit ? ` ${series.unit}` : ''}`;
  const getX = (timestamp: number) =>
    chart.left + (endTime === startTime ? 0.5 : (timestamp - startTime) / (endTime - startTime)) * (chart.right - chart.left);
  const getY = (value: number) => chart.bottom - (value / chartMaxValue) * (chart.bottom - chart.top);
  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${getX(point.timestamp).toFixed(2)} ${getY(point.value).toFixed(2)}`)
    .join(' ');
  const hoveredPoint = hoveredTimestamp === null
    ? undefined
    : points.find((point) => point.timestamp === hoveredTimestamp);
  const hoveredX = hoveredPoint ? getX(hoveredPoint.timestamp) : null;
  const tooltipWidth = 230;
  const tooltipX = hoveredX === null
    ? chart.left
    : Math.max(chart.left, Math.min(hoveredX - tooltipWidth / 2, chart.right - tooltipWidth));
  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const screenMatrix = event.currentTarget.getScreenCTM();
    if (!screenMatrix || points.length === 0) {
      return;
    }

    const pointerPosition = event.currentTarget.createSVGPoint();
    pointerPosition.x = event.clientX;
    pointerPosition.y = event.clientY;
    const chartPosition = pointerPosition.matrixTransform(screenMatrix.inverse());
    if (chartPosition.x < chart.left || chartPosition.x > chart.right) {
      setHoveredTimestamp(null);
      return;
    }

    const targetTime = startTime
      + ((chartPosition.x - chart.left) / (chart.right - chart.left)) * (endTime - startTime);
    const nearestPoint = points.reduce((nearest, point) =>
      Math.abs(point.timestamp - targetTime) < Math.abs(nearest.timestamp - targetTime) ? point : nearest
    );
    setHoveredTimestamp(nearestPoint.timestamp);
  };
  const clockAxis = range === '1h' || range === '2h';
  const timeTicks = Array.from({ length: 5 }, (_, index) => {
    const progress = index / 4;
    const timestamp = new Date(startTime + (endTime - startTime) * progress);
    return {
      x: chart.left + progress * (chart.right - chart.left),
      label: clockAxis
        ? timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        : formatHistoryTime(timestamp.toISOString(), range),
    };
  });

  return (
    <svg
      className="blynk-other-pin-chart"
      viewBox={`0 0 ${chart.width} ${chart.height}`}
      role="img"
      aria-label={`${series.label} history`}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHoveredTimestamp(null)}
    >
      {[0, 0.25, 0.5, 0.75, 1].map((progress) => {
        const value = chartMaxValue * progress;
        const y = getY(value);
        return (
          <g key={progress}>
            <line x1={chart.left} y1={y} x2={chart.right} y2={y} className="blynk-history-gridline" />
            <text x={chart.left - 10} y={y + 4} textAnchor="end" className="blynk-history-axis-label">
              {formatValue(value)}
            </text>
          </g>
        );
      })}
      {timeTicks.map((tick, index) => (
        <g key={`${tick.x}-${index}`}>
          <line x1={tick.x} y1={chart.top} x2={tick.x} y2={chart.bottom} className="blynk-history-x-gridline" />
          <text
            x={tick.x + (index === 0 ? 8 : index === timeTicks.length - 1 ? -8 : 0)}
            y={chart.height - 22}
            textAnchor={index === 0 ? 'start' : index === timeTicks.length - 1 ? 'end' : 'middle'}
            className="blynk-history-axis-label"
          >
            {tick.label}
          </text>
        </g>
      ))}
      <path d={path} className="blynk-other-pin-line" style={{ stroke: series.color }} />
      {points.length > 0 && (
        <circle
          cx={getX(points[points.length - 1].timestamp)}
          cy={getY(points[points.length - 1].value)}
          r="4"
          className="blynk-other-pin-point"
          style={{ stroke: series.color }}
        />
      )}
      {hoveredPoint && hoveredX !== null && (
        <g pointerEvents="none">
          <line x1={hoveredX} y1={chart.top} x2={hoveredX} y2={chart.bottom} className="blynk-chart-crosshair" />
          <circle
            cx={hoveredX}
            cy={getY(hoveredPoint.value)}
            r="6"
            className="blynk-other-pin-point"
            style={{ stroke: series.color }}
          />
          <rect x={tooltipX} y={chart.top + 8} width={tooltipWidth} height="54" rx="8" className="blynk-chart-tooltip-bg" />
          <text x={tooltipX + 12} y={chart.top + 29} className="blynk-chart-tooltip-time">
            {new Date(hoveredPoint.timestamp).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </text>
          <text x={tooltipX + 12} y={chart.top + 49} className="blynk-other-pin-tooltip-value" style={{ fill: series.color }}>
            {series.label}: {formatValue(hoveredPoint.value)}
          </text>
        </g>
      )}
    </svg>
  );
}

function TankLevelHistoryChart({
  readings,
  range,
  selectedTank,
  metric,
}: {
  readings: BlynkReadingPoint[];
  range: BlynkReadingsRange;
  selectedTank: TankLevelSelection;
  metric: TankLevelMetric;
}) {
  const [hoveredTimestamp, setHoveredTimestamp] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [zoomCenter, setZoomCenter] = useState(0.5);
  useEffect(() => {
    setZoom(1);
    setZoomCenter(0.5);
    setHoveredTimestamp(null);
  }, [range, selectedTank, metric]);

  const mainTankReadings = selectedTank === 'sintex'
    ? []
    : readings.filter((reading) =>
      reading.deviceId === 2 && reading.pinName === (metric === 'percentage' ? 'V10' : 'V14')
    );
  const sintexReadings = selectedTank === 'mainTank'
    ? []
    : readings.filter((reading) =>
      reading.deviceId === 1 && reading.pinName === (metric === 'percentage' ? 'V4' : 'V9')
    );

  if (mainTankReadings.length === 0 && sintexReadings.length === 0) {
    return <p className="blynk-level-empty">No tank level readings in this time range.</p>;
  }

  const chart = { width: 1000, height: 500, left: 50, right: 990, top: 42, bottom: 402 };
  const chartMaxValue = metric === 'percentage' ? 100 : 3.5;
  const chartTicks = metric === 'percentage' ? [0, 25, 50, 75, 100] : [0, 0.875, 1.75, 2.625, 3.5];
  const timestamps = [...mainTankReadings, ...sintexReadings].map((reading) => new Date(reading.timestamp).getTime());
  const startTime = Math.min(...timestamps);
  const endTime = Math.max(...timestamps);
  const totalDuration = endTime - startTime;
  const canZoom = totalDuration > 0;
  const zoomWindow = 1 / zoom;
  const centerLimit = zoomWindow / 2;
  const clampedZoomCenter = Math.max(centerLimit, Math.min(1 - centerLimit, zoomCenter));
  const viewStart = startTime + (clampedZoomCenter - centerLimit) * totalDuration;
  const viewEnd = viewStart + zoomWindow * totalDuration;
  const clockAxis = range === '1h' || range === '2h';
  const changeZoom = (factor: number, anchorProgress = 0.5) => {
    if (!canZoom) {
      return;
    }

    const nextZoom = Math.max(1, Math.min(16, zoom * factor));
    const nextWindow = 1 / nextZoom;
    const clampedAnchor = Math.max(0, Math.min(1, anchorProgress));
    const anchorTime = viewStart + clampedAnchor * (viewEnd - viewStart);
    const nextStart = anchorTime - clampedAnchor * nextWindow * totalDuration;
    const nextCenter = (nextStart - startTime) / totalDuration + nextWindow / 2;
    setZoom(nextZoom);
    setZoomCenter(Math.max(nextWindow / 2, Math.min(1 - nextWindow / 2, nextCenter)));
    setHoveredTimestamp(null);
  };
  const handleWheelZoom = (event: WheelEvent<SVGSVGElement>) => {
    if (!canZoom) {
      return;
    }

    event.preventDefault();
    const screenMatrix = event.currentTarget.getScreenCTM();
    if (!screenMatrix) {
      return;
    }

    const pointerPosition = event.currentTarget.createSVGPoint();
    pointerPosition.x = event.clientX;
    pointerPosition.y = event.clientY;
    const chartPosition = pointerPosition.matrixTransform(screenMatrix.inverse());
    if (chartPosition.x < chart.left || chartPosition.x > chart.right) {
      return;
    }

    const anchorProgress = (chartPosition.x - chart.left) / (chart.right - chart.left);
    changeZoom(event.deltaY < 0 ? 1.5 : 1 / 1.5, anchorProgress);
  };
  const getCoordinates = (seriesReadings: BlynkReadingPoint[]) => seriesReadings.map((reading) => {
    const time = new Date(reading.timestamp).getTime();
    return {
      x: chart.left + (viewEnd === viewStart ? 0.5 : (time - viewStart) / (viewEnd - viewStart)) * (chart.right - chart.left),
      y: chart.bottom - (reading.value / chartMaxValue) * (chart.bottom - chart.top),
      timestamp: time,
      value: reading.value,
    };
  });
  const mainTankPoints = getCoordinates(mainTankReadings);
  const sintexPoints = getCoordinates(sintexReadings);
  const getPath = (points: { x: number; y: number }[]) => points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
  const getAreaPath = (points: { x: number; y: number }[]) => points.length < 2
    ? ''
    : `${getPath(points)} L ${points[points.length - 1].x.toFixed(2)} ${chart.bottom} L ${points[0].x.toFixed(2)} ${chart.bottom} Z`;
  const clockTicks = clockAxis
    ? Array.from({ length: 7 }, (_, index) => {
      const progress = index / 6;
      const timestamp = new Date(viewStart + (viewEnd - viewStart) * progress);
      return {
        x: chart.left + progress * (chart.right - chart.left),
        label: timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      };
    })
    : [];
  const chartPoints = new Map<number, { timestamp: number; mainTank?: number; sintex?: number }>();
  mainTankReadings.forEach((reading) => {
    const timestamp = new Date(reading.timestamp).getTime();
    chartPoints.set(timestamp, { ...chartPoints.get(timestamp), timestamp, mainTank: reading.value });
  });
  sintexReadings.forEach((reading) => {
    const timestamp = new Date(reading.timestamp).getTime();
    chartPoints.set(timestamp, { ...chartPoints.get(timestamp), timestamp, sintex: reading.value });
  });
  const orderedChartPoints = Array.from(chartPoints.values()).sort((first, second) => first.timestamp - second.timestamp);
  const hoveredPoint = hoveredTimestamp === null
    ? undefined
    : orderedChartPoints.find((point) => point.timestamp === hoveredTimestamp);
  const hoveredX = hoveredPoint
    ? chart.left + (viewEnd === viewStart ? 0.5 : (hoveredPoint.timestamp - viewStart) / (viewEnd - viewStart)) * (chart.right - chart.left)
    : null;
  const tooltipWidth = 270;
  const tooltipX = hoveredX === null
    ? chart.left
    : Math.max(chart.left, Math.min(hoveredX - tooltipWidth / 2, chart.right - tooltipWidth));
  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const screenMatrix = event.currentTarget.getScreenCTM();
    if (!screenMatrix || orderedChartPoints.length === 0) {
      return;
    }

    const pointerPosition = event.currentTarget.createSVGPoint();
    pointerPosition.x = event.clientX;
    pointerPosition.y = event.clientY;
    const chartPosition = pointerPosition.matrixTransform(screenMatrix.inverse());
    if (chartPosition.x < chart.left || chartPosition.x > chart.right) {
      setHoveredTimestamp(null);
      return;
    }

    const progress = (chartPosition.x - chart.left) / (chart.right - chart.left);
    const targetTime = viewStart + progress * (viewEnd - viewStart);
    const visiblePoints = orderedChartPoints.filter((point) => point.timestamp >= viewStart && point.timestamp <= viewEnd);
    if (visiblePoints.length === 0) {
      setHoveredTimestamp(null);
      return;
    }
    const nearestPoint = visiblePoints.reduce((nearest, point) =>
      Math.abs(point.timestamp - targetTime) < Math.abs(nearest.timestamp - targetTime) ? point : nearest
    );
    setHoveredTimestamp(nearestPoint.timestamp);
  };
  const mainTankLatest = mainTankReadings[mainTankReadings.length - 1];
  const sintexLatest = sintexReadings[sintexReadings.length - 1];
  const formatValue = (value: number) =>
    `${value.toLocaleString([], { maximumFractionDigits: 2 })}${metric === 'percentage' ? '%' : ' ft'}`;
  const tooltipRows = [
    hoveredPoint?.mainTank !== undefined
      ? { label: 'Main Tank', value: formatValue(hoveredPoint.mainTank), className: 'blynk-chart-tooltip-main' }
      : null,
    hoveredPoint?.sintex !== undefined
      ? { label: 'Sintex', value: formatValue(hoveredPoint.sintex), className: 'blynk-chart-tooltip-sintex' }
      : null,
  ].filter((row): row is { label: string; value: string; className: string } => row !== null);
  const seriesLabel = selectedTank === 'both'
    ? `Main Tank and Sintex ${metric === 'percentage' ? 'percentages' : 'heights'}`
    : `${selectedTank === 'mainTank' ? 'Main Tank' : 'Sintex'} ${metric === 'percentage' ? 'percentage' : 'height'}`;

  return (
    <div className="blynk-level-chart-wrap">
      <div className="blynk-level-legend" aria-label="Tank percentage and height series">
        {selectedTank !== 'sintex' && (
          <span className="blynk-level-legend-item main-tank">
            <span aria-hidden="true" />
            Main Tank {mainTankLatest ? formatValue(mainTankLatest.value) : '—'}
          </span>
        )}
        {selectedTank !== 'mainTank' && (
          <span className="blynk-level-legend-item sintex">
            <span aria-hidden="true" />
            Sintex {sintexLatest ? formatValue(sintexLatest.value) : '—'}
          </span>
        )}
      </div>
      <div className="blynk-chart-zoom-controls" role="group" aria-label="Graph zoom controls">
        <button type="button" onClick={() => changeZoom(1.5)} disabled={!canZoom || zoom >= 16} aria-label="Zoom in">
          +
        </button>
        <span aria-live="polite">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => changeZoom(1 / 1.5)} disabled={!canZoom || zoom <= 1} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={() => changeZoom(1 / zoom)} disabled={!canZoom || zoom <= 1} aria-label="Reset zoom">
          Reset
        </button>
      </div>
      <svg
        className="blynk-history-chart blynk-level-chart"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        role="img"
        aria-label={`${seriesLabel} history from ${formatHistoryTime(new Date(viewStart).toISOString(), range)} to ${formatHistoryTime(new Date(viewEnd).toISOString(), range)}; zoom ${Math.round(zoom * 100)} percent`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoveredTimestamp(null)}
        onWheel={handleWheelZoom}
      >
        <defs>
          <linearGradient id="main-tank-history-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="sintex-history-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0.01" />
          </linearGradient>
          <clipPath id="tank-level-history-plot">
            <rect
              x={chart.left}
              y={chart.top}
              width={chart.right - chart.left}
              height={chart.bottom - chart.top}
            />
          </clipPath>
        </defs>
        {clockTicks.map((tick, index) => {
          return (
            <g key={tick.label + index}>
              <line x1={tick.x} y1={chart.top} x2={tick.x} y2={chart.bottom} className="blynk-history-x-gridline" />
              <text
                x={tick.x + (index === 0 ? 10 : index === clockTicks.length - 1 ? -10 : 0)}
                y={chart.height - 24}
                textAnchor={index === 0 ? 'start' : index === clockTicks.length - 1 ? 'end' : 'middle'}
                className="blynk-history-axis-label"
              >
                {tick.label}
              </text>
            </g>
          );
        })}
        {!clockAxis && Array.from({ length: 7 }, (_, index) => {
          const progress = index / 6;
          const timestamp = new Date(viewStart + (viewEnd - viewStart) * progress);
          const x = chart.left + progress * (chart.right - chart.left);
          return (
            <g key={timestamp.getTime()}>
              <line x1={x} y1={chart.top} x2={x} y2={chart.bottom} className="blynk-history-x-gridline" />
              <text
                x={x + (index === 0 ? 10 : index === 6 ? -10 : 0)}
                y={chart.height - 24}
                textAnchor={index === 0 ? 'start' : index === 6 ? 'end' : 'middle'}
                className="blynk-history-axis-label"
              >
                {formatHistoryTime(timestamp.toISOString(), range)}
              </text>
            </g>
          );
        })}
        {chartTicks.map((value) => {
          const y = chart.bottom - (value / chartMaxValue) * (chart.bottom - chart.top);
          return (
            <g key={value}>
              <line x1={chart.left} y1={y} x2={chart.right} y2={y} className="blynk-history-gridline" />
              <text x={chart.left - 12} y={y + 5} textAnchor="end" className="blynk-history-axis-label">
                {metric === 'percentage' ? `${value}%` : `${value.toLocaleString([], { maximumFractionDigits: 2 })} ft`}
              </text>
            </g>
          );
        })}
        <g clipPath="url(#tank-level-history-plot)">
          <path d={getAreaPath(mainTankPoints)} className="blynk-history-area main-tank-area" />
          <path d={getAreaPath(sintexPoints)} className="blynk-history-area sintex-area" />
          <path d={getPath(mainTankPoints)} className="blynk-history-line main-tank-line">
            <title>Main Tank percentage</title>
          </path>
          <path d={getPath(sintexPoints)} className="blynk-history-line sintex-line">
            <title>Sintex percentage</title>
          </path>
          {mainTankPoints.length > 0 && (
            <circle
              cx={mainTankPoints[mainTankPoints.length - 1].x}
              cy={mainTankPoints[mainTankPoints.length - 1].y}
              r="5"
              className="blynk-history-current-point main-tank-point"
            />
          )}
          {sintexPoints.length > 0 && (
            <circle
              cx={sintexPoints[sintexPoints.length - 1].x}
              cy={sintexPoints[sintexPoints.length - 1].y}
              r="5"
              className="blynk-history-current-point sintex-point"
            />
          )}
        </g>
        {hoveredPoint && hoveredX !== null && (
          <g className="blynk-chart-hover" pointerEvents="none">
            <line x1={hoveredX} y1={chart.top} x2={hoveredX} y2={chart.bottom} className="blynk-chart-crosshair" />
            {hoveredPoint.mainTank !== undefined && (
              <circle
                cx={hoveredX}
                cy={chart.bottom - (hoveredPoint.mainTank / chartMaxValue) * (chart.bottom - chart.top)}
                r="7"
                className="blynk-chart-hover-point main-tank-point"
              />
            )}
            {hoveredPoint.sintex !== undefined && (
              <circle
                cx={hoveredX}
                cy={chart.bottom - (hoveredPoint.sintex / chartMaxValue) * (chart.bottom - chart.top)}
                r="7"
                className="blynk-chart-hover-point sintex-point"
              />
            )}
            <rect
              x={tooltipX}
              y={chart.top + 10}
              width={tooltipWidth}
              height={36 + tooltipRows.length * 19}
              rx="10"
              className="blynk-chart-tooltip-bg"
            />
            <text x={tooltipX + 14} y={chart.top + 34} className="blynk-chart-tooltip-time">
              {new Date(hoveredPoint.timestamp).toLocaleString([], {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </text>
            {tooltipRows.map((row, index) => (
              <text
                key={row.label}
                x={tooltipX + 14}
                y={chart.top + 53 + index * 19}
                className={row.className}
              >
                {row.label}: {row.value}
              </text>
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}

function IotTelemetryHistoryChart({
  readings,
  latestReading,
  range,
  deviceId,
  metric,
}: {
  readings: IotTelemetryPoint[];
  latestReading: IotTelemetryPoint | null;
  range: BlynkReadingsRange;
  deviceId: string;
  metric: IotTelemetryMetric;
}) {
  const rangeEnd = Date.now();
  const rangeStart = getIotTimelineStartTime(range, rangeEnd);
  const visibleReadings = [...readings, ...(latestReading ? [latestReading] : [])];
  const uniqueReadings = Array.from(
    new Map(visibleReadings.map((reading) => [
      `${reading.deviceId}:${new Date(reading.timestamp).getTime()}`,
      reading,
    ])).values()
  );
  const matchingReadings = uniqueReadings
    .filter((reading) => deviceId === 'all' || reading.deviceId === deviceId)
    .map((reading) => {
      const rawValue = metric === 'uptime'
        ? reading.uptimeMs == null ? null : Number(reading.uptimeMs) / 3_600_000
        : reading[metric];
      return {
        timestamp: new Date(reading.timestamp).getTime(),
        deviceId: reading.deviceId,
        value: rawValue === null ? null : Number(rawValue),
      };
    })
    .filter((point): point is { timestamp: number; deviceId: string; value: number } =>
      Number.isFinite(point.timestamp)
      && point.timestamp >= rangeStart
      && point.timestamp <= rangeEnd
      && point.value !== null
      && Number.isFinite(point.value)
    )
    .sort((first, second) => first.timestamp - second.timestamp);

  if (matchingReadings.length === 0) {
    return <p className="blynk-level-empty">No IoT telemetry readings in this time range.</p>;
  }

  const metricConfig = IOT_TELEMETRY_METRICS.find((item) => item.value === metric)!;
  const chart = { width: 1000, height: 440, left: 68, right: 980, top: 34, bottom: 346 };
  const highestValue = Math.max(0, ...matchingReadings.map((point) => point.value));
  const chartMaxValue = metric === 'tankPercentage'
    ? 100
    : highestValue > 0 ? highestValue * 1.1 : 1;
  const minTime = matchingReadings[0].timestamp;
  const maxTime = matchingReadings[matchingReadings.length - 1].timestamp;
  const x = (timestamp: number) =>
    chart.left + (maxTime === minTime ? 0.5 : (timestamp - minTime) / (maxTime - minTime)) * (chart.right - chart.left);
  const y = (value: number) => chart.bottom - (value / chartMaxValue) * (chart.bottom - chart.top);
  const deviceColors = ['#2563eb', '#f97316', '#16a34a', '#7c3aed', '#0891b2'];
  const deviceIds = Array.from(new Set(matchingReadings.map((point) => point.deviceId)));
  const latestUptimeByDevice = metric === 'uptime'
    ? deviceIds.map((id) => {
      const points = matchingReadings.filter((point) => point.deviceId === id);
      const latestPoint = points[points.length - 1];
      return { deviceId: id, timestamp: latestPoint.timestamp, value: latestPoint.value };
    })
    : [];
  const timeTicks = Array.from({ length: 7 }, (_, index) => {
    const timestamp = new Date(minTime + (maxTime - minTime) * (index / 6));
    return {
      x: chart.left + (chart.right - chart.left) * (index / 6),
      label: formatHistoryTime(timestamp.toISOString(), range),
    };
  });

  return (
    <div className="blynk-level-chart-wrap">
      <div className="blynk-level-legend" aria-label="Telemetry devices">
        {deviceIds.map((id) => {
          const color = deviceColors[deviceIds.indexOf(id) % deviceColors.length];
          return (
            <span className="blynk-level-legend-item" key={id}>
              <span style={{ backgroundColor: color }} />
              {id}
            </span>
          );
        })}
      </div>
      {latestUptimeByDevice.length > 0 && (
        <div className="iot-uptime-latest-values" aria-label="Latest plotted device uptime">
          <span>Latest plotted uptime</span>
          {latestUptimeByDevice.map((point) => (
            <strong key={point.deviceId}>
              {point.deviceId}: {formatTelemetryUptime(point.value * 3_600_000)}
            </strong>
          ))}
        </div>
      )}
      <svg
        className="blynk-history-chart blynk-level-chart"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        role="img"
        aria-label={`${metricConfig.label} telemetry history${metricConfig.unit ? ` in ${metricConfig.unit}` : ''}`}
      >
        {Array.from({ length: 5 }, (_, index) => {
          const value = (chartMaxValue * index) / 4;
          const lineY = y(value);
          return (
            <g key={index}>
              <line x1={chart.left} y1={lineY} x2={chart.right} y2={lineY} className="blynk-history-gridline" />
              <text x={chart.left - 12} y={lineY + 4} textAnchor="end" className="blynk-history-axis-label">
                {value.toLocaleString([], { maximumFractionDigits: 1 })}
              </text>
            </g>
          );
        })}
        {timeTicks.map((tick, index) => (
          <g key={`${tick.x}-${index}`}>
            <line x1={tick.x} y1={chart.top} x2={tick.x} y2={chart.bottom} className="blynk-history-x-gridline" />
            <text x={tick.x} y={chart.bottom + 25} textAnchor="middle" className="blynk-history-axis-label">
              {tick.label}
            </text>
          </g>
        ))}
        {deviceIds.map((id) => {
          const points = matchingReadings.filter((point) => point.deviceId === id);
          const path = points
            .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.timestamp).toFixed(2)} ${y(point.value).toFixed(2)}`)
            .join(' ');
          return (
            <g key={id}>
              <path d={path} className="blynk-history-line" style={{ stroke: deviceColors[deviceIds.indexOf(id) % deviceColors.length] }} />
              {points.length > 0 && (
                <circle
                  cx={x(points[points.length - 1].timestamp)}
                  cy={y(points[points.length - 1].value)}
                  r="5"
                  style={{ fill: deviceColors[deviceIds.indexOf(id) % deviceColors.length] }}
                >
                  <title>
                    {id}: {metric === 'uptime'
                      ? formatTelemetryUptime(points[points.length - 1].value * 3_600_000)
                      : `${points[points.length - 1].value.toLocaleString([], { maximumFractionDigits: 2 })}${metricConfig.unit ? ` ${metricConfig.unit}` : ''}`}
                  </title>
                </circle>
              )}
            </g>
          );
        })}
        <text x={(chart.left + chart.right) / 2} y={chart.height - 8} textAnchor="middle" className="blynk-history-axis-label">
          Time
        </text>
      </svg>
    </div>
  );
}

function AnalogClock({ timestamp }: { timestamp: string }) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  const seconds = date.getSeconds();
  const minuteAngle = date.getMinutes() * 6 + seconds * 0.1;
  const hourAngle = (date.getHours() % 12) * 30 + date.getMinutes() * 0.5 + seconds / 120;
  const secondAngle = seconds * 6;

  return (
    <svg className="iot-device-clock" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="22" className="iot-device-clock-bezel" />
      <circle cx="24" cy="24" r="19.5" className="iot-device-clock-face" />
      {Array.from({ length: 12 }, (_, index) => {
        const majorTick = index % 3 === 0;
        return (
        <line
            key={index}
            x1="24"
            y1="5.5"
            x2="24"
            y2={majorTick ? '9' : '7'}
            transform={`rotate(${index * 30} 24 24)`}
            className={`iot-device-clock-tick${majorTick ? ' is-major' : ''}`}
        />
        );
      })}
      <line
        x1="24"
        y1="24"
        x2="24"
        y2="15"
        transform={`rotate(${hourAngle} 24 24)`}
        className="iot-device-clock-hour-hand"
      />
      <line
        x1="24"
        y1="24"
        x2="24"
        y2="9.5"
        transform={`rotate(${minuteAngle} 24 24)`}
        className="iot-device-clock-minute-hand"
      />
      <line
        x1="24"
        y1="27"
        x2="24"
        y2="7"
        transform={`rotate(${secondAngle} 24 24)`}
        className="iot-device-clock-second-hand"
      />
      <circle cx="24" cy="24" r="2" className="iot-device-clock-center" />
    </svg>
  );
}

function IotHistoryRangeControls({
  range,
  onRangeChange,
  options,
}: {
  range: BlynkReadingsRange;
  onRangeChange: (range: BlynkReadingsRange) => void;
  options: { value: BlynkReadingsRange; label: string }[];
}) {
  return (
    <div className="iot-history-range-controls" role="group" aria-label="Time range">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`iot-history-range${range === option.value ? ' is-active' : ''}`}
          aria-pressed={range === option.value}
          onClick={() => onRangeChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function WifiSignalMeter({ value }: { value: number }) {
  const signalPercent = Math.round(Math.max(0, Math.min(100, value)));
  const activeBars = Math.ceil(signalPercent / 20);
  const quality = signalPercent >= 75 ? 'Strong' : signalPercent >= 40 ? 'Fair' : 'Weak';
  const qualityClass = quality.toLowerCase();

  return (
    <div
      className="iot-signal-meter"
      role="img"
      aria-label={`Wi-Fi signal ${signalPercent} percent, ${quality}`}
    >
      <div className="iot-signal-bars" aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => (
          <span
            key={index}
            className={`iot-signal-bar${index < activeBars ? ` is-active is-${qualityClass}` : ''}`}
          />
        ))}
      </div>
      <div className="iot-signal-reading">
        <span>Wi-Fi Signal</span>
        <strong>{signalPercent}%</strong>
        <small className={`is-${qualityClass}`}>{quality}</small>
      </div>
    </div>
  );
}

function IotDeviceUptimeTimeline({
  readings,
  range,
  deviceId,
  loading,
  error,
  onRangeChange,
}: {
  readings: IotUptimePoint[];
  range: BlynkReadingsRange;
  deviceId: string;
  loading: boolean;
  error: string | null;
  onRangeChange: (range: BlynkReadingsRange) => void;
}) {
  const [selectedEvent, setSelectedEvent] = useState<{
    title: string;
    time: string;
    reason: string;
    detail: string;
  } | null>(null);
  const chart = { width: 1000, left: 150, right: 980, top: 28, rowHeight: 54 };
  const endTime = Date.now();
  const startTime = getIotTimelineStartTime(range, endTime);
  const pointsByDevice = readings
    .filter((reading) => deviceId === 'all' || reading.deviceId === deviceId)
    .map((reading) => ({
      timestamp: new Date(reading.timestamp).getTime(),
      deviceId: reading.deviceId,
      uptimeMs: Number(reading.uptimeMs),
    }))
    .filter((point): point is { timestamp: number; deviceId: string; uptimeMs: number } =>
      Number.isFinite(point.timestamp)
      && point.timestamp >= startTime
      && point.timestamp <= endTime
      && Number.isFinite(point.uptimeMs)
      && point.uptimeMs >= 0
    )
    .sort((first, second) => first.timestamp - second.timestamp)
    .reduce<Record<string, { timestamp: number; uptimeMs: number }[]>>((groups, point) => {
      (groups[point.deviceId] ??= []).push({ timestamp: point.timestamp, uptimeMs: point.uptimeMs });
      return groups;
    }, {});
  const devices = Object.keys(pointsByDevice);

  if (loading || error) {
    return (
      <section className="iot-uptime-panel" aria-label="Device uptime timeline">
        <div className="iot-uptime-heading">
          <div>
            <span className="main-tank-global-eyebrow">Reported device uptime</span>
            <h3>Device Uptime Timeline</h3>
          </div>
          <IotHistoryRangeControls
            range={range}
            onRangeChange={onRangeChange}
            options={IOT_UPTIME_RANGES}
          />
        </div>
        {error ? (
          <div className="message error" role="alert">{error}</div>
        ) : (
          <LoadingSpinner text="Loading device uptime timeline" />
        )}
      </section>
    );
  }

  if (devices.length === 0) {
    return (
      <section className="iot-uptime-panel" aria-label="Device uptime timeline">
        <div className="iot-uptime-heading">
          <div>
            <span className="main-tank-global-eyebrow">Reported device uptime</span>
            <h3>Device Uptime Timeline</h3>
          </div>
          <IotHistoryRangeControls
            range={range}
            onRangeChange={onRangeChange}
            options={IOT_UPTIME_RANGES}
          />
        </div>
        <p className="iot-uptime-empty">No uptime reports in this time range.</p>
      </section>
    );
  }

  const reportCount = devices.reduce((total, id) => total + pointsByDevice[id].length, 0);
  const restartCount = devices.reduce((total, id) => (
    total + pointsByDevice[id].slice(1).filter((point, index) => point.uptimeMs < pointsByDevice[id][index].uptimeMs).length
  ), 0);
  const x = (timestamp: number) => chart.left + Math.max(0, Math.min(1, (timestamp - startTime) / (endTime - startTime))) * (chart.right - chart.left);
  const timeTicks = Array.from({ length: 5 }, (_, index) => {
    const timestamp = new Date(startTime + ((endTime - startTime) * index) / 4);
    return {
      x: chart.left + ((chart.right - chart.left) * index) / 4,
      label: formatHistoryTime(timestamp.toISOString(), range),
    };
  });
  const height = chart.top + devices.length * chart.rowHeight + 48;

  return (
    <section className="iot-uptime-panel" aria-label="Device uptime timeline">
      <div className="iot-uptime-heading">
        <div>
          <span className="main-tank-global-eyebrow">Reported device uptime</span>
          <h3>Device Uptime Timeline</h3>
        </div>
        <IotHistoryRangeControls
          range={range}
          onRangeChange={onRangeChange}
          options={IOT_UPTIME_RANGES}
        />
      </div>
      <div className="iot-uptime-summary">
        <div><span>Devices reporting</span><strong>{devices.length}</strong></div>
        <div><span>Uptime reports</span><strong>{reportCount.toLocaleString()}</strong></div>
        <div><span>Counter resets</span><strong className={restartCount > 0 ? 'has-resets' : ''}>{restartCount.toLocaleString()}</strong></div>
      </div>
      <div className="iot-uptime-legend" aria-label="Timeline legend">
        <span><i className="is-running" /> Consecutive uptime reports</span>
        <span><i className="is-restart" /> Counter reset detected</span>
        <span><i className="is-gap" /> Missing report gap</span>
        <p>Tap a point or gap for its time. Gaps indicate missing reports, not confirmed downtime.</p>
      </div>
      <div className="iot-uptime-chart-scroll">
        <svg
          className="iot-uptime-chart"
          viewBox={`0 0 ${chart.width} ${height}`}
          role="img"
          aria-label={`Uptime reports for ${devices.join(', ')} over the selected ${range} period`}
        >
          {timeTicks.map((tick, index) => (
            <g key={index}>
              <line x1={tick.x} y1={chart.top - 22} x2={tick.x} y2={height - 36} className="iot-uptime-gridline" />
              <text x={tick.x} y={height - 10} textAnchor="middle" className="iot-uptime-axis-label">{tick.label}</text>
            </g>
          ))}
          {devices.map((id, rowIndex) => {
            const points = pointsByDevice[id];
            const centerY = chart.top + rowIndex * chart.rowHeight + 16;
            const latestPoint = points[points.length - 1];
            const label = id.length > 22 ? `${id.slice(0, 19)}…` : id;
            return (
              <g key={id}>
                <rect
                  x={chart.left}
                  y={centerY - 18}
                  width={chart.right - chart.left}
                  height={36}
                  rx={10}
                  className={`iot-uptime-lane${rowIndex % 2 === 1 ? ' is-alternate' : ''}`}
                />
                <text x={chart.left - 14} y={centerY - 2} textAnchor="end" className="iot-uptime-device-label">
                  <title>{id}</title>
                  {label}
                </text>
                <text x={chart.left - 14} y={centerY + 13} textAnchor="end" className="iot-uptime-device-meta">
                  Latest {formatTelemetryUptime(latestPoint.uptimeMs)}
                </text>
                <line x1={chart.left + 8} y1={centerY} x2={chart.right - 8} y2={centerY} className="iot-uptime-track" />
                {points.slice(1).map((point, index) => {
                  const previous = points[index];
                  const gapMs = point.timestamp - previous.timestamp;
                  const isGap = gapMs > IOT_TIMELINE_BUCKET_MS[range] * 1.5;
                  const restarted = point.uptimeMs < previous.uptimeMs;
                  if (isGap) {
                    const gapStart = new Date(previous.timestamp).toLocaleString();
                    const gapEnd = new Date(point.timestamp).toLocaleString();
                    const showGapDetails = () => setSelectedEvent({
                      title: `Missing report gap · ${id}`,
                      time: `${gapStart} to ${gapEnd}`,
                      reason: 'Missing report',
                      detail: `No uptime report for ${formatTelemetryUptime(gapMs)}. This does not confirm downtime.`,
                    });
                    return (
                      <g
                        key={`${point.timestamp}-gap`}
                        className="iot-uptime-gap-target"
                        role="button"
                        tabIndex={0}
                        aria-label={`Missing report gap from ${gapStart} to ${gapEnd}`}
                        onClick={showGapDetails}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            showGapDetails();
                          }
                        }}
                      >
                        <line
                          x1={x(previous.timestamp)}
                          y1={centerY}
                          x2={x(point.timestamp)}
                          y2={centerY}
                          className="iot-uptime-segment is-gap"
                        />
                        <line
                          x1={x(previous.timestamp)}
                          y1={centerY}
                          x2={x(point.timestamp)}
                          y2={centerY}
                          className="iot-uptime-gap-hit-area"
                        />
                        <title>{`Missing report gap · Last report: ${gapStart} · Next report: ${gapEnd} · Elapsed: ${formatTelemetryUptime(gapMs)}`}</title>
                      </g>
                    );
                  }
                  return (
                    <line
                      key={`${point.timestamp}-segment`}
                      x1={x(previous.timestamp)}
                      y1={centerY}
                      x2={x(point.timestamp)}
                      y2={centerY}
                      className={`iot-uptime-segment${restarted ? ' is-restart' : ''}`}
                    />
                  );
                })}
                {points.map((point, index) => {
                  const restarted = index > 0 && point.uptimeMs < points[index - 1].uptimeMs;
                  const timestamp = new Date(point.timestamp).toLocaleString();
                  const showPointDetails = () => setSelectedEvent({
                    title: `${restarted ? 'Counter reset' : 'Uptime report'} · ${id}`,
                    time: timestamp,
                    reason: restarted ? 'Counter reset' : 'Uptime report',
                    detail: `Reported uptime: ${formatTelemetryUptime(point.uptimeMs)}`,
                  });
                  return (
                    <g
                      key={`${point.timestamp}-point`}
                      className="iot-uptime-point-target"
                      role="button"
                      tabIndex={0}
                      aria-label={`${restarted ? 'Counter reset' : 'Uptime report'} at ${timestamp}`}
                      onClick={showPointDetails}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          showPointDetails();
                        }
                      }}
                    >
                      <circle cx={x(point.timestamp)} cy={centerY} r="13" className="iot-uptime-point-hit-area" />
                      <circle
                        cx={x(point.timestamp)}
                        cy={centerY}
                        r={restarted ? 7 : 5}
                        className={`iot-uptime-point${restarted ? ' is-restart' : ''}`}
                      >
                        <title>
                          {timestamp} · uptime {formatTelemetryUptime(point.uptimeMs)}
                          {restarted ? ' · counter reset detected' : ''}
                        </title>
                      </circle>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
      {selectedEvent && (
        <div className="iot-uptime-event-detail" role="status" aria-live="polite">
          <div>
            <strong>{selectedEvent.title}</strong>
            <span><b>Reason:</b> {selectedEvent.reason}</span>
            <time>{selectedEvent.time}</time>
            <span>{selectedEvent.detail}</span>
          </div>
          <button type="button" onClick={() => setSelectedEvent(null)} aria-label="Close event details">×</button>
        </div>
      )}
    </section>
  );
}

function IotTankLevelCard({
  reading,
  deviceId,
  config,
  canManage,
  onConfigure,
}: {
  reading: IotTelemetryPoint | null;
  deviceId: string;
  config: IotDeviceTankConfig;
  canManage: boolean;
  onConfigure: (deviceId: string) => void;
}) {
  const reportedLevel = reading?.tankPercentage
    ?? (reading?.waterLevel == null ? null : (reading.waterLevel / config.heightCm) * 100);
  const levelPercent = reportedLevel === null
    ? null
    : Math.max(0, Math.min(100, reportedLevel));
  const levelStatus = levelPercent === null
    ? 'No level data'
    : levelPercent < 20 ? 'Low Level' : levelPercent < 60 ? 'Refill Soon' : 'Normal Level';
  const readingTime = reading ? new Date(reading.timestamp) : null;
  const updatedAt = readingTime && Number.isFinite(readingTime.getTime())
    ? `Updated ${readingTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : 'No telemetry received';

  return (
    <section
      className="iot-tank-card"
      aria-label={`${deviceId ? `${deviceId} ` : ''}overhead water tank level`}
    >
      <h3>{config.displayName}</h3>
      <div
        className="iot-tank-vessel"
        role="img"
        aria-label={levelPercent === null ? 'Tank level unavailable' : `Tank ${Math.round(levelPercent)} percent full`}
      >
        <div className="iot-tank-water" style={{ height: `${levelPercent ?? 0}%` }} />
        <span>{levelPercent === null ? '—' : `${Math.round(levelPercent)}%`}</span>
      </div>
      <span className={`iot-level-badge${levelPercent !== null && levelPercent < 60 ? ' is-warning' : ''}`}>
        {levelStatus}
      </span>
      <p>{`${deviceId} · ${config.tankShape} · ${getTankDimensionsLabel(config)}`}</p>
      <p>{`Capacity ${Math.round(getTankCapacityLitres(config)).toLocaleString()} L${config.sensorHeightCm === null ? '' : ` · Sensor ${config.sensorHeightCm} cm`} · ${updatedAt}`}</p>
      {canManage && (
        <button type="button" className="iot-config-button" onClick={() => onConfigure(deviceId)}>
          Configure tank
        </button>
      )}
    </section>
  );
}

function IotTelemetryDashboard({
  reading,
  latestReadings,
  tankConfigs,
  canManageTankConfigs,
  onConfigureTank,
  timelineReadings,
  timelineRange,
  timelineLoading,
  timelineError,
  deviceId,
  onTimelineRangeChange,
}: {
  reading: IotTelemetryPoint | null;
  latestReadings: IotTelemetryPoint[];
  tankConfigs: IotDeviceTankConfig[];
  canManageTankConfigs: boolean;
  onConfigureTank: (deviceId: string) => void;
  timelineReadings: IotUptimePoint[];
  timelineRange: BlynkReadingsRange;
  timelineLoading: boolean;
  timelineError: string | null;
  deviceId: string;
  onTimelineRangeChange: (range: BlynkReadingsRange) => void;
}) {
  const allDevicesSelected = deviceId === 'all';
  const configByDevice = new Map(tankConfigs.map((config) => [config.deviceId, config]));
  const configForDevice = (selectedDeviceId: string): IotDeviceTankConfig =>
    configByDevice.get(selectedDeviceId) ?? {
      ...DEFAULT_IOT_TANK_CONFIG,
      deviceId: selectedDeviceId,
      displayName: selectedDeviceId,
    };
  const selectedTankConfig = configForDevice(reading?.deviceId ?? deviceId);
  const wifiValue = reading?.wifiSignal ?? null;
  const wifiProgress = wifiValue === null ? 0 : Math.max(0, Math.min(100, wifiValue));
  const refillStatus = reading?.refillStatus?.trim() || '—';
  const normalizedRefillStatus = refillStatus.toLowerCase().replace(/[\s-]+/g, '_');
  const isRefillRunning = normalizedRefillStatus === 'in_progress' || normalizedRefillStatus === 'started';
  const refillStatusLabel = normalizedRefillStatus === '—'
    ? 'Unavailable'
    : normalizedRefillStatus.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  const refillStatusTone = isRefillRunning
    ? 'running'
    : normalizedRefillStatus === 'idle' ? 'idle' : 'unknown';
  const refillStartedAt = reading?.refillStartedAt ? new Date(reading.refillStartedAt) : null;
  const hasRefillStartedAt = refillStartedAt !== null && Number.isFinite(refillStartedAt.getTime());
  const refillIdleAt = reading?.refillIdleAt ? new Date(reading.refillIdleAt) : null;
  const hasRefillIdleAt = refillIdleAt !== null && Number.isFinite(refillIdleAt.getTime());
  const lastRefillStartValue = hasRefillStartedAt
    ? refillStartedAt.toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    })
    : 'No refill history';
  const refillElapsedEnd = hasRefillIdleAt
    ? refillIdleAt
    : isRefillRunning && reading?.timestamp ? new Date(reading.timestamp) : null;
  const refillElapsedMs = hasRefillStartedAt && refillElapsedEnd
    && Number.isFinite(refillElapsedEnd.getTime())
    ? refillElapsedEnd.getTime() - refillStartedAt.getTime()
    : null;
  const refillDurationLabel = hasRefillIdleAt ? 'Time to idle' : isRefillRunning ? 'Elapsed' : 'Time to idle';
  const refillDurationValue = refillElapsedMs !== null && refillElapsedMs >= 0
    ? formatTelemetryUptime(refillElapsedMs)
    : hasRefillStartedAt
      ? isRefillRunning ? 'Waiting for device report' : 'Idle time not reported'
      : '—';

  return (
    <>
      <div className={`iot-dashboard-grid${allDevicesSelected ? ' is-tank-only' : ''}`}>
        {allDevicesSelected
          ? latestReadings.length > 0
            ? latestReadings.map((latestReading) => (
              <IotTankLevelCard
                key={latestReading.deviceId}
                reading={latestReading}
                deviceId={latestReading.deviceId}
                config={configForDevice(latestReading.deviceId)}
                canManage={canManageTankConfigs}
                onConfigure={onConfigureTank}
              />
            ))
            : <p className="iot-tank-empty" role="status">No device telemetry is available yet.</p>
          : <IotTankLevelCard
            reading={reading}
            deviceId={reading?.deviceId ?? deviceId}
            config={selectedTankConfig}
            canManage={canManageTankConfigs}
            onConfigure={onConfigureTank}
          />}

        {!allDevicesSelected && <div className="iot-primary-metrics">
          <article className="iot-stat-card iot-available-card">
            <div className="iot-available-value">
              <span>Available Water</span>
              <strong>{reading?.availableLitres == null ? '—' : `${reading.availableLitres.toLocaleString()} L`}</strong>
              <small>{reading?.availableLitres == null ? 'No volume reading reported' : 'Latest device reading'}</small>
            </div>
            {reading?.availableLitres == null ? (
              <div className="iot-available-gauge-empty">Available water unavailable</div>
            ) : (
              <Speedometer
                value={reading.availableLitres}
                max={getTankCapacityLitres(selectedTankConfig)}
                size={150}
                label="Available Water"
                unit=" L"
              />
            )}
          </article>
          <article className="iot-stat-card iot-height-card">
            <div className="iot-height-value">
              <span>Water Height</span>
              <strong>{reading?.waterLevel == null ? '—' : `${reading.waterLevel.toLocaleString()} cm`}</strong>
              <small>
                Tank height: {selectedTankConfig.heightCm} cm
                {selectedTankConfig.sensorHeightCm === null ? '' : ` · Sensor height: ${selectedTankConfig.sensorHeightCm} cm`}
              </small>
              <small>
                {selectedTankConfig.tankShape === 'cylindrical'
                  ? `Diameter: ${selectedTankConfig.diameterCm} cm`
                  : `Dimensions: ${selectedTankConfig.lengthCm} × ${selectedTankConfig.widthCm} × ${selectedTankConfig.heightCm} cm`}
                {' · '}Capacity: {getTankCapacityLitres(selectedTankConfig).toLocaleString([], { maximumFractionDigits: 1 })} litres
              </small>
            </div>
            <div
              className="iot-height-scale"
              role="img"
              aria-label={reading?.waterLevel == null
                ? 'Water height scale unavailable'
                : `Water height ${reading.waterLevel} centimeters on a ${selectedTankConfig.heightCm} centimeter scale`}
            >
              <div className="iot-height-scale-marks">
                {Array.from({ length: 5 }, (_, index) => (
                  <span key={index}>{Math.round(selectedTankConfig.heightCm * (1 - index / 4))}</span>
                ))}
              </div>
              <div className="iot-height-scale-track">
                <div
                  className="iot-height-scale-fill"
                  style={{ height: `${reading?.waterLevel == null ? 0 : Math.max(0, Math.min(100, (reading.waterLevel / selectedTankConfig.heightCm) * 100))}%` }}
                />
              </div>
            </div>
          </article>
          <article className="iot-stat-card iot-refill-card">
            <div className="iot-refill-heading">
              <span>Refill Status</span>
              <span className={`iot-refill-status is-${refillStatusTone}`}>
                {isRefillRunning && (
                  <svg className="iot-refill-motor-icon" viewBox="0 0 32 32" aria-hidden="true">
                    <path d="M7 11h15a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7z" />
                    <path d="M25 15h3v4h-3M7 14H4v6h3M10 23v3h3v-3m6 0v3h3v-3M11 11V8h7v3" />
                    <path d="M11 14v6m4-6v6m4-6v6" />
                  </svg>
                )}
                {refillStatusLabel}
              </span>
            </div>
            <div className="iot-refill-details">
              <div className="iot-refill-detail">
                <span>Last started</span>
                <strong title={lastRefillStartValue}>{lastRefillStartValue}</strong>
              </div>
              <div className="iot-refill-detail">
                <span>{refillDurationLabel}</span>
                <strong>{refillDurationValue}</strong>
              </div>
            </div>
          </article>
        </div>}
      </div>

      {!allDevicesSelected && (
        <IotDeviceUptimeTimeline
          readings={timelineReadings}
          range={timelineRange}
          deviceId={deviceId}
          loading={timelineLoading}
          error={timelineError}
          onRangeChange={onTimelineRangeChange}
        />
      )}

      {!allDevicesSelected && <div className="iot-secondary-metrics">
        <article className="iot-stat-card iot-wifi-card">
          {wifiValue === null ? (
            <div className="iot-wifi-empty">
              <span>Wi-Fi</span>
              <strong>—</strong>
              <small>No signal reading</small>
            </div>
          ) : (
            <WifiSignalMeter value={wifiProgress} />
          )}
        </article>
        <article className="iot-stat-card">
          <span>⏱ Uptime</span>
          <strong>{formatTelemetryUptime(reading?.uptimeMs)}</strong>
          <small>{reading ? 'Since device restart' : 'Waiting for telemetry'}</small>
        </article>
        <article className="iot-stat-card">
          <span>📡 Data</span>
          <strong>{reading ? 'Recorded' : 'No data'}</strong>
          <small>{reading ? 'Latest device time shown above' : 'No device readings received'}</small>
        </article>
      </div>}
    </>
  );
}

// Request the pins we need
const BLYNK_API_URL = 'https://blynk.cloud/external/api/get?token=2NMuxK5u-e8X0yB7nF0Ye459GIGH21jC&V1&V2&V3&V4&V6&V9';

// Main Tank API (separate token + pins V10, V14 & V13)
const MAIN_TANK_API_URL = 'https://blynk.cloud/external/api/get?token=w-R8a_nmrqsPSdWhD7WFTKn02G6ptVtu&V10&V14&V13';

// Parse Blynk response to a map of pin->value. Supports JSON object, arrays, or simple text.
const parseBlynkResponse = (text: string): Record<string, number> => {
  const trimmed = text.trim();
  if (!trimmed) return {};

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      const out: Record<string, number> = {};
      for (const k of Object.keys(parsed)) {
        const n = parseFloat(String((parsed as any)[k]));
        if (Number.isFinite(n)) out[k] = n;
      }
      return out;
    }
  } catch {
    // fallthrough
  }

  // lines
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    return lines.reduce((acc, line, i) => {
      const n = parseFloat(line);
      if (Number.isFinite(n)) acc[`V${i + 1}`] = n;
      return acc;
    }, {} as Record<string, number>);
  }

  // comma-separated
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts.reduce((acc, part, i) => {
      const n = parseFloat(part);
      if (Number.isFinite(n)) acc[`V${i + 1}`] = n;
      return acc;
    }, {} as Record<string, number>);
  }

  const single = parseFloat(trimmed);
  if (Number.isFinite(single)) return { V1: single };
  return {};
};

// (replaced by formatPinValue)

const msToDuration = (ms?: number) => {
  if (!ms || !Number.isFinite(ms)) return '--';
  const total = Math.floor(ms / 1000);
  const secs = total % 60;
  const mins = Math.floor((total % 3600) / 60);
  const hrs = Math.floor(total / 3600);
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
};

const formatPinValue = (pin: string, value?: number | null) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
  switch (pin) {
    case 'V4':
      return `${value}%`;
    case 'V1':
      return `${value} cm`;
    case 'V2':
    case 'V3':
      return `${value} L`;
    case 'V6':
      return msToDuration(value);
    case 'V9':
      return `${value} ft`;
    case 'V14':
      return `${value} ft`;
    default:
      return String(value);
  }
};

// Small SVG speedometer component
function Speedometer({
  value = 0,
  max = 100,
  size = 160,
  label = '',
  unit = '',
  highValueIsGood = false,
}: {
  value?: number;
  max?: number;
  size?: number;
  label?: string;
  unit?: string;
  highValueIsGood?: boolean;
}) {
  const safeMax = max > 0 ? max : 1;
  const safeValue = Number.isFinite(value) ? value : 0;
  const ratio = Math.max(0, Math.min(1, safeValue / safeMax));
  const cx = size / 2;
  const cy = size * 0.56;
  const r = size * 0.36;
  const startAngle = 200;
  const endAngle = 340;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const polar = (angle: number) => ({ x: cx + r * Math.cos(toRad(angle)), y: cy + r * Math.sin(toRad(angle)) });
  const arcPath = (fromAngle: number, toAngle: number, radius = r) => {
    const from = { x: cx + radius * Math.cos(toRad(fromAngle)), y: cy + radius * Math.sin(toRad(fromAngle)) };
    const to = { x: cx + radius * Math.cos(toRad(toAngle)), y: cy + radius * Math.sin(toRad(toAngle)) };
    const largeArc = Math.abs(toAngle - fromAngle) > 180 ? 1 : 0;
    return `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${largeArc} 1 ${to.x} ${to.y}`;
  };
  const currentAngle = startAngle + (endAngle - startAngle) * ratio;
  const current = polar(currentAngle);
  const needleBaseLeft = {
    x: cx + 7 * Math.cos(toRad(currentAngle + 90)),
    y: cy + 7 * Math.sin(toRad(currentAngle + 90)),
  };
  const needleBaseRight = {
    x: cx + 7 * Math.cos(toRad(currentAngle - 90)),
    y: cy + 7 * Math.sin(toRad(currentAngle - 90)),
  };
  const displayValue = Number.isInteger(safeValue) ? String(safeValue) : safeValue.toFixed(1);
  const status = highValueIsGood
    ? ratio >= 0.75 ? 'Good' : ratio >= 0.4 ? 'Fair' : 'Weak'
    : ratio >= 0.8 ? 'High' : ratio >= 0.45 ? 'Normal' : 'Low';
  const statusColor = highValueIsGood
    ? ratio >= 0.75 ? '#0f766e' : ratio >= 0.4 ? '#d97706' : '#dc2626'
    : ratio >= 0.8 ? '#dc2626' : ratio >= 0.45 ? '#0f766e' : '#2563eb';
  const segments = highValueIsGood
    ? [
      { from: startAngle, to: startAngle + (endAngle - startAngle) * 0.4, color: '#ef4444' },
      { from: startAngle + (endAngle - startAngle) * 0.4, to: startAngle + (endAngle - startAngle) * 0.75, color: '#f59e0b' },
      { from: startAngle + (endAngle - startAngle) * 0.75, to: endAngle, color: '#22c55e' },
    ]
    : [
      { from: startAngle, to: startAngle + (endAngle - startAngle) * 0.45, color: '#38bdf8' },
      { from: startAngle + (endAngle - startAngle) * 0.45, to: startAngle + (endAngle - startAngle) * 0.8, color: '#22c55e' },
      { from: startAngle + (endAngle - startAngle) * 0.8, to: endAngle, color: '#f97316' },
    ];
  const ticks = Array.from({ length: 6 }, (_, index) => {
    const angle = startAngle + ((endAngle - startAngle) / 5) * index;
    const inner = { x: cx + (r - 13) * Math.cos(toRad(angle)), y: cy + (r - 13) * Math.sin(toRad(angle)) };
    const outer = { x: cx + (r - 3) * Math.cos(toRad(angle)), y: cy + (r - 3) * Math.sin(toRad(angle)) };
    const label = Math.round((safeMax / 5) * index);
    const labelPos = { x: cx + (r + 21) * Math.cos(toRad(angle)), y: cy + (r + 21) * Math.sin(toRad(angle)) + 4 };
    return { inner, outer, label, labelPos };
  });

  return (
    <svg className="professional-speedometer" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} ${displayValue}${unit}`}>
      <defs>
        <filter id={`gauge-shadow-${label.replace(/\W/g, '')}-${size}`} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#0f172a" floodOpacity="0.14" />
        </filter>
      </defs>
      <circle cx={cx} cy={cy} r={r + 28} fill="#f8fbff" stroke="#e2e8f0" strokeWidth={1} />
      <path d={arcPath(startAngle, endAngle)} stroke="#e5edf7" strokeWidth={18} fill="none" strokeLinecap="round" />
      {segments.map((segment) => (
        <path key={`${segment.from}-${segment.to}`} d={arcPath(segment.from, segment.to)} stroke={segment.color} strokeWidth={12} fill="none" strokeLinecap="round" opacity={0.92} />
      ))}
      {ticks.map((tick, index) => (
        <g key={index}>
          <line x1={tick.inner.x} y1={tick.inner.y} x2={tick.outer.x} y2={tick.outer.y} stroke="#64748b" strokeWidth={index === 0 || index === ticks.length - 1 ? 2.2 : 1.4} strokeLinecap="round" />
          <text x={tick.labelPos.x} y={tick.labelPos.y} fontSize={size > 180 ? 10 : 8} textAnchor="middle" fill="#64748b" fontWeight={700}>
            {tick.label}
          </text>
        </g>
      ))}
      <path
        d={`M ${needleBaseLeft.x} ${needleBaseLeft.y} L ${current.x} ${current.y} L ${needleBaseRight.x} ${needleBaseRight.y} Z`}
        fill="#0f172a"
        filter={`url(#gauge-shadow-${label.replace(/\W/g, '')}-${size})`}
      />
      <circle cx={cx} cy={cy} r={12} fill="#0f172a" />
      <circle cx={cx} cy={cy} r={5} fill="#ffffff" />
      <text x={cx} y={size * 0.72} fontSize={size > 180 ? 13 : 10} textAnchor="middle" fill="#64748b" fontWeight={700}>
        {label}
      </text>
      <text x={cx} y={size * 0.84} fontSize={size > 180 ? 32 : 22} textAnchor="middle" fill="#0f172a" fontWeight={800}>
        {displayValue}{unit}
      </text>
      <g>
        <rect x={cx - 31} y={size * 0.88} width={62} height={18} rx={9} fill={statusColor} opacity={0.12} />
        <text x={cx} y={size * 0.88 + 13} fontSize={10} textAnchor="middle" fill={statusColor} fontWeight={800}>
          {status}
        </text>
      </g>
    </svg>
  );
}

// Vertical tank-shaped level indicator (used for V9 water level in feet)
function WaterTankVisual({ value = 0, max = 3.5, width = 150, height = 220, label = '', unit = '' }: { value?: number; max?: number; width?: number; height?: number; label?: string; unit?: string }) {
  const safeMax = max > 0 ? max : 1;
  const safeValue = Math.max(0, Number.isFinite(value) ? value : 0);
  const ratio = Math.max(0, Math.min(1, safeValue / safeMax));
  const capHeight = height * 0.08;
  const wallInset = 6;
  const bodyTop = capHeight + wallInset;
  const bodyHeight = height - bodyTop - wallInset;
  const bodyWidth = width - wallInset * 2;
  const cornerRadius = bodyWidth * 0.14;
  const waterHeight = bodyHeight * ratio;
  const waterTop = bodyTop + (bodyHeight - waterHeight);
  const percent = Math.round(ratio * 100);
  const displayValue = Number.isInteger(safeValue) ? String(safeValue) : safeValue.toFixed(2);
  const status = ratio >= 0.8 ? 'High' : ratio >= 0.3 ? 'Normal' : 'Low';
  const statusColor = ratio >= 0.8 ? '#dc2626' : ratio >= 0.3 ? '#0f766e' : '#2563eb';
  const clipId = `tank-clip-${label.replace(/\W/g, '')}-${width}-${height}`;
  const fillId = `tank-fill-${label.replace(/\W/g, '')}-${width}-${height}`;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <svg className="water-tank-visual" width={width + 78} height={height + 30} viewBox={`-32 0 ${width + 78} ${height + 30}`} role="img" aria-label={`${label} ${displayValue}${unit}`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={wallInset} y={bodyTop} width={bodyWidth} height={bodyHeight} rx={cornerRadius} />
        </clipPath>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="55%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>

      <ellipse cx={wallInset + bodyWidth / 2} cy={capHeight} rx={bodyWidth / 2} ry={capHeight * 0.9} fill="#e0f2fe" stroke="#94a3b8" strokeWidth={1.4} />

      <rect x={wallInset} y={bodyTop} width={bodyWidth} height={bodyHeight} rx={cornerRadius} fill="#f8fbff" stroke="#94a3b8" strokeWidth={1.4} />

      <g clipPath={`url(#${clipId})`}>
        <rect x={wallInset} y={waterTop} width={bodyWidth} height={bodyHeight} fill={`url(#${fillId})`} />
        <path
          d={`M ${wallInset} ${waterTop} q ${bodyWidth * 0.25} -7 ${bodyWidth * 0.5} 0 t ${bodyWidth * 0.5} 0 v 12 h ${-bodyWidth} z`}
          fill="#bae6fd"
          opacity={0.55}
        />
      </g>

      <rect x={wallInset} y={bodyTop} width={bodyWidth} height={bodyHeight} rx={cornerRadius} fill="none" stroke="#94a3b8" strokeWidth={1.4} />

      <text x={wallInset + bodyWidth / 2} y={14} fontSize={12} textAnchor="middle" fill="#1f3f72" fontWeight={800}>
        {label}
      </text>

      {ticks.map((tick) => {
        const y = bodyTop + bodyHeight * (1 - tick);
        return (
          <g key={tick}>
            <line x1={wallInset - 6} y1={y} x2={wallInset} y2={y} stroke="#94a3b8" strokeWidth={1.2} />
            <text x={wallInset - 9} y={y + 3} fontSize={9} textAnchor="end" fill="#64748b" fontWeight={600}>
              {(safeMax * tick).toFixed(safeMax >= 10 ? 0 : 1)}
            </text>
          </g>
        );
      })}

      <text x={wallInset + bodyWidth / 2} y={bodyTop + bodyHeight / 2 - 6} fontSize={width > 130 ? 22 : 17} textAnchor="middle" fill="#0f172a" fontWeight={800}>
        {displayValue}{unit}
      </text>
      <text x={wallInset + bodyWidth / 2} y={bodyTop + bodyHeight / 2 + 16} fontSize={11} textAnchor="middle" fill="#1f3f72" fontWeight={700}>
        {percent}%
      </text>

      <g>
        <rect x={wallInset + bodyWidth / 2 - 31} y={bodyTop + bodyHeight + 6} width={62} height={18} rx={9} fill={statusColor} opacity={0.12} />
        <text x={wallInset + bodyWidth / 2} y={bodyTop + bodyHeight + 19} fontSize={10} textAnchor="middle" fill={statusColor} fontWeight={800}>
          {status}
        </text>
      </g>
    </svg>
  );
}

export default function WaterTankLevelMonitor(): JSX.Element {
  const { hasRole } = useAuth();
  const canManageTankConfigs = hasRole('admin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestReading, setLatestReading] = useState<MeterGraphReading | null>(null);
  const [history, setHistory] = useState<MeterGraphReading[]>([]);
  const [speedometerMax, setSpeedometerMax] = useState<number>(100);

  // Main tank state
  const [mainLoading, setMainLoading] = useState(false);
  const [mainError, setMainError] = useState<string | null>(null);
  const [mainTank, setMainTank] = useState<MainTankReading | null>(null);
  const [mainHistory, setMainHistory] = useState<MainTankReading[]>([]);
  const [activeTab, setActiveTab] = useState<'levels' | 'trends' | 'iot'>('levels');
  const [selectedTank, setSelectedTank] = useState<TankLevelSelection>('both');
  const [selectedMetric, setSelectedMetric] = useState<TankLevelMetric>('feet');
  const [blynkHistoryRange, setBlynkHistoryRange] = useState<BlynkReadingsRange>('6h');
  const [blynkHistory, setBlynkHistory] = useState<BlynkReadingPoint[]>([]);
  const [blynkHistoryLoading, setBlynkHistoryLoading] = useState(true);
  const [blynkHistoryError, setBlynkHistoryError] = useState<string | null>(null);
  const [blynkHistoryRefresh, setBlynkHistoryRefresh] = useState(0);
  const [iotHistoryRange, setIotHistoryRange] = useState<BlynkReadingsRange>('3h');
  const [iotHistory, setIotHistory] = useState<IotTelemetryPoint[]>([]);
  const [iotHistoryLatestReading, setIotHistoryLatestReading] = useState<IotTelemetryPoint | null>(null);
  const [iotTimelineRange, setIotTimelineRange] = useState<BlynkReadingsRange>('1d');
  const [iotTimelineReadings, setIotTimelineReadings] = useState<IotUptimePoint[]>([]);
  const [iotTimelineLoading, setIotTimelineLoading] = useState(false);
  const [iotTimelineError, setIotTimelineError] = useState<string | null>(null);
  const [iotLatestReading, setIotLatestReading] = useState<IotTelemetryPoint | null>(null);
  const [iotLatestReadings, setIotLatestReadings] = useState<IotTelemetryPoint[]>([]);
  const [iotTankConfigs, setIotTankConfigs] = useState<IotDeviceTankConfig[]>([]);
  const [iotTankConfigForm, setIotTankConfigForm] = useState<IotDeviceTankConfig | null>(null);
  const [iotTankConfigLoading, setIotTankConfigLoading] = useState(false);
  const [iotTankConfigError, setIotTankConfigError] = useState<string | null>(null);
  const [iotTankConfigSuccess, setIotTankConfigSuccess] = useState<string | null>(null);
  const [iotDevices, setIotDevices] = useState<string[]>([]);
  const [iotLatestError, setIotLatestError] = useState<string | null>(null);
  const [iotDeviceId, setIotDeviceId] = useState('all');
  const [iotMetric, setIotMetric] = useState<IotTelemetryMetric>('tankPercentage');
  const [iotHistoryLoading, setIotHistoryLoading] = useState(false);
  const [iotHistoryError, setIotHistoryError] = useState<string | null>(null);
  const [iotHistoryRefresh, setIotHistoryRefresh] = useState(0);
  const iotReadingsRequestQueue = useRef<Promise<void>>(Promise.resolve());
  const iotReadingsRequests = useRef(
    new Map<string, ReturnType<typeof apiService.getIotTelemetryReadings>>()
  );
  const iotUptimeRequests = useRef(
    new Map<string, ReturnType<typeof apiService.getIotUptimeReadings>>()
  );

  const enqueueIotRequest = <T,>(request: () => Promise<T>): Promise<T> => {
    const queuedRequest = iotReadingsRequestQueue.current.then(request);
    iotReadingsRequestQueue.current = queuedRequest.then(() => undefined, () => undefined);
    return queuedRequest;
  };

  const getQueuedIotReadings = (range: BlynkReadingsRange, deviceId?: string) => {
    const requestKey = `${range}:${deviceId ?? ''}`;
    const existingRequest = iotReadingsRequests.current.get(requestKey);
    if (existingRequest) {
      return existingRequest;
    }

    const request = enqueueIotRequest(() => apiService.getIotTelemetryReadings(range, deviceId));
    const sharedRequest = request.finally(() => {
      iotReadingsRequests.current.delete(requestKey);
    });
    iotReadingsRequests.current.set(requestKey, sharedRequest);
    return sharedRequest;
  };

  const getQueuedIotUptimeReadings = (range: BlynkReadingsRange, deviceId?: string) => {
    const requestKey = `${range}:${deviceId ?? ''}`;
    const existingRequest = iotUptimeRequests.current.get(requestKey);
    if (existingRequest) {
      return existingRequest;
    }

    const request = enqueueIotRequest(() => apiService.getIotUptimeReadings(range, deviceId));
    const sharedRequest = request.finally(() => {
      iotUptimeRequests.current.delete(requestKey);
    });
    iotUptimeRequests.current.set(requestKey, sharedRequest);
    return sharedRequest;
  };

  const openTankConfiguration = (deviceId: string) => {
    const existingConfig = iotTankConfigs.find((config) => config.deviceId === deviceId);
    setIotTankConfigForm(existingConfig ?? {
      ...DEFAULT_IOT_TANK_CONFIG,
      deviceId,
      displayName: deviceId,
    });
    setIotTankConfigError(null);
    setIotTankConfigSuccess(null);
  };

  const handleTankConfigSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!iotTankConfigForm) {
      return;
    }

    try {
      setIotTankConfigLoading(true);
      setIotTankConfigError(null);
      const { data } = await apiService.saveIotDeviceTankConfig(iotTankConfigForm);
      setIotTankConfigs((configs) => [
        ...configs.filter((config) => config.deviceId !== data.deviceId),
        data,
      ].sort((first, second) => first.displayName.localeCompare(second.displayName)));
      setIotTankConfigForm(null);
      setIotTankConfigSuccess(`Tank mapping saved for ${data.deviceId}.`);
    } catch (error) {
      setIotTankConfigError(error instanceof Error ? error.message : 'Failed to save tank mapping.');
    } finally {
      setIotTankConfigLoading(false);
    }
  };

  const handleRemoveTankConfig = async () => {
    if (!iotTankConfigForm || !window.confirm(`Remove the tank mapping for ${iotTankConfigForm.deviceId}?`)) {
      return;
    }

    try {
      setIotTankConfigLoading(true);
      setIotTankConfigError(null);
      await apiService.deleteIotDeviceTankConfig(iotTankConfigForm.deviceId);
      setIotTankConfigs((configs) => configs.filter((config) => config.deviceId !== iotTankConfigForm.deviceId));
      setIotTankConfigForm(null);
      setIotTankConfigSuccess('Tank mapping removed. The device will use the default dimensions.');
    } catch (error) {
      setIotTankConfigError(error instanceof Error ? error.message : 'Failed to remove tank mapping.');
    } finally {
      setIotTankConfigLoading(false);
    }
  };

  const chartMaxValue = Math.max(
    1,
    ...history.flatMap((p) => [p.v1 ?? 0, p.v2 ?? 0, p.v3 ?? 0, p.v4 ?? 0, p.v6 ?? 0, p.v9 ?? 0]),
    latestReading?.v1 ?? 0,
    latestReading?.v2 ?? 0,
    latestReading?.v3 ?? 0,
    latestReading?.v4 ?? 0,
    latestReading?.v6 ?? 0,
    latestReading?.v9 ?? 0
  );

  const fetchMeterValues = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(BLYNK_API_URL);
      if (!response.ok) throw new Error(`Failed to load Blynk meter values: ${response.status} ${response.statusText}`);

      const text = await response.text();
      const map = parseBlynkResponse(text);

      if (Object.keys(map).length > 0) {
        const reading: MeterGraphReading = {
          timestamp: new Date().toLocaleString(),
          v1: map['V1'] ?? map['1'] ?? undefined,
          v2: map['V2'] ?? map['2'] ?? undefined,
          v3: map['V3'] ?? map['3'] ?? undefined,
          v4: map['V4'] ?? map['4'] ?? undefined,
          v6: map['V6'] ?? map['6'] ?? undefined,
          v9: map['V9'] ?? map['9'] ?? undefined,
        };

        setLatestReading(reading);
        setHistory((prev) => [reading, ...prev].slice(0, 12));
      } else {
        throw new Error('Unexpected Blynk response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Blynk meter values');
      console.error('WaterTankLevelMonitor fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeterValues();
  }, []);

  useEffect(() => {
    // keep default max at least as large as observed data
    const observedMax = Math.max(1, chartMaxValue);
    setSpeedometerMax((cur) => (cur < observedMax ? observedMax : cur));
  }, [chartMaxValue]);

  const fetchMainTankValues = async () => {
    setMainLoading(true);
    setMainError(null);
    try {
      const response = await fetch(MAIN_TANK_API_URL);
      if (!response.ok) throw new Error(`Failed to load Main Tank values: ${response.status} ${response.statusText}`);
      const text = await response.text();
      const map = parseBlynkResponse(text);
      if (Object.keys(map).length > 0) {
        const reading = {
          timestamp: new Date().toLocaleString(),
          v10: map['V10'] ?? map['10'] ?? undefined,
          v14: map['V14'] ?? map['14'] ?? undefined,
          v13: map['V13'] ?? map['13'] ?? undefined,
        };
        setMainTank(reading);
      setMainHistory((prev) => [reading, ...prev].slice(0, 12));
      } else {
        throw new Error('Unexpected Main Tank response format');
      }
    } catch (err) {
      setMainError(err instanceof Error ? err.message : 'Failed to load main tank values');
      console.error('Main tank fetch error:', err);
    } finally {
      setMainLoading(false);
    }
  };

  useEffect(() => {
    fetchMainTankValues();
  }, []);

  useEffect(() => {
    if (activeTab !== 'trends') {
      return;
    }

    let active = true;
    setBlynkHistoryLoading(true);
    setBlynkHistoryError(null);

    apiService.getBlynkReadings(blynkHistoryRange)
      .then(({ data }) => {
        if (active) {
          setBlynkHistory(data.readings);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setBlynkHistoryError(
            loadError instanceof Error ? loadError.message : 'Failed to load Blynk reading history.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setBlynkHistoryLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeTab, blynkHistoryRange, blynkHistoryRefresh]);

  useEffect(() => {
    if (activeTab !== 'iot') {
      return;
    }

    let active = true;
    apiService.getIotDeviceTankConfigs()
      .then(({ data }) => {
        if (active) {
          setIotTankConfigs(data);
          setIotTankConfigError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setIotTankConfigError(
            loadError instanceof Error ? loadError.message : 'Failed to load tank mappings.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'iot' || iotDeviceId === 'all') {
      setIotHistoryLoading(false);
      return;
    }

    let active = true;
    const selectedDeviceId = iotDeviceId === 'all' ? undefined : iotDeviceId;
    setIotHistoryLoading(true);
    setIotHistoryError(null);

    getQueuedIotReadings(iotHistoryRange, selectedDeviceId)
      .then(({ data }) => {
        if (active) {
          setIotHistory(data.readings);
          setIotHistoryLatestReading(data.latestReading);
          setIotLatestReading(data.latestReading);
          setIotLatestReadings((current) => mergeLatestDeviceReadings(current, data.latestReadings));
          setIotDevices(data.devices);
          setIotLatestError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setIotHistoryError(
            loadError instanceof Error ? loadError.message : 'Failed to load IoT telemetry history.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setIotHistoryLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeTab, iotHistoryRange, iotDeviceId, iotHistoryRefresh]);

  useEffect(() => {
    if (activeTab !== 'iot' || iotDeviceId === 'all') {
      setIotTimelineReadings([]);
      setIotTimelineLoading(false);
      return;
    }

    let active = true;
    setIotTimelineLoading(true);
    setIotTimelineError(null);

    getQueuedIotUptimeReadings(iotTimelineRange, iotDeviceId)
      .then(({ data }) => {
        if (active) {
          setIotTimelineReadings(data.readings);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setIotTimelineError(
            loadError instanceof Error ? loadError.message : 'Failed to load device uptime timeline.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setIotTimelineLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeTab, iotTimelineRange, iotDeviceId]);

  useEffect(() => {
    if (activeTab !== 'iot') {
      return;
    }

    let active = true;
    let requestInFlight = false;
    const refreshLatestReading = () => {
      if (requestInFlight) {
        return;
      }

      requestInFlight = true;
      apiService.getLatestIotTelemetry(iotDeviceId === 'all' ? undefined : iotDeviceId)
        .then(({ data }) => {
          if (active) {
            setIotLatestReading(data.latestReading);
            setIotLatestReadings((current) => iotDeviceId === 'all'
              ? data.latestReadings
              : mergeLatestDeviceReadings(current, data.latestReadings));
            setIotDevices(data.devices);
            setIotLatestError(null);
          }
        })
        .catch((loadError: unknown) => {
          if (active) {
            setIotLatestError(
              loadError instanceof Error ? loadError.message : 'Failed to refresh latest IoT telemetry.'
            );
          }
        })
        .finally(() => {
          requestInFlight = false;
        });
    };

    refreshLatestReading();
    const refreshTimer = window.setInterval(refreshLatestReading, 5000);

    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [activeTab, iotDeviceId]);

  const iotDashboardDevice = iotDeviceId === 'all'
    ? 'All devices'
    : iotDeviceId;
  const selectedIotReading = iotDeviceId === 'all'
    ? iotLatestReading
    : (iotLatestReading?.deviceId === iotDeviceId ? iotLatestReading : null)
      ?? iotLatestReadings.find((reading) => reading.deviceId === iotDeviceId)
      ?? null;
  const iotLatestDeviceTime = selectedIotReading ? new Date(selectedIotReading.timestamp) : null;

  return (
    <div className="water-tank-monitor-container">
      <div className="water-tank-monitor-tabs" role="group" aria-label="Tank monitor view">
        <button
          type="button"
          className={`water-tank-monitor-tab${activeTab === 'levels' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'levels'}
          onClick={() => setActiveTab('levels')}
        >
          Live Water Levels
        </button>
        <button
          type="button"
          className={`water-tank-monitor-tab${activeTab === 'trends' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'trends'}
          onClick={() => setActiveTab('trends')}
        >
          Water Trends
        </button>
        <button
          type="button"
          className={`water-tank-monitor-tab${activeTab === 'iot' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'iot'}
          onClick={() => setActiveTab('iot')}
        >
          IOT Monitoring
        </button>
      </div>

      {activeTab === 'iot' && (
        <section className="iot-monitor-view" aria-label="IoT telemetry monitoring">
          <header className="iot-dashboard-header">
            <div>
              <div className="iot-dashboard-title">
                <span aria-hidden="true">💧</span>
                <h2>Smart Tank Monitor</h2>
              </div>
              <p>IoT Water Management · {iotDashboardDevice}</p>
            </div>
            <div className="iot-device-header-meta">
              <span className={`iot-device-status${selectedIotReading ? ' is-live' : ''}`}>
                <span aria-hidden="true" />
                {selectedIotReading ? 'Data Available' : 'Waiting for Telemetry'}
              </span>
              {selectedIotReading && (
                <time className="iot-device-timestamp" dateTime={selectedIotReading.timestamp}>
                  <AnalogClock timestamp={selectedIotReading.timestamp} />
                  <span className="iot-device-time-copy">
                    <span className="iot-device-time-label">Latest device time</span>
                    <strong>
                      {iotLatestDeviceTime?.toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </strong>
                    <small>
                      {iotLatestDeviceTime?.toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </small>
                  </span>
                </time>
              )}
            </div>
          </header>

          <div className="iot-device-select-row">
            <label htmlFor="iot-selected-device">Selected device</label>
            <select
              id="iot-selected-device"
              value={iotDeviceId}
              onChange={(event) => {
                const selectedDeviceId = event.currentTarget.value;
                setIotDeviceId(selectedDeviceId);
              }}
            >
              <option value="all">All devices</option>
              {iotDevices.map((device) => <option value={device} key={device}>{device}</option>)}
            </select>
            {canManageTankConfigs && (
              <button type="button" className="iot-config-button" onClick={() => openTankConfiguration('')}>
                Add device mapping
              </button>
            )}
          </div>

          {iotTankConfigError && <div className="message error" role="alert">{iotTankConfigError}</div>}
          {iotTankConfigSuccess && <div className="message success" role="status">{iotTankConfigSuccess}</div>}
          {canManageTankConfigs && iotTankConfigForm && (
            <form className="iot-tank-config-form" onSubmit={handleTankConfigSubmit}>
              <div className="iot-tank-config-heading">
                <div>
                  <span className="main-tank-global-eyebrow">DEVICE SETUP</span>
                  <h3>Tank mapping</h3>
                  <p>Configure how this device’s water readings map to its tank. Water level is treated as depth from the tank bottom.</p>
                </div>
                <button
                  type="button"
                  className="iot-config-close"
                  onClick={() => setIotTankConfigForm(null)}
                  aria-label="Close tank configuration"
                >
                  ×
                </button>
              </div>
              <div className="iot-tank-config-fields">
                <label>
                  Device ID
                  <input
                    value={iotTankConfigForm.deviceId}
                    onChange={(event) => setIotTankConfigForm({ ...iotTankConfigForm, deviceId: event.currentTarget.value })}
                    list="iot-device-id-options"
                    maxLength={100}
                    required
                    readOnly={iotTankConfigs.some((config) => config.deviceId === iotTankConfigForm.deviceId)}
                  />
                  <datalist id="iot-device-id-options">
                    {iotDevices.map((knownDeviceId) => <option value={knownDeviceId} key={knownDeviceId} />)}
                  </datalist>
                </label>
                <label>
                  Display name
                  <input
                    value={iotTankConfigForm.displayName}
                    onChange={(event) => setIotTankConfigForm({ ...iotTankConfigForm, displayName: event.currentTarget.value })}
                    maxLength={100}
                    required
                  />
                </label>
                <label>
                  Tank shape
                  <select
                    value={iotTankConfigForm.tankShape}
                    onChange={(event) => {
                      const selectedShape = event.currentTarget.value;
                      if (selectedShape === 'rectangular' || selectedShape === 'cylindrical') {
                        setIotTankConfigForm({ ...iotTankConfigForm, tankShape: selectedShape });
                      }
                    }}
                  >
                    <option value="rectangular">Rectangular</option>
                    <option value="cylindrical">Cylindrical</option>
                  </select>
                </label>
                {iotTankConfigForm.tankShape === 'rectangular' ? (
                  <>
                    <label>
                      Length (cm)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={iotTankConfigForm.lengthCm ?? ''}
                        onChange={(event) => setIotTankConfigForm({
                          ...iotTankConfigForm,
                          lengthCm: event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                        })}
                        required
                      />
                    </label>
                    <label>
                      Width (cm)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={iotTankConfigForm.widthCm ?? ''}
                        onChange={(event) => setIotTankConfigForm({
                          ...iotTankConfigForm,
                          widthCm: event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                        })}
                        required
                      />
                    </label>
                  </>
                ) : (
                  <label>
                    Diameter (cm)
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={iotTankConfigForm.diameterCm ?? ''}
                      onChange={(event) => setIotTankConfigForm({
                        ...iotTankConfigForm,
                        diameterCm: event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                      })}
                      required
                    />
                  </label>
                )}
                <label>
                  Tank height (cm)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={iotTankConfigForm.heightCm}
                    onChange={(event) => setIotTankConfigForm({
                      ...iotTankConfigForm,
                      heightCm: event.currentTarget.value === '' ? 0 : Number(event.currentTarget.value),
                    })}
                    required
                  />
                </label>
                <label>
                  Sensor mounting height (cm)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={iotTankConfigForm.sensorHeightCm ?? ''}
                    onChange={(event) => setIotTankConfigForm({
                      ...iotTankConfigForm,
                      sensorHeightCm: event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                    })}
                  />
                </label>
                <label>
                  Capacity override (litres)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={iotTankConfigForm.capacityLitres ?? ''}
                    onChange={(event) => setIotTankConfigForm({
                      ...iotTankConfigForm,
                      capacityLitres: event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                    })}
                  />
                  <small>Leave blank to calculate capacity from the tank shape and dimensions.</small>
                </label>
              </div>
              <div className="iot-tank-config-actions">
                {iotTankConfigs.some((config) => config.deviceId === iotTankConfigForm.deviceId) && (
                  <button
                    type="button"
                    className="iot-config-remove"
                    onClick={handleRemoveTankConfig}
                    disabled={iotTankConfigLoading}
                  >
                    Remove mapping
                  </button>
                )}
                <button type="button" className="iot-config-cancel" onClick={() => setIotTankConfigForm(null)}>
                  Cancel
                </button>
                <button type="submit" className="iot-config-save" disabled={iotTankConfigLoading}>
                  {iotTankConfigLoading ? 'Saving…' : 'Save tank mapping'}
                </button>
              </div>
            </form>
          )}

          {iotHistoryError && <div className="message error" role="alert">{iotHistoryError}</div>}
          {iotLatestError && <div className="message error" role="alert">{iotLatestError}</div>}

          <IotTelemetryDashboard
            reading={selectedIotReading}
            latestReadings={iotLatestReadings}
            tankConfigs={iotTankConfigs}
            canManageTankConfigs={canManageTankConfigs}
            onConfigureTank={openTankConfiguration}
            timelineReadings={iotTimelineReadings}
            timelineRange={iotTimelineRange}
            timelineLoading={iotTimelineLoading}
            timelineError={iotTimelineError}
            deviceId={iotDeviceId}
            onTimelineRangeChange={setIotTimelineRange}
          />

          {iotDeviceId !== 'all' && (
            <section className="iot-history-panel" aria-label="Historical IoT telemetry">
            <div className="iot-history-heading">
              <div>
                <span className="main-tank-global-eyebrow">Historical sensor data</span>
                <h3>Telemetry Trends</h3>
              </div>
              <div className="iot-history-controls">
                <label className="blynk-series-control">
                  <span>Measure</span>
                  <select
                    value={iotMetric}
                    onChange={(event) => {
                      const selectedMetric = IOT_TELEMETRY_METRICS.find((metric) => metric.value === event.currentTarget.value);
                      if (selectedMetric) {
                        setIotMetric(selectedMetric.value);
                      }
                    }}
                  >
                    {IOT_TELEMETRY_METRICS.map((metric) => (
                      <option value={metric.value} key={metric.value}>
                        {metric.label}{metric.unit ? ` (${metric.unit})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="graph-refresh-btn"
                  type="button"
                  onClick={() => setIotHistoryRefresh((refresh) => refresh + 1)}
                  disabled={iotHistoryLoading}
                >
                  {iotHistoryLoading ? 'Loading…' : 'Refresh history'}
                </button>
              </div>
            </div>
            <div className="iot-history-range-row">
              <span>Time range</span>
              <IotHistoryRangeControls
                range={iotHistoryRange}
                onRangeChange={setIotHistoryRange}
                options={IOT_HISTORY_RANGES}
              />
            </div>
            {iotHistoryLoading ? (
              <LoadingSpinner text="Loading IoT telemetry history" />
            ) : (
              <IotTelemetryHistoryChart
                readings={iotHistory}
                latestReading={iotHistoryLatestReading}
                range={iotHistoryRange}
                deviceId={iotDeviceId}
                metric={iotMetric}
              />
            )}
            </section>
          )}
        </section>
      )}

      {activeTab === 'trends' && (
        <section className="blynk-history-panel blynk-history-fullscreen" aria-label="Tank level trends">
          <div className="blynk-history-header">
            <div>
              <span className="main-tank-global-eyebrow">Historical sensor data</span>
              <h2>Main Tank &amp; Sintex Levels</h2>
              <p>Select percentage or height in feet to view its trend from the Blynk readings table.</p>
            </div>
            <div className="blynk-history-controls">
              <label className="blynk-series-control">
                <span>Tank</span>
                <select
                  value={selectedTank}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === 'both' || value === 'mainTank' || value === 'sintex') {
                      setSelectedTank(value);
                    }
                  }}
                >
                  <option value="both">Both tanks</option>
                  <option value="mainTank">Main Tank</option>
                  <option value="sintex">Sintex Tank</option>
                </select>
              </label>
              <label className="blynk-series-control">
                <span>Measure</span>
                <select
                  value={selectedMetric}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === 'percentage' || value === 'feet') {
                      setSelectedMetric(value);
                    }
                  }}
                >
                  <option value="percentage">Level (%)</option>
                  <option value="feet">Height (ft)</option>
                </select>
              </label>
              <button
                className="graph-refresh-btn"
                type="button"
                onClick={() => setBlynkHistoryRefresh((refresh) => refresh + 1)}
                disabled={blynkHistoryLoading}
              >
                {blynkHistoryLoading ? 'Loading…' : 'Refresh history'}
              </button>
            </div>
          </div>
          <div className="blynk-history-ranges" role="group" aria-label="History time range">
            {BLYNK_HISTORY_RANGES.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`blynk-history-range${blynkHistoryRange === option.value ? ' is-active' : ''}`}
                aria-pressed={blynkHistoryRange === option.value}
                onClick={() => setBlynkHistoryRange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          {blynkHistoryError && <div className="message error" role="alert">{blynkHistoryError}</div>}
          {blynkHistoryLoading ? (
            <LoadingSpinner text="Loading Blynk reading history" />
          ) : (
            <TankLevelHistoryChart
              readings={blynkHistory}
              range={blynkHistoryRange}
              selectedTank={selectedTank}
              metric={selectedMetric}
            />
          )}
          {!blynkHistoryLoading && !blynkHistoryError && (
            <section className="blynk-other-pin-section" aria-label="Other Blynk pin trends">
              <div className="blynk-other-pin-heading">
                <h3>Other Pin Trends</h3>
                <p>Additional readings recorded in the selected time range.</p>
              </div>
              <div className="blynk-other-pin-grid">
                {OTHER_PIN_SERIES.map((series) => (
                  <article className="blynk-other-pin-card" key={`${series.deviceId}-${series.pinName}`}>
                    <h4>{series.label}{series.unit ? ` (${series.unit})` : ''}</h4>
                    <OtherPinHistoryChart
                      readings={blynkHistory}
                      range={blynkHistoryRange}
                      series={series}
                    />
                  </article>
                ))}
              </div>
            </section>
          )}
        </section>
      )}

      {activeTab === 'levels' && (
        <div className="water-tank-levels-view">
          <section className="main-tank-global-section" aria-label="Tank overview">
            <div className="main-tank-global-heading">
              <div>
                <span className="main-tank-global-eyebrow">Live water levels</span>
                <h2>Tank Overview</h2>
              </div>
              <span className="main-tank-global-status"><span aria-hidden="true" />Live readings</span>
            </div>
            <div className="main-tank-gauge-corner">
              <div className="v4-gauge-card">
                <Speedometer
                  value={mainTank?.v10 ?? 0}
                  max={100}
                  size={210}
                  label="Main Tank %"
                />
              </div>
              <div className="v4-gauge-card">
                <Speedometer
                  value={latestReading?.v4 ?? 0}
                  max={100}
                  size={210}
                  label="Sintex %"
                />
              </div>
              <div className="tank-visual-card">
                <WaterTankVisual
                  value={mainTank?.v14 ?? 0}
                  max={3}
                  width={165}
                  height={245}
                  label="Cement Tank"
                  unit=" ft"
                />
              </div>
              <div className="tank-visual-card">
                <WaterTankVisual
                  value={latestReading?.v9 ?? 0}
                  max={3.5}
                  width={165}
                  height={245}
                  label="Sintex Tank"
                  unit=" ft"
                />
              </div>
            </div>
          </section>

          <div className="water-tank-monitor-panel">
        <div className="water-tank-monitor-header">
          <div className="water-tank-monitor-header-title">
            <span className="water-tank-monitor-icon" aria-hidden="true">💧</span>
            <div>
              <h2>Sintex Tank Monitor</h2>
              <p>Live tank reading values from Blynk pins V1, V2, V3, V4 and V6.</p>
            </div>
          </div>
          <div className="water-tank-monitor-toolbar">
            <label>Gauge max</label>
            <input
              type="number"
              min={1}
              value={speedometerMax}
              onChange={(e) => setSpeedometerMax(Math.max(1, Number(e.target.value) || 1))}
            />
            <button className="graph-refresh-btn" onClick={fetchMeterValues}>{loading ? 'Refreshing…' : 'Refresh Data'}</button>
          </div>
        </div>

        {error && <div className="message error">{error}</div>}

        {loading && !latestReading ? (
          <LoadingSpinner text="Loading water tank values" />
        ) : (
          <>
            <div className="meter-graph-summary">
              <div className="meter-graph-summary-card"><div className="summary-title">V1 (cm)</div><div className="summary-value">{formatPinValue('V1', latestReading?.v1 ?? null)}</div><div className="summary-meta">{latestReading?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">V2 (L)</div><div className="summary-value">{formatPinValue('V2', latestReading?.v2 ?? null)}</div><div className="summary-meta">{latestReading?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">V3 (L)</div><div className="summary-value">{formatPinValue('V3', latestReading?.v3 ?? null)}</div><div className="summary-meta">{latestReading?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">Sintex (%)</div><div className="summary-value">{formatPinValue('V4', latestReading?.v4 ?? null)}</div><div className="summary-meta">{latestReading?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">V6 (uptime)</div><div className="summary-value">{formatPinValue('V6', latestReading?.v6 ?? null)}</div><div className="summary-meta">{latestReading?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">V9 (ft)</div><div className="summary-value">{formatPinValue('V9', latestReading?.v9 ?? null)}</div><div className="summary-meta">{latestReading?.timestamp ?? 'N/A'}</div></div>
            </div>

            <div className="speedometer-grid">
              {[
                {k: 'V1', v: latestReading?.v1, max: 100, label: 'V1 (cm)', size: 160},
                {k: 'V2', v: latestReading?.v2, max: 1000, label: 'Consumed Ltrs', size: 160},
                {k: 'V3', v: latestReading?.v3, max: 1000, label: 'V3 (L)', size: 160},
                {k: 'V6', v: latestReading?.v6, max: speedometerMax || chartMaxValue || 100, label: 'V6 (ms)', size: 160},
              ].map((it) => (
                <div key={it.k} className="speedometer-card">
                  <Speedometer
                    value={it.v ?? 0}
                    max={it.max}
                    size={it.size}
                    label={it.label}
                  />
                </div>
              ))}
            </div>

            {history.length > 0 && (
              <div className="meter-graph-history">
                <div className="history-header">Recent History</div>
                <div className="meter-graph-history-list">
                  {history.map((point) => (
                    <div key={point.timestamp} className="meter-graph-history-item">
                      <div className="history-label">{point.timestamp}</div>
                      <div className="history-values">
                        <span>V1: {formatPinValue('V1', point.v1)}</span>
                        <span>V2: {formatPinValue('V2', point.v2)}</span>
                        <span>V3: {formatPinValue('V3', point.v3)}</span>
                        <span>V4: {formatPinValue('V4', point.v4)}</span>
                        <span>V6: {formatPinValue('V6', point.v6)}</span>
                        <span>V9: {formatPinValue('V9', point.v9)}</span>
                      </div>
                      <div className="history-ratio">Max {Math.max(point.v1||0, point.v2||0, point.v3||0, point.v4||0, point.v6||0, point.v9||0)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="main-tank-panel">
        <div className="main-tank-header">
          <div className="water-tank-monitor-header-title">
            <span className="water-tank-monitor-icon" aria-hidden="true">🛢️</span>
            <div>
              <h2>Main Tank</h2>
              <p>Live tank reading values from Blynk pins V10, V14 and V13.</p>
            </div>
          </div>
          <div className="main-tank-header-right">
            <div className="water-tank-monitor-toolbar">
              <button className="graph-refresh-btn" onClick={fetchMainTankValues}>{mainLoading ? 'Refreshing…' : 'Refresh Main Tank'}</button>
            </div>
          </div>
        </div>

        {mainError && <div className="message error">{mainError}</div>}

        {mainLoading && !mainTank ? (
          <LoadingSpinner text="Loading main tank values" />
        ) : (
          <>
            <div className="meter-graph-summary">
              <div className="meter-graph-summary-card"><div className="summary-title">V10 (%)</div><div className="summary-value">{formatPinValue('V10', mainTank?.v10 ?? null)}</div><div className="summary-meta">{mainTank?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">V14 (ft)</div><div className="summary-value">{formatPinValue('V14', mainTank?.v14 ?? null)}</div><div className="summary-meta">{mainTank?.timestamp ?? 'N/A'}</div></div>
              <div className="meter-graph-summary-card"><div className="summary-title">V13</div><div className="summary-value">{formatPinValue('V13', mainTank?.v13 ?? null)}</div><div className="summary-meta">{mainTank?.timestamp ?? 'N/A'}</div></div>
            </div>

            {mainHistory.length > 0 && (
              <div className="meter-graph-history">
                <div className="history-header">Main Tank History</div>
                <div className="meter-graph-history-list">
                  {mainHistory.map((point) => (
                    <div key={point.timestamp} className="meter-graph-history-item">
                      <div className="history-label">{point.timestamp}</div>
                      <div className="history-values">
                        <span>V10: {formatPinValue('V10', point.v10 ?? null)}</span>
                        <span>V14: {formatPinValue('V14', point.v14 ?? null)}</span>
                        <span>V13: {formatPinValue('V13', point.v13 ?? null)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
        </div>
      )}
    </div>
  );
}
