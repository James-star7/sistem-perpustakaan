'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./security');

const DEFAULT_DB_DIR = path.join(__dirname, '..', 'data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DB_DIR, 'perpustakaan.db');

function initDatabase(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);

  // WAL mode & FULL synchronous memastikan data aman & tidak hilang saat komputer dimatikan
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = FULL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      nama_lengkap TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'petugas' CHECK (role IN ('admin', 'petugas')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      csrf_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_buku TEXT UNIQUE NOT NULL,
      isbn TEXT DEFAULT '',
      judul TEXT NOT NULL,
      penulis TEXT NOT NULL,
      penerbit TEXT DEFAULT '',
      tahun_terbit INTEGER,
      kategori TEXT DEFAULT 'Umum',
      lokasi_rak TEXT DEFAULT '',
      stok_total INTEGER NOT NULL DEFAULT 1 CHECK (stok_total >= 0),
      stok_tersedia INTEGER NOT NULL DEFAULT 1 CHECK (stok_tersedia >= 0),
      deskripsi TEXT DEFAULT '',
      foto_sampul TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_anggota TEXT UNIQUE NOT NULL,
      nama TEXT NOT NULL,
      telepon TEXT DEFAULT '',
      email TEXT DEFAULT '',
      alamat TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'nonaktif')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_pinjam TEXT UNIQUE NOT NULL,
      book_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      user_id INTEGER,
      tanggal_pinjam TEXT NOT NULL,
      tanggal_jatuh_tempo TEXT NOT NULL,
      tanggal_kembali TEXT,
      status TEXT NOT NULL DEFAULT 'dipinjam' CHECK (status IN ('dipinjam', 'dikembalikan')),
      denda INTEGER NOT NULL DEFAULT 0,
      catatan TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE RESTRICT,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE RESTRICT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
    CREATE INDEX IF NOT EXISTS idx_loans_book ON loans(book_id);
    CREATE INDEX IF NOT EXISTS idx_loans_member ON loans(member_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
  `);

  // Migrasi aman untuk database lama yang belum memiliki kolom foto_sampul
  const bookColumns = db.prepare('PRAGMA table_info(books)').all();
  if (!bookColumns.some((col) => col.name === 'foto_sampul')) {
    db.exec("ALTER TABLE books ADD COLUMN foto_sampul TEXT DEFAULT '';");
  }

  seedInitialData(db);

  return db;
}

function seedInitialData(db) {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) {
    db.prepare(
      'INSERT INTO users (username, nama_lengkap, role, password_hash) VALUES (?, ?, ?, ?)'
    ).run('admin', 'Administrator Perpustakaan', 'admin', hashPassword('admin123'));
  }

  const bookCount = db.prepare('SELECT COUNT(*) AS cnt FROM books').get().cnt;
  if (bookCount === 0) {
    const insertBook = db.prepare(`
      INSERT INTO books (kode_buku, isbn, judul, penulis, penerbit, tahun_terbit, kategori, lokasi_rak, stok_total, stok_tersedia, deskripsi)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertBook.run(
      'BK-001',
      '978-602-291-001-1',
      'Laskar Pelangi',
      'Andrea Hirata',
      'Bentang Pustaka',
      2005,
      'Fiksi',
      'Rak A-01',
      5,
      5,
      'Kisah inspiratif perjuangan sepuluh anak Belitung dalam mengejar pendidikan dan mimpi.'
    );
    insertBook.run(
      'BK-002',
      '978-602-03-3295-6',
      'Bumi Manusia',
      'Pramoedya Ananta Toer',
      'Lentera Dipantara',
      1980,
      'Sastra',
      'Rak A-02',
      4,
      4,
      'Novel sejarah pertama dari Tetralogi Buru yang berlatar Hindia Belanda awal abad ke-20.'
    );
    insertBook.run(
      'BK-003',
      '978-0-13-235088-4',
      'Clean Code',
      'Robert C. Martin',
      'Prentice Hall',
      2008,
      'Teknologi',
      'Rak C-04',
      3,
      3,
      'Panduan praktis menulis kode perangkat lunak yang bersih, mudah dibaca, dan mudah dirawat.'
    );
  }

  const memberCount = db.prepare('SELECT COUNT(*) AS cnt FROM members').get().cnt;
  if (memberCount === 0) {
    const insertMember = db.prepare(`
      INSERT INTO members (kode_anggota, nama, telepon, email, alamat, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertMember.run(
      'AGT-001',
      'Budi Santoso',
      '081234567890',
      'budi@example.com',
      'Jl. Merdeka No. 10',
      'aktif'
    );
    insertMember.run(
      'AGT-002',
      'Siti Rahmawati',
      '082345678901',
      'siti@example.com',
      'Jl. Sudirman No. 25',
      'aktif'
    );
  }
}

module.exports = {
  initDatabase,
  DEFAULT_DB_PATH,
};
