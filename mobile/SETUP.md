# SiteTrust Bharat - Environment Configuration

## Environment Variables

Create a `.env` file in the `mobile` directory with the following variables:

```env
# Supabase Configuration
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here

# Optional: Regional Language Code
EXPO_PUBLIC_REGIONAL_LANGUAGE=ta  # ta=Tamil, te=Telugu, mr=Marathi, bn=Bengali
```

## Supabase Setup

### 1. Create Supabase Project
1. Go to [supabase.com](https://supabase.com)
2. Create a new project
3. Copy the project URL and anon key

### 2. Create Tables

Run the following SQL in Supabase SQL Editor:

```sql
-- DPR Entries
CREATE TABLE dpr_entries (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL,
  captured_by_role TEXT NOT NULL,
  photo_url TEXT,
  latitude REAL,
  longitude REAL,
  gps_accuracy REAL,
  work_zone_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Attendance Logs
CREATE TABLE attendance_logs (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('check_in', 'check_out')),
  event_at TIMESTAMPTZ NOT NULL,
  photo_url TEXT,
  latitude REAL,
  longitude REAL,
  work_zone_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  logged_by_user_id TEXT NOT NULL,
  logged_by_role TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Material Transactions
CREATE TABLE material_transactions (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  transaction_type TEXT NOT NULL CHECK(transaction_type IN ('issue', 'accept', 'consume', 'waste')),
  material_id TEXT NOT NULL,
  material_name TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  work_zone_id TEXT NOT NULL,
  task_id TEXT,
  transaction_at TIMESTAMPTZ NOT NULL,
  logged_by_user_id TEXT NOT NULL,
  logged_by_role TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Work Zones
CREATE TABLE work_zones (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_hi TEXT,
  name_regional TEXT,
  icon_name TEXT NOT NULL,
  color TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  sort_order INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tasks
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_hi TEXT,
  name_regional TEXT,
  icon_name TEXT NOT NULL,
  color TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  sort_order INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Users
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('labour', 'thekedaar', 'engineer')),
  phone TEXT,
  photo_url TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Naksha Files
CREATE TABLE naksha_files (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK(file_type IN ('pdf', 'image')),
  remote_url TEXT NOT NULL,
  file_size INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 3. Create Storage Buckets

```sql
-- Create storage buckets
INSERT INTO storage.buckets (id, name, public) VALUES
  ('dpr-photos', 'dpr-photos', true),
  ('attendance-photos', 'attendance-photos', true),
  ('naksha-files', 'naksha-files', true);
```

### 4. Set Up Row Level Security (RLS)

```sql
-- Enable RLS
ALTER TABLE dpr_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_transactions ENABLE ROW LEVEL SECURITY;

-- Allow inserts for authenticated users
CREATE POLICY "Allow insert for authenticated users" ON dpr_entries
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Allow insert for authenticated users" ON attendance_logs
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Allow insert for authenticated users" ON material_transactions
  FOR INSERT TO authenticated WITH CHECK (true);

-- Allow read for authenticated users
CREATE POLICY "Allow read for authenticated users" ON dpr_entries
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow read for authenticated users" ON attendance_logs
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow read for authenticated users" ON material_transactions
  FOR SELECT TO authenticated USING (true);
```

### 5. Insert Sample Data

```sql
-- Sample Work Zones
INSERT INTO work_zones (id, name, name_hi, icon_name, color, sort_order) VALUES
  ('zone_1', 'Foundation', 'नींव', 'location', '#3b82f6', 1),
  ('zone_2', 'Ground Floor', 'भूतल', 'location', '#10b981', 2),
  ('zone_3', 'First Floor', 'पहली मंजिल', 'location', '#f59e0b', 3);

-- Sample Tasks
INSERT INTO tasks (id, name, name_hi, icon_name, color, sort_order) VALUES
  ('task_1', 'Excavation', 'खुदाई', 'hammer', '#3b82f6', 1),
  ('task_2', 'Concrete Pouring', 'कंक्रीट डालना', 'hammer', '#10b981', 2),
  ('task_3', 'Brickwork', 'ईंट का काम', 'hammer', '#f59e0b', 3),
  ('task_4', 'Plastering', 'प्लास्टर', 'hammer', '#ef4444', 4);

-- Sample Users (Workers)
INSERT INTO users (id, name, role, phone) VALUES
  ('worker_1', 'Ramesh Kumar', 'labour', '9876543210'),
  ('worker_2', 'Suresh Yadav', 'labour', '9876543211'),
  ('worker_3', 'Mahesh Singh', 'labour', '9876543212');
```

## Installation

```bash
# Navigate to mobile directory
cd mobile

# Install dependencies
npm install

# Start development server
npm start
```

## Running the App

### On Physical Device
1. Install Expo Go app from Play Store
2. Run `npm start`
3. Scan QR code with Expo Go

### On Android Emulator
```bash
npm run android
```

## Building for Production

### Configure EAS
```bash
# Install EAS CLI
npm install -g eas-cli

# Login to Expo
eas login

# Configure build
eas build:configure
```

### Build APK (for testing)
```bash
eas build --platform android --profile preview
```

### Build AAB (for Play Store)
```bash
eas build --platform android --profile production
```

## Troubleshooting

### Camera Permission Issues
- Ensure `expo-camera` is properly installed
- Check `app.json` for camera permissions
- Restart app after granting permissions

### Database Initialization Errors
- Clear app data and reinstall
- Check SQLite version compatibility
- Verify schema.ts syntax

### Sync Failures
- Verify Supabase URL and key in `.env`
- Check network connectivity
- Review Supabase logs for errors
- Ensure RLS policies are correct

## Support

For issues, check:
1. Expo documentation: https://docs.expo.dev
2. Supabase documentation: https://supabase.com/docs
3. React Native documentation: https://reactnative.dev
