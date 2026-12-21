-- Existing users register their address in Settings after signing in.
alter table kyb.users
  add column email_ciphertext text,
  add column reset_digest text unique,
  add column reset_expires timestamptz,
  add constraint reset_pair check ((reset_digest is null) = (reset_expires is null)),
  drop column recovery;
