# SiteTrust Bharat - Mobile Application

India-first construction field operating system for offline-first data capture on low-end Android devices.

## Overview

SiteTrust Bharat is a React Native mobile application designed for construction sites in India, built specifically for:
- **Low-end Android devices** (2GB RAM minimum)
- **Offline-first operation** (works without internet for days)
- **Multilingual users** (English, Hindi, + regional language)
- **Low-literacy workers** (icon-first, photo-first interface)
- **Shared devices** (no passwords for labour users)

## Features

### Daily Progress Report (DPR)
- Photo capture with automatic GPS and timestamp
- Icon-based work zone and task selection
- Offline storage with sync queue
- No text input required from labour users

### Attendance Logging
- Photo-based worker identification
- Check-in/check-out with duplicate prevention
- Linked to work zone and task
- Used by Thekedaar and Engineer roles

### Material Flow Ledger
- Material issue/accept/consume/waste tracking
- Quantity input via presets and sliders
- Icon-based material selection
- Linked to work zones

### Naksha (Architecture) Viewer
- PDF and image viewing
- Offline caching for field access
- Download management

## Technology Stack

- **Framework**: React Native (Expo)
- **Language**: TypeScript
- **Database**: SQLite (expo-sqlite)
- **Backend**: Supabase (PostgreSQL + Storage)
- **Camera**: Expo Camera
- **Location**: Expo Location
- **i18n**: react-i18next

## Project Structure

```
mobile/
├── src/
│   ├── components/       # Reusable UI components
│   │   └── IconButton.tsx
│   ├── screens/          # Main application screens
│   │   ├── DPRCaptureScreen.tsx
│   │   ├── AttendanceScreen.tsx
│   │   ├── MaterialFlowScreen.tsx
│   │   └── NakshaViewerScreen.tsx
│   ├── services/         # Business logic layer
│   │   ├── dpr-service.ts
│   │   ├── attendance-service.ts
│   │   ├── material-service.ts
│   │   └── naksha-service.ts
│   ├── database/         # SQLite layer
│   │   ├── schema.ts
│   │   └── sqlite-service.ts
│   ├── sync/             # Supabase sync engine
│   │   └── supabase-sync.ts
│   ├── i18n/             # Multi-language support
│   │   ├── index.ts
│   │   └── translations/
│   ├── types/            # TypeScript definitions
│   │   └── models.ts
│   └── utils/            # Helper functions
│       ├── device-id.ts
│       ├── photo-hash.ts
│       └── offline-detector.ts
├── App.tsx               # Main entry point
├── package.json
├── tsconfig.json
└── app.json
```

## Installation

```bash
# Install dependencies
cd mobile
npm install

# Start development server
npm start

# Run on Android
npm run android

# Run on iOS (optional)
npm run ios
```

## Environment Variables

Create a `.env` file in the `mobile` directory:

```env
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

## Database Schema

The app uses SQLite for local storage with the following tables:
- `dpr_entries` - Daily progress reports
- `attendance_logs` - Check-in/check-out records
- `material_transactions` - Material flow ledger
- `sync_queue` - Pending sync operations
- `media_files` - Photo metadata
- `work_zones` - Site zones/areas
- `tasks` - Work tasks/activities
- `users` - Local user cache
- `naksha_files` - Architecture drawings
- `app_metadata` - App configuration

## Offline-First Architecture

1. **Capture**: All data captured locally with GPS and timestamp
2. **Store**: Immediate save to SQLite database
3. **Queue**: Add to sync queue with priority
4. **Sync**: Upload to Supabase when network available
5. **Retry**: Exponential backoff for failed syncs

## Data Flow

```
User Action → Service Layer → SQLite → Sync Queue → Supabase
                                ↓
                          Local Cache
```

## Sync Strategy

- **Media files** uploaded first to Supabase Storage
- **DPR entries** synced with photo URLs
- **Attendance logs** synced with photo URLs
- **Material transactions** synced (no photos)
- **Retry logic** with exponential backoff
- **Partial sync recovery** for interrupted syncs

## Role-Based Access

### Labour
- DPR capture only
- No authentication required
- Icon-first interface

### Thekedaar (Contractor)
- DPR capture
- Attendance logging
- Material flow management
- PIN or biometric auth

### Engineer
- All features
- Naksha viewer
- Full authentication

## Multi-Language Support

- **Default**: Hindi (India-first)
- **Fallback**: English
- **Regional**: Configurable (Tamil/Telugu/Marathi/Bengali)
- **Icon-first**: Minimal text dependency

## Edge Cases Handled

- **Shared devices**: Device-level identification
- **Duplicate photos**: Perceptual hashing
- **Partial sync**: Resume capability
- **Power loss**: Transaction-safe SQLite
- **No GPS**: Graceful degradation
- **Storage full**: Error handling

## Testing

```bash
# Run tests
npm test

# Type checking
npm run type-check

# Linting
npm run lint
```

## Deployment

```bash
# Build for production
eas build --platform android

# Submit to Play Store
eas submit --platform android
```

## Performance Optimization

- Photo compression (70% quality)
- Lazy loading of images
- Pagination for large lists
- Background sync scheduling
- Battery-aware operations

## Security

- No sensitive data in local storage
- Encrypted Supabase connection
- Device-level identification
- Photo deduplication
- Append-only data model

## Support

For issues or questions, contact the development team.

## License

Proprietary - SiteTrust Bharat
