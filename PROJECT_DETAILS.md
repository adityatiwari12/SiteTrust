# SiteTrust Bharat: Project Technical Documentation

## 🏗️ Vision & Overview
SiteTrust Bharat is a high-fidelity, offline-first construction field operating system designed for the Indian infrastructure sector. It bridges the gap between physical site activities and financial transparency by capturing immutable data at the edge—even in zero-connectivity environments.

---

## 📂 Directory Structure

### 📱 Mobile Application (`/mobile`)
Built with **React Native (Expo)** and **TypeScript**, optimized for low-end Android devices.
- `src/database/`: Core persistence layer using **SQLite**. 
    - `schema.ts`: Append-only data model with sync metadata.
    - `sqlite-service.ts`: Transaction-safe database operations.
- `src/services/`: Business logic implementations.
    - `dpr-service.ts`: Daily Progress Report management.
    - `attendance-service.ts`: Worker verification and log management.
    - `material-service.ts`: Material ledger and accountability tracking.
    - `sync-service.ts`: Custom bidirectional sync engine.
- `src/screens/`: Role-specific user interfaces.
    - `HomeScreen.tsx`: Dashboard with sync status and quick actions.
    - `DPRCaptureScreen.tsx`: Photo-first reporting interface.
    - `MaterialFlowScreen.tsx`: Ledger for tracking material movement.
    - `NakshaViewerScreen.tsx`: Offline drawing/blueprint viewer.
- `src/i18n/`: Multi-language support (Hindi-first design).

### ☁️ Backend Architecture (`/supabase`)
Powered by **Supabase** (Postgres + Edge Functions + Storage).
- `migrations/`: SQL schemas for centralized data storage, including Labour productivity and Material attribution.
- `functions/`: Deno-based Edge Functions for heavy processing.
    - `generate-bill`: Automated billing based on verified site data.
    - `dashboard-kpis`: Real-time analytics calculation.
    - `sync-events`: Webhook handlers for data ingestion.

---

## 🔄 Core Data Flows

### 1. Offline Capture & Persistence
1. **User Action**: Worker records a DPR or Attendance event.
2. **Local Metadata**: App automatically captures GPS coordinates and high-precision timestamps.
3. **Immutable Store**: Data is saved to local SQLite in an **append-only** format (no edits allowed to captured logs).
4. **Queueing**: The event is added to the `sync_queue` with a priority level.

### 2. Smart Synchronization Engine
The sync engine operates in a specific sequence to ensure data integrity:
1. **Media First**: Photos/Videos are uploaded to Supabase Storage first.
2. **URL Mapping**: Upon successful upload, the local record is updated with the remote URL.
3. **Data Second**: The metadata (record) is pushed to Postgres via the Sync API.
4. **Conflict Resolution**: Uses `UPSERT` logic paired with device-level versioning.

---

## ✅ Technical Achievements (Work Done Till Now)

### 🛠️ Core Infrastructure
- **Offline-First Persistence**: Fully functional SQLite layer that survives app restarts and power loss.
- **Robust Sync Queue**: Handles network fluctuations with exponential backoff and retry logic.
- **Identity & RBAC**: Role-based access control for Labour, Thekedaar, and Engineers.

### 📊 Feature Modules
- **DPR Engine**: Icon-based reporting for workers, reducing text-entry errors.
- **Attendance Verification**: Mandatory photo-tagging for check-ins to prevent proxy attendance.
- **Material Accountability**: Real-time tracking of material usage from 'Issued' to 'Consumed'.
- **Naksha Viewer**: High-performance PDF/Image viewer with local caching for site blueprints.

### 🧪 Integrity & Security
- **Photo Deduplication**: (Implementation ready) Prevents reuse of old photos.
- **GPS Fencing**: Ensures data is captured only within designated project boundaries.
- **Append-Only Ledger**: Ensures site history cannot be tampered with once recorded.

---

## 🚀 Roadmap Highlights
- **Phase 2**: Automated Labour Productivity Dashboards.
- **Phase 3**: Material Leakage Attribution using derivative logic.
- **Phase 4**: Automated GST-compliant invoicing directly from site data.

---
**SiteTrust Bharat: Building Trust through Transparency**
