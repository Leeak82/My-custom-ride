export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertBootConfig } = await import("@/lib/boot")
    assertBootConfig()
    try {
      const { recoverInterruptedRenders } = await import("@/lib/render-job")
      await recoverInterruptedRenders()
    } catch (error) {
      console.error(JSON.stringify({ event: "render_recovery_failed", message: error instanceof Error ? error.message : String(error) }))
    }
    try {
      const { seedCatalogPhotos } = await import("@/lib/catalog-photo-store")
      await seedCatalogPhotos()
    } catch (error) {
      console.error(JSON.stringify({ event: "catalog_photo_seed_failed", message: error instanceof Error ? error.message : String(error) }))
    }
    try {
      const { failInterruptedVehicleBases } = await import("@/lib/vehicle-base")
      await failInterruptedVehicleBases()
    } catch (error) {
      console.error(JSON.stringify({ event: "vehicle_base_recovery_failed", message: error instanceof Error ? error.message : String(error) }))
    }
  }
}
