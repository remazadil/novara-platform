require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'novara-dev-secret-change-in-production';
const RPM_WEBHOOK_URL = process.env.RPM_WEBHOOK_URL || '';

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const staticRoot = path.join(__dirname, '..');
app.use(express.static(staticRoot));

function isLettersOnlyName(name) {
    const trimmed = (name || '').trim();
    if (trimmed.length < 2) return false;
    return /^[\p{L}][\p{L}\s'.-]*$/u.test(trimmed) && !/\d/.test(trimmed);
}

function authMiddleware(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) {
        req.user = null;
        return next();
    }
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ error: 'Invalid or expired session' });
    }
}

function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Login required' });
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access only' });
    }
    next();
}

function publicUser(row) {
    if (!row) return null;
    return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        studentId: row.student_id || null
    };
}

function mapProperty(row, owner) {
    return {
        id: row.id,
        ownerId: row.owner_id,
        title: row.title,
        price: row.price,
        location: row.location,
        description: row.description,
        type: row.type,
        images: db.parseImages(row.images),
        status: row.status,
        views: row.views,
        rating: row.rating,
        lat: row.lat,
        lng: row.lng,
        createdAt: row.created_at,
        ownerName: owner?.name,
        ownerEmail: owner?.email
    };
}

function handleDbError(res, err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Server error' });
}

async function notifyRpmBooking(booking, property, user) {
    if (!RPM_WEBHOOK_URL) {
        return { synced: false, reference: `RPM-${booking.id}-${Date.now()}` };
    }
    try {
        const res = await fetch(RPM_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                bookingId: booking.id,
                propertyTitle: property.title,
                guestName: user.name,
                guestEmail: user.email,
                moveIn: booking.move_in_date,
                durationMonths: booking.duration_months
            })
        });
        if (!res.ok) throw new Error('RPM webhook failed');
        const data = await res.json().catch(() => ({}));
        return { synced: true, reference: data.reference || `RPM-${booking.id}` };
    } catch {
        return { synced: false, reference: `RPM-PENDING-${booking.id}` };
    }
}

// ——— Auth ———
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password, role = 'student', studentId } = req.body;
        if (!isLettersOnlyName(name)) {
            return res.status(400).json({
                error: 'الاسم يجب أن يحتوي على حروف فقط (بدون أرقام) — Name must be letters only, no numbers'
            });
        }
        if (!email || !password || password.length < 6) {
            return res.status(400).json({ error: 'Valid email and password (6+ chars) required' });
        }
        if (await db.userExistsByEmail(email)) {
            return res.status(409).json({ error: 'Email already registered' });
        }
        const user = await db.createUser({ name, email, password, role, studentId });
        const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
        res.json({ token, user: publicUser(user) });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await db.findUserByEmail(email);
        if (!user || !bcrypt.compareSync(password || '', user.password)) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }
        const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
        res.json({ token, user: publicUser(user) });
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/auth/me', authMiddleware, requireAuth, async (req, res) => {
    try {
        const user = await db.findUserPublicById(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json({ user: publicUser(user) });
    } catch (err) { handleDbError(res, err); }
});

app.put('/api/auth/profile', authMiddleware, requireAuth, async (req, res) => {
    try {
        const { name, studentId } = req.body;
        if (name !== undefined && !isLettersOnlyName(name)) {
            return res.status(400).json({ error: 'Name must contain letters only (no numbers)' });
        }
        const user = await db.updateUser(req.user.id, { name, studentId });
        res.json({ user: publicUser(user) });
    } catch (err) { handleDbError(res, err); }
});

// ——— Properties ———
app.get('/api/properties', authMiddleware, async (req, res) => {
    try {
        const { owner, status = 'active' } = req.query;
        let rows;
        if (owner === 'me') {
            if (!req.user) return res.status(401).json({ error: 'Login required' });
            rows = await db.listProperties({ ownerId: req.user.id });
        } else if (status === 'all' && req.user?.role === 'admin') {
            rows = await db.listProperties({ adminAll: true });
        } else {
            rows = await db.listProperties({ status });
        }
        const owners = {};
        const result = await Promise.all(rows.map(async (row) => {
            if (!owners[row.owner_id]) owners[row.owner_id] = await db.getOwner(row.owner_id);
            return mapProperty(row, owners[row.owner_id]);
        }));
        res.json({ properties: result });
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/properties/:id', async (req, res) => {
    try {
        const row = await db.incrementPropertyViews(req.params.id);
        if (!row) return res.status(404).json({ error: 'Property not found' });
        const owner = await db.getOwner(row.owner_id);
        res.json({ property: mapProperty(row, owner) });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/properties', authMiddleware, requireAuth, async (req, res) => {
    try {
        if (!['owner', 'landlord', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ error: 'Only property owners can add listings' });
        }
        const { title, price, location, description, type, images, status } = req.body;
        if (!title || !price || !location) {
            return res.status(400).json({ error: 'Title, price, and location are required' });
        }
        const row = await db.createProperty({
            ownerId: req.user.id, title, price, location, description, type, images, status
        });
        const owner = await db.getOwner(req.user.id);
        res.status(201).json({ property: mapProperty(row, owner) });
    } catch (err) { handleDbError(res, err); }
});

app.put('/api/properties/:id', authMiddleware, requireAuth, async (req, res) => {
    try {
        const row = await db.findPropertyById(req.params.id);
        if (!row) return res.status(404).json({ error: 'Not found' });
        if (row.owner_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not allowed' });
        }
        const { title, price, location, description, type, images, status } = req.body;
        const updated = await db.updateProperty(req.params.id, { title, price, location, description, type, images, status });
        const owner = await db.getOwner(updated.owner_id);
        res.json({ property: mapProperty(updated, owner) });
    } catch (err) { handleDbError(res, err); }
});

app.delete('/api/properties/:id', authMiddleware, requireAuth, async (req, res) => {
    try {
        const row = await db.findPropertyById(req.params.id);
        if (!row) return res.status(404).json({ error: 'Not found' });
        if (row.owner_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not allowed' });
        }
        await db.deleteProperty(req.params.id);
        res.json({ ok: true });
    } catch (err) { handleDbError(res, err); }
});

// ——— Property comments ———
app.get('/api/properties/:id/comments', async (req, res) => {
    try {
        const rows = await db.listPropertyComments(req.params.id);
        res.json({
            comments: rows.map((r) => ({
                id: r.id,
                body: r.body,
                createdAt: r.created_at,
                userName: r.user_name,
                userRole: r.user_role,
                userId: r.user_id
            }))
        });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/properties/:id/comments', authMiddleware, requireAuth, async (req, res) => {
    try {
        const { body } = req.body;
        if (!body || !body.trim()) return res.status(400).json({ error: 'Comment cannot be empty' });
        const prop = await db.findPropertyById(req.params.id);
        if (!prop) return res.status(404).json({ error: 'Property not found' });
        const comment = await db.createPropertyComment(req.params.id, req.user.id, body.trim());
        res.status(201).json({
            comment: {
                id: comment.id,
                body: comment.body,
                userName: comment.user_name,
                userRole: comment.user_role,
                userId: comment.user_id,
                createdAt: comment.created_at || new Date().toISOString()
            }
        });
    } catch (err) { handleDbError(res, err); }
});

app.delete('/api/comments/:commentId', authMiddleware, requireAuth, async (req, res) => {
    try {
        const row = await db.findPropertyComment(req.params.commentId);
        if (!row) return res.status(404).json({ error: 'Comment not found' });
        if (row.user_id !== req.user.id) {
            return res.status(403).json({
                error: 'Only the comment author can delete this. Property owners cannot remove comments.'
            });
        }
        await db.deletePropertyComment(req.params.commentId);
        res.json({ ok: true });
    } catch (err) { handleDbError(res, err); }
});

// ——— Reviews ———
app.get('/api/properties/:id/reviews', async (req, res) => {
    try {
        const rows = await db.listReviews(req.params.id);
        res.json({
            reviews: rows.map((r) => ({
                id: r.id,
                rating: r.rating,
                comment: r.comment,
                createdAt: r.created_at,
                userName: r.user_name,
                userId: r.user_id,
                thread: (r.thread || []).map((c) => ({
                    id: c.id,
                    body: c.body,
                    userName: c.user_name,
                    userId: c.user_id,
                    createdAt: c.created_at
                }))
            }))
        });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/properties/:id/reviews', authMiddleware, requireAuth, async (req, res) => {
    try {
        const { rating, comment } = req.body;
        const r = parseInt(rating, 10);
        if (!r || r < 1 || r > 5) return res.status(400).json({ error: 'Rating must be 1–5' });
        const prop = await db.findPropertyById(req.params.id);
        if (!prop) return res.status(404).json({ error: 'Property not found' });

        const review = await db.createReview(req.params.id, req.user.id, r, comment);
        const avg = await db.avgPropertyRating(req.params.id);
        await db.updatePropertyRating(req.params.id, avg || r);

        res.status(201).json({
            review: {
                id: review.id,
                rating: review.rating,
                comment: review.comment,
                userName: review.user_name,
                userId: review.user_id,
                thread: []
            }
        });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/reviews/:reviewId/comments', authMiddleware, requireAuth, async (req, res) => {
    try {
        const { body } = req.body;
        if (!body?.trim()) return res.status(400).json({ error: 'Comment cannot be empty' });
        const review = await db.findReview(req.params.reviewId);
        if (!review) return res.status(404).json({ error: 'Review not found' });
        const comment = await db.createReviewComment(req.params.reviewId, req.user.id, body.trim());
        res.status(201).json({
            comment: {
                id: comment.id,
                body: comment.body,
                userName: comment.user_name,
                userId: comment.user_id,
                createdAt: comment.created_at || new Date().toISOString()
            }
        });
    } catch (err) { handleDbError(res, err); }
});

app.delete('/api/review-comments/:commentId', authMiddleware, requireAuth, async (req, res) => {
    try {
        const row = await db.findReviewComment(req.params.commentId);
        if (!row) return res.status(404).json({ error: 'Comment not found' });
        if (row.user_id !== req.user.id) {
            return res.status(403).json({ error: 'Only the comment author can delete this reply' });
        }
        await db.deleteReviewComment(req.params.commentId);
        res.json({ ok: true });
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/rpm/status', (req, res) => {
    res.json({
        connected: !!RPM_WEBHOOK_URL,
        portalPath: '/rpm-connect.html',
        infoUrl: 'https://www.rpm-pro.com/',
        messageAr: 'الحجز عبر Novara يعمل الآن. ربط RPM Pro قيد التجهيز — تابع صفحة الربط.',
        messageEn: 'Novara online booking is active. RPM Pro sync is being set up — see the connect page.'
    });
});

// ——— Bookings ———
app.get('/api/bookings/check/:propertyId', authMiddleware, requireAuth, async (req, res) => {
    try {
        const active = await db.findActiveBooking(req.user.id, req.params.propertyId);
        res.json({ hasActiveBooking: !!active, booking: active || null });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/bookings', authMiddleware, requireAuth, async (req, res) => {
    try {
        const propertyId = parseInt(req.body.propertyId, 10);
        const { moveInDate, durationMonths, notes } = req.body;
        if (!propertyId) {
            return res.status(400).json({ error: 'propertyId is required', errorAr: 'رقم العقار مطلوب' });
        }
        const prop = await db.findPropertyById(propertyId);
        if (!prop) return res.status(404).json({ error: 'Property not found' });
        if (prop.owner_id === req.user.id) {
            return res.status(400).json({ error: 'You cannot book your own property' });
        }
        const existing = await db.findActiveBooking(req.user.id, propertyId);
        if (existing) {
            return res.status(409).json({
                error: 'You already have an active booking for this property',
                errorAr: 'عندك حجز نشط لهذا العقار — لا يمكن الحجز مرتين',
                bookingId: existing.id
            });
        }
        const booking = await db.createBooking({
            propertyId, userId: req.user.id, moveInDate, durationMonths, notes
        });
        const user = await db.findUserById(req.user.id);
        const rpm = await notifyRpmBooking(booking, prop, user);
        await db.updateBooking(booking.id, {
            rpm_reference: rpm.reference,
            status: rpm.synced ? 'confirmed' : 'pending'
        });
        res.status(201).json({
            booking: {
                id: booking.id,
                propertyId,
                moveInDate,
                durationMonths: durationMonths || 3,
                status: rpm.synced ? 'confirmed' : 'pending',
                rpmReference: rpm.reference,
                rpmSynced: rpm.synced
            },
            rpmPortal: '/rpm-connect.html',
            message: rpm.synced
                ? 'Booking submitted and sent to RPM'
                : 'Booking saved on Novara. RPM sync: see rpm-connect.html when ready.'
        });
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/bookings/me', authMiddleware, requireAuth, async (req, res) => {
    try {
        const rows = await db.listUserBookings(req.user.id);
        const seenActive = new Set();
        const bookings = rows.filter((row) => {
            if (row.status !== 'pending' && row.status !== 'confirmed') return true;
            if (seenActive.has(row.property_id)) return false;
            seenActive.add(row.property_id);
            return true;
        });
        res.json({ bookings });
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/bookings/incoming', authMiddleware, requireAuth, async (req, res) => {
    try {
        if (!['owner', 'landlord', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ error: 'Property owners only' });
        }
        const rows = await db.listIncomingBookings({
            ownerId: req.user.id,
            adminAll: req.user.role === 'admin'
        });
        res.json({ bookings: rows });
    } catch (err) { handleDbError(res, err); }
});

app.patch('/api/bookings/:id/status', authMiddleware, requireAuth, async (req, res) => {
    try {
        const bookingId = parseInt(req.params.id, 10);
        const { status } = req.body;
        const allowed = ['confirmed', 'rejected'];
        if (!allowed.includes(status)) {
            return res.status(400).json({
                error: 'Status must be confirmed or rejected',
                errorAr: 'الحالة يجب أن تكون confirmed أو rejected'
            });
        }
        const row = await db.findBookingWithOwner(bookingId);
        if (!row) return res.status(404).json({ error: 'Booking not found', errorAr: 'الحجز غير موجود' });
        const isOwner = row.owner_id === req.user.id;
        const isAdmin = req.user.role === 'admin';
        if (!isOwner && !isAdmin) {
            return res.status(403).json({ error: 'Not allowed', errorAr: 'غير مسموح لك بتعديل هذا الحجز' });
        }
        if (row.status !== 'pending') {
            return res.status(409).json({
                error: 'Only pending bookings can be updated',
                errorAr: 'يمكن تعديل الحجوزات المعلّقة فقط'
            });
        }
        const updated = await db.updateBooking(bookingId, { status });
        res.json({
            booking: updated,
            message: status === 'confirmed' ? 'Booking accepted' : 'Booking rejected',
            messageAr: status === 'confirmed' ? 'تم قبول الحجز' : 'تم رفض الحجز'
        });
    } catch (err) { handleDbError(res, err); }
});

// ——— Admin ———
app.get('/api/admin/stats', authMiddleware, requireAuth, requireAdmin, async (req, res) => {
    try {
        res.json(await db.getAdminStats());
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/admin/reports', authMiddleware, requireAuth, requireAdmin, async (req, res) => {
    try {
        res.json(await db.getAdminReports());
    } catch (err) { handleDbError(res, err); }
});

app.get('/api/admin/users', authMiddleware, requireAuth, requireAdmin, async (req, res) => {
    try {
        const rows = await db.listUsers();
        res.json({ users: rows.map(publicUser) });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/admin/users', authMiddleware, requireAuth, requireAdmin, async (req, res) => {
    try {
        const { name, email, password, role = 'student' } = req.body;
        if (!isLettersOnlyName(name)) {
            return res.status(400).json({ error: 'Name must be letters only (no numbers)' });
        }
        if (!email || !password || password.length < 6) {
            return res.status(400).json({ error: 'Valid email and password required' });
        }
        if (await db.userExistsByEmail(email)) {
            return res.status(409).json({ error: 'Email already exists' });
        }
        const user = await db.createUser({ name, email, password, role });
        res.status(201).json({ user: publicUser(user) });
    } catch (err) { handleDbError(res, err); }
});

app.delete('/api/admin/users/:id', authMiddleware, requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (id === req.user.id) return res.status(400).json({ error: 'Cannot delete your own account' });
        const user = await db.findUserById(id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        await db.deleteUser(id);
        res.json({ ok: true });
    } catch (err) { handleDbError(res, err); }
});

// ——— Favourites ———
app.get('/api/favourites', authMiddleware, requireAuth, async (req, res) => {
    try {
        const favourites = await db.listFavouriteIds(req.user.id);
        res.json({ favourites });
    } catch (err) { handleDbError(res, err); }
});

app.post('/api/favourites/:propertyId', authMiddleware, requireAuth, async (req, res) => {
    try {
        const propertyId = parseInt(req.params.propertyId, 10);
        const prop = await db.findPropertyById(propertyId);
        if (!prop) {
            return res.status(404).json({
                error: 'Property not found',
                errorAr: 'العقار غير موجود'
            });
        }
        await db.addFavourite(req.user.id, propertyId);
        res.json({ ok: true });
    } catch (err) { handleDbError(res, err); }
});

app.delete('/api/favourites/:propertyId', authMiddleware, requireAuth, async (req, res) => {
    try {
        await db.removeFavourite(req.user.id, parseInt(req.params.propertyId, 10));
        res.json({ ok: true });
    } catch (err) { handleDbError(res, err); }
});

app.get('/', (req, res) => {
    res.redirect('/index.html');
});

db.init().then((info) => {
    app.listen(PORT, () => {
        console.log('');
        console.log('  ========================================');
        console.log('  Novara is running!');
        console.log(`  Open in browser: http://localhost:${PORT}`);
        console.log('  Do NOT open index.html by double-click.');
        console.log('  ========================================');
        console.log('');
        if (info.provider === 'supabase') {
            console.log(`  Database: Supabase (${info.url})`);
        } else {
            console.log(`  Database: SQLite (${path.join(__dirname, 'novara.db')})`);
            console.log('  Tip: add SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in server/.env');
        }
        if (!RPM_WEBHOOK_URL) {
            console.log('  RPM: set RPM_WEBHOOK_URL env to sync online bookings with RPM Pro');
        }
    });
}).catch((err) => {
    console.error('Failed to start:', err.message);
    process.exit(1);
});
