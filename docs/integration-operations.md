# Operasi Integrasi SPP

## Migration 004

`database/migrations/004_integration_fields.sql` mendukung MariaDB 10.4 dan dapat dijalankan ulang. Ia:

- Menambah `users.role` dengan default `tu` agar akun lama yang belum diklasifikasikan tidak mendapat akses admin.
- Menambah `students.payment_scheme` dan `spp_tariffs.scheme`, keduanya default `Reguler`.
- Menambah `transactions.method`, default `Tunai` untuk transaksi lama.
- Menambah unique index `uq_spp_tariffs_school_year_scheme (school_year, scheme)`, lalu melepas `uq_spp_tariffs_school_year`.
- Tidak menghapus row atau foreign key. Index lama hanya membatasi satu tarif per tahun; index baru mempertahankan keunikan per skema.

Sebelum migration, buat backup dan verifikasi restore pada schema terpisah. Migration SQL memakai pemeriksaan `INFORMATION_SCHEMA` untuk menghindari kolom/index duplikat. DDL MariaDB dapat commit per statement, jadi backup tetap menjadi jalur pemulihan utama.

Jalankan dengan `spp_db` dipilih pada client SQL setelah persetujuan eksplisit. Jangan jalankan file rollback sebagai bagian dari penerapan normal.

## Rollback

Ambil backup baru sebelum rollback. Jalankan `database/migrations/004_integration_fields.rollback.sql` hanya setelah meninjau datanya. Script berhenti jika satu tahun ajaran memiliki lebih dari satu tarif (karena unique index lama tidak dapat mewakilinya). Jika lolos, rollback melepas index gabungan dan menambahkan kembali unique index lama, lalu menghapus kolom `method`, `scheme`, `payment_scheme`, dan `role`.

Rollback menghapus nilai role/skema/metode yang ditambahkan setelah migration. Jangan lanjutkan jika nilai tersebut perlu dipertahankan; ekspor atau pulihkan dari backup dan koordinasikan perubahan aplikasi terlebih dahulu.

## Bootstrap akun pertama

Migration tidak membuat atau memberi role admin ke akun secara otomatis. Jika tabel `users` kosong, setelah migration disetujui jalankan `node scripts/create-first-admin.js <username> <nama-tampilan>` di terminal interaktif. Password diminta tanpa echo dan disimpan sebagai scrypt hash. Script hanya bekerja jika tabel kosong dan migration role sudah ada.

## Backup dan verifikasi restore

- `node scripts/backup-database.js <file-output.sql>` membuat dump dengan `mysqldump`, `--single-transaction`, dan tanpa statement `DROP TABLE`.
- `node scripts/verify-backup-restore.js <file-backup.sql>` merestore ke schema baru dengan prefix `spp_db_restore_verify_`, lalu mencocokkan jumlah row setiap tabel.
- Script verifikasi tidak menimpa schema test yang sudah ada dan tidak menyentuh database utama.
- Dump berisi data database. Simpan dengan akses terbatas dan jangan commit ke Git (`database/backups/*.sql` di-ignore).

## Menjalankan aplikasi

1. Jalankan backend dari `sot_backend` dengan environment `.env` yang sudah diatur dan `npm start`.
2. Jalankan frontend dari `ma-darul-ihya-spp-sot` dengan `npm run dev`. Vite berjalan pada port 5173 dan meneruskan `/api` ke Express port 3000.
3. Buat akun admin pertama dengan prosedur bootstrap di atas jika belum ada akun.

## Status pesan WhatsApp Fonnte

`database/migrations/005_fonnte_message_status.sql` menambah kolom metadata provider dan tabel event webhook secara aditif. Migration tidak menulis ulang status atau menghapus riwayat lama. Jalankan pada schema aplikasi setelah backup; backend versi baru membutuhkan migration ini sebelum query riwayat provider digunakan.

Status diambil dari proses API Fonnte dan callback `webhookstatus`: `Sent` menjadi `Terkirim (Fonnte)`, `Processing`/`Pending`/`Waiting` menjadi `Antrean (Fonnte)`, dan `Invalid`/`Failed`/`Expired`/`Url unreachable` menjadi `Gagal (Fonnte)`. Nilai provider yang tidak dikenali tetap `Status tidak diketahui (Fonnte)`. Status `Sent` bukan status dibaca.

Endpoint callback publik: `POST /api/v1/wa-provider/status-webhook`. Fonnte mendokumentasikan webhook status real-time dengan `id`, `stateid`, `status`, dan `state`; API pemeriksaan `/status` sudah deprecated. Secret webhook harus aktif di pengaturan device Fonnte dan nilainya disetel sebagai `FONNTE_WEBHOOK_SECRET` pada backend. Endpoint membandingkan field JSON `secret` dengan secret environment secara konstan-waktu, deduplikasi callback, dan menyimpan callback yang tiba sebelum ID provider tersimpan.

Setelah aplikasi ter-deploy, isi URL status webhook Fonnte dengan URL publik endpoint di atas. Buat secret acak minimal 32 karakter, gunakan nilai yang sama di pengaturan webhook Fonnte dan environment backend, lalu restart backend. Token API Fonnte tidak perlu diubah. Tanpa migration, secret, dan URL webhook yang disetel di dashboard Fonnte, status pesan lama tidak dapat disinkronkan otomatis; log historis dipertahankan apa adanya.
