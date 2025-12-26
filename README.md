# SiteTrust Bharat

### Secure, Offline-First Construction Site Management System

SiteTrust Bharat is an India-first construction field operating system designed to bridge the gap between physical site activities and financial transparency. It captures high-fidelity data on-site (even without internet) and reconstructs project health, labour productivity, and material accountability on the cloud.

---

## 🏗️ Project Architecture

The system follows a hybrid architecture optimized for unreliable network environments:

- **Mobile (Edge)**: React Native (Expo) app using SQLite for persistent local storage.
- **Backend (Cloud)**: Supabase (PostgreSQL) for centralized data storage, Auth, and Storage.
- **Sync Engine**: A custom-built, priority-aware queue system that handles multi-part sync (Media first → Data second).

```mermaid
graph TD
    User((Site Worker)) --> Mobile[Mobile App - Offline-First]
    Mobile --> SQLite[(Local SQLite DB)]
    SQLite --> Sync[Sync Service / Queue]
    Sync --> Network{Network?}
    Network -- Yes --> SupabaseAuth[Supabase Auth]
    Network -- Yes --> Storage[Supabase Storage - Photos]
    Network -- Yes --> DB[(Supabase DB - PostgreSQL)]
```

---

## 📂 Project Structure

```bash
SiteTrust/
├── mobile/                  # React Native Expo Mobile Application
│   ├── src/
│   │   ├── database/        # SQLite Schema & Service Layer
│   │   ├── services/        # Business logic (DPR, Attendance, Material)
│   │   ├── screens/         # Role-based UI Screens
│   │   ├── lib/             # Supabase Client & Polyfills
│   │   └── types/           # Shared TypeScript Models
│   ├── App.tsx              # Main entry & Navigation
│   └── .env                 # Local config (EXPO_PUBLIC_*)
├── supabase/                # Backend Configuration
│   ├── migrations/          # PostgreSQL Schema (Labour, Material, Billing)
│   └── functions/           # Edge Functions (Sync, Invoicing)
└── README.md                # Project Master Documentation
```

---

## 🚀 Phase 1 MVP Features

### 1. Daily Progress Report (DPR)
- **Visual Evidence**: Forced photo capture with automatic GPS tagging and timestamps.
- **Simplified UI**: Icon-based selection for Work Zones and Tasks (Labour-friendly).
- **Integrity**: Photo deduplication via perceptual hashing to prevent reuse of old photos.

### 2. Attendance Management
- **Verification**: Mandatory photo verification for worker check-in/check-out.
- **Real-time Stats**: Track active worker count and man-hours directly from the field.

### 3. Material Flow Ledger
- **Accountability**: Track Material Issue, Accept, Consume, and Waste events.
- **Transparency**: Link every material transaction to a specific Work Zone and User.

### 4. Smart Synchronization
- **Background Sync**: Automatically detects network recovery and processes the local queue.
- **Manual Override**: Sync button on Home Screen with real-time status badges.
- **Conflict Handling**: Uses `UPSERT` logic to ensure data consistency between device and cloud.

---

## 🛠️ Technical Implementation Details

| Component | Technology | Role |
| :--- | :--- | :--- |
| **Mobile** | React Native (Expo) | Cross-platform core |
| **Local Storage** | SQLite (expo-sqlite) | Offline-persistence & Sync Queue |
| **Cloud DB** | Supabase (Postgres) | Master source of truth |
| **Authentication** | Supabase Auth | Role-based Access Control (RBAC) |
| **File Storage** | Supabase Storage | High-quality site photo storage |
| **Logic** | TypeScript | Type-safe business services |

---

## 🚦 Getting Started

### 1. Requirements
- Node.js & NPM
- Expo Go (on Android/iOS)
- Supabase Project

### 2. Setup
```bash
# Clone the repository
git clone https://github.com/your-repo/SiteTrust.git

# Setup Mobile
cd mobile
npm install

# Configure Environment
# Create mobile/.env and add:
EXPO_PUBLIC_SUPABASE_URL=your_project_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
```

### 3. Running Locally
```bash
cd mobile
npx expo start --clear
```

---

## 🔐 Authentication Bypass (Testing Mode)
For development and demonstration purposes, Phase 1 includes an **Auth Bypass**:
- **Any** phone/password combination is accepted.
- You can **Select your Role** (Engineer, Thekedar, Labour) during login to test different UIs.
- If Supabase is unreachable, the system automatically falls back to a **Mock Session**.

---

## 📝 Roadmap
- **Phase 2**: Automated Labour Productivity Dashboards.
- **Phase 3**: Material Leakage Financial Attribution.
- **Phase 4**: Automated GST Billing & Invoicing.

---

**Built with ❤️ for Indian Construction Sites**
