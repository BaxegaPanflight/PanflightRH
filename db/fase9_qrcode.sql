-- Fase 9 — QR code / código de barras: código do fabricante (EAN etc.) opcional no EPI
alter table public.epi_items add column if not exists barcode text;
create unique index if not exists uq_epi_items_barcode on public.epi_items (barcode) where barcode is not null;
create index if not exists idx_employees_registration_number on public.employees (registration_number);
