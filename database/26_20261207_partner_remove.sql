-- 집앞세차-앳홈 카케어 | 협력점 '삭제' 지원 + 비활성 협력점 차단
-- Supabase SQL Editor에서 실행하세요. (25번 실행 후)
--
-- 1) staff_profiles.removed_at: 삭제한 협력점은 행을 지우지 않고 '삭제 시각'만 기록해 목록에서 숨깁니다.
--    (행을 실제로 지우면 그 계정이 "프로필 없는 계정 = 사장님(owner)"으로 취급되는 위험이 있고,
--     약관 동의 기록·작업 이력도 사라지기 때문입니다.)
-- 2) 비활성/삭제된 협력점은 배정된 예약도 볼 수 없게 DB에서 막습니다.
--    (기존에는 '비활성화'를 눌러도 DB 정책은 active를 확인하지 않았습니다.)

alter table public.staff_profiles
  add column if not exists removed_at timestamptz;

comment on column public.staff_profiles.removed_at is '협력점 삭제 시각 (NULL이면 목록에 표시). 행은 지우지 않음';

create or replace function public.partner_terms_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
           select 1 from public.staff_profiles p
           where p.id = auth.uid() and p.active and p.removed_at is null
         )
         and case
           when exists (select 1 from public.staff_profiles
                        where id = auth.uid() and partner_type = 'detailer') then
             exists (select 1 from public.detailer_agreements
                     where staff_id = auth.uid() and terms_version = '2026-12-07')
           else true
         end;
$$;

revoke all on function public.partner_terms_ok() from public;
grant execute on function public.partner_terms_ok() to authenticated;
grant execute on function public.partner_terms_ok() to service_role;

-- 협력점 예약 접근 정책을 모든 협력점(업체·디테일러)에 새 함수로 적용
drop policy if exists reservations_partner_select on public.reservations;
create policy reservations_partner_select on public.reservations
  for select to authenticated
  using (assigned_to = auth.uid() and public.partner_terms_ok());

drop policy if exists reservations_partner_update on public.reservations;
create policy reservations_partner_update on public.reservations
  for update to authenticated
  using (assigned_to = auth.uid() and public.partner_terms_ok())
  with check (assigned_to = auth.uid() and public.partner_terms_ok());
