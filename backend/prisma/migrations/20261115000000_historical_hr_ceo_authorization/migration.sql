-- Additive only: proof is immutable and unique per request (no re-authorization on expiry).
CREATE TABLE "historical_hr_ceo_authorizations" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "reference_number" VARCHAR(50) NOT NULL,
  "expected_version" INTEGER NOT NULL,
  "approval_id" UUID NOT NULL,
  "ceo_id" UUID NOT NULL,
  "workflow_version" INTEGER NOT NULL,
  "evidence_hash" VARCHAR(64) NOT NULL,
  "authorizer_id" UUID NOT NULL,
  "executor_id" UUID NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "expires_at" TIMESTAMP(6) NOT NULL,
  "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "historical_hr_ceo_authorizations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "historical_hr_ceo_authorizations_request_id_key" UNIQUE ("request_id"),
  CONSTRAINT "historical_hr_ceo_authorizations_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "historical_hr_ceo_authorizations_scope_check" CHECK (
    "reference_number" IN ('HR-00007', 'HR-00008') AND "expected_version" = 2 AND
    "ceo_id" = '8665bbdf-9252-4cf5-a61f-86430d6630a3'::uuid AND
    "authorizer_id" <> "executor_id" AND "authorizer_id" <> "ceo_id" AND
    "executor_id" <> "ceo_id" AND length(trim("reason")) >= 20 AND
    "evidence_hash" ~ '^[0-9a-f]{64}$'
  )
);
CREATE INDEX "historical_hr_ceo_authorizations_tenant_id_reference_number_idx"
  ON "historical_hr_ceo_authorizations"("tenant_id", "reference_number");

CREATE FUNCTION historical_hr_ceo_authorizations_deny_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'historical HR CEO authorization is append-only';
END;
$$;
CREATE TRIGGER historical_hr_ceo_authorizations_immutable
BEFORE UPDATE OR DELETE ON "historical_hr_ceo_authorizations"
FOR EACH ROW EXECUTE FUNCTION historical_hr_ceo_authorizations_deny_mutation();
