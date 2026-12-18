# PustakaLokal — Sistem Peminjaman & Pengembalian Buku Pustaka (Offline)

Aplikasi manajemen perpustakaan **100% offline** (tanpa internet, tanpa CDN, tanpa instalasi paket eksternal) berbasis **Node.js + SQLite**.

## Fitur Utama
1. **Input & Detail Buku Lengkap**: Kode Buku (otomatis/manual), ISBN, Judul, Penulis, Penerbit, Tahun Terbit, Kategori, Lokasi Rak, Stok Total & Tersedia, serta Deskripsi/Sinopsis + Riwayat Peminjaman per buku.
2. **CRUD Lengkap**:
   - **Buku**: Tambah, Lihat Daftar & Detail, Cari/Filter, Edit, Hapus.
   - **Anggota**: Tambah, Lihat, Cari/Filter, Edit, Hapus.
   - **Peminjaman & Pengembalian**: Catat peminjaman (stok berkurang otomatis), proses pengembalian (stok kembali otomatis + hitung denda keterlambatan Rp 1.000/hari), Edit, Hapus.
   - **Akun Petugas (Admin)**: Tambah, Edit, Hapus petugas & Ganti Password.
3. **Keamanan**:
   - **Autentikasi Username & Password**: Password di-hash menggunakan `crypto.scrypt` dengan salt acak & `timingSafeEqual`. Sesi disimpan di SQLite dengan cookie `HttpOnly; SameSite=Strict`.
   - **Proteksi CSRF Token**: Menggunakan token kriptografis (`X-CSRF-Token`) yang divalidasi di server (pre-login maupun post-login) pada setiap request `POST`, `PUT`, `PATCH`, dan `DELETE`.
   - **Anti SQL Injection & XSS**: Prepared statements SQLite dan escaping HTML + header keamanan CSP.
4. **Offline & Data Permanen**:
   - Database tersimpan lokal di `data/perpustakaan.db` menggunakan SQLite mode `WAL` & `synchronous=FULL`, sehingga data **tidak akan ter-reset** meskipun server atau komputer dimatikan.

## Cara Menjalankan
1. **Cara cepat (Windows)**: Klik ganda file `MULAI.bat`.
2. **Via Terminal**:
   ```powershell
   node src/server.js
   ```
3. Buka browser dan kunjungi `http://127.0.0.1:3000`.

## Akun Login Awal
- **Username**: `admin`
- **Password**: `admin123`

*(Disarankan segera mengganti password melalui menu **Akun & Keamanan** setelah login pertama).*

## Menjalankan Pengujian Otomatis
```powershell
npm test
```
