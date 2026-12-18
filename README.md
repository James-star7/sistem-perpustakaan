# Perpustakaan Wisma Sahabat Yesus

Aplikasi manajemen peminjaman dan pengembalian buku perpustakaan **100% offline** (tanpa internet, tanpa `npm install`, tanpa paket eksternal) berbasis **Node.js + SQLite**.

---

## Fitur Utama

1. **Data Buku Lengkap + Foto Sampul**
   - Input Kode Buku (otomatis/manual), ISBN, Judul, Penulis, Penerbit, Tahun Terbit, Kategori, Lokasi Rak, Stok Total & Tersedia, Deskripsi/Sinopsis, serta **upload foto sampul buku** (otomatis dikompres agar ringan & tersimpan permanen di database).
   - Dilengkapi pencarian cepat, filter kategori, filter buku tersedia, dan riwayat peminjaman per buku.
2. **CRUD Lengkap**
   - **Buku**: Tambah, Lihat Daftar & Detail, Cari/Filter, Edit, Hapus.
   - **Anggota**: Tambah, Lihat, Cari/Filter, Edit, Hapus.
   - **Peminjaman & Pengembalian**: Catat peminjaman (stok berkurang otomatis), proses pengembalian (stok kembali otomatis + hitung denda keterlambatan Rp 1.000/hari), Edit, Hapus.
   - **Akun Petugas (Khusus Admin)**: Tambah, Edit, Hapus akun petugas & Ganti Password.
3. **Keamanan & Penyimpanan Offline Permanen**
   - Autentikasi username & password (hash `scrypt` + salt acak) dengan cookie sesi `HttpOnly; SameSite=Strict`.
   - Proteksi **CSRF Token** (`X-CSRF-Token`) pada login dan setiap perubahan data (`POST`, `PUT`, `PATCH`, `DELETE`).
   - Anti SQL Injection (*prepared statements*) & validasi upload gambar.
   - Database lokal SQLite (`data/perpustakaan.db`) dengan mode `WAL` & `synchronous=FULL` sehingga data **tidak akan ter-reset** saat komputer dimatikan.

---

## Alur Bisnis (Admin, Pengurus Perpustakaan & Peminjam)

Sistem ini dirancang sebagai **aplikasi meja perpustakaan (front-desk)**. Artinya, **peminjam/jemaat tidak perlu memiliki akun atau login ke sistem** — seluruh pencatatan dilakukan oleh **Admin** atau **Pengurus/Petugas Perpustakaan** di komputer perpustakaan.

### Pembagian Peran
| Peran | Akses ke Komputer/Sistem | Tugas & Wewenang |
| :--- | :--- | :--- |
| **Admin** | Login ke sistem (role `admin`) | Memiliki semua akses Petugas **ditambah** mengelola akun petugas (tambah, edit, hapus akun pengurus) dan mengganti password. |
| **Pengurus / Petugas Perpustakaan** | Login ke sistem (role `petugas`) | Mengelola data buku (tambah/edit/hapus + foto sampul), mendaftarkan anggota peminjam, mencatat peminjaman, memproses pengembalian & denda, serta mengganti password akunnya sendiri. |
| **Peminjam (Anggota / Jemaat)** | Tidak perlu login (datang langsung ke meja perpustakaan) | Mendaftar sebagai anggota lewat petugas, memilih buku yang ingin dipinjam, menerima buku, dan mengembalikan buku sebelum tanggal jatuh tempo. |

### Alur Operasional Sehari-hari
1. **Persiapan Awal (Admin)**
   - Admin membuka aplikasi (`MULAI.bat`), login, mengganti password awal, dan (jika perlu) membuatkan akun masing-masing untuk pengurus/petugas piket di menu **Akun & Keamanan**.
2. **Pendataan Koleksi Buku (Admin / Pengurus)**
   - Pengurus menginput daftar buku di menu **Data Buku** (judul, penulis, kode buku/ISBN, kategori, lokasi rak, jumlah stok, deskripsi, dan foto sampul).
3. **Pendaftaran Peminjam (Pengurus ↔ Peminjam)**
   - Jika jemaat/peminjam baru pertama kali meminjam, pengurus mendaftarkan datanya (nama, telepon, alamat) di menu **Data Anggota** sehingga mendapatkan kode anggota (contoh: `AGT-001`) dengan status **Aktif**.
4. **Proses Peminjaman Buku (Pengurus ↔ Peminjam)**
   - Peminjam menyerahkan buku yang dipilih ke meja petugas.
   - Pengurus membuka menu **Peminjaman & Kembali** → klik **+ Catat Peminjaman** → pilih nama anggota dan buku → tentukan tanggal jatuh tempo (otomatis 7 hari ke depan, bisa diubah) → simpan.
   - Sistem otomatis **mengurangi stok tersedia buku sebanyak 1** dan mencatat nama petugas yang melayani.
5. **Proses Pengembalian & Denda (Pengurus ↔ Peminjam)**
   - Saat peminjam mengembalikan buku, pengurus mencari transaksi terkait lalu klik **Kembalikan**.
   - Sistem otomatis mengecek apakah melewati tanggal jatuh tempo dan menghitung denda (`Rp 1.000/hari` keterlambatan, bisa disesuaikan jika ada kebijakan khusus).
   - Setelah dikonfirmasi, status berubah menjadi **Dikembalikan** dan **stok buku otomatis bertambah kembali**.
6. **Monitoring Harian (Admin / Pengurus)**
   - Melalui menu **Dashboard**, pengurus dapat langsung memantau total judul & eksemplar, buku yang sedang dipinjam, daftar pinjaman yang sudah terlambat, dan total denda.

---

## Apa Saja yang Dilakukan Sistem di Komputer?

Saat `MULAI.bat` atau `node src/server.js` dijalankan, komputer Anda bekerja sebagai **server lokal mini** (hanya di komputer itu sendiri, tidak terhubung ke internet):

1. **Menjalankan Server Web Lokal (`127.0.0.1:3000`)**  
   Node.js membuka layanan web lokal yang hanya bisa diakses dari browser di komputer tersebut (bukan dari internet).
2. **Menyimpan & Mengelola Database Lokal (`data/perpustakaan.db`)**  
   Setiap kali ada data baru/diubah (buku, foto sampul, anggota, peminjaman, pengembalian, akun), sistem langsung menyimpannya ke file SQLite di harddisk menggunakan mode `WAL` + `synchronous=FULL` agar data tetap aman walau komputer dimatikan.
3. **Menghitung Stok & Denda Secara Otomatis**  
   - Stok buku otomatis berkurang saat dipinjam, kembali penuh saat dikembalikan, dan mencegah buku dengan stok `0` atau anggota `nonaktif` untuk dipinjamkan.
   - Keterlambatan dan estimasi denda dihitung otomatis berdasarkan tanggal komputer saat ini.
4. **Memproses & Mengompres Foto Sampul Buku**  
   Saat petugas memilih file foto buku, browser otomatis memperkecil resolusi gambar (maksimal 600px) agar ringan, lalu server memvalidasi format gambar (`PNG/JPG/WEBP/GIF`) sebelum menyimpannya ke database.
5. **Menjaga Keamanan Akses di Belakang Layar**  
   - Memverifikasi username & password menggunakan enkripsi satu arah (`scrypt`).
   - Membuat sesi login aman (`HttpOnly; SameSite=Strict`) dan memvalidasi **CSRF Token** pada setiap aksi simpan/edit/hapus.

---

## Persyaratan Sistem

- **Node.js versi ≥ 22.5.0** (wajib, karena memakai modul bawaan `node:sqlite`).
- **Browser modern** (Chrome, Edge, Firefox, atau Safari).
- **Git** *(opsional, hanya jika ingin clone lewat terminal; bisa juga langsung Download ZIP dari GitHub)*.

---

## 1. Cara Clone Repository di Terminal

Buka **PowerShell** (Windows) atau **Terminal** (Mac/Linux), lalu jalankan:

```powershell
git clone https://github.com/James-star7/sistem-perpustakaan.git
cd sistem-perpustakaan
```

> **Alternatif tanpa Git:**
> 1. Buka halaman repository di GitHub: `https://github.com/James-star7/sistem-perpustakaan`
> 2. Klik tombol hijau **Code** → pilih **Download ZIP**.
> 3. Ekstrak file ZIP tersebut ke folder yang diinginkan, lalu buka folder hasil ekstraknya.

---

## 2. Cara Menjalankan Aplikasi

Karena aplikasi ini **tidak memakai paket npm eksternal**, Anda **tidak perlu** menjalankan `npm install`.

### Cara A: Klik Ganda (Paling Mudah di Windows)
1. Buka folder `sistem-perpustakaan`.
2. Klik ganda file **`MULAI.bat`**.
3. Jendela terminal akan terbuka dan browser otomatis membuka **`http://127.0.0.1:3000`**.

> **Penting:** Jangan tutup jendela hitam (terminal) selama aplikasi sedang digunakan, karena itu adalah server lokalnya.

### Cara B: Lewat Terminal / PowerShell
Di dalam folder `sistem-perpustakaan`, jalankan salah satu perintah berikut:

```powershell
node src/server.js
```
atau:
```powershell
npm start
```

Setelah muncul pesan bahwa server berjalan, buka browser dan kunjungi:
```text
http://127.0.0.1:3000
```

### Cara Mematikan Aplikasi
Saat selesai digunakan, klik jendela terminal lalu tekan **`Ctrl + C`** (atau langsung tutup jendela terminalnya). Semua data sudah tersimpan otomatis di harddisk.

---

## 3. Login Pertama Kali

- **Username:** `admin`
- **Password:** `admin123`

*(Disarankan segera mengganti password melalui menu **Akun & Keamanan** setelah login pertama).*

---

## 4. Cara Backup & Transfer Data ke Komputer Lain

Seluruh data buku (termasuk foto sampul), anggota, transaksi, dan akun tersimpan di folder **`data/`**.

1. **Matikan server terlebih dahulu** (`Ctrl + C` / tutup jendela terminal).
2. Salin **seluruh isi folder `data/`** secara bersamaan (jika ada file `-wal` dan `-shm`, wajib ikut disalin):
   - `data/perpustakaan.db`
   - `data/perpustakaan.db-wal`
   - `data/perpustakaan.db-shm`
3. Tempelkan ke folder `data/` di komputer tujuan (atau salin langsung satu folder `sistem-perpustakaan` utuh).
4. Jalankan kembali `MULAI.bat` atau `node src/server.js`.

---

## 5. Solusi Jika Terjadi Error (Troubleshooting)

### A. Error Belum Ada Node.js
**Gejala:**
- Windows PowerShell: `node : The term 'node' is not recognized as the name of a cmdlet, function, script file, or operable program.`
- Command Prompt (`MULAI.bat`): `'node' is not recognized as an internal or external command`
- Mac/Linux: `command not found: node`

**Solusi:**
1. Download **Node.js (pilih versi LTS terbaru / minimal versi 22.5.0)** di situs resmi: [https://nodejs.org](https://nodejs.org)
2. Jalankan file installer-nya → klik **Next** terus sampai selesai (pastikan opsi **Add to PATH** tetap tercentang — secara default sudah tercentang).
3. **Tutup semua jendela PowerShell / Terminal yang sedang terbuka**, lalu buka terminal yang baru.
4. Cek apakah Node.js sudah terpasang dengan perintah:
   ```powershell
   node -v
   ```
   Pastikan muncul versi **`v22.5.0` atau lebih tinggi** (misalnya `v22.14.0` atau `v24.x.x`).
5. Jalankan kembali aplikasi dengan `MULAI.bat` atau `node src/server.js`.

---

### B. Error Versi Node.js Terlalu Lama
**Gejala:**
- `Error: Cannot find module 'node:sqlite'`
- atau `ERR_UNKNOWN_BUILTIN_MODULE: No such built-in module: node:sqlite`

**Solusi:**
Versi Node.js di komputer masih di bawah `22.5.0` (misalnya versi 18 atau 20).
1. Cek versi saat ini dengan `node -v`.
2. Download dan instal **Node.js LTS terbaru (≥ 22.5.0)** dari [https://nodejs.org](https://nodejs.org) (installer akan otomatis memperbarui versi lama).
3. Tutup lalu buka ulang terminal, cek lagi dengan `node -v`, lalu jalankan ulang server.

---

### C. Error Belum Ada Git Saat `git clone`
**Gejala:**
- `'git' is not recognized as an internal or external command`

**Solusi:**
- **Cara cepat:** Gunakan fitur **Download ZIP** langsung dari halaman GitHub (tidak perlu instal Git).
- **Atau instal Git:** Download dari [https://git-scm.com/downloads](https://git-scm.com/downloads), instal dengan pengaturan default, tutup & buka ulang terminal, lalu jalankan `git clone` kembali.

---

### D. Error Port 3000 Sudah Dipakai (`EADDRINUSE`)
**Gejala:**
- `Error: listen EADDRINUSE: address already in use 127.0.0.1:3000`

**Solusi:**
Biasanya server aplikasi sudah sedang berjalan di jendela terminal lain.
- Cek taskbar/jendela terminal lain — jika sudah berjalan, langsung buka `http://127.0.0.1:3000` di browser.
- Atau jika ingin menjalankan di port lain (misalnya port `3001`), jalankan di PowerShell:
  ```powershell
  $env:PORT=3001
  node src/server.js
  ```
  Lalu buka `http://127.0.0.1:3001`.

---

### E. Tampilan Tidak Berubah Setelah Update Kode
Tekan **`Ctrl + F5`** (hard refresh) di browser agar cache CSS/JS lama dibersihkan.

---

## Menjalankan Pengujian Otomatis

Untuk memastikan autentikasi, CSRF, CRUD, peminjaman/pengembalian, foto sampul, dan persistensi database berjalan normal:

```powershell
npm test
```

---

## Struktur Proyek

```text
sistem-perpustakaan/
├── data/               # Database SQLite lokal (otomatis dibuat saat pertama kali jalan)
├── public/             # Antarmuka web (HTML, CSS tema Warm Sanctuary, JS)
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── src/                # Backend server & database (Node.js murni)
│   ├── server.js
│   ├── db.js
│   └── security.js
├── tests/              # Pengujian otomatis end-to-end
│   └── verify.js
├── MULAI.bat           # Shortcut 1-klik untuk menjalankan di Windows
├── package.json
└── README.md
```

---

© 2026 **jstar7**. All rights reserved.
