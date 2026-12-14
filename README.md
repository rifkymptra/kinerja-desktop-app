# KinerjaDesk — Desktop Widget To-Do List & Kalender Pelaporan Kinerja

Widget desktop ringan untuk Windows berbasis **Tauri v2 (Rust + React + TypeScript)** dengan tampilan **Dark & Light Glassmorphism**.

## Fitur Utama

1. **2 Widget Independen + Magnetic Docking (Bisa Menyatu)**
   - **Widget To-Do Kerja**: input cepat, prioritas, label Tim Kegiatan, progres harian, dan sinkronisasi otomatis ke Kalender saat tugas dicentang selesai.
   - **Widget Kalender Kinerja**: tampilan kalender bulanan dengan indikator kegiatan & bukti dukung, serta panel detail per tanggal (`Tanggal`, `Nama Kegiatan`, `Tim Kegiatan`, `Deskripsi Kegiatan`, `Bukti Dukung`).
   - **Magnetic Docking**: seret salah satu widget mendekati tepi widget lainnya hingga muncul garis magnet, lalu lepas — keduanya langsung menyatu dan bergeser bersama! Klik tombol **Lepas (Unlink)** di header kapan saja untuk memisahkan kembali.

2. **Mode Nempel Desktop & Quick Hide**
   - Default menempel di desktop (`always on bottom`, tanpa menuhin taskbar) dan bisa dikunci posisinya (**Lock Position**).
   - Bisa diubah sementara ke mode **Always on Top** dari tombol Pin di header.
   - Tekan **`Ctrl + Shift + K`** atau klik ikon **KinerjaDesk** di Windows System Tray untuk menyembunyikan/memunculkan widget seketika.
   - Mendukung **Auto-Start** saat login Windows.

3. **Folder Bukti Dukung Terintegrasi per Tanggal**
   - Setiap tanggal terhubung otomatis ke folder lokal terstruktur:
     `<FolderUtama>/<YYYY>/<MM>-<NamaBulan>/<YYYY-MM-DD>/`
   - **Drag & Drop** file langsung dari Windows Explorer ke Widget Kalender.
   - **Paste Screenshot (`Ctrl + V`)** langsung tersimpan sebagai file `.png` di folder tanggal aktif.
   - Klik **Buka Folder** untuk membuka Explorer langsung ke folder tanggal tersebut, atau klik chip file untuk membukanya.

4. **Pelaporan Kinerja & Ekspor Excel (`.xlsx`)**
   - Filter berdasarkan periode (Minggu Ini, Bulan Ini, Bulan Lalu, atau rentang tanggal custom), Tim Kegiatan, dan pencarian.
   - **Ekspor ke Excel (`.xlsx`)** lengkap dengan styling profesional, daftar file bukti dukung, serta **hyperlink langsung ke folder bukti dukung** tiap tanggal.
   - **Copy Ringkasan Teks** siap tempel ke e-Kinerja / laporan harian / WhatsApp / Email.

5. **Desktop Pet Pendamping (Pengingat & Roasting Kerjaan)**
   - **5 Karakter Beranimasi**: Kucing Oren, Kucing Hitam, Kucing Putih, Kucing Tutul, dan Capybara.
   - **Sadar Status Kerjaan Real-Time**: mengingatkan tugas prioritas tinggi yang menumpuk, log kinerja sore yang masih kosong, bukti dukung yang belum dilampirkan, hingga ikut merayakan saat tugas selesai.
   - **4 Gaya Bicara**: Sopan, Santai, Savage, dan Orator (satir/parodi orasi).
   - **3 Mode Tampilan & 3 Mode Gerak**: bisa diatur tampil di atas aplikasi lain, hanya di Desktop (tahan *Show Desktop*), atau nonaktif; dengan pilihan gerak *Selalu Jalan*, *Berkala*, atau *Diam Santai*.
   - **Interaktif**: klik untuk mengelus/roasting, seret untuk melihat ekspresi protesnya, atau klik lalu gunakan tombol Panah / `WASD` untuk menggerakkannya sendiri.

## Integrasi Google Drive (OAuth2 — Opsional)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) → buat project baru (misal `KinerjaDesk`).
2. Masuk ke **APIs & Services → Library** → cari & aktifkan **Google Drive API**.
3. Masuk ke **APIs & Services → OAuth consent screen**:
   - Pilih **External** (untuk Gmail pribadi) atau **Internal** (jika Google Workspace kantor).
   - Isi nama aplikasi `KinerjaDesk` dan email kontak.
   - Tambahkan scope `.../auth/drive.file` dan `.../auth/userinfo.email`.
   - Untuk Gmail pribadi, klik **Publish App** agar sesi login tidak kedaluwarsa setiap 7 hari.
4. Masuk ke **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Desktop app** → salin **Client ID** dan **Client Secret**.
5. Masukkan di menu **Pengaturan → Integrasi Google Drive** di KinerjaDesk lalu klik **Hubungkan Google Drive**.

### Embed Kredensial untuk Distribusi ke Rekan Kantor
Agar rekan kantor tinggal klik **Hubungkan Google Drive** tanpa perlu mengisi Client ID/Secret:

1. Salin `.env.build.example` menjadi `.env.build` (file ini otomatis diabaikan Git).
2. Isi `KINERJADESK_GOOGLE_CLIENT_ID` dan `KINERJADESK_GOOGLE_CLIENT_SECRET` di `.env.build`.
3. Jalankan:

```powershell
# Build installer Windows (NSIS) + portable .exe
.\build-release.ps1

# Atau hanya portable .exe tanpa installer
.\build-release.ps1 -Portable
```

## Perintah Pengembangan

```powershell
# Jalankan mode development
npm run tauri dev

# Build aplikasi Windows (.exe & installer)
npm run tauri build
```
