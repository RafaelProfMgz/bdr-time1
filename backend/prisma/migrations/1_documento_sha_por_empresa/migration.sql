BEGIN;

ALTER TABLE public.documento
  ADD CONSTRAINT uq_documento_empresa_sha256 UNIQUE (empresa_id, sha256),
  DROP CONSTRAINT uq_documento_sha256;

COMMIT;
