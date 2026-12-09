-- Baris kunci tunggal untuk serialisasi penulisan audit log.
-- Dikunci dengan SELECT ... FOR UPDATE hingga transaksi commit, sehingga
-- dua request bersamaan tidak memakai prev_hash yang sama.
CREATE TABLE `audit_chain_lock` (
  `id` INT NOT NULL,
  `locked_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
);

INSERT INTO `audit_chain_lock` (`id`) VALUES (1);
