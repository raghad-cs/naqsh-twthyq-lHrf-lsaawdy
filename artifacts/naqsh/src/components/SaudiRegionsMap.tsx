import { useEffect, useMemo, useState } from "react";
import type { NaqshRegion } from "@workspace/api-client-react";

type Position = [number, number, ...number[]];
type PolygonCoordinates = Position[][];
type Geometry =
  | { type: "Polygon"; coordinates: PolygonCoordinates }
  | { type: "MultiPolygon"; coordinates: PolygonCoordinates[] };
type MapFeature = { properties: { shapeName: string }; geometry: Geometry };
type FeatureCollection = { type: "FeatureCollection"; features: MapFeature[] };

const REGION_SLUG_BY_SHAPE: Record<string, string> = {
  "Riyadh Region": "riyadh",
  "Makkah Region": "makkah",
  "Al Madinah Region": "madinah",
  "Al-Qassim Region": "qassim",
  "Eastern Region": "eastern",
  "Asir Region": "asir",
  "'Asir Region": "asir",
  "Tabuk Region": "tabuk",
  "Hayel Region": "hail",
  "Northern Borders Region": "northern-borders",
  "Jazan Region": "jazan",
  "Najran Region": "najran",
  "Al Bahah Region": "al-bahah",
  "Al Jawf Region": "al-jawf",
};

const MAP_WIDTH = 620;
const MAP_HEIGHT = 520;
const MAP_PADDING = 24;

function ringsOf(geometry: Geometry): PolygonCoordinates[] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function allPositions(features: MapFeature[]) {
  return features.flatMap((feature) =>
    ringsOf(feature.geometry).flatMap((polygon) => polygon.flat()),
  );
}

function createProjector(features: MapFeature[]) {
  const positions = allPositions(features);
  const meanLatitude =
    positions.reduce((sum, position) => sum + position[1], 0) /
    Math.max(positions.length, 1);
  const longitudeScale = Math.cos((meanLatitude * Math.PI) / 180);
  const projected = positions.map(([longitude, latitude]) => [
    longitude * longitudeScale,
    latitude,
  ]);
  const minX = Math.min(...projected.map(([x]) => x));
  const maxX = Math.max(...projected.map(([x]) => x));
  const minY = Math.min(...projected.map(([, y]) => y));
  const maxY = Math.max(...projected.map(([, y]) => y));
  const scale = Math.min(
    (MAP_WIDTH - MAP_PADDING * 2) / (maxX - minX),
    (MAP_HEIGHT - MAP_PADDING * 2) / (maxY - minY),
  );
  const drawnWidth = (maxX - minX) * scale;
  const drawnHeight = (maxY - minY) * scale;
  const offsetX = (MAP_WIDTH - drawnWidth) / 2;
  const offsetY = (MAP_HEIGHT - drawnHeight) / 2;

  return (position: Position) => {
    const x = position[0] * longitudeScale;
    const y = position[1];
    return [
      offsetX + (x - minX) * scale,
      offsetY + (maxY - y) * scale,
    ] as const;
  };
}

function featurePath(feature: MapFeature, project: (position: Position) => readonly [number, number]) {
  return ringsOf(feature.geometry)
    .flatMap((polygon) =>
      polygon.map((ring) => {
        const points = ring.map(project);
        return points
          .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
          .join(" ") + " Z";
      }),
    )
    .join(" ");
}

export function SaudiRegionsMap({
  regions,
  selectedRegion,
  onSelect,
}: {
  regions: NaqshRegion[];
  selectedRegion: string;
  onSelect: (slug: string) => void;
}) {
  const [collection, setCollection] = useState<FeatureCollection | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [hoveredSlug, setHoveredSlug] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    void fetch(`${import.meta.env.BASE_URL}data/saudi-adm1.geojson`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("map-data-unavailable");
        return response.json() as Promise<FeatureCollection>;
      })
      .then((data) => {
        if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
          throw new Error("invalid-map-data");
        }
        setCollection(data);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLoadError(true);
      });
    return () => controller.abort();
  }, [retryCount]);

  const regionBySlug = useMemo(
    () => new Map(regions.map((region) => [region.slug, region])),
    [regions],
  );
  const mapFeatures = useMemo(
    () =>
      (collection?.features ?? []).flatMap((feature) => {
        const slug = REGION_SLUG_BY_SHAPE[feature.properties.shapeName];
        const region = slug ? regionBySlug.get(slug) : undefined;
        return region ? [{ feature, slug, name: region.name }] : [];
      }),
    [collection, regionBySlug],
  );
  const paths = useMemo(() => {
    if (!collection?.features.length) return [];
    const project = createProjector(collection.features);
    return mapFeatures.map(({ feature, slug, name }) => ({
      slug,
      name,
      path: featurePath(feature, project),
    }));
  }, [collection, mapFeatures]);
  const activeRegion =
    regions.find((region) => region.slug === (hoveredSlug || selectedRegion)) ?? null;

  if (loadError) {
    return (
      <div className="map-error" role="status" data-testid="status-map-unavailable">
        <p>تعذّر تحميل حدود المناطق. يمكنك اختيار المنطقة من القائمة.</p>
        <button
          className="button-quiet"
          type="button"
          onClick={() => setRetryCount((count) => count + 1)}
          data-testid="button-retry-region-map"
        >
          إعادة تحميل الخريطة
        </button>
      </div>
    );
  }

  if (!collection) {
    return (
      <div className="map-loading" role="status" data-testid="status-map-loading">
        جارٍ تحميل حدود المناطق…
      </div>
    );
  }

  return (
    <div className="saudi-map-wrap">
      <svg
        className="saudi-map"
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        role="group"
        aria-label="خريطة مناطق المملكة العربية السعودية"
        data-testid="map-saudi-regions"
      >
        {paths.map(({ slug, name, path }) => (
          <g
            key={slug}
            className={`saudi-region-shape${selectedRegion === slug ? " selected" : ""}${hoveredSlug === slug ? " hovered" : ""}`}
            role="button"
            tabIndex={0}
            aria-label={`منطقة ${name}`}
            aria-pressed={selectedRegion === slug}
            onClick={() => onSelect(slug)}
            onMouseEnter={() => setHoveredSlug(slug)}
            onMouseLeave={() => setHoveredSlug("")}
            onFocus={() => setHoveredSlug(slug)}
            onBlur={() => setHoveredSlug("")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(slug);
              }
            }}
            data-testid={`map-region-${slug}`}
          >
            <title>{name}</title>
            <path d={path} />
          </g>
        ))}
      </svg>
      <p className="map-selected-region" role="status" data-testid="status-map-selected-region">
        {activeRegion ? `المنطقة: ${activeRegion.name}` : "اختر منطقة على الخريطة"}
      </p>
    </div>
  );
}
