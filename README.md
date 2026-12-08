# EcoTrace — Packaging Intelligence & EU Compliance Platform

**EcoTrace — Intelligent Packaging. Traceable Compliance.**

EcoTrace is a minimalist React + TypeScript Proof-of-Concept (POC) frontend prepared for integration with a Python FastAPI + PostgreSQL + Google Cloud Document AI backend. It starts with a clean initial product configuration (`AquaPure PET Water Bottle` with `Bottle Body`, `Bottle Cap`, and `Bottle Label` definitions) and zero pre-filled documents, assessments, findings, or recommendations.

---

## Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Environment configuration:**
   `.env` (copied from `.env.example`) defaults to `live` mode so mock data is disabled by default:
   ```env
   VITE_API_MODE=live
   VITE_API_BASE_URL=http://localhost:8000
   VITE_APP_ENV=development
   ```
   To preview the frontend standalone without a running FastAPI server, set `VITE_API_MODE=mock` in `.env` or click **Enable Standalone Mock Mode** when the backend is unreachable.

3. **Run development server:**
   ```bash
   npm run dev
   ```

4. **Type-check & build:**
   ```bash
   npm run lint
   npm run build
   ```

---

## Initial Clean State

- **Products:** 1 (`AquaPure PET Water Bottle`) with 3 packaging component definitions (`Bottle Body — PET`, `Bottle Cap — HDPE`, `Bottle Label — PP`) and empty weights/recycled content/suppliers until entered or extracted.
- **Documents:** 0 uploaded files.
- **Extractions:** 0 extraction jobs.
- **Assessments:** 0 assessment runs.
- **Findings & Recommendations:** 0 records (populated only after running an assessment).
