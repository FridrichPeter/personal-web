# synthetic-utility

> **SYNTHETIC DATA.** Everything in this folder is original and fictional: a tiny telecom-style duct,
> cable and device inventory in the same open-water study area as `synthetic-city`. It is not based on
> any real network, operator, address or confidential record.

This is a **simplified teaching model**. It is **not** the Esri Utility Network data model and does not
imitate any vendor's schema: there are no network classes, device terminals, associations,
subnetworks, tiers or validation rules here. The word "terminal" below is only the name of a
customer-end device type. Use the data to practise inventory QA, relationship checks and simple
traces; do not use it to learn how a production utility-network model is built.

## Study area and CRS

Same fictional area as `synthetic-city` (about 3 km x 2 km near lon 3.00 / lat 0.00; bounding box
min lon 2.9865, min lat -0.009, max lon 3.0135, max lat 0.009).
GeoJSON is WGS 84 (EPSG:4326), lon/lat, RFC 7946, six decimals. EPSG:32631 (UTM 31N) is the natural
projected CRS for length calculations. Duct routes are independent of the `synthetic-city` roads.

## Files

| File | Content |
|---|---|
| `devices.geojson` | 24 Points |
| `ducts.geojson` | 26 LineStrings |
| `cables.csv` | 30 rows |
| `containment.csv` | 36 rows: which cable is inside which duct |
| `expected-results.json` | trace result, device counts and the three deliberate defects |
| `README.md`, `LICENSE-NOTICE.md` | this file; authoring statement and license (CC BY 4.0) |

## Schemas

### `devices.geojson`

| Field | Notes |
|---|---|
| `device_id` | unique: `CO-01`, `CAB-01` to `CAB-03`, `CL-01` to `CL-06`, `TERM-01` to `TERM-14` |
| `device_type` | `central-office`, `cabinet`, `closure` or `terminal` |
| `status` | `in-service` or `planned` (the toy trace ignores status) |

### `ducts.geojson`

| Field | Notes |
|---|---|
| `duct_id` | unique, `D001` to `D026` |
| `from_device` | upstream end (the end closer to `CO-01`); blank for the disconnected duct |
| `to_device` | downstream end; blank for the disconnected duct |

A duct's first and last vertex coincide with the points of the two devices it joins.

### `cables.csv`

`cable_id,from_device,to_device,fibre_count`: `C001` to `C030`. Fibre counts are 12, 24, 48, 96 or 144.

### `containment.csv`

`cable_id,duct_id`: the relationship "this cable is contained in this duct". A cable that spans several
hops appears once per duct. One duct can hold several cables.

## Relationships and the valid reference network

- Devices form a **tree rooted at `CO-01`**: three cabinets hang off the central office, closures and
  terminals hang off the cabinets and off each other. There are 24 devices, so the tree has 23 hops.
- Ducts `D001` to `D023` are those 23 hops. `D024` and `D025` are two **spare second ducts** laid beside the
  trunks `CO-01` to `CAB-01` and `CO-01` to `CAB-02` (same two end devices, different route), so the 25
  connected ducts form a tree over devices once parallel ducts are counted as one hop.
- Cables `C001` to `C023` run one per hop in the duct of the same number. `C024` to `C029` are longer cables
  that pass through two ducts each, for example `C027` runs `CAB-01` to `TERM-03` via `D004` and `D012`.
- The valid reference network is therefore: devices connected through `D001` to `D025`, cables
  `C001` to `C029`, each cable's ducts forming a continuous path between its end devices.

## What a trace means here

A **downstream trace** from a device starts at that device and follows ducts *away from* `CO-01`,
collecting every device reached, excluding the start device. Status and fibre counts play no role.

Reference result, computed on the valid network: devices downstream of `CAB-01` are `CL-01`, `CL-02`, `TERM-01`, `TERM-02`, `TERM-03`, `TERM-04`, `TERM-05`, `TERM-06`
(8 devices). `expected-results.json` lists them, the device counts per type and the
defects.

## Deliberate defects (exactly three)

| Check | Defect | Where | How to detect it |
|---|---|---|---|
| UTL-01 | disconnected duct | `D026`: touches no device, has blank `from_device` and `to_device` | a duct whose end points coincide with no device; it is not reachable from `CO-01` |
| UTL-02 | invalid containment | `C030` (`CL-02` to `TERM-05`) is placed in `D019`, which joins `CL-04` and `TERM-10` | the ducts of a cable must form a continuous path between the cable's own end devices |
| UTL-03 | missing device type | `TERM-09` has a blank `device_type` | `device_type` is empty although the device ID prefix says terminal |

In `expected-results.json`, counts per device type are given twice: for the valid reference
(1 / 3 / 6 / 14) and as stored in the file (13 terminals plus one blank), so learners can see the
effect of the defect.

## Intended exercises

- Load the four files, check key uniqueness and referential integrity (every `from_device`, `to_device`
  and `cable_id`/`duct_id` in `containment.csv` must exist).
- Snap-check ducts against device points; find the disconnected duct.
- Verify containment: for every cable, do its ducts connect its end devices?
- Implement a downstream trace and compare it with `expected-results.json`.
- Report the defects in a QA table with IDs, as an inventory migration would.

## Regenerating and verifying

```
python -I datasets/tools/generate_synthetic.py
python -I datasets/tools/verify_fixtures.py
```

## Honest limits

This is a toy: no real topology rules, no directionality beyond "away from the central office", no
splices, ports or capacity. Positions are fictional. Licensed under CC BY 4.0 (credit required): see `LICENSE-NOTICE.md`.
