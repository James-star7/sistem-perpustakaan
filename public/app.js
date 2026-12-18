'use strict';

(function () {
  const state = {
    user: null,
    csrfToken: null,
    currentTab: 'dashboard',
    books: [],
    members: [],
    loans: [],
    users: [],
    dendaPerHari: 1000,
  };

  // ================== HELPERS ==================
  const FALLBACK_ICON_SVGS = {
    book: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
    dashboard: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#D4A359" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>',
    books: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#D4A359" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
    loans: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#D4A359" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>',
    members: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#D4A359" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    account: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#D4A359" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>',
    logout: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#2B4C7E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>',
    database: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#2E7D5B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>',
    check: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#2E7D5B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
    alert: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#B8423E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  };

  function setupOfflineIconFallbacks() {
    document.querySelectorAll('img.api-icon').forEach((img) => {
      img.addEventListener('error', () => {
        if (img.dataset.fallbackApplied) return;
        img.dataset.fallbackApplied = '1';
        const key = img.dataset.fallback || 'book';
        const svg = FALLBACK_ICON_SVGS[key] || FALLBACK_ICON_SVGS.book;
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    });
  }
  setupOfflineIconFallbacks();

  function readAndCompressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        return reject(new Error('Pilih file gambar (PNG, JPG, WEBP, atau GIF).'));
      }
      if (file.size > 10 * 1024 * 1024) {
        return reject(new Error('Ukuran file gambar terlalu besar (maksimal 10MB).'));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const rawDataUrl = reader.result;
        const img = new Image();
        img.onerror = () => reject(new Error('File gambar tidak dapat dimuat.'));
        img.onload = () => {
          try {
            const MAX_DIM = 600;
            let { width, height } = img;
            if (width > MAX_DIM || height > MAX_DIM) {
              if (width > height) {
                height = Math.round((height * MAX_DIM) / width);
                width = MAX_DIM;
              } else {
                width = Math.round((width * MAX_DIM) / height);
                height = MAX_DIM;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            const compressed = canvas.toDataURL(mime, 0.82);
            resolve(compressed);
          } catch {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRupiah(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function todayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysStr(days) {
    const dt = new Date();
    dt.setDate(dt.getDate() + days);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  async function api(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && state.csrfToken) {
      headers['X-CSRF-Token'] = state.csrfToken;
    }

    const res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && url !== '/api/auth/login') {
        handleLoggedOut();
      }
      throw new Error(data.error || `Permintaan gagal (HTTP ${res.status})`);
    }
    return data;
  }

  // ================== MODAL ==================
  function openModal(title, htmlContent) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = htmlContent;
    document.getElementById('modal-overlay').classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-overlay').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  }

  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  // ================== AUTH ==================
  async function fetchPreLoginCsrf() {
    const data = await api('/api/auth/csrf');
    state.csrfToken = data.csrfToken;
  }

  function handleLoggedOut() {
    state.user = null;
    document.getElementById('app-view').classList.add('hidden');
    document.getElementById('login-view').classList.remove('hidden');
    fetchPreLoginCsrf().catch(() => {});
  }

  function handleLoggedIn(user, csrfToken) {
    state.user = user;
    state.csrfToken = csrfToken;
    document.getElementById('user-fullname').textContent = user.nama_lengkap;
    document.getElementById('user-role').textContent = user.role;
    document.getElementById('user-avatar').textContent = (user.nama_lengkap || 'U')[0].toUpperCase();
    document
      .getElementById('users-admin-section')
      .classList.toggle('hidden', user.role !== 'admin');

    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('app-view').classList.remove('hidden');
    switchTab('dashboard');
  }

  async function initAuth() {
    try {
      const me = await api('/api/auth/me');
      if (me.authenticated) {
        handleLoggedIn(me.user, me.csrfToken);
      } else {
        handleLoggedOut();
      }
    } catch {
      handleLoggedOut();
    }
  }

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    const btn = document.getElementById('login-submit-btn');
    errEl.classList.add('hidden');
    btn.disabled = true;

    try {
      if (!state.csrfToken) await fetchPreLoginCsrf();
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      document.getElementById('login-password').value = '';
      handleLoggedIn(res.user, res.csrfToken);
      showToast(`Selamat datang, ${res.user.nama_lengkap}!`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
      await fetchPreLoginCsrf().catch(() => {});
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {}
    handleLoggedOut();
    showToast('Anda telah keluar dari sistem.');
  });

  // ================== NAVIGATION ==================
  const TAB_META = {
    dashboard: ['Dashboard', 'Ringkasan inventaris buku dan transaksi pustaka'],
    books: ['Data Buku Pustaka', 'Kelola detail buku, stok, kategori, dan lokasi rak'],
    loans: ['Peminjaman & Pengembalian', 'Catat peminjaman baru, pengembalian buku, dan denda otomatis'],
    members: ['Data Anggota', 'Kelola daftar anggota peminjam perpustakaan'],
    account: ['Akun & Keamanan', 'Ganti password dan kelola akun petugas perpustakaan'],
  };

  function switchTab(tab) {
    state.currentTab = tab;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.tab-panel').forEach((sec) => {
      sec.classList.toggle('hidden', sec.id !== `tab-${tab}`);
    });
    const [title, subtitle] = TAB_META[tab] || ['Perpustakaan Wisma Sahabat Yesus', ''];
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;

    if (tab === 'dashboard') loadDashboard();
    if (tab === 'books') loadBooks();
    if (tab === 'loans') loadLoans();
    if (tab === 'members') loadMembers();
    if (tab === 'account' && state.user && state.user.role === 'admin') loadUsers();
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // ================== DASHBOARD ==================
  async function loadDashboard() {
    try {
      const data = await api('/api/dashboard');
      const s = data.stats;
      document.getElementById('stat-total-judul').textContent = s.total_judul;
      document.getElementById('stat-total-eksemplar').textContent = `${s.total_eksemplar} eksemplar total`;
      document.getElementById('stat-tersedia').textContent = s.tersedia;
      document.getElementById('stat-dipinjam').textContent = s.sedang_dipinjam;
      document.getElementById('stat-dikembalikan').textContent = `${s.sudah_dikembalikan} sudah dikembalikan`;
      document.getElementById('stat-terlambat').textContent = s.terlambat;
      document.getElementById('stat-denda').textContent = `Total denda: ${formatRupiah(s.total_denda)}`;

      const tbody = document.getElementById('dash-recent-loans');
      if (!data.recentLoans.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Belum ada transaksi peminjaman.</td></tr>';
        return;
      }
      const today = todayStr();
      tbody.innerHTML = data.recentLoans
        .map((l) => {
          const isOverdue = l.status === 'dipinjam' && l.tanggal_jatuh_tempo < today;
          const badge =
            l.status === 'dikembalikan'
              ? '<span class="badge badge-success">Dikembalikan</span>'
              : isOverdue
                ? '<span class="badge badge-danger">Terlambat</span>'
                : '<span class="badge badge-warning">Dipinjam</span>';
          return `
            <tr>
              <td><code>${esc(l.kode_pinjam)}</code></td>
              <td><div class="cell-title">${esc(l.judul_buku)}</div><div class="cell-sub">${esc(l.kode_buku)}</div></td>
              <td><div class="cell-title">${esc(l.nama_anggota)}</div><div class="cell-sub">${esc(l.kode_anggota)}</div></td>
              <td>${esc(l.tanggal_pinjam)}</td>
              <td>${esc(l.tanggal_jatuh_tempo)}</td>
              <td>${badge}</td>
            </tr>
          `;
        })
        .join('');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  document.getElementById('dash-quick-loan').addEventListener('click', () => openLoanCreateModal());

  // ================== BOOKS CRUD ==================
  async function loadBooks() {
    const q = document.getElementById('book-search').value.trim();
    const kategori = document.getElementById('book-category-filter').value;
    const tersedia = document.getElementById('book-available-only').checked ? '1' : '';
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (kategori && kategori !== 'semua') params.set('kategori', kategori);
    if (tersedia) params.set('tersedia', tersedia);

    try {
      const data = await api(`/api/books?${params.toString()}`);
      state.books = data.books;

      const catSelect = document.getElementById('book-category-filter');
      const prevCat = catSelect.value;
      catSelect.innerHTML =
        '<option value="semua">Semua Kategori</option>' +
        data.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      if ([...catSelect.options].some((o) => o.value === prevCat)) {
        catSelect.value = prevCat;
      }

      const tbody = document.getElementById('books-tbody');
      if (!data.books.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Tidak ada buku yang ditemukan.</td></tr>';
        return;
      }

      tbody.innerHTML = data.books
        .map((b) => {
          const stokBadge =
            b.stok_tersedia > 0
              ? `<span class="badge badge-success">${b.stok_tersedia} / ${b.stok_total} tersedia</span>`
              : `<span class="badge badge-danger">0 / ${b.stok_total} habis</span>`;
          const coverHtml = b.foto_sampul
            ? `<img class="book-thumb" src="${esc(b.foto_sampul)}" alt="Sampul ${esc(b.judul)}" />`
            : `<div class="book-thumb-placeholder" aria-hidden="true"><img src="https://api.iconify.design/lucide/book-open.svg?color=%23D4A359" alt="" /></div>`;
          return `
            <tr>
              <td>
                <div class="cell-title"><code>${esc(b.kode_buku)}</code></div>
                <div class="cell-sub">${esc(b.isbn || 'Tanpa ISBN')}</div>
              </td>
              <td>
                <div class="book-cell">
                  ${coverHtml}
                  <div>
                    <div class="cell-title">${esc(b.judul)}</div>
                    <div class="cell-sub">${esc(b.penulis)}</div>
                  </div>
                </div>
              </td>
              <td>
                <div>${esc(b.penerbit || '-')}</div>
                <div class="cell-sub">${esc(b.tahun_terbit || '-')}</div>
              </td>
              <td>
                <span class="badge badge-neutral">${esc(b.kategori)}</span>
                <div class="cell-sub">${esc(b.lokasi_rak || 'Rak belum diatur')}</div>
              </td>
              <td>${stokBadge}</td>
              <td class="text-right">
                <div class="actions-row">
                  <button class="btn btn-outline btn-sm" data-action="book-detail" data-id="${b.id}">Detail</button>
                  <button class="btn btn-outline btn-sm" data-action="book-edit" data-id="${b.id}">Edit</button>
                  <button class="btn btn-danger btn-sm" data-action="book-delete" data-id="${b.id}">Hapus</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openBookFormModal(book = null) {
    const isEdit = Boolean(book);
    let currentPhotoData = book && book.foto_sampul ? book.foto_sampul : '';

    openModal(
      isEdit ? `Edit Buku (${book.kode_buku})` : 'Tambah Buku Baru',
      `
      <form id="book-form" class="form-grid">
        <div class="form-group full">
          <label>Foto Sampul Buku (opsional)</label>
          <div class="cover-upload-box">
            <div class="cover-preview-wrap" id="book-cover-preview">
              ${
                currentPhotoData
                  ? `<img class="cover-preview-img" src="${esc(currentPhotoData)}" alt="Preview Sampul" />`
                  : '<div class="cover-preview-empty"><span>Belum ada foto</span></div>'
              }
            </div>
            <div class="cover-upload-controls">
              <div class="cover-upload-actions">
                <label class="btn btn-outline btn-sm" for="book-photo-input" style="cursor:pointer;">Pilih Foto</label>
                <input type="file" id="book-photo-input" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" />
                <button type="button" class="btn btn-outline btn-sm ${currentPhotoData ? '' : 'hidden'}" id="book-photo-remove">Hapus Foto</button>
              </div>
              <p class="cover-upload-hint">Format PNG, JPG, WEBP, atau GIF. Foto otomatis diperkecil agar ringan.</p>
            </div>
          </div>
        </div>
        <div class="form-group">
          <label>Kode Buku (opsional, otomatis jika kosong)</label>
          <input type="text" name="kode_buku" value="${esc(book ? book.kode_buku : '')}" placeholder="Contoh: BK-004" />
        </div>
        <div class="form-group">
          <label>ISBN</label>
          <input type="text" name="isbn" value="${esc(book ? book.isbn : '')}" placeholder="978-xxx-xxx-xxx-x" />
        </div>
        <div class="form-group full">
          <label>Judul Buku *</label>
          <input type="text" name="judul" value="${esc(book ? book.judul : '')}" required />
        </div>
        <div class="form-group">
          <label>Penulis *</label>
          <input type="text" name="penulis" value="${esc(book ? book.penulis : '')}" required />
        </div>
        <div class="form-group">
          <label>Penerbit</label>
          <input type="text" name="penerbit" value="${esc(book ? book.penerbit : '')}" />
        </div>
        <div class="form-group">
          <label>Tahun Terbit</label>
          <input type="number" name="tahun_terbit" min="1800" max="2100" value="${esc(book && book.tahun_terbit ? book.tahun_terbit : '')}" placeholder="2024" />
        </div>
        <div class="form-group">
          <label>Kategori</label>
          <input type="text" name="kategori" value="${esc(book ? book.kategori : 'Umum')}" placeholder="Fiksi, Teknologi, Sejarah..." />
        </div>
        <div class="form-group">
          <label>Lokasi Rak</label>
          <input type="text" name="lokasi_rak" value="${esc(book ? book.lokasi_rak : '')}" placeholder="Rak A-01" />
        </div>
        <div class="form-group">
          <label>Jumlah Stok Total *</label>
          <input type="number" name="stok_total" min="0" value="${esc(book ? book.stok_total : 1)}" required />
        </div>
        <div class="form-group full">
          <label>Deskripsi / Sinopsis</label>
          <textarea name="deskripsi" placeholder="Ringkasan atau catatan detail buku...">${esc(book ? book.deskripsi : '')}</textarea>
        </div>
        <div class="modal-actions full">
          <button type="button" class="btn btn-outline" id="cancel-modal-btn">Batal</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Tambah Buku'}</button>
        </div>
      </form>
      `
    );

    const photoInput = document.getElementById('book-photo-input');
    const previewWrap = document.getElementById('book-cover-preview');
    const removeBtn = document.getElementById('book-photo-remove');

    function updatePhotoPreview() {
      if (currentPhotoData) {
        previewWrap.innerHTML = `<img class="cover-preview-img" src="${esc(currentPhotoData)}" alt="Preview Sampul" />`;
        removeBtn.classList.remove('hidden');
      } else {
        previewWrap.innerHTML = '<div class="cover-preview-empty"><span>Belum ada foto</span></div>';
        removeBtn.classList.add('hidden');
      }
    }

    photoInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        currentPhotoData = await readAndCompressImage(file);
        updatePhotoPreview();
      } catch (err) {
        showToast(err.message, 'error');
        photoInput.value = '';
      }
    });

    removeBtn.addEventListener('click', () => {
      currentPhotoData = '';
      photoInput.value = '';
      updatePhotoPreview();
    });

    document.getElementById('cancel-modal-btn').addEventListener('click', closeModal);
    document.getElementById('book-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.stok_total = parseInt(payload.stok_total, 10);
      payload.foto_sampul = currentPhotoData;
      try {
        if (isEdit) {
          await api(`/api/books/${book.id}`, { method: 'PUT', body: payload });
          showToast('Data buku berhasil diperbarui.');
        } else {
          await api('/api/books', { method: 'POST', body: payload });
          showToast('Buku baru berhasil ditambahkan.');
        }
        closeModal();
        loadBooks();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function openBookDetailModal(bookId) {
    try {
      const data = await api(`/api/books/${bookId}`);
      const b = data.book;
      const loanRows = data.loans.length
        ? data.loans
            .map(
              (l) => `
            <tr>
              <td><code>${esc(l.kode_pinjam)}</code></td>
              <td>${esc(l.nama_anggota)}</td>
              <td>${esc(l.tanggal_pinjam)}</td>
              <td>${l.status === 'dikembalikan' ? '<span class="badge badge-success">Dikembalikan</span>' : '<span class="badge badge-warning">Dipinjam</span>'}</td>
            </tr>`
            )
            .join('')
        : '<tr><td colspan="4" class="empty-cell">Belum ada riwayat peminjaman.</td></tr>';

      const detailCoverHtml = b.foto_sampul
        ? `<img class="book-detail-cover" src="${esc(b.foto_sampul)}" alt="Sampul ${esc(b.judul)}" />`
        : `<div class="book-detail-cover-empty"><img src="https://api.iconify.design/lucide/book-open.svg?color=%23D4A359" alt="" width="28" height="28" /><span>Tanpa Foto</span></div>`;

      openModal(
        `Detail Buku: ${b.judul}`,
        `
        <div class="book-detail-hero">
          ${detailCoverHtml}
          <div class="book-detail-meta">
            <div class="detail-grid" style="margin-bottom:0;">
              <div class="detail-item"><div class="detail-label">Kode Buku</div><div class="detail-value"><code>${esc(b.kode_buku)}</code></div></div>
              <div class="detail-item"><div class="detail-label">ISBN</div><div class="detail-value">${esc(b.isbn || '-')}</div></div>
              <div class="detail-item"><div class="detail-label">Penulis</div><div class="detail-value">${esc(b.penulis)}</div></div>
              <div class="detail-item"><div class="detail-label">Penerbit / Tahun</div><div class="detail-value">${esc(b.penerbit || '-')} (${esc(b.tahun_terbit || '-')})</div></div>
            </div>
          </div>
        </div>
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-label">Kategori &amp; Rak</div><div class="detail-value">${esc(b.kategori)} • ${esc(b.lokasi_rak || '-')}</div></div>
          <div class="detail-item"><div class="detail-label">Ketersediaan</div><div class="detail-value">${b.stok_tersedia} tersedia dari ${b.stok_total} eksemplar</div></div>
          <div class="detail-item full"><div class="detail-label">Deskripsi / Sinopsis</div><div class="detail-value">${esc(b.deskripsi || 'Tidak ada deskripsi.')}</div></div>
        </div>
        <h4 style="margin: 12px 0 8px;">Riwayat Peminjaman Terakhir</h4>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kode</th><th>Anggota</th><th>Tgl Pinjam</th><th>Status</th></tr></thead>
            <tbody>${loanRows}</tbody>
          </table>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-primary" id="close-detail-btn">Tutup</button>
        </div>
        `
      );
      document.getElementById('close-detail-btn').addEventListener('click', closeModal);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  document.getElementById('btn-add-book').addEventListener('click', () => openBookFormModal());
  document.getElementById('book-search').addEventListener('input', loadBooks);
  document.getElementById('book-category-filter').addEventListener('change', loadBooks);
  document.getElementById('book-available-only').addEventListener('change', loadBooks);

  document.getElementById('books-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = parseInt(btn.dataset.id, 10);
    const action = btn.dataset.action;

    if (action === 'book-detail') {
      openBookDetailModal(id);
    } else if (action === 'book-edit') {
      const book = state.books.find((b) => b.id === id);
      if (book) openBookFormModal(book);
    } else if (action === 'book-delete') {
      if (!confirm('Yakin ingin menghapus buku ini secara permanen?')) return;
      try {
        await api(`/api/books/${id}`, { method: 'DELETE' });
        showToast('Buku berhasil dihapus.');
        loadBooks();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  // ================== LOANS CRUD & RETURN ==================
  async function loadLoans() {
    const q = document.getElementById('loan-search').value.trim();
    const status = document.getElementById('loan-status-filter').value;
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status) params.set('status', status);

    try {
      const data = await api(`/api/loans?${params.toString()}`);
      state.loans = data.loans;
      state.dendaPerHari = data.denda_per_hari || 1000;

      const tbody = document.getElementById('loans-tbody');
      if (!data.loans.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">Belum ada data transaksi peminjaman.</td></tr>';
        return;
      }

      tbody.innerHTML = data.loans
        .map((l) => {
          const isReturned = l.status === 'dikembalikan';
          const isOverdue = !isReturned && l.terlambat_hari > 0;
          const statusBadge = isReturned
            ? '<span class="badge badge-success">Dikembalikan</span>'
            : isOverdue
              ? `<span class="badge badge-danger">Terlambat ${l.terlambat_hari} hr</span>`
              : '<span class="badge badge-warning">Dipinjam</span>';
          const dendaText =
            l.estimasi_denda > 0
              ? `<div class="cell-sub text-danger">Denda: ${formatRupiah(l.estimasi_denda)}</div>`
              : '';
          return `
            <tr>
              <td><code>${esc(l.kode_pinjam)}</code></td>
              <td><div class="cell-title">${esc(l.judul_buku)}</div><div class="cell-sub">${esc(l.kode_buku)}</div></td>
              <td><div class="cell-title">${esc(l.nama_anggota)}</div><div class="cell-sub">${esc(l.kode_anggota)}</div></td>
              <td>
                <div>Pinjam: ${esc(l.tanggal_pinjam)}</div>
                <div class="cell-sub">Tempo: ${esc(l.tanggal_jatuh_tempo)}</div>
              </td>
              <td>${esc(l.tanggal_kembali || '-')}</td>
              <td>${statusBadge}${dendaText}</td>
              <td class="text-right">
                <div class="actions-row">
                  ${!isReturned ? `<button class="btn btn-success btn-sm" data-action="loan-return" data-id="${l.id}">Kembalikan</button>` : ''}
                  <button class="btn btn-outline btn-sm" data-action="loan-edit" data-id="${l.id}">Edit</button>
                  <button class="btn btn-danger btn-sm" data-action="loan-delete" data-id="${l.id}">Hapus</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function openLoanCreateModal() {
    try {
      const [booksData, membersData] = await Promise.all([
        api('/api/books?tersedia=1'),
        api('/api/members?status=aktif'),
      ]);

      const bookOpts = booksData.books
        .map(
          (b) =>
            `<option value="${b.id}">[${esc(b.kode_buku)}] ${esc(b.judul)} (Tersedia: ${b.stok_tersedia})</option>`
        )
        .join('');
      const memberOpts = membersData.members
        .map((m) => `<option value="${m.id}">[${esc(m.kode_anggota)}] ${esc(m.nama)}</option>`)
        .join('');

      openModal(
        'Catat Peminjaman Buku Baru',
        `
        <form id="loan-create-form" class="form-grid">
          <div class="form-group full">
            <label>Pilih Anggota Peminjam *</label>
            <select name="member_id" required>
              <option value="">-- Pilih Anggota Aktif --</option>
              ${memberOpts}
            </select>
          </div>
          <div class="form-group full">
            <label>Pilih Buku (Hanya Stok Tersedia) *</label>
            <select name="book_id" required>
              <option value="">-- Pilih Buku --</option>
              ${bookOpts}
            </select>
          </div>
          <div class="form-group">
            <label>Tanggal Pinjam *</label>
            <input type="date" name="tanggal_pinjam" value="${todayStr()}" required />
          </div>
          <div class="form-group">
            <label>Tanggal Jatuh Tempo *</label>
            <input type="date" name="tanggal_jatuh_tempo" value="${addDaysStr(7)}" required />
          </div>
          <div class="form-group full">
            <label>Catatan</label>
            <textarea name="catatan" placeholder="Catatan kondisi buku atau keterangan lain..."></textarea>
          </div>
          <div class="modal-actions full">
            <button type="button" class="btn btn-outline" id="cancel-modal-btn">Batal</button>
            <button type="submit" class="btn btn-primary">Simpan Peminjaman</button>
          </div>
        </form>
        `
      );

      document.getElementById('cancel-modal-btn').addEventListener('click', closeModal);
      document.getElementById('loan-create-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        try {
          await api('/api/loans', { method: 'POST', body: payload });
          showToast('Peminjaman buku berhasil dicatat.');
          closeModal();
          if (state.currentTab === 'dashboard') loadDashboard();
          else loadLoans();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openLoanReturnModal(loan) {
    const today = todayStr();
    openModal(
      `Pengembalian Buku (${loan.kode_pinjam})`,
      `
      <div class="alert alert-info" style="margin-bottom: 14px;">
        <strong>${esc(loan.judul_buku)}</strong> dipinjam oleh <strong>${esc(loan.nama_anggota)}</strong>.<br/>
        Jatuh tempo: <strong>${esc(loan.tanggal_jatuh_tempo)}</strong> • Estimasi denda (${loan.terlambat_hari} hari): <strong>${formatRupiah(loan.estimasi_denda)}</strong>
      </div>
      <form id="loan-return-form" class="form-stack">
        <div class="form-group">
          <label>Tanggal Dikembalikan *</label>
          <input type="date" name="tanggal_kembali" value="${today}" required />
        </div>
        <div class="form-group">
          <label>Denda (Rp) — otomatis ${formatRupiah(state.dendaPerHari)}/hari terlambat</label>
          <input type="number" name="denda" min="0" value="${loan.estimasi_denda}" />
        </div>
        <div class="form-group">
          <label>Catatan Pengembalian</label>
          <textarea name="catatan">${esc(loan.catatan || '')}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancel-modal-btn">Batal</button>
          <button type="submit" class="btn btn-success">Konfirmasi Pengembalian</button>
        </div>
      </form>
      `
    );

    document.getElementById('cancel-modal-btn').addEventListener('click', closeModal);
    document.getElementById('loan-return-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        await api(`/api/loans/${loan.id}/return`, { method: 'POST', body: payload });
        showToast('Buku berhasil dikembalikan dan stok diperbarui.');
        closeModal();
        loadLoans();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function openLoanEditModal(loan) {
    openModal(
      `Edit Transaksi (${loan.kode_pinjam})`,
      `
      <form id="loan-edit-form" class="form-stack">
        <div class="form-group">
          <label>Tanggal Jatuh Tempo</label>
          <input type="date" name="tanggal_jatuh_tempo" value="${esc(loan.tanggal_jatuh_tempo)}" required />
        </div>
        <div class="form-group">
          <label>Denda (Rp)</label>
          <input type="number" name="denda" min="0" value="${esc(loan.denda)}" />
        </div>
        <div class="form-group">
          <label>Catatan</label>
          <textarea name="catatan">${esc(loan.catatan || '')}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancel-modal-btn">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Perubahan</button>
        </div>
      </form>
      `
    );

    document.getElementById('cancel-modal-btn').addEventListener('click', closeModal);
    document.getElementById('loan-edit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        await api(`/api/loans/${loan.id}`, { method: 'PUT', body: payload });
        showToast('Transaksi peminjaman berhasil diperbarui.');
        closeModal();
        loadLoans();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('btn-add-loan').addEventListener('click', openLoanCreateModal);
  document.getElementById('loan-search').addEventListener('input', loadLoans);
  document.getElementById('loan-status-filter').addEventListener('change', loadLoans);

  document.getElementById('loans-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = parseInt(btn.dataset.id, 10);
    const loan = state.loans.find((l) => l.id === id);
    if (!loan) return;

    if (btn.dataset.action === 'loan-return') {
      openLoanReturnModal(loan);
    } else if (btn.dataset.action === 'loan-edit') {
      openLoanEditModal(loan);
    } else if (btn.dataset.action === 'loan-delete') {
      if (!confirm('Hapus data transaksi ini? Jika buku masih dipinjam, stok akan otomatis dikembalikan.')) return;
      try {
        await api(`/api/loans/${id}`, { method: 'DELETE' });
        showToast('Transaksi berhasil dihapus.');
        loadLoans();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  // ================== MEMBERS CRUD ==================
  async function loadMembers() {
    const q = document.getElementById('member-search').value.trim();
    const status = document.getElementById('member-status-filter').value;
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status && status !== 'semua') params.set('status', status);

    try {
      const data = await api(`/api/members?${params.toString()}`);
      state.members = data.members;

      const tbody = document.getElementById('members-tbody');
      if (!data.members.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Tidak ada data anggota.</td></tr>';
        return;
      }

      tbody.innerHTML = data.members
        .map((m) => {
          const badge =
            m.status === 'aktif'
              ? '<span class="badge badge-success">Aktif</span>'
              : '<span class="badge badge-neutral">Nonaktif</span>';
          return `
            <tr>
              <td><code>${esc(m.kode_anggota)}</code></td>
              <td><div class="cell-title">${esc(m.nama)}</div></td>
              <td>
                <div>${esc(m.telepon || '-')}</div>
                <div class="cell-sub">${esc(m.email || '')}</div>
              </td>
              <td>${esc(m.alamat || '-')}</td>
              <td>
                ${badge}
                <div class="cell-sub">${m.pinjaman_aktif || 0} buku dipinjam</div>
              </td>
              <td class="text-right">
                <div class="actions-row">
                  <button class="btn btn-outline btn-sm" data-action="member-edit" data-id="${m.id}">Edit</button>
                  <button class="btn btn-danger btn-sm" data-action="member-delete" data-id="${m.id}">Hapus</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openMemberFormModal(member = null) {
    const isEdit = Boolean(member);
    openModal(
      isEdit ? `Edit Anggota (${member.kode_anggota})` : 'Tambah Anggota Baru',
      `
      <form id="member-form" class="form-grid">
        <div class="form-group">
          <label>Kode Anggota (opsional)</label>
          <input type="text" name="kode_anggota" value="${esc(member ? member.kode_anggota : '')}" placeholder="AGT-003" />
        </div>
        <div class="form-group">
          <label>Status</label>
          <select name="status">
            <option value="aktif" ${!member || member.status === 'aktif' ? 'selected' : ''}>Aktif</option>
            <option value="nonaktif" ${member && member.status === 'nonaktif' ? 'selected' : ''}>Nonaktif</option>
          </select>
        </div>
        <div class="form-group full">
          <label>Nama Lengkap *</label>
          <input type="text" name="nama" value="${esc(member ? member.nama : '')}" required />
        </div>
        <div class="form-group">
          <label>No. Telepon</label>
          <input type="text" name="telepon" value="${esc(member ? member.telepon : '')}" />
        </div>
        <div class="form-group">
          <label>Email</label>
          <input type="email" name="email" value="${esc(member ? member.email : '')}" />
        </div>
        <div class="form-group full">
          <label>Alamat</label>
          <textarea name="alamat">${esc(member ? member.alamat : '')}</textarea>
        </div>
        <div class="modal-actions full">
          <button type="button" class="btn btn-outline" id="cancel-modal-btn">Batal</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Tambah Anggota'}</button>
        </div>
      </form>
      `
    );

    document.getElementById('cancel-modal-btn').addEventListener('click', closeModal);
    document.getElementById('member-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (isEdit) {
          await api(`/api/members/${member.id}`, { method: 'PUT', body: payload });
          showToast('Data anggota berhasil diperbarui.');
        } else {
          await api('/api/members', { method: 'POST', body: payload });
          showToast('Anggota baru berhasil ditambahkan.');
        }
        closeModal();
        loadMembers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('btn-add-member').addEventListener('click', () => openMemberFormModal());
  document.getElementById('member-search').addEventListener('input', loadMembers);
  document.getElementById('member-status-filter').addEventListener('change', loadMembers);

  document.getElementById('members-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = parseInt(btn.dataset.id, 10);
    if (btn.dataset.action === 'member-edit') {
      const m = state.members.find((x) => x.id === id);
      if (m) openMemberFormModal(m);
    } else if (btn.dataset.action === 'member-delete') {
      if (!confirm('Hapus anggota ini secara permanen?')) return;
      try {
        await api(`/api/members/${id}`, { method: 'DELETE' });
        showToast('Anggota berhasil dihapus.');
        loadMembers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  // ================== ACCOUNT & USERS ==================
  document.getElementById('change-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const old_password = document.getElementById('old-password').value;
    const new_password = document.getElementById('new-password').value;
    const confirm_password = document.getElementById('confirm-password').value;
    if (new_password !== confirm_password) {
      showToast('Konfirmasi password baru tidak cocok.', 'error');
      return;
    }
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { old_password, new_password },
      });
      e.target.reset();
      showToast('Password berhasil diubah.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  async function loadUsers() {
    try {
      const data = await api('/api/users');
      state.users = data.users;
      const tbody = document.getElementById('users-tbody');
      tbody.innerHTML = data.users
        .map(
          (u) => `
          <tr>
            <td><code>${esc(u.username)}</code></td>
            <td>${esc(u.nama_lengkap)}</td>
            <td><span class="badge ${u.role === 'admin' ? 'badge-info' : 'badge-neutral'}">${esc(u.role)}</span></td>
            <td>${esc(u.created_at)}</td>
            <td class="text-right">
              <div class="actions-row">
                <button class="btn btn-outline btn-sm" data-action="user-edit" data-id="${u.id}">Edit</button>
                ${
                  u.id !== state.user.id
                    ? `<button class="btn btn-danger btn-sm" data-action="user-delete" data-id="${u.id}">Hapus</button>`
                    : ''
                }
              </div>
            </td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openUserFormModal(user = null) {
    const isEdit = Boolean(user);
    openModal(
      isEdit ? `Edit Petugas (${user.username})` : 'Tambah Akun Petugas',
      `
      <form id="user-form" class="form-stack">
        ${
          !isEdit
            ? `<div class="form-group"><label>Username *</label><input type="text" name="username" required /></div>`
            : ''
        }
        <div class="form-group">
          <label>Nama Lengkap *</label>
          <input type="text" name="nama_lengkap" value="${esc(user ? user.nama_lengkap : '')}" required />
        </div>
        <div class="form-group">
          <label>Role</label>
          <select name="role">
            <option value="petugas" ${!user || user.role === 'petugas' ? 'selected' : ''}>Petugas</option>
            <option value="admin" ${user && user.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
        </div>
        <div class="form-group">
          <label>${isEdit ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password (min. 6 karakter) *'}</label>
          <input type="password" name="password" ${isEdit ? '' : 'required minlength="6"'} />
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancel-modal-btn">Batal</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan' : 'Tambah Petugas'}</button>
        </div>
      </form>
      `
    );

    document.getElementById('cancel-modal-btn').addEventListener('click', closeModal);
    document.getElementById('user-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (isEdit) {
          await api(`/api/users/${user.id}`, { method: 'PUT', body: payload });
          showToast('Akun petugas diperbarui.');
        } else {
          await api('/api/users', { method: 'POST', body: payload });
          showToast('Akun petugas berhasil ditambahkan.');
        }
        closeModal();
        loadUsers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('btn-add-user').addEventListener('click', () => openUserFormModal());
  document.getElementById('users-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = parseInt(btn.dataset.id, 10);
    if (btn.dataset.action === 'user-edit') {
      const u = state.users.find((x) => x.id === id);
      if (u) openUserFormModal(u);
    } else if (btn.dataset.action === 'user-delete') {
      if (!confirm('Hapus akun petugas ini?')) return;
      try {
        await api(`/api/users/${id}`, { method: 'DELETE' });
        showToast('Akun petugas dihapus.');
        loadUsers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  // START
  initAuth();
})();
