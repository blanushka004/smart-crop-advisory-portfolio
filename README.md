# Smart Crop Advisory

Smart Crop Advisory is a multilingual farming application for planning crop seasons, understanding cultivation costs, and checking the potential return from a harvest. It combines regional budget references, farmer-entered assumptions, weather, and AI-assisted guidance.

**[Open the live demo](https://smart-crop-advisory-portfolio.vercel.app/)** · [Data and model provenance](docs/DATA_AND_MODEL.md)

## Engineering Highlights

- **Multilingual accessibility:** Support for 11 languages with AI-assisted farming guidance and voice playback.
- **Generative AI integration:** Gemini-powered agricultural assistance with crop-specific context and conversation history.
- **Computer vision:** Python and PyTorch-based leaf classification covering 38 crop and condition labels across 14 crops.
- **Financial intelligence:** Regional cultivation budget comparisons, profitability estimation, break-even analysis, and harvest offer evaluation.
- **Context-aware advisory:** Integration of local weather, soil guidance, location, and saved crop seasons.
- **Privacy and authentication:** Anonymous Firebase Authentication with UID-scoped profiles, crop seasons, and conversation storage.
- **Hybrid deployment architecture:** Next.js frontend on Vercel with a dedicated Docker-based Python inference environment on Render.
- **Quality assurance:** Automated testing, translation validation, type checking, and Playwright browser testing.

## Video demo

**[Watch the Smart Crop Advisory walkthrough (2:25)](https://cdn.jsdelivr.net/gh/blanushka004/smart-crop-advisory-portfolio@27f8ff65635180da53d6fb20f6ae868ca76ba4bb/docs/demo/walkthrough.mp4)** · [Download MP4](https://github.com/blanushka004/smart-crop-advisory-portfolio/raw/refs/heads/main/docs/demo/walkthrough.mp4)

Check the local forecast, ask about paddy, analyze a leaf photo and compare harvest offers.

<a href="https://cdn.jsdelivr.net/gh/blanushka004/smart-crop-advisory-portfolio@27f8ff65635180da53d6fb20f6ae868ca76ba4bb/docs/demo/walkthrough.mp4"><img src="docs/demo/preview.jpg" alt="Play the Smart Crop Advisory demo (2:25)" width="540"></a>

## Project metrics

| Feature | Coverage |
| --- | --- |
| [Language support](src/lib/languages.ts) | 11 languages |
| [Leaf classifier](ml/classes.json) | 38 crop and condition labels across 14 crops |
| [Classifier smoke tests](docs/DATA_AND_MODEL.md) | 3 labeled PlantVillage images |

The smoke tests check that the model runs on known examples. Accuracy on field photos remains unmeasured.

## What the app does

| Module | What reviewers can try |
| --- | --- |
| Farm Business | Enter a crop, location and land area. Compare regional cultivation budgets, inspect the cost source, or enter your own figures. |
| Market Intelligence | Compare two offers using actual investment, harvest quantity, buyer prices, and selling costs. Find break-even prices and explore official domestic and export routes. |
| AI Farming Companion | Ask a crop or farming question and use voice playback where supported. |
| Crop Diagnosis | Upload a leaf image for classification across the supported crops and conditions. |
| Soil and Weather | Check soil-test guidance, local forecasts and crop precautions. |
| Saved Crop Seasons | Save and reopen plans using Firebase Authentication and owner-scoped Firestore rules. |

**Try it:** In [Farm Business](https://smart-crop-advisory-portfolio.vercel.app/business), enter **Strawberry** and **1 acre**, then select **Compare crop budgets**. The comparison shows historical cultivation and setup costs side by side. For sale estimates, add your expected yield and buyer’s price in [Market Intelligence](https://smart-crop-advisory-portfolio.vercel.app/business#market-intelligence).

## Architecture

```mermaid
flowchart LR
    Web["Farmer's browser"] --> Budget["Local budget and harvest calculations"]
    Web --> Auth["Firebase Authentication"]
    Web <-->|Profiles, seasons and chat| Store[("Cloud Firestore")]
    Web --> Next["Next.js server actions on Vercel"]
    Next --> AI["Gemini advice and speech"]
    Next --> Weather["Open-Meteo and Nominatim"]
    Web -->|Open Crop Diagnosis| Render["Next.js in Docker on Render"]
    Render --> Leaf["Python worker and PyTorch classifier"]
```

The [budget calculator](src/lib/budget-reference-engine.ts) runs in the browser. [Server actions](src/app/actions.ts) handle provider calls. Firebase associates saved seasons and conversations with the farmer’s account.

In the hosted demo, Crop Diagnosis opens a separate site on Render. Its [Python worker](ml/worker.py) classifies the uploaded leaf image. Because each domain has its own anonymous session, the diagnosis site may ask the farmer to complete setup again.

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

### Farmer profiles and chat memory

A new browser profile starts with an optional name prompt. Two farmers can use the same name because Firebase assigns each browser session its own account identifier. Returning on the same browser keeps the saved profile. Clearing browser data or opening a different browser starts a new anonymous account.

Save and select a crop season in Farm Business to give the adviser your current crop, area, and any saved variety and sowing date. The adviser also receives recent messages from that crop season. In chat, use **Past questions** to find your saved questions across seasons.

Authorized project maintainers can inspect the profile document at `farmers/{uid}` in the Firebase console. The document has the display name and active crop pointer. Its `crop_sessions` and `chat_messages` subcollections hold saved seasons and conversations. Treat these records as private. A display name can match several profiles, so use the document UID to identify the correct records.

### Deploy the frontend on Vercel Hobby

Deploy this repository as a Next.js project with the default build command and Node.js 24. Set the four Firebase web app variables from `.env.example` on Vercel. Set the Gemini key in the project's server environment to enable AI features. Keep production secrets out of the repository.

Set `SMART_CROP_DIAGNOSIS_URL` to the HTTPS `/pest-diagnosis` page on the Docker deployment. Vercel serves the dashboard, Farm Business, and the other web pages. Opening Crop Diagnosis takes the visitor to the Docker deployment with the Python worker. Browser-based anonymous accounts are tied to each domain, so the diagnosis site can prompt for separate onboarding. Leave this variable empty on the Docker deployment to run diagnosis locally.
