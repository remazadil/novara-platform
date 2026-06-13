const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'novara.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

function initSchema() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'student',
            student_id TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS properties (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            price INTEGER NOT NULL,
            location TEXT NOT NULL,
            description TEXT,
            type TEXT DEFAULT 'studio',
            images TEXT DEFAULT '[]',
            status TEXT DEFAULT 'active',
            views INTEGER DEFAULT 0,
            rating REAL DEFAULT 0,
            lat REAL DEFAULT 23.5880,
            lng REAL DEFAULT 58.3829,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (owner_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS property_comments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            property_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (property_id) REFERENCES properties(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            property_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
            comment TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (property_id) REFERENCES properties(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS review_comments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            review_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (review_id) REFERENCES reviews(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            property_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            move_in_date TEXT,
            duration_months INTEGER DEFAULT 3,
            status TEXT DEFAULT 'pending',
            rpm_reference TEXT,
            notes TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (property_id) REFERENCES properties(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS favourites (
            user_id INTEGER NOT NULL,
            property_id INTEGER NOT NULL,
            PRIMARY KEY (user_id, property_id),
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (property_id) REFERENCES properties(id)
        );
    `);
}

function ensureDemoData() {
    const hash = (pw) => bcrypt.hashSync(pw, 10);
    const insertUser = db.prepare(
        'INSERT OR IGNORE INTO users (name, email, password, role, student_id) VALUES (?, ?, ?, ?, ?)'
    );

    const demoUsers = [
        ['Student User', 'student@novara.com', 'student123', 'student', 'STU-1001'],
        ['Property Owner', 'owner@novara.com', 'owner123', 'owner', null],
        ['Admin User', 'admin@novara.com', 'admin123', 'admin', null],
        ['Service Owner', 'service@novara.com', 'service123', 'service', null]
    ];
    demoUsers.forEach(([name, email, pw, role, sid]) => {
        insertUser.run(name, email, hash(pw), role, sid);
    });

    const owner = db.prepare("SELECT id FROM users WHERE email = 'owner@novara.com'").get();
    if (!owner) return;

    const insertProp = db.prepare(`
        INSERT OR IGNORE INTO properties (id, owner_id, title, price, location, description, type, images, rating, lat, lng)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const props = [
        [1, owner.id, 'Cozy Studio Near Campus', 450, 'Near SQU', 'Fully furnished studio with WiFi.', 'studio', '[]', 4.8, 23.595, 58.405],
        [2, owner.id, 'Modern Shared Apartment', 350, 'City Center', 'Spacious shared apartment.', 'apartment', '[]', 4.5, 23.610, 58.540],
        [3, owner.id, 'Luxury Ensuite Room', 550, 'Student Village', 'Ensuite with private bathroom.', 'room', '[]', 4.9, 23.580, 58.420],
        [4, owner.id, 'Premium Studio Near MEC', 420, 'Knowledge Oasis Muscat', 'Sleek modern studio for MEC students. High-speed WiFi and study desk.', 'studio', '[]', 4.7, 23.6066, 58.3054],
        [5, owner.id, 'Budget Shared Room', 250, 'Al Khoudh', 'Affordable shared room close to public transport.', 'room', '[]', 4.2, 23.5850, 58.1750],
        [6, owner.id, 'Spacious Family Apartment', 600, 'Near MEC, Knowledge Oasis', 'Large 2-bedroom apartment with balcony and parking.', 'apartment', '[]', 4.6, 23.6020, 58.3100]
    ];
    props.forEach((p) => insertProp.run(...p));
}

function seedReviewsIfEmpty() {
    const count = db.prepare('SELECT COUNT(*) AS c FROM reviews').get().c;
    if (count > 0) return;
    const student = db.prepare("SELECT id FROM users WHERE email = 'student@novara.com'").get();
    if (!student) return;
    db.prepare(
        'INSERT INTO reviews (property_id, user_id, rating, comment) VALUES (1, ?, 5, ?)'
    ).run(student.id, 'Amazing place! Very clean and great location.');
}

initSchema();
ensureDemoData();
seedReviewsIfEmpty();

module.exports = db;
