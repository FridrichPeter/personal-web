# synthetic-city

> **SYNTHETIC DATA.** Everything in this folder is original and fictional. The "city" is not a real
> place: it lies in open water near lon 3.00 / lat 0.00. Do not use these files for anything other
> than learning, testing and teaching.

A compact set of GIS fixtures for **The Geospatial Metro**: a small street network with buildings,
parks and transit stops, in a *valid* version and in a *defective* version that carries a known,
counted set of data-quality problems. Because every defect count is fixed, learners can check their
own QA workflow against `expected-qa.json`.

## Study extent

| | |
|---|---|
| Fictional location | open ocean, about lon 3.00 / lat 0.00 |
| Bounding box (EPSG:4326) | min lon 2.9865, min lat -0.009, max lon 3.0135, max lat 0.009 |
| Size | about 3006 m east-west by 1990 m north-south (roughly 3 km x 2 km) |
| Same box in EPSG:32631 | easting 498497 to 501503, northing -995 to 995 (rounded to whole metres) |

All valid features lie inside this box. The "outside the extent" check in the stop defects refers to it.

## Coordinate reference systems

- **GeoJSON files:** WGS 84, EPSG:4326, longitude/latitude in degrees, six decimal places (about 0.1 m),
  structured per RFC 7946. There is deliberately no `crs` member (RFC 7946 removed it); the CRS is
  stated here and in each file's `description`.
- **Projected CRS for exercises:** EPSG:32631 (WGS 84 / UTM zone 31N). The area sits on the zone's
  central meridian (3 degrees E), so distortion is negligible and metre-based distances,
  buffers and areas are straightforward.
- **`crs-samples/`:** the same 12 valid stops in both CRS, for practising reprojection.

## Folder layout

```
synthetic-city/
  README.md                       this file
  LICENSE-NOTICE.md               authoring statement; license: CC BY 4.0
  expected-qa.json                machine-readable defect counts (see below)
  valid/
    buildings.geojson             60 Polygons
    roads.geojson                 36 LineStrings, one connected network
    parks.geojson                 6 Polygons
    transit_stops.geojson         12 Points
  defective/
    buildings_defects.geojson     the 60 buildings plus 3 extra rows, with injected defects (63 features)
    roads_defects.geojson         the 36 roads with injected defects (36 features)
    transit_stops_defects.geojson the 12 stops with injected defects (12 features)
  crs-samples/
    stops_lonlat.csv              stop_id,lon,lat
    stops_utm31n.csv              stop_id,easting,northing  (EPSG:32631)
```

Every GeoJSON file is a FeatureCollection with the foreign members `"name"`, `"synthetic": true` and
`"description"`.

## Schemas

### `valid/buildings.geojson` (60 Polygons)

| Field | Type | Notes |
|---|---|---|
| `building_id` | string | unique, `B001` to `B060` |
| `use` | string | `residential`, `commercial`, `industrial` or `public` |
| `levels` | integer | 1 or more |

Footprints are axis-aligned rectangles, deliberately simple and well separated. Exterior rings are
counter-clockwise (right-hand rule).

### `valid/roads.geojson` (36 LineStrings)

| Field | Type | Notes |
|---|---|---|
| `road_id` | string | unique, `R001` to `R036` |
| `name` | string | fictional street name; long streets are split at junctions, so names repeat |
| `class` | string | `primary`, `secondary`, `residential` or `path` |
| `oneway` | boolean | when true, the digitised direction is the permitted direction |
| `speed_kph` | integer | nominal speed: primary 50, secondary 40, residential 30, path 10 |

Roads meet only at shared end points (nodes). Every node joins at least three roads, so the valid
network has no dead ends, no crossings without a node, and forms a single connected component.

### `valid/parks.geojson` (6 Polygons)

| Field | Type | Notes |
|---|---|---|
| `park_id` | string | unique, `P01` to `P06` |
| `name` | string | fictional name |

### `valid/transit_stops.geojson` (12 Points)

| Field | Type | Notes |
|---|---|---|
| `stop_id` | string | unique, `S01` to `S12` |
| `name` | string | fictional stop name |
| `mode` | string | `bus` or `tram` |

Stops sit on road centre lines (within rounding, about 0.1 m). Tram stops `S01` to `S05` are on the
primary east-west avenue.

### `crs-samples/`

`stops_lonlat.csv` has `stop_id,lon,lat` (6 decimals); `stops_utm31n.csv` has
`stop_id,easting,northing` (EPSG:32631, 2 decimals). Both list S01 to S12 in the same order.

## The defective files and their exact counts

Defects are injected into copies of the valid data. Each defect lands on a different feature, so
counts do not interfere with one another. `expected-qa.json` repeats this table in machine-readable form.

| Check | File | Defect | Count | How it is counted |
|---|---|---|---|---|
| BLD-01 | `buildings_defects.geojson` | invalid geometry | 4 | polygons whose ring crosses itself (bow-tie) |
| BLD-02 | `buildings_defects.geojson` | duplicated `building_id` | 3 | `building_id` values used by more than one row; 3 extra rows with new footprints re-use existing IDs |
| BLD-03 | `buildings_defects.geojson` | NULL or missing `use` | 5 | 3 explicit `null`, 2 with the attribute absent |
| BLD-04 | `buildings_defects.geojson` | `levels` is zero or negative | 2 | `levels <= 0` |
| BLD-05 | `buildings_defects.geojson` | overlaps another building by more than 50 % of its own area | 2 | two small footprints placed inside neighbouring buildings |
| RD-01 | `roads_defects.geojson` | zero-length line | 2 | all vertices identical |
| RD-02 | `roads_defects.geojson` | dangling end point that undershoots another road by less than 1 m | 3 | an end point that does not touch any other road but lies 0 to 1 m from one (here about 0.6 m) |
| RD-03 | `roads_defects.geojson` | geometrically duplicated road | 2 | number of redundant copies = number of duplicate groups (each copy repeats the geometry of a neighbouring road, one in reversed direction); 4 features are involved |
| RD-04 | `roads_defects.geojson` | `class` outside the allowed list | 1 | value `tertiary` is not one of the four allowed classes |
| STP-01 | `transit_stops_defects.geojson` | outside the study extent | 2 | longitude and latitude swapped (`S04`, `S09`) |
| STP-02 | `transit_stops_defects.geojson` | duplicated `stop_id` | 1 | `S12` was re-labelled `S07`, so `S07` appears twice and `S12` is absent |

Notes for learners:

- The buildings defect file has 63 features (60 original rows plus 3 duplicate-ID rows); the roads
  file has 36 and the stops file has 12.
- Self-intersecting buildings are excluded when you measure overlaps (their area is not meaningful).
- Counting definitions matter. For example, if you count *all features that share a geometry with another
  road* you get 4 (two pairs), not 2; the check counts redundant copies.

## Intended exercises

- Reproject the stops between EPSG:4326 and EPSG:32631 and compare your result with `crs-samples/`.
- Validate geometries, find the four bow-tie polygons, and decide how to repair them.
- Find duplicated identifiers and decide which row to keep.
- Profile attributes: find missing values and out-of-range numbers.
- Detect overlapping polygons with an area-ratio rule instead of a plain "intersects" test.
- Build a topology check for the road network: zero-length lines, near-miss end points (snapping with a
  tolerance), geometric duplicates, domain violations on `class`.
- Treat the valid road file as a graph: test connectivity, compute the shortest route between two stops,
  respect `oneway`.
- Summarise buildings by `use`, park area per square kilometre, stops per road class.
- Build a repeatable validation script that reproduces the counts in `expected-qa.json`.

## Regenerating and verifying

The files are produced by a deterministic script (fixed seed, standard library only):

```
python -I datasets/tools/generate_synthetic.py
python -I datasets/tools/verify_fixtures.py
```

`verify_fixtures.py` re-reads the files and recomputes every count independently of the generator.

## Honest limits

- The data is simplified on purpose: rectangles for buildings, jittered grid for streets. It is a test
  bed for method and tooling, not a model of a real city.
- Footprint sizes and street spacing are not calibrated to any real settlement.
- Licensed under CC BY 4.0 (credit required): see `LICENSE-NOTICE.md`.
