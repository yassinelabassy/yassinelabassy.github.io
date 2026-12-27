-- ============================================================
-- العباسي للأدوات الكهربائية — مزامنة الفريق على Supabase
-- البيانات مشتركة بين كل الموظفين المسجّلين (مش خاصة بكل مستخدم).
-- نفّذ السكربت في SQL Editor، وتقدر تنفّذه تاني بأمان (idempotent).
-- نسخة 2: المشغّل بقى بيحترم وقت التعديل الجاي من الجهاز (آخر تعديل بيكسب)
-- وبيرفض أي نسخة أقدم، فمفيش صف بيتمسح أو بيتكتب فوقه نسخة قديمة.
-- ============================================================

-- 1) تحديث updated_at و updated_by تلقائيًا
create or replace function public.set_row_meta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by = coalesce(new.created_by, auth.uid());
    new.updated_by = auth.uid();
    if new.updated_at is null then
      new.updated_at = now();
    end if;
    return new;
  end if;
  -- آخر تعديل بيكسب: أي نسخة أقدم من اللي على السيرفر بتتجاهل،
  -- ووقت التعديل الجاي من الجهاز هو اللي بيتحفظ (مش وقت الرفع).
  if new.updated_at is not null and old.updated_at is not null and new.updated_at < old.updated_at then
    return null;
  end if;
  new.updated_at = coalesce(new.updated_at, now());
  new.updated_by = auth.uid();
  new.created_by = old.created_by;
  new.created_at = old.created_at;
  return new;
end;
$$;

-- 2) المنتجات (الكتالوج)
create table if not exists public.products (
  id          text        primary key,
  title       text,
  code        text,
  category    text,
  unit        text,
  wholesale   numeric,
  retail      numeric,
  pack        numeric,
  available   text,
  payload     jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  created_by  uuid        default auth.uid(),
  updated_by  uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 3) الكميات / المخزون
create table if not exists public.stock (
  id          text        primary key,
  code        text,
  title       text,
  qty         numeric     not null default 0,
  min_qty     numeric     not null default 0,
  payload     jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  created_by  uuid        default auth.uid(),
  updated_by  uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 4) العملاء
create table if not exists public.customers (
  id          text        primary key,
  name        text,
  phone       text,
  address     text,
  rep         text,
  badge       text,
  payload     jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  created_by  uuid        default auth.uid(),
  updated_by  uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 5) الموردين
create table if not exists public.suppliers (
  id          text        primary key,
  name        text,
  phone       text,
  address     text,
  section     text,
  payload     jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  created_by  uuid        default auth.uid(),
  updated_by  uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 6) الفواتير
create table if not exists public.invoices (
  id            text        primary key,
  number        text,
  customer      text,
  kind          text,
  date_text     text,
  subtotal      numeric,
  discount      numeric,
  net           numeric,
  paid          numeric,
  payload       jsonb       not null default '{}'::jsonb,
  deleted       boolean     not null default false,
  created_by    uuid        default auth.uid(),
  updated_by    uuid        default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 7) سطور الفواتير
create table if not exists public.invoice_lines (
  id            text        primary key,
  invoice_id    text,
  product_id    text,
  title         text,
  qty           numeric,
  unit_price    numeric,
  line_total    numeric,
  payload       jsonb       not null default '{}'::jsonb,
  deleted       boolean     not null default false,
  created_by    uuid        default auth.uid(),
  updated_by    uuid        default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 8) باقي المجموعات (مدفوعات، طلبيات، مشتريات، مناديب، أقسام، سجل أسعار)
create table if not exists public.other_rows (
  id          text        not null,
  collection  text        not null,
  payload     jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  created_by  uuid        default auth.uid(),
  updated_by  uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (collection, id)
);

-- 9) إعدادات التطبيق (صف واحد للفريق كله)
create table if not exists public.app_settings (
  id          text        primary key default 'team',
  settings    jsonb       not null default '{}'::jsonb,
  created_by  uuid        default auth.uid(),
  updated_by  uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 10) لو الجداول كانت اتعملت قبل كده بنسخة قديمة، نضيف الأعمدة الناقصة
alter table public.products      add column if not exists created_by uuid default auth.uid();
alter table public.products      add column if not exists updated_by uuid default auth.uid();
alter table public.products      add column if not exists created_at timestamptz not null default now();
alter table public.stock         add column if not exists created_by uuid default auth.uid();
alter table public.stock         add column if not exists updated_by uuid default auth.uid();
alter table public.stock         add column if not exists created_at timestamptz not null default now();
alter table public.customers     add column if not exists created_by uuid default auth.uid();
alter table public.customers     add column if not exists updated_by uuid default auth.uid();
alter table public.customers     add column if not exists created_at timestamptz not null default now();
alter table public.suppliers     add column if not exists created_by uuid default auth.uid();
alter table public.suppliers     add column if not exists updated_by uuid default auth.uid();
alter table public.suppliers     add column if not exists created_at timestamptz not null default now();
alter table public.invoices      add column if not exists created_by uuid default auth.uid();
alter table public.invoices      add column if not exists updated_by uuid default auth.uid();
alter table public.invoices      add column if not exists created_at timestamptz not null default now();
alter table public.invoice_lines add column if not exists created_by uuid default auth.uid();
alter table public.invoice_lines add column if not exists updated_by uuid default auth.uid();
alter table public.invoice_lines add column if not exists created_at timestamptz not null default now();
alter table public.other_rows    add column if not exists created_by uuid default auth.uid();
alter table public.other_rows    add column if not exists updated_by uuid default auth.uid();
alter table public.other_rows    add column if not exists created_at timestamptz not null default now();
alter table public.app_settings  add column if not exists created_by uuid default auth.uid();
alter table public.app_settings  add column if not exists updated_by uuid default auth.uid();
alter table public.app_settings  add column if not exists created_at timestamptz not null default now();

-- 11) الفهارس
create index if not exists products_updated_idx     on public.products      (updated_at desc);
create index if not exists products_code_idx        on public.products      (code);
create index if not exists products_cat_idx         on public.products      (category);
create index if not exists stock_updated_idx        on public.stock         (updated_at desc);
create index if not exists stock_code_idx           on public.stock         (code);
create index if not exists customers_updated_idx    on public.customers     (updated_at desc);
create index if not exists suppliers_updated_idx    on public.suppliers     (updated_at desc);
create index if not exists invoices_updated_idx     on public.invoices      (updated_at desc);
create index if not exists invoices_date_idx        on public.invoices      (date_text);
create index if not exists lines_invoice_idx        on public.invoice_lines (invoice_id);
create index if not exists other_updated_idx        on public.other_rows    (collection, updated_at desc);

-- 12) مشغّلات updated_at / updated_by
do $$
declare
  t text;
  tables text[] := array['products','stock','customers','suppliers','invoices','invoice_lines','other_rows','app_settings'];
begin
  foreach t in array tables loop
    execute format('drop trigger if exists %I on public.%I', t || '_row_meta', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.set_row_meta()', t || '_row_meta', t);
  end loop;
end;
$$;

-- 13) تأمين الصفوف: البيانات مشتركة — أي مستخدم مسجّل يقرأ ويكتب
alter table public.products      enable row level security;
alter table public.stock         enable row level security;
alter table public.customers     enable row level security;
alter table public.suppliers     enable row level security;
alter table public.invoices      enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.other_rows    enable row level security;
alter table public.app_settings  enable row level security;

do $$
declare
  t text;
  tables text[] := array['products','stock','customers','suppliers','invoices','invoice_lines','other_rows','app_settings'];
begin
  foreach t in array tables loop
    execute format('drop policy if exists %I on public.%I', t || '_read_team', t);
    execute format('drop policy if exists %I on public.%I', t || '_write_team', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read_team', t);
    execute format('create policy %I on public.%I for all to authenticated using (true) with check (true)', t || '_write_team', t);
  end loop;
end;
$$;

-- 14) صلاحيات الجداول لدور المتصفح المسجّل
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.products, public.stock, public.customers, public.suppliers,
  public.invoices, public.invoice_lines, public.other_rows, public.app_settings
to authenticated;

-- تم
