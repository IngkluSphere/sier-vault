-- Registrasi publik: identitas pemohon + status menunggu persetujuan Admin.
ALTER TABLE `users`
  ADD COLUMN `nik` VARCHAR(20) NULL,
  ADD COLUMN `phone` VARCHAR(25) NULL,
  ADD COLUMN `pending_approval` BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX `users_nik_key` ON `users`(`nik`);

-- Notifikasi pendaftaran akun baru.
ALTER TABLE `notifications`
  MODIFY `type` ENUM(
    'DOCUMENT_EXPIRING',
    'CONTRACT_OVERDUE',
    'BORROW_SUBMITTED',
    'BORROW_APPROVED',
    'BORROW_DUE_REMINDER',
    'OCR_SUCCESS',
    'OCR_FAILED',
    'DOCUMENT_PENDING_VERIFICATION',
    'DOCUMENT_CHANGED',
    'USER_REGISTRATION'
  ) NOT NULL;
