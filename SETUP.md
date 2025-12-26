# SiteTrust Bharat - Environment Setup

## Quick Setup Instructions

### 1. Get Your Supabase Credentials

1. Go to [Supabase Dashboard](https://app.supabase.com/)
2. Select your project (or create a new one)
3. Go to **Settings** → **API**
4. Copy the following values:
   - **Project URL** (e.g., `https://xxxxxxxxxxxxx.supabase.co`)
   - **anon/public key** (safe to use in client-side code)
   - **service_role key** (keep secret, for server-side only)

### 2. Update .env File

Open the `.env` file and replace the placeholder values:

```bash
SUPABASE_URL=https://your-actual-project-id.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### 3. Initialize Supabase

```bash
# Install Supabase CLI if not already installed
npm install -g supabase

# Login to Supabase
supabase login

# Link to your project
supabase link --project-ref your-project-ref

# The project-ref is the ID from your project URL
# Example: if URL is https://abcdefghijk.supabase.co
# Then project-ref is: abcdefghijk
```

### 4. Run Database Migrations

```bash
cd supabase

# Apply all migrations to your Supabase database
supabase db push

# Or reset the database (WARNING: deletes all data)
supabase db reset
```

### 5. Deploy Edge Functions

```bash
# Deploy all Edge Functions
supabase functions deploy sync-events
supabase functions deploy generate-bill
supabase functions deploy dashboard-kpis
supabase functions deploy export-invoice

# Set environment secrets for Edge Functions
supabase secrets set SUPABASE_URL=your-url
supabase secrets set SUPABASE_ANON_KEY=your-key
```

### 6. Test the Setup

Run the test functions in Supabase SQL Editor:

```sql
SELECT test_labour_productivity_calculation();
SELECT test_material_leakage_detection();
SELECT test_bill_generation();
```

All should return `'PASS: ...'`

---

## Troubleshooting

### "supabase: command not found"
```bash
# Install Supabase CLI
npm install -g supabase

# Or using Homebrew (Mac)
brew install supabase/tap/supabase

# Or using Scoop (Windows)
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase
```

### "Failed to link project"
Make sure you're logged in:
```bash
supabase login
```

### "Migration failed"
Check the error message and verify:
- You have the correct project-ref
- Your database is accessible
- No syntax errors in SQL files

---

## Next Steps

Once setup is complete:

1. **Create sample data** (see README.md)
2. **Test API endpoints** using the dashboard or curl
3. **Integrate with mobile client** (React Native app)
4. **Configure business rules** in `business_rules_config` table

---

## Security Notes

⚠️ **IMPORTANT:**
- Never commit `.env` file to version control
- Keep `SUPABASE_SERVICE_ROLE_KEY` secret
- Use `SUPABASE_ANON_KEY` for client-side code only
- Enable Row Level Security (RLS) in production
