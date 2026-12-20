-- Indeks untuk foreign key sandi_pengguna.diatur_oleh → pengguna(id)
-- (saran Supabase Performance Advisor: unindexed_foreign_keys)
create index if not exists sandi_pengguna_diatur_oleh_idx on public.sandi_pengguna (diatur_oleh);
