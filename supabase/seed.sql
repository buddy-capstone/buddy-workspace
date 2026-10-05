-- Entirely fictional organization. Reproducible identifier, no real students.
insert into public.demo_organizations (id, name, is_synthetic)
values ('00000000-0000-4000-8000-000000000001', 'BUDDY 가상 대학 장학금 데모', true)
on conflict (id) do update set name = excluded.name, is_synthetic = true;
