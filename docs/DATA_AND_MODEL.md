# Data and model provenance

## Crop budgets

The application uses normalized cultivation-cost and yield figures derived from Government of India Directorate of Economics and Statistics tables and Kerala Department of Economics and Statistics surveys. These are historical observations, and the UI identifies the applicable geography, period and cost concept. Comparison results also depend on the crop, district, season and production system selected.

- [Directorate of Economics and Statistics cost-of-cultivation reports](https://desagri.gov.in/document-report-category/cost-of-cultivation-production-estimates/)
- [Kerala cost-of-cultivation report](https://ecostat.kerala.gov.in/publication-detail/report-on-cost-of-cultivation-of-important-crops-in-kerala-2023-24)
- [National Horticulture Board Strawberry project model](https://nhb.gov.in/model-project-reports/Horticulture%20Crops/Strawberry/Annexure-I.htm)

The [source manifest](../data/budget/manifest.json) records the upstream locations and checksums. Original workbooks and reports are retrieved from the originating publishers. Farm Business accepts current local figures and calculates returns from the inputs supplied.

## Leaf classifier

Diagnosis uses an EfficientNet-B4 model with a fixed 38-class label set. [Model provenance](../ml/artifacts/provenance.json) records the upstream model revision, MIT license and SHA-256 checksum. The vendored classifier code retains its [MIT license](../ml/vendor/plant-disease-detector/LICENSE).

`npm run model:setup` retrieves the pinned weights and three [attributed PlantVillage images](../ml/fixtures/sources.json) for smoke tests. Those images are labeled CC BY-SA 3.0 by the fixture manifest. The smoke tests check that the program runs and produces expected outputs on those examples. Field-photo accuracy is still to be established.
