// GET /api/customer-app/products?q=omega
// Busca productos en el catálogo de Shopify para agregar suplementos manualmente
import { NextResponse } from "next/server";
import { verifyAppCustomerToken, unauthorized } from "@/lib/customerAppAuth";
import { productosParaApp } from "@/lib/productosApp";

export async function GET(req) {
  const payload = verifyAppCustomerToken(req);
  if (!payload) return unauthorized();

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();

  if (!q || q.length < 2) {
    return NextResponse.json({ ok: true, products: [] });
  }

  try {
    const products = await productosParaApp(q);
    return NextResponse.json({ ok: true, products });
  } catch (err) {
    console.error("customer-app/products error:", err);
    return NextResponse.json({ ok: false, error: "Error del servidor" }, { status: 500 });
  }
}
