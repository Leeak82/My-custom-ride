import fs from "fs"
import { prisma } from "@/lib/db"
import { JobError } from "@/lib/render-job"

function removeFile(file: string | null | undefined) {
  if (!file || file === "pending") return
  fs.rmSync(file, { force: true })
}

/** Removes the account and the vehicles, builds, and quotes stored on it. */
export async function deleteUserAccount(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new JobError(404, "missing_user", "That account is already gone.")

  const renders = await prisma.render.findMany({ where: { userId } })
  const renderIds = renders.map((row) => row.id)
  if (renderIds.length) {
    await prisma.lead.deleteMany({ where: { OR: [{ userId }, { renderId: { in: renderIds } }] } })
  } else {
    await prisma.lead.deleteMany({ where: { userId } })
  }
  for (const row of renders) {
    removeFile(row.imagePath)
    removeFile(row.displayPath)
  }
  if (renderIds.length) await prisma.render.deleteMany({ where: { id: { in: renderIds } } })

  const logos = await prisma.logoAsset.findMany({ where: { userId } })
  for (const logo of logos) removeFile(logo.path)
  await prisma.logoAsset.deleteMany({ where: { userId } })

  const owned = await prisma.shop.findUnique({ where: { ownerUserId: userId } })
  if (owned) {
    const items = await prisma.shopInventoryItem.findMany({ where: { shopSlug: owned.slug } })
    for (const item of items) removeFile(item.photoPath)
    await prisma.shopInventoryItem.deleteMany({ where: { shopSlug: owned.slug } })
    await prisma.shop.delete({ where: { slug: owned.slug } })
  }

  const vehicles = await prisma.vehicle.findMany({ where: { userId } })
  for (const vehicle of vehicles) removeFile(vehicle.photoPath)
  await prisma.vehicle.deleteMany({ where: { userId } })

  const uploads = await prisma.upload.findMany({ where: { userId } })
  for (const upload of uploads) {
    const stillUsed = await prisma.render.count({ where: { uploadId: upload.id } })
    if (stillUsed) continue
    removeFile(upload.path)
    await prisma.upload.delete({ where: { id: upload.id } })
  }

  await prisma.phoneCode.deleteMany({ where: { userId } })
  await prisma.creditEntry.deleteMany({ where: { userId } })
  await prisma.subscription.deleteMany({ where: { userId } })
  await prisma.referral.deleteMany({ where: { OR: [{ referrerId: userId }, { inviteeId: userId }] } })
  await prisma.user.updateMany({ where: { referredByUserId: userId }, data: { referredByUserId: null } })
  await prisma.device.updateMany({ where: { userId }, data: { userId: null } })
  await prisma.user.delete({ where: { id: userId } })
  return { ok: true as const }
}
