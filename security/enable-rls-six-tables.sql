-- My Custom Ride production security hardening.
-- These tables are accessed by the application through server-side Prisma/Postgres.
-- No anon/authenticated Data API policies are intentionally created.

ALTER TABLE "public"."RenderJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."VehicleBase" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."GuestClaim" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RenderCache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CatalogPhoto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RateMyRideSubmission" ENABLE ROW LEVEL SECURITY;
