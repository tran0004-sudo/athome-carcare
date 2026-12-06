-- 집앞세차-앳홈 카케어 | 디테일러(프리랜서 협력자) 유형 + 약관 동의 기록
-- Supabase SQL Editor에서 실행하세요. (10번 staff_roles 실행 후)
--
-- 하는 일
--  1) staff_profiles에 협력점 유형(업체/디테일러), 정산 메모, 계약 시작일 칸 추가
--  2) detailer_agreements 테이블: 디테일러가 약관에 동의한 기록(버전·시각·입력한 이름)
--  3) 디테일러는 "현재 약관 버전"에 동의하기 전에는 배정된 예약을 볼 수도, 고칠 수도 없게 DB에서 막음
--     (업체 유형 협력점은 기존과 똑같이 동작)
--
-- 약관 문구를 바꿔서 버전을 올릴 때는 이 파일의 '2026-12-07' 을
-- detailer-terms.html 의 버전과 똑같이 새 날짜로 고친 새 SQL을 추가 실행하세요.

-- 1) 협력점 유형 등
alter table public.staff_profiles
  add column if not exists partner_type  text not null default 'company'
    check (partner_type in ('company', 'detailer')),
  add column if not exists settle_note   text,   -- 정산 조건 메모 (예: 외부세차 건당 얼마, 정산일)
  add column if not exists contract_start date;  -- 계약(약관 동의) 시작일

comment on column public.staff_profiles.partner_type is 'company=업체 협력점, detailer=개인 프리랜서 디테일러(약관 동의 필수)';

-- 2) 약관 동의 기록
create table if not exists public.detailer_agreements (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references public.staff_profiles(id) on delete cascade,
  terms_version text not null,                 -- 동의한 약관 버전 (예: 2026-12-07)
  signed_name   text not null,                 -- 동의하면서 직접 입력한 본인 이름
  user_agent    text,                          -- 동의한 기기 정보(증빙용)
  agreed_at     timestamptz not null default now(),  -- 서버 시각 (조작 불가)
  unique (staff_id, terms_version)
);

alter table public.detailer_agreements enable row level security;

grant select on public.detailer_agreements to anon;  -- anon에는 정책이 없어 실제로는 아무것도 안 보임
grant select, insert, update, delete on public.detailer_agreements to authenticated;
grant select, insert, update, delete on public.detailer_agreements to service_role;

-- 본인 동의 기록만 조회
drop policy if exists agreements_self_read on public.detailer_agreements;
create policy agreements_self_read on public.detailer_agreements
  for select to authenticated using (staff_id = auth.uid());

-- 디테일러 본인만, 자기 이름으로만 동의 기록을 남길 수 있음 (수정·삭제 정책은 일부러 없음 = 기록 변조 불가)
drop policy if exists agreements_self_insert on public.detailer_agreements;
create policy agreements_self_insert on public.detailer_agreements
  for insert to authenticated with check (
    staff_id = auth.uid()
    and exists (select 1 from public.staff_profiles p
                where p.id = auth.uid() and p.partner_type = 'detailer' and p.active)
  );

-- 사장님은 전체 조회
drop policy if exists agreements_owner_read on public.detailer_agreements;
create policy agreements_owner_read on public.detailer_agreements
  for select to authenticated using (public.is_owner());

-- 3) 디테일러가 현재 약관에 동의했는지 (업체 유형·사장님은 항상 true)
create or replace function public.partner_terms_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not exists (select 1 from public.staff_profiles
                     where id = auth.uid() and partner_type = 'detailer') then true
    else exists (select 1 from public.detailer_agreements
                 where staff_id = auth.uid() and terms_version = '2026-12-07')
  end;
$$;

revoke all on function public.partner_terms_ok() from public;
grant execute on function public.partner_terms_ok() to authenticated;
grant execute on function public.partner_terms_ok() to service_role;

-- 4) 협력점 예약 접근 정책에 약관 동의 조건 추가
drop policy if exists reservations_partner_select on public.reservations;
create policy reservations_partner_select on public.reservations
  for select to authenticated
  using (assigned_to = auth.uid() and public.partner_terms_ok());

drop policy if exists reservations_partner_update on public.reservations;
create policy reservations_partner_update on public.reservations
  for update to authenticated
  using (assigned_to = auth.uid() and public.partner_terms_ok())
  with check (assigned_to = auth.uid() and public.partner_terms_ok());
