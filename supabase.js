require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
    module.exports = null;
} else {
    module.exports = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
}
