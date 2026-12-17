# Embudo de protocolos para VitaPulse — qué leer y cómo cruzarlo

Para el agente de VitaPulse. Es solo lectura sobre la base de Pro (Supabase), igual que en
`vitapulse-agente-correos.md`. No hay nada que VitaPulse tenga que escribir.

## Lo más simple: leer la vista

`vw_protocolos_embudo` trae **un renglón por carrito/protocolo** (`sharecarts`) con todo ya cruzado, y
`vw_protocolos_por_profesional` lo resume por profesional. Es lo que hay que usar para saber "el profesional A
armó 22 protocolos; cuántos se enviaron, se leyeron, se abrieron y compraron".

Se lee igual que las tablas (misma conexión / API REST de Supabase): `GET /rest/v1/vw_protocolos_embudo?owner_id=eq.<id>`.

Columnas de `vw_protocolos_embudo`:

| Columna | Qué es |
|---|---|
| `token`, `created_at`, `owner_id`, `profesional` | el protocolo y su profesional (`owner_id` = `affiliates.shopify_customer_id`) |
| `tipo` | `armador` (lo armó en el armador) · `tienda` (carrito compartido desde la tienda, con paciente) · `otro` (carrito suelto: **no es protocolo**, ignorar) |
| `es_de_plan` | `true` = carrito nacido de la compra de un plan del paciente; **no es un protocolo armado**, excluir al contar |
| `enviado`, `enviado_via`, `enviado_at` | salió hacia el paciente. Vía: `vambe` · `whatsapp_personal` · `copiar_link` |
| `vambe_estado` | `enviado` · `entregado` · `leido` · `fallo` (solo envíos por Vambe) |
| `vambe_entregado_at`, `vambe_leido_at`, `vambe_motivo` | cuándo, y por qué falló |
| `visto_at`, `visto_n` | el paciente abrió la página de su protocolo (primera vez / número de visitas) |
| `comprar_clic_at` | tocó "Comprar mi protocolo" |
| `compro`, `ordenes`, `monto`, `primera_compra_at` | compró (de cualquier canal) |
| `ordenes_consultorio`, `monto_consultorio` | la parte que se vendió en el consultorio (efectivo o tarjeta) |
| `etapa` | hasta dónde llegó: `creado` → `enviado` → `entregado` → `leido` → `abierto` → `clic_comprar` → `comprado` (o `fallo`) |

Para contar protocolos: `where not es_de_plan and tipo in ('armador','tienda')`.

## Si prefieren armar el cruce ustedes: el join

El mismo join que ya usan para los correos (`orders.share_cart = sharecarts.token`) es el de la compra por
Shopify. Las compras llegan por **tres caminos**, y la vista ya los junta:

1. **Shopify:** `orders.share_cart = sharecarts.token`, con `financial_status in ('paid','partially_paid','partially_refunded')`
   y `status <> 'suspect'`.
2. **Shopify, carrito nacido de un plan:** `sharecarts.extra->>'plan_slug' = planes_paciente.slug` y
   `planes_paciente.origen_token` = el protocolo original; la orden trae el token del carrito nuevo.
3. **Consultorio:** `ventas_efectivo.sharecart_token` (estado `pagada`) y `local_orders.sharecart_token`
   (estado `pagado`, sin `payment_id` que empiece por `mock_`, y que no sea cierre de liquidación:
   `liquidaciones_efectivo.local_order_id`). Estas **no pasan por `orders`**.

Quien lea solo `orders` verá 0 compras en profesionales que venden en su consultorio (por ejemplo Rosa Mota).

## Reglas y límites

- Lo de **envío por WhatsApp personal o copiar link** existe solo desde el 17-dic-2026; antes de eso esos
  protocolos figuran como `creado`. Vambe y compras tienen historia completa.
- `visto_at` cuenta aperturas de la página del paciente; si el profesional abre su propio link, también cuenta.
- Excluir las pruebas del equipo (por ejemplo el afiliado "maxi alem alem").
- Solo leer: nada de escribir en estas tablas.
