import { INVENTORY_TEMPLATE } from "@/lib/shop-inventory"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET() {
  return new Response(INVENTORY_TEMPLATE, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="shop-inventory-template.csv"',
    },
  })
}
