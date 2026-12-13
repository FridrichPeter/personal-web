# License notice: synthetic-utility

**License: Creative Commons Attribution 4.0 International (CC BY 4.0).**
<https://creativecommons.org/licenses/by/4.0/>

## Authoring statement

Every file in this folder is original and fictional (a fictional telecom-style duct, cable and device inventory). The files were produced for
the learning map "The Geospatial Metro" by a deterministic script
(`datasets/tools/generate_synthetic.py`). They contain no third-party data, no scraped or
derived records, and no information about any real address, parcel, road, transit operator,
telecom operator or utility. The place they depict does not exist: the study area lies in open
water near lon 3.00 / lat 0.00. Any resemblance to real assets is coincidental.

Each GeoJSON file carries the top-level members `"name"` and `"synthetic": true`, and this folder
has a README that says the same in prose.

## License

Copyright (c) 2026 Peter Fridrich. The data files in this folder (GeoJSON, CSV and JSON files, the
README and this notice) are licensed under the **Creative Commons Attribution 4.0 International**
license (CC BY 4.0). You may copy, redistribute and adapt them for any purpose, including
commercial use, provided that you give appropriate credit, link to the license, and indicate if you
made changes. Full legal text: <https://creativecommons.org/licenses/by/4.0/legalcode>

Suggested attribution:

> "synthetic-utility" from The Geospatial Metro by Peter Fridrich, synthetic data, licensed under CC BY 4.0
> (<https://creativecommons.org/licenses/by/4.0/>).

## Scope

This license covers the fixture files in this folder only. The generator and verifier scripts in
`datasets/tools/` and the application code are licensed separately under the MIT License (see the
`LICENSE` file in the repository root).

## Other notes

- The synthetic label must stay attached to the data: do not present these files as real survey,
  cadastral or network data.
- If the license ever changes, update this file, the README of this folder, and the dataset
  catalog entry (`content/datasets.json`) together.
