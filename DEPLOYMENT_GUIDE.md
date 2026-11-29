# Panduan Deployment Mandiri ke Firebase Hosting & Firestore
**PKL Assessment & Verification System — TKJ SMK Negeri 1 Doko (TP 2026/2027)**

## 1. Prasyarat
- Node.js 20+
- Firebase CLI (`npm install -g firebase-tools`)
- Akun Google yang memiliki akses ke Firebase Project (`firebase login`)

## 2. Langkah Build & Deploy ke Firebase Hosting
1. Instal dependensi frontend:
   ```bash
   npm install
   ```
2. Bangun aplikasi produksi (`dist/`):
   ```bash
   npm run build
   ```
3. Pastikan proyek Firebase aktif sesuai `.firebaserc` atau ganti dengan proyek produksi sekolah Anda:
   ```bash
   firebase use --add
   ```
4. Deploy Firestore Security Rules dan Firebase Hosting:
   ```bash
   firebase deploy --only firestore:rules,hosting
   ```
5. *(Opsional — Paket Blaze)* Jika mengaktifkan Cloud Functions (`functions/`):
   ```bash
   cd functions && npm install && npm run build && cd ..
   firebase deploy --only functions
   ```

## 3. Pengaktifan Awal (Koordinator)
1. Login pertama kali menggunakan akun Koordinator (`setyamengajar@gmail.com`).
2. Masuk ke menu **Pengaturan**, lalu daftarkan email Google dari **8 Penguji TKJ** pada bagian *Manajemen Akun Koordinator & 8 Penguji*.
3. Untuk uji coba 133 siswa & 35 DUDI tanpa mencampur data asli, gunakan tombol **Buat 133 Siswa & 35 DUDI Uji** pada panel *Pemisahan Data Uji & Data Produksi*.
4. Untuk operasional resmi, aktifkan **Mode Produksi**, unduh **Template Excel** di menu **Data Siswa**, isi data 133 siswa asli, lalu impor melalui tombol **Impor Excel Siswa**.
