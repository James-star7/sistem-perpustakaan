'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createAppServer } = require('../src/server');

function request(port, method, urlPath, { body, headers = {}, cookies = {} } = {}) {
  return new Promise((resolve, reject) => {
    const cookieHeader = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (cookieHeader) reqHeaders.Cookie = cookieHeader;
    if (payload !== null) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      { hostname: '127.0.0.1', port, path: urlPath, method, headers: reqHeaders },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          const newCookies = { ...cookies };
          const setCookies = res.headers['set-cookie'] || [];
          for (const sc of setCookies) {
            const [pair] = sc.split(';');
            const idx = pair.indexOf('=');
            const k = pair.slice(0, idx).trim();
            const v = pair.slice(idx + 1).trim();
            if (sc.includes('Max-Age=0')) {
              delete newCookies[k];
            } else {
              newCookies[k] = v;
            }
          }
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {}
          resolve({ status: res.statusCode, json, raw, cookies: newCookies });
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pustaka-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  let app = createAppServer({ dbPath });

  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  let port = app.server.address().port;

  console.log('1. Menguji proteksi pre-login CSRF & autentikasi...');
  // Login tanpa CSRF harus 403
  let res = await request(port, 'POST', '/api/auth/login', {
    body: { username: 'admin', password: 'admin123' },
  });
  assert.equal(res.status, 403, 'Login tanpa CSRF token harus ditolak (403)');

  // Ambil CSRF pre-login
  res = await request(port, 'GET', '/api/auth/csrf');
  assert.equal(res.status, 200);
  const preCsrf = res.json.csrfToken;
  let cookies = res.cookies;

  // Login password salah -> 401
  res = await request(port, 'POST', '/api/auth/login', {
    cookies,
    headers: { 'X-CSRF-Token': preCsrf },
    body: { username: 'admin', password: 'salahpassword' },
  });
  assert.equal(res.status, 401, 'Password salah harus ditolak (401)');

  // Login valid -> 200
  res = await request(port, 'POST', '/api/auth/login', {
    cookies,
    headers: { 'X-CSRF-Token': preCsrf },
    body: { username: 'admin', password: 'admin123' },
  });
  assert.equal(res.status, 200, 'Login valid harus berhasil (200)');
  const csrfToken = res.json.csrfToken;
  cookies = res.cookies;
  assert.ok(csrfToken && csrfToken.length >= 32, 'Session CSRF token harus dibuat');

  console.log('2. Menguji proteksi post-login CSRF pada endpoint CRUD...');
  // POST buku tanpa CSRF -> 403
  res = await request(port, 'POST', '/api/books', {
    cookies,
    body: { judul: 'Test Tanpa CSRF', penulis: 'Anonim', stok_total: 2 },
  });
  assert.equal(res.status, 403, 'Mutasi tanpa CSRF token harus ditolak (403)');

  // POST buku dengan CSRF palsu -> 403
  res = await request(port, 'POST', '/api/books', {
    cookies,
    headers: { 'X-CSRF-Token': 'token-palsu-123' },
    body: { judul: 'Test CSRF Palsu', penulis: 'Anonim', stok_total: 2 },
  });
  assert.equal(res.status, 403, 'Mutasi dengan CSRF token palsu harus ditolak (403)');

  console.log('3. Menguji CRUD Buku lengkap...');
  const samplePng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  // Reject invalid photo format (e.g. svg/script)
  res = await request(port, 'POST', '/api/books', {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
    body: {
      judul: 'Buku Foto Invalid',
      penulis: 'Tester',
      stok_total: 1,
      foto_sampul: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    },
  });
  assert.equal(res.status, 400, 'Format foto selain PNG/JPG/WEBP/GIF harus ditolak');

  // Create
  res = await request(port, 'POST', '/api/books', {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
    body: {
      kode_buku: 'BK-TEST-1',
      isbn: '978-602-000-111-2',
      judul: 'Algoritma & Struktur Data',
      penulis: 'Rinaldi Munir',
      penerbit: 'Informatika',
      tahun_terbit: 2022,
      kategori: 'Teknologi',
      lokasi_rak: 'Rak T-09',
      stok_total: 3,
      deskripsi: 'Buku panduan algoritma lengkap.',
      foto_sampul: samplePng,
    },
  });
  assert.equal(res.status, 201);
  const createdBook = res.json.book;
  assert.equal(createdBook.stok_tersedia, 3);
  assert.equal(createdBook.foto_sampul, samplePng, 'Foto sampul buku harus tersimpan');

  // List & filter endpoints (dashboard, books, loans, members, users)
  for (const ep of ['/api/dashboard', '/api/books', '/api/loans', '/api/members', '/api/users']) {
    const listRes = await request(port, 'GET', ep, { cookies });
    assert.equal(listRes.status, 200, `Endpoint ${ep} harus mengembalikan 200 OK`);
  }

  // Update
  res = await request(port, 'PUT', `/api/books/${createdBook.id}`, {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
    body: { judul: 'Algoritma & Struktur Data Edisi 2', stok_total: 4 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.book.judul, 'Algoritma & Struktur Data Edisi 2');
  assert.equal(res.json.book.stok_tersedia, 4);

  console.log('4. Menguji CRUD Anggota & Peminjaman/Pengembalian Buku...');
  res = await request(port, 'POST', '/api/members', {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
    body: { nama: 'Dewi Lestari', telepon: '081999888777', alamat: 'Jl. Melati No. 5' },
  });
  assert.equal(res.status, 201);
  const member = res.json.member;

  // Pinjam buku
  res = await request(port, 'POST', '/api/loans', {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
    body: {
      book_id: createdBook.id,
      member_id: member.id,
      tanggal_pinjam: '2026-12-01',
      tanggal_jatuh_tempo: '2026-12-08',
      catatan: 'Kondisi baik',
    },
  });
  assert.equal(res.status, 201);
  const loan = res.json.loan;

  // Verifikasi stok berkurang jadi 3
  res = await request(port, 'GET', `/api/books/${createdBook.id}`, { cookies });
  assert.equal(res.json.book.stok_tersedia, 3, 'Stok tersedia harus berkurang 1 saat dipinjam');

  // Kembalikan buku terlambat 2 hari -> denda otomatis 2000
  res = await request(port, 'POST', `/api/loans/${loan.id}/return`, {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
    body: { tanggal_kembali: '2026-12-10' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.loan.status, 'dikembalikan');
  assert.equal(res.json.loan.denda, 2000, 'Denda keterlambatan 2 hari harus Rp 2.000');

  // Verifikasi stok kembali jadi 4
  res = await request(port, 'GET', `/api/books/${createdBook.id}`, { cookies });
  assert.equal(res.json.book.stok_tersedia, 4, 'Stok tersedia harus kembali penuh setelah dikembalikan');

  console.log('5. Menguji persistensi data setelah server dimatikan & dinyalakan ulang...');
  await app.close();

  // Nyalakan ulang server dengan file SQLite yang sama
  app = createAppServer({ dbPath });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  port = app.server.address().port;

  // Sesi yang ada di SQLite bahkan tetap bertahan setelah restart!
  res = await request(port, 'GET', '/api/auth/me', { cookies });
  assert.equal(res.status, 200);
  assert.equal(res.json.authenticated, true, 'Sesi harus tetap aktif setelah restart');

  res = await request(port, 'GET', `/api/books/${createdBook.id}`, { cookies });
  assert.equal(res.status, 200);
  assert.equal(res.json.book.judul, 'Algoritma & Struktur Data Edisi 2', 'Data buku harus permanen');
  assert.equal(res.json.book.foto_sampul, samplePng, 'Foto sampul buku harus permanen setelah restart');

  // Logout & pastikan setelah logout tidak bisa akses API
  res = await request(port, 'POST', '/api/auth/logout', {
    cookies,
    headers: { 'X-CSRF-Token': csrfToken },
  });
  assert.equal(res.status, 200);
  cookies = res.cookies;

  res = await request(port, 'GET', '/api/books', { cookies });
  assert.equal(res.status, 401, 'Akses API setelah logout harus ditolak (401)');

  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('\nSEMUA PENGUJIAN BERHASIL (AUTH + CSRF + CRUD + PINJAM/KEMBALI + PERSISTENSI OFFLINE)!');
}

runTests().catch((err) => {
  console.error('PENGUJIAN GAGAL:', err);
  process.exit(1);
});
