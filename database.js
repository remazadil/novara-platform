require('dotenv').config();
const bcrypt = require('bcryptjs');

const USE_SUPABASE = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const sqlite = USE_SUPABASE ? null : require('./db');
const supabase = USE_SUPABASE ? require('./supabase') : null;

function parseImages(images) {
    if (!images) return [];
    if (typeof images === 'string') {
        try { return JSON.parse(images); } catch { return []; }
    }
    return images;
}

function sbError(error, fallback) {
    if (!error) return null;
    const err = new Error(error.message || fallback || 'Database error');
    err.code = error.code;
    return err;
}

// ——— Supabase seed (if tables empty) ———
async function ensureSupabaseSeed() {
    const { count, error } = await supabase.from('users').select('*', { count: 'exact', head: true });
    if (error) throw sbError(error, 'Supabase connection failed');
    if (count > 0) return;

    const hash = (pw) => bcrypt.hashSync(pw, 10);
    const demoUsers = [
        { name: 'Student User', email: 'student@novara.com', password: hash('student123'), role: 'student', student_id: 'STU-1001' },
        { name: 'Property Owner', email: 'owner@novara.com', password: hash('owner123'), role: 'owner', student_id: null },
        { name: 'Admin User', email: 'admin@novara.com', password: hash('admin123'), role: 'admin', student_id: null },
        { name: 'Service Owner', email: 'service@novara.com', password: hash('service123'), role: 'service', student_id: null }
    ];
    const { error: uErr } = await supabase.from('users').upsert(demoUsers, { onConflict: 'email' });
    if (uErr) throw sbError(uErr, 'Seed users failed');

    const { data: owner } = await supabase.from('users').select('id').eq('email', 'owner@novara.com').single();
    const props = [
        { id: 1, owner_id: owner.id, title: 'Cozy Studio Near Campus', price: 450, location: 'Near SQU', description: 'Fully furnished studio with WiFi.', type: 'studio', images: [], rating: 4.8, lat: 23.595, lng: 58.405 },
        { id: 2, owner_id: owner.id, title: 'Modern Shared Apartment', price: 350, location: 'City Center', description: 'Spacious shared apartment.', type: 'apartment', images: [], rating: 4.5, lat: 23.610, lng: 58.540 },
        { id: 3, owner_id: owner.id, title: 'Luxury Ensuite Room', price: 550, location: 'Student Village', description: 'Ensuite with private bathroom.', type: 'room', images: [], rating: 4.9, lat: 23.580, lng: 58.420 },
        { id: 4, owner_id: owner.id, title: 'Premium Studio Near MEC', price: 420, location: 'Knowledge Oasis Muscat', description: 'Sleek modern studio for MEC students.', type: 'studio', images: [], rating: 4.7, lat: 23.6066, lng: 58.3054 },
        { id: 5, owner_id: owner.id, title: 'Budget Shared Room', price: 250, location: 'Al Khoudh', description: 'Affordable shared room.', type: 'room', images: [], rating: 4.2, lat: 23.5850, lng: 58.1750 },
        { id: 6, owner_id: owner.id, title: 'Spacious Family Apartment', price: 600, location: 'Near MEC, Knowledge Oasis', description: 'Large 2-bedroom apartment.', type: 'apartment', images: [], rating: 4.6, lat: 23.6020, lng: 58.3100 }
    ];
    const { error: pErr } = await supabase.from('properties').upsert(props, { onConflict: 'id' });
    if (pErr) throw sbError(pErr, 'Seed properties failed');
    console.log('[Supabase] Demo data seeded (users + properties)');
}

async function init() {
    if (!USE_SUPABASE) return { provider: 'sqlite' };
    if (!supabase) throw new Error('Supabase client failed to initialize — check .env');
    await ensureSupabaseSeed();
    return { provider: 'supabase', url: process.env.SUPABASE_URL };
}

function providerName() {
    return USE_SUPABASE ? 'supabase' : 'sqlite';
}

// ——— Users ———
async function findUserByEmail(email) {
    const e = (email || '').trim().toLowerCase();
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('users').select('*').eq('email', e).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT * FROM users WHERE email = ?').get(e);
}

async function findUserById(id) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('users').select('id, name, email, role, student_id, password, created_at').eq('id', id).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT id, name, email, role, student_id, password, created_at FROM users WHERE id = ?').get(id);
}

async function findUserPublicById(id) {
    const u = await findUserById(id);
    if (!u) return null;
    const { password, ...rest } = u;
    return rest;
}

async function userExistsByEmail(email) {
    const u = await findUserByEmail(email);
    return !!u;
}

async function createUser({ name, email, password, role, studentId }) {
    const row = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: bcrypt.hashSync(password, 10),
        role,
        student_id: studentId || null
    };
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('users').insert(row).select('id, name, email, role, student_id').single();
        if (error) throw sbError(error);
        return data;
    }
    const result = sqlite.prepare(
        'INSERT INTO users (name, email, password, role, student_id) VALUES (?, ?, ?, ?, ?)'
    ).run(row.name, row.email, row.password, row.role, row.student_id);
    return sqlite.prepare('SELECT id, name, email, role, student_id FROM users WHERE id = ?').get(result.lastInsertRowid);
}

async function updateUser(id, { name, studentId }) {
    if (USE_SUPABASE) {
        const patch = {};
        if (name !== undefined) patch.name = name.trim();
        if (studentId !== undefined) patch.student_id = studentId || null;
        const { error } = await supabase.from('users').update(patch).eq('id', id);
        if (error) throw sbError(error);
        return findUserPublicById(id);
    }
    if (name !== undefined) sqlite.prepare('UPDATE users SET name = ? WHERE id = ?').run(name.trim(), id);
    if (studentId !== undefined) sqlite.prepare('UPDATE users SET student_id = ? WHERE id = ?').run(studentId || null, id);
    return sqlite.prepare('SELECT id, name, email, role, student_id FROM users WHERE id = ?').get(id);
}

async function listUsers() {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('users').select('id, name, email, role, student_id, created_at').order('id');
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT id, name, email, role, student_id, created_at FROM users ORDER BY id').all();
}

async function deleteUser(id) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('users').delete().eq('id', id);
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('DELETE FROM favourites WHERE user_id = ?').run(id);
    sqlite.prepare('DELETE FROM bookings WHERE user_id = ?').run(id);
    sqlite.prepare('DELETE FROM property_comments WHERE user_id = ?').run(id);
    sqlite.prepare('DELETE FROM review_comments WHERE user_id = ?').run(id);
    sqlite.prepare('DELETE FROM reviews WHERE user_id = ?').run(id);
    sqlite.prepare('DELETE FROM users WHERE id = ?').run(id);
}

// ——— Properties ———
async function getOwner(id) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('users').select('id, name, email').eq('id', id).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT id, name, email FROM users WHERE id = ?').get(id);
}

async function listProperties({ ownerId, status = 'active', adminAll }) {
    if (USE_SUPABASE) {
        let q = supabase.from('properties').select('*');
        if (ownerId) q = q.eq('owner_id', ownerId);
        else if (!adminAll) q = q.eq('status', status);
        q = q.order('id', { ascending: false });
        const { data, error } = await q;
        if (error) throw sbError(error);
        return data || [];
    }
    if (ownerId) return sqlite.prepare('SELECT * FROM properties WHERE owner_id = ? ORDER BY id DESC').all(ownerId);
    if (adminAll) return sqlite.prepare('SELECT * FROM properties ORDER BY id DESC').all();
    return sqlite.prepare('SELECT * FROM properties WHERE status = ? ORDER BY id DESC').all(status);
}

async function findPropertyById(id) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('properties').select('*').eq('id', id).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT * FROM properties WHERE id = ?').get(id);
}

async function incrementPropertyViews(id) {
    if (USE_SUPABASE) {
        const row = await findPropertyById(id);
        if (!row) return null;
        const views = (row.views || 0) + 1;
        const { data, error } = await supabase.from('properties').update({ views }).eq('id', id).select('*').single();
        if (error) throw sbError(error);
        return data;
    }
    sqlite.prepare('UPDATE properties SET views = views + 1 WHERE id = ?').run(id);
    return sqlite.prepare('SELECT * FROM properties WHERE id = ?').get(id);
}

async function createProperty({ ownerId, title, price, location, description, type, images, status }) {
    const row = {
        owner_id: ownerId,
        title: title.trim(),
        price: parseInt(price, 10),
        location: location.trim(),
        description: description || '',
        type: type || 'studio',
        images: images || [],
        status: status || 'active'
    };
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('properties').insert(row).select('*').single();
        if (error) throw sbError(error);
        return data;
    }
    const result = sqlite.prepare(`
        INSERT INTO properties (owner_id, title, price, location, description, type, images, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(ownerId, row.title, row.price, row.location, row.description, row.type, JSON.stringify(row.images), row.status);
    return sqlite.prepare('SELECT * FROM properties WHERE id = ?').get(result.lastInsertRowid);
}

async function updateProperty(id, fields) {
    const patch = {};
    if (fields.title !== undefined) patch.title = fields.title?.trim();
    if (fields.price != null) patch.price = parseInt(fields.price, 10);
    if (fields.location !== undefined) patch.location = fields.location?.trim();
    if (fields.description !== undefined) patch.description = fields.description;
    if (fields.type !== undefined) patch.type = fields.type;
    if (fields.images !== undefined) patch.images = fields.images;
    if (fields.status !== undefined) patch.status = fields.status;

    if (USE_SUPABASE) {
        if (Object.keys(patch).length === 0) return findPropertyById(id);
        const { data, error } = await supabase.from('properties').update(patch).eq('id', id).select('*').single();
        if (error) throw sbError(error);
        return data;
    }
    const row = await findPropertyById(id);
    if (!row) return null;
    sqlite.prepare(`
        UPDATE properties SET
            title = COALESCE(?, title),
            price = COALESCE(?, price),
            location = COALESCE(?, location),
            description = COALESCE(?, description),
            type = COALESCE(?, type),
            images = COALESCE(?, images),
            status = COALESCE(?, status)
        WHERE id = ?
    `).run(
        patch.title ?? null,
        patch.price ?? null,
        patch.location ?? null,
        patch.description ?? null,
        patch.type ?? null,
        patch.images ? JSON.stringify(patch.images) : null,
        patch.status ?? null,
        id
    );
    return findPropertyById(id);
}

async function updatePropertyRating(propertyId, rating) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('properties').update({ rating }).eq('id', propertyId);
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('UPDATE properties SET rating = ? WHERE id = ?').run(rating, propertyId);
}

async function deleteProperty(id) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('properties').delete().eq('id', id);
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('DELETE FROM property_comments WHERE property_id = ?').run(id);
    sqlite.prepare('DELETE FROM reviews WHERE property_id = ?').run(id);
    sqlite.prepare('DELETE FROM bookings WHERE property_id = ?').run(id);
    sqlite.prepare('DELETE FROM favourites WHERE property_id = ?').run(id);
    sqlite.prepare('DELETE FROM properties WHERE id = ?').run(id);
}

// ——— Comments ———
async function listPropertyComments(propertyId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('property_comments')
            .select('*, users (name, role)')
            .eq('property_id', propertyId)
            .order('created_at', { ascending: false });
        if (error) throw sbError(error);
        return (data || []).map((c) => ({
            id: c.id,
            body: c.body,
            created_at: c.created_at,
            user_name: c.users?.name,
            user_role: c.users?.role,
            user_id: c.user_id
        }));
    }
    return sqlite.prepare(`
        SELECT c.*, u.name AS user_name, u.role AS user_role
        FROM property_comments c JOIN users u ON u.id = c.user_id
        WHERE c.property_id = ? ORDER BY c.created_at DESC
    `).all(propertyId);
}

async function createPropertyComment(propertyId, userId, body) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('property_comments')
            .insert({ property_id: propertyId, user_id: userId, body })
            .select('id, body, created_at, user_id').single();
        if (error) throw sbError(error);
        const user = await getOwner(userId);
        return { ...data, user_name: user?.name, user_role: user?.role };
    }
    const result = sqlite.prepare(
        'INSERT INTO property_comments (property_id, user_id, body) VALUES (?, ?, ?)'
    ).run(propertyId, userId, body);
    const user = sqlite.prepare('SELECT name, role FROM users WHERE id = ?').get(userId);
    return { id: result.lastInsertRowid, body, user_id: userId, user_name: user.name, user_role: user.role, created_at: new Date().toISOString() };
}

async function findPropertyComment(id) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('property_comments').select('*').eq('id', id).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT * FROM property_comments WHERE id = ?').get(id);
}

async function deletePropertyComment(id) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('property_comments').delete().eq('id', id);
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('DELETE FROM property_comments WHERE id = ?').run(id);
}

// ——— Reviews ———
async function listReviews(propertyId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('reviews')
            .select('*, users (name)')
            .eq('property_id', propertyId)
            .order('created_at', { ascending: false });
        if (error) throw sbError(error);
        const reviews = [];
        for (const r of data || []) {
            const { data: thread } = await supabase.from('review_comments')
                .select('*, users (name)')
                .eq('review_id', r.id)
                .order('created_at', { ascending: true });
            reviews.push({
                ...r,
                user_name: r.users?.name,
                thread: (thread || []).map((c) => ({
                    id: c.id,
                    body: c.body,
                    user_name: c.users?.name,
                    user_id: c.user_id,
                    created_at: c.created_at
                }))
            });
        }
        return reviews;
    }
    const rows = sqlite.prepare(`
        SELECT r.*, u.name AS user_name FROM reviews r JOIN users u ON u.id = r.user_id
        WHERE r.property_id = ? ORDER BY r.created_at DESC
    `).all(propertyId);
    const getThread = sqlite.prepare(`
        SELECT rc.*, u.name AS user_name FROM review_comments rc JOIN users u ON u.id = rc.user_id
        WHERE rc.review_id = ? ORDER BY rc.created_at ASC
    `);
    return rows.map((r) => ({ ...r, thread: getThread.all(r.id) }));
}

async function createReview(propertyId, userId, rating, comment) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('reviews')
            .insert({ property_id: propertyId, user_id: userId, rating, comment: comment || '' })
            .select('id, rating, comment, user_id').single();
        if (error) throw sbError(error);
        const user = await getOwner(userId);
        return { ...data, user_name: user?.name, thread: [] };
    }
    const result = sqlite.prepare(
        'INSERT INTO reviews (property_id, user_id, rating, comment) VALUES (?, ?, ?, ?)'
    ).run(propertyId, userId, rating, comment || '');
    const user = sqlite.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    return { id: result.lastInsertRowid, rating, comment: comment || '', user_name: user.name, user_id: userId, thread: [] };
}

async function avgPropertyRating(propertyId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('reviews').select('rating').eq('property_id', propertyId);
        if (error) throw sbError(error);
        if (!data?.length) return null;
        return data.reduce((s, r) => s + r.rating, 0) / data.length;
    }
    const row = sqlite.prepare('SELECT AVG(rating) AS avg FROM reviews WHERE property_id = ?').get(propertyId);
    return row?.avg;
}

async function findReview(id) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('reviews').select('id').eq('id', id).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT id FROM reviews WHERE id = ?').get(id);
}

async function createReviewComment(reviewId, userId, body) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('review_comments')
            .insert({ review_id: reviewId, user_id: userId, body })
            .select('id, body, user_id, created_at').single();
        if (error) throw sbError(error);
        const user = await getOwner(userId);
        return { ...data, user_name: user?.name };
    }
    const result = sqlite.prepare(
        'INSERT INTO review_comments (review_id, user_id, body) VALUES (?, ?, ?)'
    ).run(reviewId, userId, body);
    const user = sqlite.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    return { id: result.lastInsertRowid, body, user_name: user.name, user_id: userId, created_at: new Date().toISOString() };
}

async function findReviewComment(id) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('review_comments').select('*').eq('id', id).maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare('SELECT * FROM review_comments WHERE id = ?').get(id);
}

async function deleteReviewComment(id) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('review_comments').delete().eq('id', id);
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('DELETE FROM review_comments WHERE id = ?').run(id);
}

// ——— Bookings ———
async function findActiveBooking(userId, propertyId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('bookings')
            .select('*')
            .eq('user_id', userId)
            .eq('property_id', propertyId)
            .in('status', ['pending', 'confirmed'])
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (error) throw sbError(error);
        return data;
    }
    return sqlite.prepare(`
        SELECT * FROM bookings
        WHERE user_id = ? AND property_id = ? AND status IN ('pending', 'confirmed')
        ORDER BY created_at DESC LIMIT 1
    `).get(userId, propertyId);
}

async function createBooking({ propertyId, userId, moveInDate, durationMonths, notes }) {
    const row = {
        property_id: propertyId,
        user_id: userId,
        move_in_date: moveInDate || null,
        duration_months: durationMonths || 3,
        notes: notes || '',
        status: 'pending'
    };
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('bookings').insert(row).select('*').single();
        if (error) throw sbError(error);
        return data;
    }
    const result = sqlite.prepare(`
        INSERT INTO bookings (property_id, user_id, move_in_date, duration_months, notes, status)
        VALUES (?, ?, ?, ?, ?, 'pending')
    `).run(propertyId, userId, row.move_in_date, row.duration_months, row.notes);
    return sqlite.prepare('SELECT * FROM bookings WHERE id = ?').get(result.lastInsertRowid);
}

async function updateBooking(id, patch) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('bookings').update(patch).eq('id', id).select('*').single();
        if (error) throw sbError(error);
        return data;
    }
    const keys = Object.keys(patch);
    if (!keys.length) return sqlite.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    sqlite.prepare(`UPDATE bookings SET ${sets} WHERE id = ?`).run(...keys.map((k) => patch[k]), id);
    return sqlite.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
}

async function findBookingWithOwner(bookingId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('bookings')
            .select('*, properties (owner_id, title)')
            .eq('id', bookingId)
            .maybeSingle();
        if (error) throw sbError(error);
        if (!data) return null;
        return {
            ...data,
            owner_id: data.properties?.owner_id,
            property_title: data.properties?.title
        };
    }
    return sqlite.prepare(`
        SELECT b.*, p.owner_id, p.title AS property_title
        FROM bookings b JOIN properties p ON p.id = b.property_id WHERE b.id = ?
    `).get(bookingId);
}

async function listUserBookings(userId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('bookings')
            .select('*, properties (title, price)')
            .eq('user_id', userId)
            .order('created_at', { ascending: false });
        if (error) throw sbError(error);
        return (data || []).map((b) => ({
            ...b,
            property_title: b.properties?.title,
            property_price: b.properties?.price
        }));
    }
    return sqlite.prepare(`
        SELECT b.*, p.title AS property_title, p.price AS property_price
        FROM bookings b JOIN properties p ON p.id = b.property_id
        WHERE b.user_id = ? ORDER BY b.created_at DESC
    `).all(userId);
}

async function listIncomingBookings({ ownerId, adminAll }) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('bookings')
            .select('*, properties (title, price, location, owner_id), users (name, email, role)')
            .order('created_at', { ascending: false });
        if (error) throw sbError(error);
        let rows = (data || []).map((b) => ({
            ...b,
            property_title: b.properties?.title,
            property_price: b.properties?.price,
            property_location: b.properties?.location,
            owner_id: b.properties?.owner_id,
            tenant_name: b.users?.name,
            tenant_email: b.users?.email,
            tenant_role: b.users?.role
        }));
        if (!adminAll && ownerId) rows = rows.filter((r) => r.owner_id === ownerId);
        return rows;
    }
    const baseSql = `
        SELECT b.*, p.title AS property_title, p.price AS property_price,
               p.location AS property_location, p.owner_id,
               u.name AS tenant_name, u.email AS tenant_email, u.role AS tenant_role
        FROM bookings b
        JOIN properties p ON p.id = b.property_id
        JOIN users u ON u.id = b.user_id
    `;
    if (adminAll) return sqlite.prepare(`${baseSql} ORDER BY b.created_at DESC`).all();
    return sqlite.prepare(`${baseSql} WHERE p.owner_id = ? ORDER BY b.created_at DESC`).all(ownerId);
}

// ——— Favourites ———
async function listFavouriteIds(userId) {
    if (USE_SUPABASE) {
        const { data, error } = await supabase.from('favourites').select('property_id').eq('user_id', userId);
        if (error) throw sbError(error);
        return (data || []).map((r) => r.property_id);
    }
    return sqlite.prepare('SELECT property_id FROM favourites WHERE user_id = ?').all(userId).map((r) => r.property_id);
}

async function addFavourite(userId, propertyId) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('favourites').upsert({ user_id: userId, property_id: propertyId }, { onConflict: 'user_id,property_id' });
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('INSERT OR IGNORE INTO favourites (user_id, property_id) VALUES (?, ?)').run(userId, propertyId);
}

async function removeFavourite(userId, propertyId) {
    if (USE_SUPABASE) {
        const { error } = await supabase.from('favourites').delete().eq('user_id', userId).eq('property_id', propertyId);
        if (error) throw sbError(error);
        return;
    }
    sqlite.prepare('DELETE FROM favourites WHERE user_id = ? AND property_id = ?').run(userId, propertyId);
}

// ——— Admin ———
async function getAdminStats() {
    if (USE_SUPABASE) {
        const [users, listings, reviews, bookings, pending, favourites] = await Promise.all([
            supabase.from('users').select('*', { count: 'exact', head: true }),
            supabase.from('properties').select('*', { count: 'exact', head: true }).eq('status', 'active'),
            supabase.from('reviews').select('*', { count: 'exact', head: true }),
            supabase.from('bookings').select('*', { count: 'exact', head: true }),
            supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
            supabase.from('favourites').select('*', { count: 'exact', head: true })
        ]);
        return {
            users: users.count || 0,
            listings: listings.count || 0,
            reviews: reviews.count || 0,
            bookings: bookings.count || 0,
            pendingBookings: pending.count || 0,
            favourites: favourites.count || 0
        };
    }
    return {
        users: sqlite.prepare('SELECT COUNT(*) AS c FROM users').get().c,
        listings: sqlite.prepare("SELECT COUNT(*) AS c FROM properties WHERE status = 'active'").get().c,
        reviews: sqlite.prepare('SELECT COUNT(*) AS c FROM reviews').get().c,
        bookings: sqlite.prepare('SELECT COUNT(*) AS c FROM bookings').get().c,
        pendingBookings: sqlite.prepare("SELECT COUNT(*) AS c FROM bookings WHERE status = 'pending'").get().c,
        favourites: sqlite.prepare('SELECT COUNT(*) AS c FROM favourites').get().c
    };
}

async function getAdminReports() {
    if (USE_SUPABASE) {
        const users = await listUsers();
        const byRole = {};
        users.forEach((u) => { byRole[u.role] = (byRole[u.role] || 0) + 1; });
        const usersByRole = Object.entries(byRole).map(([role, count]) => ({ role, count }));

        const incoming = await listIncomingBookings({ adminAll: true });
        const recentBookings = incoming.slice(0, 10).map((b) => ({
            ...b,
            property_title: b.property_title,
            tenant_name: b.tenant_name
        }));

        const props = await listProperties({ adminAll: true });
        const { data: allBookings } = await supabase.from('bookings').select('property_id');
        const counts = {};
        (allBookings || []).forEach((b) => { counts[b.property_id] = (counts[b.property_id] || 0) + 1; });
        const topProperties = props
            .map((p) => ({ id: p.id, title: p.title, price: p.price, location: p.location, booking_count: counts[p.id] || 0 }))
            .sort((a, b) => b.booking_count - a.booking_count || b.id - a.id)
            .slice(0, 8);

        const recentListings = props
            .map((p) => ({ id: p.id, title: p.title, price: p.price, location: p.location, status: p.status, created_at: p.created_at }))
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
            .slice(0, 8);

        return { usersByRole, recentBookings, topProperties, recentListings };
    }
    return {
        usersByRole: sqlite.prepare('SELECT role, COUNT(*) AS count FROM users GROUP BY role').all(),
        recentBookings: sqlite.prepare(`
            SELECT b.*, p.title AS property_title, u.name AS tenant_name
            FROM bookings b JOIN properties p ON p.id = b.property_id JOIN users u ON u.id = b.user_id
            ORDER BY b.created_at DESC LIMIT 10
        `).all(),
        topProperties: sqlite.prepare(`
            SELECT p.id, p.title, p.price, p.location, COUNT(b.id) AS booking_count
            FROM properties p LEFT JOIN bookings b ON b.property_id = p.id
            GROUP BY p.id ORDER BY booking_count DESC, p.id DESC LIMIT 8
        `).all(),
        recentListings: sqlite.prepare(`
            SELECT id, title, price, location, status, created_at
            FROM properties ORDER BY created_at DESC LIMIT 8
        `).all()
    };
}

module.exports = {
    init,
    providerName,
    parseImages,
    findUserByEmail,
    findUserById,
    findUserPublicById,
    userExistsByEmail,
    createUser,
    updateUser,
    listUsers,
    deleteUser,
    getOwner,
    listProperties,
    findPropertyById,
    incrementPropertyViews,
    createProperty,
    updateProperty,
    updatePropertyRating,
    deleteProperty,
    listPropertyComments,
    createPropertyComment,
    findPropertyComment,
    deletePropertyComment,
    listReviews,
    createReview,
    avgPropertyRating,
    findReview,
    createReviewComment,
    findReviewComment,
    deleteReviewComment,
    findActiveBooking,
    createBooking,
    updateBooking,
    findBookingWithOwner,
    listUserBookings,
    listIncomingBookings,
    listFavouriteIds,
    addFavourite,
    removeFavourite,
    getAdminStats,
    getAdminReports
};
