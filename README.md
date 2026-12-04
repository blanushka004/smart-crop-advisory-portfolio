# Smart Crop Advisory

Smart Crop Advisory is a multilingual farming application for planning crop seasons, understanding cultivation costs, and checking the potential return from a harvest. It combines regional budget references, farmer-entered assumptions, weather, and AI-assisted guidance.

**[Open the live demo](https://smart-crop-advisory-oregon.onrender.com/)** · [Data and model provenance](docs/DATA_AND_MODEL.md)

## What the app does

| Module | What reviewers can try |
| --- | --- |
| Farm Business | Enter a crop, location and land area. Compare regional cultivation budgets, inspect the cost source, or enter your own figures. |
| Market Intelligence | Enter the harvest quantity, a buyer’s price and selling costs. See investment, revenue, profit, loss or break-even, and open official selling channels. |
| AI Farming Companion | Ask a crop or farming question and use voice playback where supported. |
| Crop Diagnosis | Upload a leaf image for classification across the supported crops and conditions. |
| Soil and Weather | Check soil-test guidance, local forecasts and crop precautions. |
| Saved Crop Seasons | Save and reopen plans using Firebase Authentication and owner-scoped Firestore rules. |

**Try it:** In [Farm Business](https://smart-crop-advisory-oregon.onrender.com/business), enter **Strawberry** and **1 acre**, then select **Compare crop budgets**. The comparison shows historical cultivation and setup costs side by side. For sale estimates, add your expected yield and buyer’s price in [Market Intelligence](https://smart-crop-advisory-oregon.onrender.com/business#market-intelligence).

## Architecture

```mermaid
flowchart LR
    Browser[Farmer browser] --> Next[Next.js, React and Tailwind]
    Browser --> Firebase[Firebase Auth and Firestore]
    Next --> Planning[Regional budget and harvest calculators]
    Next --> Gemini[Gemini advice and speech]
    Next --> Weather[Open-Meteo and Nominatim]
    Next --> Model[Python and PyTorch leaf classifier]
```

The browser handles forms and budget calculations. Next.js server actions handle provider calls and classifier requests. Firebase stores crop seasons and farmer records under the signed-in farmer’s ID.

## Run locally

Use Node.js 24 with npm and Python 3.12. Copy `.env.example` to `.env.local`, then set the four Firebase web app variables from your own Firebase project. Enable anonymous sign-in and deploy [the Firestore rules](firestore.rules) to that project. Add a server-side Gemini key for AI guidance and voice.

```sh
npm ci
npm run model:setup
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade "pip>=26.2"
.venv/bin/python -m pip install -r ml/requirements-runtime.txt
export SMART_CROP_PYTHON="$PWD/.venv/bin/python"
npm run dev
```

Open [localhost:9002](http://localhost:9002). On Windows, use `py -3.12` to create the environment and set `SMART_CROP_PYTHON` to `.venv/Scripts/python.exe`.

## Tests and deployment

- Run `npm run release:check` for budget validation, automated tests, type checking, translation checks and a production build.
- Run `npx playwright install chromium` and `npm run test:e2e` for browser tests. Use a Firebase test project for disposable fixture accounts.
- Docker builds retrieve the pinned classifier weights. Set the four `NEXT_PUBLIC_FIREBASE_*` values as build arguments and configure `GEMINI_API_KEY` as a server-side runtime secret. The free demo can take longer on the first visit after idling.

## Project boundaries

The budget and sales tools estimate outcomes from historical data and farmer inputs. Sale completion and current prices come from the linked market channels. Classifier smoke tests cover selected examples, and field-photo accuracy still needs validation. The dependency audit has open JavaScript advisories, and the app is a portfolio demo that requires further hardening for production use.
