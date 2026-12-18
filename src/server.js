'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { initDatabase } = require('./db');
const {
  SESSION_COOKIE_NAME,
  PRE_CSRF_COOKIE_NAME,
  SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  generateToken,
  safeEqual,
  parseCookies,
  buildCookie,
  applySecurityHeaders,
} = require('./security');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DENDA_PER_HARI = 1000; // Rp 1.000 per hari keterlambatan

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    const MAX_BYTES = 5 * 1024 * 1024; // 5MB (mendukung upload foto sampul buku)
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function todayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function calcOverdueDays(dueDateStr, returnDateStr) {
  const [dy, dm, dd] = dueDateStr.split('-').map(Number);
  const [ry, rm, rd] = returnDateStr.split('-').map(Number);
  const dueMs = Date.UTC(dy, dm - 1, dd);
  const retMs = Date.UTC(ry, rm - 1, rd);
  const diffDays = Math.floor((retMs - dueMs) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : 0;
}

function generateNextCode(db, table, column, prefix) {
  const rows = db.prepare(`SELECT ${column} AS code FROM ${table}`).all();
  let maxNum = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`);
  for (const r of rows) {
    const m = regex.exec(r.code || '');
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

function sanitizeCoverPhoto(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') {
    throw new Error('Format foto sampul tidak valid.');
  }
  const trimmed = value.trim();
  if (!trimmed) return '';
  const isValidDataUrl = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(
    trimmed
  );
  if (!isValidDataUrl) {
    throw new Error('Foto sampul harus berupa gambar berformat PNG, JPG, WEBP, atau GIF.');
  }
  if (trimmed.length > 3 * 1024 * 1024) {
    throw new Error('Ukuran foto sampul terlalu besar (maksimal 3MB).');
  }
  return trimmed;
}

function createAppServer(options = {}) {
  const db = initDatabase(options.dbPath);

  function getSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    if (!sid) return null;

    const row = db
      .prepare(
        `SELECT s.id AS session_id, s.csrf_token, s.expires_at,
                u.id AS user_id, u.username, u.nama_lengkap, u.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(sid);

    if (!row) return null;
    if (row.expires_at < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
      return null;
    }
    return {
      id: row.session_id,
      csrfToken: row.csrf_token,
      user: {
        id: row.user_id,
        username: row.username,
        nama_lengkap: row.nama_lengkap,
        role: row.role,
      },
    };
  }

  function verifySessionCsrf(req, session, body) {
    const headerToken = req.headers['x-csrf-token'];
    const token = typeof headerToken === 'string' ? headerToken : body && body._csrf;
    return safeEqual(token, session.csrfToken);
  }

  function serveStatic(req, res, pathname) {
    let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.join(PUBLIC_DIR, safePath);

    if (!fullPath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(fullPath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(fullPath).pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);

    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      return serveStatic(req, res, pathname);
    }

    let body = {};
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const msg =
          err.message === 'PAYLOAD_TOO_LARGE'
            ? 'Ukuran data terlalu besar.'
            : 'Format JSON tidak valid.';
        return sendJson(res, 400, { error: msg });
      }
    }

    try {
      // ================== AUTH ROUTES ==================
      if (pathname === '/api/auth/csrf' && method === 'GET') {
        const token = generateToken(32);
        const cookie = buildCookie(PRE_CSRF_COOKIE_NAME, token, {
          httpOnly: true,
          sameSite: 'Strict',
          maxAge: 60 * 30,
        });
        return sendJson(res, 200, { csrfToken: token }, { 'Set-Cookie': cookie });
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const session = getSession(req);
        if (!session) {
          return sendJson(res, 200, { authenticated: false });
        }
        return sendJson(res, 200, {
          authenticated: true,
          user: session.user,
          csrfToken: session.csrfToken,
        });
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const cookies = parseCookies(req.headers.cookie);
        const preCsrfCookie = cookies[PRE_CSRF_COOKIE_NAME];
        const sentToken = req.headers['x-csrf-token'] || body._csrf;
        if (!preCsrfCookie || !safeEqual(sentToken, preCsrfCookie)) {
          return sendJson(res, 403, {
            error: 'Token CSRF tidak valid. Muat ulang halaman lalu coba login kembali.',
          });
        }

        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        if (!username || !password) {
          return sendJson(res, 400, { error: 'Username dan password wajib diisi.' });
        }

        const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
        if (!user || !verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, { error: 'Username atau password salah.' });
        }

        // Bersihkan sesi yang sudah kedaluwarsa
        db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

        const sessionId = generateToken(32);
        const csrfToken = generateToken(32);
        const expiresAt = Date.now() + SESSION_TTL_MS;

        db.prepare(
          'INSERT INTO sessions (id, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)'
        ).run(sessionId, user.id, csrfToken, expiresAt);

        const sidCookie = buildCookie(SESSION_COOKIE_NAME, sessionId, {
          httpOnly: true,
          sameSite: 'Strict',
          maxAge: Math.floor(SESSION_TTL_MS / 1000),
        });
        const clearPreCsrf = buildCookie(PRE_CSRF_COOKIE_NAME, '', {
          httpOnly: true,
          sameSite: 'Strict',
          maxAge: 0,
        });

        return sendJson(
          res,
          200,
          {
            message: 'Login berhasil.',
            user: {
              id: user.id,
              username: user.username,
              nama_lengkap: user.nama_lengkap,
              role: user.role,
            },
            csrfToken,
          },
          { 'Set-Cookie': [sidCookie, clearPreCsrf] }
        );
      }

      // ================== PROTECTED ROUTES ==================
      const session = getSession(req);
      if (!session) {
        return sendJson(res, 401, {
          error: 'Sesi tidak ditemukan atau sudah berakhir. Silakan login kembali.',
        });
      }

      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (!verifySessionCsrf(req, session, body)) {
          return sendJson(res, 403, {
            error: 'Token CSRF tidak valid atau tidak ditemukan.',
          });
        }
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
        const clearSid = buildCookie(SESSION_COOKIE_NAME, '', {
          httpOnly: true,
          sameSite: 'Strict',
          maxAge: 0,
        });
        return sendJson(res, 200, { message: 'Logout berhasil.' }, { 'Set-Cookie': clearSid });
      }

      if (pathname === '/api/auth/change-password' && method === 'POST') {
        const oldPassword = String(body.old_password || '');
        const newPassword = String(body.new_password || '');
        if (!oldPassword || newPassword.length < 6) {
          return sendJson(res, 400, {
            error: 'Password lama wajib diisi dan password baru minimal 6 karakter.',
          });
        }
        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user.id);
        if (!verifyPassword(oldPassword, user.password_hash)) {
          return sendJson(res, 400, { error: 'Password lama tidak sesuai.' });
        }
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
          hashPassword(newPassword),
          session.user.id
        );
        return sendJson(res, 200, { message: 'Password berhasil diperbarui.' });
      }

      // ================== DASHBOARD ==================
      if (pathname === '/api/dashboard' && method === 'GET') {
        const today = todayDateStr();
        const bookStats = db
          .prepare(
            `SELECT COUNT(*) AS total_judul,
                    COALESCE(SUM(stok_total), 0) AS total_eksemplar,
                    COALESCE(SUM(stok_tersedia), 0) AS tersedia
             FROM books`
          )
          .get();
        const memberStats = db
          .prepare(
            `SELECT COUNT(*) AS total_anggota,
                    SUM(CASE WHEN status = 'aktif' THEN 1 ELSE 0 END) AS anggota_aktif
             FROM members`
          )
          .get();
        const loanStats = db
          .prepare(
            `SELECT SUM(CASE WHEN status = 'dipinjam' THEN 1 ELSE 0 END) AS sedang_dipinjam,
                    SUM(CASE WHEN status = 'dipinjam' AND tanggal_jatuh_tempo < ? THEN 1 ELSE 0 END) AS terlambat,
                    SUM(CASE WHEN status = 'dikembalikan' THEN 1 ELSE 0 END) AS sudah_dikembalikan,
                    COALESCE(SUM(denda), 0) AS total_denda
             FROM loans`
          )
          .get(today);

        const recentLoans = db
          .prepare(
            `SELECT l.*, b.kode_buku, b.judul AS judul_buku, m.kode_anggota, m.nama AS nama_anggota
             FROM loans l
             JOIN books b ON b.id = l.book_id
             JOIN members m ON m.id = l.member_id
             ORDER BY l.id DESC
             LIMIT 8`
          )
          .all();

        return sendJson(res, 200, {
          stats: {
            total_judul: bookStats.total_judul || 0,
            total_eksemplar: bookStats.total_eksemplar || 0,
            tersedia: bookStats.tersedia || 0,
            total_anggota: memberStats.total_anggota || 0,
            anggota_aktif: memberStats.anggota_aktif || 0,
            sedang_dipinjam: loanStats.sedang_dipinjam || 0,
            terlambat: loanStats.terlambat || 0,
            sudah_dikembalikan: loanStats.sudah_dikembalikan || 0,
            total_denda: loanStats.total_denda || 0,
          },
          recentLoans,
        });
      }

      // ================== BOOKS CRUD ==================
      if (pathname === '/api/books' && method === 'GET') {
        const q = (parsedUrl.searchParams.get('q') || '').trim();
        const kategori = (parsedUrl.searchParams.get('kategori') || '').trim();
        const tersedia = parsedUrl.searchParams.get('tersedia');

        const conditions = [];
        const params = [];

        if (q) {
          conditions.push(
            '(kode_buku LIKE ? OR isbn LIKE ? OR judul LIKE ? OR penulis LIKE ? OR penerbit LIKE ? OR lokasi_rak LIKE ?)'
          );
          const like = `%${q}%`;
          params.push(like, like, like, like, like, like);
        }
        if (kategori && kategori !== 'semua') {
          conditions.push('kategori = ?');
          params.push(kategori);
        }
        if (tersedia === '1') {
          conditions.push('stok_tersedia > 0');
        }

        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const books = db.prepare(`SELECT * FROM books ${where} ORDER BY id DESC`).all(...params);
        const categories = db
          .prepare("SELECT DISTINCT kategori FROM books WHERE kategori != '' ORDER BY kategori ASC")
          .all()
          .map((r) => r.kategori);

        return sendJson(res, 200, { books, categories });
      }

      if (pathname === '/api/books' && method === 'POST') {
        const judul = String(body.judul || '').trim();
        const penulis = String(body.penulis || '').trim();
        if (!judul || !penulis) {
          return sendJson(res, 400, { error: 'Judul buku dan penulis wajib diisi.' });
        }
        const kode_buku =
          String(body.kode_buku || '').trim() || generateNextCode(db, 'books', 'kode_buku', 'BK');
        const isbn = String(body.isbn || '').trim();
        const penerbit = String(body.penerbit || '').trim();
        const tahun_terbit = body.tahun_terbit ? parseInt(body.tahun_terbit, 10) : null;
        const kategori = String(body.kategori || 'Umum').trim() || 'Umum';
        const lokasi_rak = String(body.lokasi_rak || '').trim();
        const stok_total = Math.max(0, parseInt(body.stok_total ?? 1, 10) || 0);
        const deskripsi = String(body.deskripsi || '').trim();
        let foto_sampul = '';
        try {
          foto_sampul = sanitizeCoverPhoto(body.foto_sampul);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }

        const result = db
          .prepare(
            `INSERT INTO books (kode_buku, isbn, judul, penulis, penerbit, tahun_terbit, kategori, lokasi_rak, stok_total, stok_tersedia, deskripsi, foto_sampul)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            kode_buku,
            isbn,
            judul,
            penulis,
            penerbit,
            Number.isNaN(tahun_terbit) ? null : tahun_terbit,
            kategori,
            lokasi_rak,
            stok_total,
            stok_total,
            deskripsi,
            foto_sampul
          );

        const created = db.prepare('SELECT * FROM books WHERE id = ?').get(result.lastInsertRowid);
        return sendJson(res, 201, { message: 'Buku berhasil ditambahkan.', book: created });
      }

      const bookIdMatch = /^\/api\/books\/(\d+)$/.exec(pathname);
      if (bookIdMatch) {
        const bookId = parseInt(bookIdMatch[1], 10);
        const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
        if (!existing) {
          return sendJson(res, 404, { error: 'Buku tidak ditemukan.' });
        }

        if (method === 'GET') {
          const loans = db
            .prepare(
              `SELECT l.*, m.kode_anggota, m.nama AS nama_anggota
               FROM loans l JOIN members m ON m.id = l.member_id
               WHERE l.book_id = ? ORDER BY l.id DESC LIMIT 10`
            )
            .all(bookId);
          return sendJson(res, 200, { book: existing, loans });
        }

        if (method === 'PUT') {
          const judul = String(body.judul ?? existing.judul).trim();
          const penulis = String(body.penulis ?? existing.penulis).trim();
          if (!judul || !penulis) {
            return sendJson(res, 400, { error: 'Judul buku dan penulis wajib diisi.' });
          }

          const activeLoansCount = db
            .prepare("SELECT COUNT(*) AS cnt FROM loans WHERE book_id = ? AND status = 'dipinjam'")
            .get(bookId).cnt;

          const stok_total = parseInt(body.stok_total ?? existing.stok_total, 10);
          if (Number.isNaN(stok_total) || stok_total < activeLoansCount) {
            return sendJson(res, 400, {
              error: `Stok total tidak boleh kurang dari jumlah buku yang sedang dipinjam (${activeLoansCount}).`,
            });
          }
          const stok_tersedia = stok_total - activeLoansCount;

          const kode_buku = String(body.kode_buku ?? existing.kode_buku).trim() || existing.kode_buku;
          const isbn = String(body.isbn ?? existing.isbn).trim();
          const penerbit = String(body.penerbit ?? existing.penerbit).trim();
          const tahunRaw = body.tahun_terbit === '' ? null : body.tahun_terbit ?? existing.tahun_terbit;
          const tahun_terbit = tahunRaw === null ? null : parseInt(tahunRaw, 10);
          const kategori = String(body.kategori ?? existing.kategori).trim() || 'Umum';
          const lokasi_rak = String(body.lokasi_rak ?? existing.lokasi_rak).trim();
          const deskripsi = String(body.deskripsi ?? existing.deskripsi).trim();
          let foto_sampul = existing.foto_sampul || '';
          if (body.foto_sampul !== undefined) {
            try {
              foto_sampul = sanitizeCoverPhoto(body.foto_sampul);
            } catch (err) {
              return sendJson(res, 400, { error: err.message });
            }
          }

          db.prepare(
            `UPDATE books
             SET kode_buku = ?, isbn = ?, judul = ?, penulis = ?, penerbit = ?,
                 tahun_terbit = ?, kategori = ?, lokasi_rak = ?,
                 stok_total = ?, stok_tersedia = ?, deskripsi = ?, foto_sampul = ?,
                 updated_at = datetime('now', 'localtime')
             WHERE id = ?`
          ).run(
            kode_buku,
            isbn,
            judul,
            penulis,
            penerbit,
            Number.isNaN(tahun_terbit) ? null : tahun_terbit,
            kategori,
            lokasi_rak,
            stok_total,
            stok_tersedia,
            deskripsi,
            foto_sampul,
            bookId
          );

          const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
          return sendJson(res, 200, { message: 'Data buku berhasil diperbarui.', book: updated });
        }

        if (method === 'DELETE') {
          const loanCount = db
            .prepare('SELECT COUNT(*) AS cnt FROM loans WHERE book_id = ?')
            .get(bookId).cnt;
          if (loanCount > 0) {
            return sendJson(res, 400, {
              error:
                'Buku tidak dapat dihapus karena masih tercatat dalam transaksi peminjaman. Hapus riwayat pinjaman terkait terlebih dahulu jika benar-benar ingin menghapus buku ini.',
            });
          }
          db.prepare('DELETE FROM books WHERE id = ?').run(bookId);
          return sendJson(res, 200, { message: 'Buku berhasil dihapus.' });
        }
      }

      // ================== MEMBERS CRUD ==================
      if (pathname === '/api/members' && method === 'GET') {
        const q = (parsedUrl.searchParams.get('q') || '').trim();
        const status = (parsedUrl.searchParams.get('status') || '').trim();
        const conditions = [];
        const params = [];

        if (q) {
          conditions.push('(kode_anggota LIKE ? OR nama LIKE ? OR telepon LIKE ? OR email LIKE ?)');
          const like = `%${q}%`;
          params.push(like, like, like, like);
        }
        if (status && status !== 'semua') {
          conditions.push('status = ?');
          params.push(status);
        }
        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const members = db
          .prepare(
            `SELECT m.*,
                    (SELECT COUNT(*) FROM loans l WHERE l.member_id = m.id AND l.status = 'dipinjam') AS pinjaman_aktif
             FROM members m ${where}
             ORDER BY m.id DESC`
          )
          .all(...params);
        return sendJson(res, 200, { members });
      }

      if (pathname === '/api/members' && method === 'POST') {
        const nama = String(body.nama || '').trim();
        if (!nama) {
          return sendJson(res, 400, { error: 'Nama anggota wajib diisi.' });
        }
        const kode_anggota =
          String(body.kode_anggota || '').trim() ||
          generateNextCode(db, 'members', 'kode_anggota', 'AGT');
        const telepon = String(body.telepon || '').trim();
        const email = String(body.email || '').trim();
        const alamat = String(body.alamat || '').trim();
        const status = body.status === 'nonaktif' ? 'nonaktif' : 'aktif';

        const result = db
          .prepare(
            `INSERT INTO members (kode_anggota, nama, telepon, email, alamat, status)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(kode_anggota, nama, telepon, email, alamat, status);

        const created = db
          .prepare('SELECT * FROM members WHERE id = ?')
          .get(result.lastInsertRowid);
        return sendJson(res, 201, { message: 'Anggota berhasil ditambahkan.', member: created });
      }

      const memberIdMatch = /^\/api\/members\/(\d+)$/.exec(pathname);
      if (memberIdMatch) {
        const memberId = parseInt(memberIdMatch[1], 10);
        const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
        if (!existing) {
          return sendJson(res, 404, { error: 'Anggota tidak ditemukan.' });
        }

        if (method === 'PUT') {
          const nama = String(body.nama ?? existing.nama).trim();
          if (!nama) {
            return sendJson(res, 400, { error: 'Nama anggota wajib diisi.' });
          }
          const kode_anggota =
            String(body.kode_anggota ?? existing.kode_anggota).trim() || existing.kode_anggota;
          const telepon = String(body.telepon ?? existing.telepon).trim();
          const email = String(body.email ?? existing.email).trim();
          const alamat = String(body.alamat ?? existing.alamat).trim();
          const status =
            body.status === 'nonaktif'
              ? 'nonaktif'
              : body.status === 'aktif'
                ? 'aktif'
                : existing.status;

          db.prepare(
            `UPDATE members
             SET kode_anggota = ?, nama = ?, telepon = ?, email = ?, alamat = ?, status = ?,
                 updated_at = datetime('now', 'localtime')
             WHERE id = ?`
          ).run(kode_anggota, nama, telepon, email, alamat, status, memberId);

          const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
          return sendJson(res, 200, { message: 'Data anggota berhasil diperbarui.', member: updated });
        }

        if (method === 'DELETE') {
          const loanCount = db
            .prepare('SELECT COUNT(*) AS cnt FROM loans WHERE member_id = ?')
            .get(memberId).cnt;
          if (loanCount > 0) {
            return sendJson(res, 400, {
              error: 'Anggota tidak dapat dihapus karena memiliki riwayat peminjaman.',
            });
          }
          db.prepare('DELETE FROM members WHERE id = ?').run(memberId);
          return sendJson(res, 200, { message: 'Anggota berhasil dihapus.' });
        }
      }

      // ================== LOANS CRUD & RETURN ==================
      if (pathname === '/api/loans' && method === 'GET') {
        const q = (parsedUrl.searchParams.get('q') || '').trim();
        const status = (parsedUrl.searchParams.get('status') || '').trim();
        const today = todayDateStr();

        const conditions = [];
        const params = [];

        if (q) {
          conditions.push(
            '(l.kode_pinjam LIKE ? OR b.judul LIKE ? OR b.kode_buku LIKE ? OR m.nama LIKE ? OR m.kode_anggota LIKE ?)'
          );
          const like = `%${q}%`;
          params.push(like, like, like, like, like);
        }
        if (status === 'dipinjam') {
          conditions.push("l.status = 'dipinjam'");
        } else if (status === 'dikembalikan') {
          conditions.push("l.status = 'dikembalikan'");
        } else if (status === 'terlambat') {
          conditions.push("l.status = 'dipinjam' AND l.tanggal_jatuh_tempo < ?");
          params.push(today);
        }

        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const loans = db
          .prepare(
            `SELECT l.*, b.kode_buku, b.judul AS judul_buku, b.penulis AS penulis_buku,
                    m.kode_anggota, m.nama AS nama_anggota,
                    u.nama_lengkap AS nama_petugas
             FROM loans l
             JOIN books b ON b.id = l.book_id
             JOIN members m ON m.id = l.member_id
             LEFT JOIN users u ON u.id = l.user_id
             ${where}
             ORDER BY l.id DESC`
          )
          .all(...params)
          .map((loan) => {
            const terlambat_hari =
              loan.status === 'dipinjam'
                ? calcOverdueDays(loan.tanggal_jatuh_tempo, today)
                : loan.tanggal_kembali
                  ? calcOverdueDays(loan.tanggal_jatuh_tempo, loan.tanggal_kembali)
                  : 0;
            return {
              ...loan,
              terlambat_hari,
              estimasi_denda:
                loan.status === 'dipinjam' ? terlambat_hari * DENDA_PER_HARI : loan.denda,
            };
          });

        return sendJson(res, 200, { loans, denda_per_hari: DENDA_PER_HARI });
      }

      if (pathname === '/api/loans' && method === 'POST') {
        const bookId = parseInt(body.book_id, 10);
        const memberId = parseInt(body.member_id, 10);
        if (!bookId || !memberId) {
          return sendJson(res, 400, { error: 'Buku dan anggota peminjam wajib dipilih.' });
        }

        const tanggal_pinjam = String(body.tanggal_pinjam || todayDateStr()).trim();
        const tanggal_jatuh_tempo = String(
          body.tanggal_jatuh_tempo || addDaysDateStr(tanggal_pinjam, 7)
        ).trim();
        const catatan = String(body.catatan || '').trim();

        const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
        if (!book) return sendJson(res, 404, { error: 'Buku tidak ditemukan.' });
        if (book.stok_tersedia <= 0) {
          return sendJson(res, 400, { error: 'Stok buku ini sedang habis / tidak tersedia.' });
        }

        const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
        if (!member) return sendJson(res, 404, { error: 'Anggota tidak ditemukan.' });
        if (member.status !== 'aktif') {
          return sendJson(res, 400, {
            error: 'Anggota berstatus nonaktif dan tidak dapat meminjam buku.',
          });
        }

        const kode_pinjam = generateNextCode(db, 'loans', 'kode_pinjam', 'PNJ');

        db.exec('BEGIN');
        try {
          db.prepare(
            "UPDATE books SET stok_tersedia = stok_tersedia - 1, updated_at = datetime('now', 'localtime') WHERE id = ? AND stok_tersedia > 0"
          ).run(bookId);

          const result = db
            .prepare(
              `INSERT INTO loans (kode_pinjam, book_id, member_id, user_id, tanggal_pinjam, tanggal_jatuh_tempo, status, catatan)
               VALUES (?, ?, ?, ?, ?, ?, 'dipinjam', ?)`
            )
            .run(kode_pinjam, bookId, memberId, session.user.id, tanggal_pinjam, tanggal_jatuh_tempo, catatan);

          db.exec('COMMIT');

          const created = db
            .prepare(
              `SELECT l.*, b.kode_buku, b.judul AS judul_buku, m.kode_anggota, m.nama AS nama_anggota
               FROM loans l
               JOIN books b ON b.id = l.book_id
               JOIN members m ON m.id = l.member_id
               WHERE l.id = ?`
            )
            .get(result.lastInsertRowid);

          return sendJson(res, 201, { message: 'Peminjaman buku berhasil dicatat.', loan: created });
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      }

      const loanReturnMatch = /^\/api\/loans\/(\d+)\/return$/.exec(pathname);
      if (loanReturnMatch && method === 'POST') {
        const loanId = parseInt(loanReturnMatch[1], 10);
        const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
        if (!loan) return sendJson(res, 404, { error: 'Transaksi peminjaman tidak ditemukan.' });
        if (loan.status === 'dikembalikan') {
          return sendJson(res, 400, { error: 'Buku pada transaksi ini sudah dikembalikan.' });
        }

        const tanggal_kembali = String(body.tanggal_kembali || todayDateStr()).trim();
        const overdueDays = calcOverdueDays(loan.tanggal_jatuh_tempo, tanggal_kembali);
        const denda =
          body.denda !== undefined && body.denda !== ''
            ? Math.max(0, parseInt(body.denda, 10) || 0)
            : overdueDays * DENDA_PER_HARI;
        const catatan = body.catatan !== undefined ? String(body.catatan).trim() : loan.catatan;

        db.exec('BEGIN');
        try {
          db.prepare(
            `UPDATE loans
             SET status = 'dikembalikan', tanggal_kembali = ?, denda = ?, catatan = ?,
                 updated_at = datetime('now', 'localtime')
             WHERE id = ?`
          ).run(tanggal_kembali, denda, catatan, loanId);

          db.prepare(
            `UPDATE books
             SET stok_tersedia = MIN(stok_total, stok_tersedia + 1),
                 updated_at = datetime('now', 'localtime')
             WHERE id = ?`
          ).run(loan.book_id);

          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }

        const updated = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
        return sendJson(res, 200, {
          message: 'Pengembalian buku berhasil dicatat.',
          loan: updated,
          terlambat_hari: overdueDays,
        });
      }

      const loanIdMatch = /^\/api\/loans\/(\d+)$/.exec(pathname);
      if (loanIdMatch) {
        const loanId = parseInt(loanIdMatch[1], 10);
        const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
        if (!loan) return sendJson(res, 404, { error: 'Transaksi peminjaman tidak ditemukan.' });

        if (method === 'PUT') {
          const tanggal_jatuh_tempo = String(
            body.tanggal_jatuh_tempo ?? loan.tanggal_jatuh_tempo
          ).trim();
          const catatan = String(body.catatan ?? loan.catatan).trim();
          const denda =
            body.denda !== undefined ? Math.max(0, parseInt(body.denda, 10) || 0) : loan.denda;

          db.prepare(
            `UPDATE loans
             SET tanggal_jatuh_tempo = ?, catatan = ?, denda = ?,
                 updated_at = datetime('now', 'localtime')
             WHERE id = ?`
          ).run(tanggal_jatuh_tempo, catatan, denda, loanId);

          const updated = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
          return sendJson(res, 200, { message: 'Transaksi berhasil diperbarui.', loan: updated });
        }

        if (method === 'DELETE') {
          db.exec('BEGIN');
          try {
            if (loan.status === 'dipinjam') {
              db.prepare(
                `UPDATE books
                 SET stok_tersedia = MIN(stok_total, stok_tersedia + 1),
                     updated_at = datetime('now', 'localtime')
                 WHERE id = ?`
              ).run(loan.book_id);
            }
            db.prepare('DELETE FROM loans WHERE id = ?').run(loanId);
            db.exec('COMMIT');
          } catch (err) {
            db.exec('ROLLBACK');
            throw err;
          }
          return sendJson(res, 200, { message: 'Data transaksi peminjaman berhasil dihapus.' });
        }
      }

      // ================== USERS CRUD (ADMIN ONLY FOR MUTATION) ==================
      if (pathname === '/api/users' && method === 'GET') {
        const users = db
          .prepare('SELECT id, username, nama_lengkap, role, created_at FROM users ORDER BY id ASC')
          .all();
        return sendJson(res, 200, { users });
      }

      if (pathname === '/api/users' && method === 'POST') {
        if (session.user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Hanya admin yang dapat menambah akun petugas.' });
        }
        const username = String(body.username || '').trim();
        const nama_lengkap = String(body.nama_lengkap || '').trim();
        const password = String(body.password || '');
        const role = body.role === 'admin' ? 'admin' : 'petugas';
        if (!username || !nama_lengkap || password.length < 6) {
          return sendJson(res, 400, {
            error: 'Username, nama lengkap, dan password (min. 6 karakter) wajib diisi.',
          });
        }
        const result = db
          .prepare(
            'INSERT INTO users (username, nama_lengkap, role, password_hash) VALUES (?, ?, ?, ?)'
          )
          .run(username, nama_lengkap, role, hashPassword(password));
        const created = db
          .prepare('SELECT id, username, nama_lengkap, role, created_at FROM users WHERE id = ?')
          .get(result.lastInsertRowid);
        return sendJson(res, 201, { message: 'Akun petugas berhasil ditambahkan.', user: created });
      }

      const userIdMatch = /^\/api\/users\/(\d+)$/.exec(pathname);
      if (userIdMatch) {
        if (session.user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Hanya admin yang dapat mengelola akun petugas.' });
        }
        const targetId = parseInt(userIdMatch[1], 10);
        const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
        if (!existing) return sendJson(res, 404, { error: 'Akun tidak ditemukan.' });

        if (method === 'PUT') {
          const nama_lengkap = String(body.nama_lengkap ?? existing.nama_lengkap).trim();
          const role = body.role === 'admin' ? 'admin' : 'petugas';
          if (body.password && String(body.password).length < 6) {
            return sendJson(res, 400, { error: 'Password baru minimal 6 karakter.' });
          }
          if (body.password) {
            db.prepare(
              'UPDATE users SET nama_lengkap = ?, role = ?, password_hash = ? WHERE id = ?'
            ).run(nama_lengkap, role, hashPassword(body.password), targetId);
          } else {
            db.prepare('UPDATE users SET nama_lengkap = ?, role = ? WHERE id = ?').run(
              nama_lengkap,
              role,
              targetId
            );
          }
          const updated = db
            .prepare('SELECT id, username, nama_lengkap, role, created_at FROM users WHERE id = ?')
            .get(targetId);
          return sendJson(res, 200, { message: 'Akun petugas berhasil diperbarui.', user: updated });
        }

        if (method === 'DELETE') {
          if (targetId === session.user.id) {
            return sendJson(res, 400, { error: 'Tidak dapat menghapus akun yang sedang aktif.' });
          }
          db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
          return sendJson(res, 200, { message: 'Akun petugas berhasil dihapus.' });
        }
      }

      return sendJson(res, 404, { error: 'Endpoint API tidak ditemukan.' });
    } catch (err) {
      if (err && err.message && err.message.includes('UNIQUE constraint failed')) {
        return sendJson(res, 409, {
          error: 'Data duplikat terdeteksi (kode atau username sudah digunakan).',
        });
      }
      console.error('[SERVER ERROR]', err);
      return sendJson(res, 500, { error: 'Terjadi kesalahan internal pada server.' });
    }
  });

  return {
    server,
    db,
    close() {
      return new Promise((resolve) => {
        server.close(() => {
          try {
            db.close();
          } catch {}
          resolve();
        });
      });
    },
  };
}

if (require.main === module) {
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const HOST = process.env.HOST || '127.0.0.1';
  const app = createAppServer();

  app.server.listen(PORT, HOST, () => {
    console.log('====================================================');
    console.log('  SISTEM PERPUSTAKAAN OFFLINE (PustakaLokal)');
    console.log(`  Berjalan di : http://${HOST}:${PORT}`);
    console.log('  Database    : data/perpustakaan.db (SQLite WAL)');
    console.log('  Login Awal  : admin / admin123');
    console.log('====================================================');
  });

  const shutdown = () => {
    console.log('\nMenutup server dan menyimpan database dengan aman...');
    app.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createAppServer };
