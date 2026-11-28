/**
 * Lapoire POS — Supabase Client Configuration
 */
const SUPABASE_URL = "https://jaocjsqzwsbedqdlytmu.supabase.co";
const SUPABASE_KEY = "sb_publishable_kw_74LnyXdYqBCiJgn8f5Q_74O-uMR6";

// สร้าง instance ของ Supabase Client (โหลดมาจาก CDN @supabase/supabase-js)
const db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
