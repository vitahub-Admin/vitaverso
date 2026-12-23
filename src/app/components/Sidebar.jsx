"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Cookies from "js-cookie";
import { useCustomer } from "../context/CustomerContext.jsx";
import { useSidebar } from "../context/SidebarContext.jsx";
import { useTour } from "../context/TourContext.jsx";
import { useVitaPro } from "../context/VitaProContext.jsx";
import VitaLuz from "./vita/VitaLuz";
import { useVentasLocales } from "./useVentasLocales";
import { usePeptidosAcceso } from "./usePeptidosAcceso";

import {
  Home, Contact, BarChart2,
  ClipboardList, Stethoscope, Store, History, CalendarCheck,
  Users, GraduationCap, Newspaper, UserPlus, Award,
  DollarSign, ShoppingBag, ShoppingCart, BookOpen,
  HelpCircle, Layers, Calendar, Settings, Compass,
  PanelLeftClose, PanelLeftOpen, User, LogOut, Package, MapPin, Banknote, ExternalLink, FlaskConical,
} from "lucide-react";

// ── Estructura de nav pública — grupos separados por divisor ─────────────────
// divider: true → renderiza un divisor visual en vez de un link
const NAV_GROUPS = [
  // Grupo 1 — core
  [
    { href: "/home",               label: "Inicio",               icon: Home         },
    { href: "/contactos",          label: "Mis Contactos",        icon: Contact      },
    { href: "/mis-carritos-merge", label: "Analytics",            icon: BarChart2    }, // abierto a todos
  ],
  // Grupo 2 — protocolos y operación
  [
    // Plantillas de protocolos (/mis-protocolos) fuera del nav: en dos meses se
    // usó una sola vez. La ruta sigue viva, pero no se ofrece.
    { href: "/armador-carritos",        label: "Protocolos Clínicos",     icon: Stethoscope   },
    { href: "/protocolos-compartidos",  label: "Mis Protocolos",          icon: History        },
    { href: "/mi-tienda",               label: "Mi Tienda",               icon: Store          },
    // Historial Protocolos quitado del nav — solo accesible desde analytics/home
    { href: "/booking-dashboard",       label: "Mis Citas",               icon: CalendarCheck, requireBooking: true },
  ],
  // Grupo 3 — comunidad y contenido
  [
    { href: "/comunidad",          label: "Comunidad",            icon: Users         },
    { href: "/academia-vitahub",   label: "Academia Vitahub",     icon: GraduationCap },
    { href: "/referral",           label: "Invita y gana",        icon: UserPlus      },
  ],
];

// Ítem señalado como novedad: una flecha va y viene señalándolo. Está puesto
// en el armador mientras dure la migración de los carritos de la tienda a PRO.
// Para moverlo, cambiar el href; para apagarlo, dejarlo en null.
//
// En 0 el marcador no se apaga nunca: la migración sigue abierta y entrar una
// vez no significa haber adoptado nada. Con un número mayor se apaga después
// de esa cantidad de ingresos.
const NAV_NUEVO           = "/armador-carritos";
const NAV_NUEVO_VISITAS   = "vh_nav_nuevo_visitas";
const VISITAS_PARA_APAGAR = 0;

// ── Nav admin — solo vitahuber ────────────────────────────────────────────────
const ADMIN_ITEMS = [
  { href: "/wallet",                   label: "Wallet",                icon: DollarSign  },
  { href: "/ordenes",                  label: "Órdenes",               icon: ShoppingBag },
  { href: "/ordenes-v2",               label: "Órdenes V2",            icon: BarChart2   },
  { href: "/manual",                   label: "Manual",                icon: BookOpen    },
  { href: "/vitahuber",                label: "Sharecarts General",    icon: Layers      },
  { href: "/admin",                    label: "Admin",                 icon: ShoppingCart},
  { href: "/admin-sharecarts",         label: "Ganancia Referido",     icon: DollarSign  },
  { href: "/admin-datos-afiliados",    label: "Profesionales Data",    icon: Layers      },
  { href: "/admin-datos-analytics",    label: "Analytics Admin",       icon: Layers      },
  { href: "/admin-pagos",              label: "Pagos",                 icon: Layers      },
  { href: "/admin/consignacion",       label: "Consignación",          icon: Package     },
  { href: "/admin-resena",             label: "Reseñas tienda",        icon: Layers      },
  { href: "/admin-comunidad",          label: "Reseñas productos",     icon: Layers      },
  { href: "/calendar",                 label: "Calendar",              icon: Calendar    },
  { href: "/admin/protocols",          label: "Builder Protocolos",    icon: ClipboardList},
  { href: "/admin-capacitaciones",     label: "Capacitaciones",        icon: Layers      },
  { href: "/admin-ordenes",            label: "Órdenes Admin",         icon: ShoppingBag },
  // /mis-medallas oculto — el sistema de badges todavía no está listo para
  // producción. Badges Admin sigue visible para poder seguir trabajándolo.
  { href: "/admin-badges",             label: "Badges Admin",          icon: Award       },
  { href: "/admin-notificaciones",     label: "Notificaciones Admin",  icon: Users       },
  { href: "/admin-productos-pacientes", label: "Productos de pacientes", icon: ShoppingBag },
  { href: "/admin-upsell-app",          label: "Sugeridos app clientes", icon: ShoppingBag },
  { href: "/admin-logros-app",          label: "Logros app clientes",    icon: Award       },
];

const WHATSAPP = `https://wa.me/5215548592403?text=${encodeURIComponent("Soy profesional Vitahub y tengo una duda")}`;

export default function Sidebar() {
  const pathname  = usePathname();
  const router    = useRouter();
  const { customer } = useCustomer();
  const { collapsed: colapsadoEscritorio, toggle, mobileOpen, setMobileOpen, isMobile } = useSidebar();
  // En celular el menú es un cajón: siempre con textos, el "colapsar" solo aplica a escritorio
  const collapsed = colapsadoEscritorio && !isMobile;
  const tour = useTour();
  const vita = useVitaPro();
  // Ventas locales: solo aparece para quien tiene el cobro en efectivo habilitado
  const ventasLocales = useVentasLocales(pathname);
  // Péptidos: solo aparece para quien está en la whitelist (el permiso real se valida en el servidor)
  const peptidos = usePeptidosAcceso(pathname);

  const handleLogout = async () => {
    await fetch("/api/sesion", { method: "DELETE" }).catch(() => {});
    Cookies.remove("customerId");
    Cookies.remove("proJwt");
    router.replace("/");
    setTimeout(() => window.location.reload(), 50);
  };
  const [novedadesPendientes, setNovedadesPendientes] = useState(0);

  // El cajón del celular se cierra solo al cambiar de pantalla
  useEffect(() => { setMobileOpen(false); }, [pathname, setMobileOpen]);

  // El marcador de "nuevo" se apaga la primera vez que entra a esa sección.
  // Arranca en true para no hacerlo parpadear mientras se lee localStorage.
  const [nuevoVisto, setNuevoVisto] = useState(true);
  useEffect(() => {
    if (!NAV_NUEVO) return;
    try {
      let visitas = parseInt(localStorage.getItem(NAV_NUEVO_VISITAS) || "0", 10);
      if (pathname.startsWith(NAV_NUEVO)) {
        visitas += 1;
        localStorage.setItem(NAV_NUEVO_VISITAS, String(visitas));
      }
      setNuevoVisto(VISITAS_PARA_APAGAR > 0 && visitas >= VISITAS_PARA_APAGAR);
    } catch { setNuevoVisto(true); }
  }, [pathname]);

  const tagsArray = customer?.tags?.split(",")?.map(t => t.trim().toLowerCase()) || [];
  const isVitahuber = tagsArray.includes("vitahuber");
  // "Mis Citas" ya está abierto a todos los profesionales (antes solo vitahubers y una lista de IDs)
  const hasBookingAccess = true;

  useEffect(() => {
    async function checkNovedades() {
      try {
        const res  = await fetch("/api/sheet/news");
        const data = await res.json();
        if (!data.noticias) return;
        const ultimoId   = data.noticias[data.noticias.length - 1]?.id || 0;
        const lastSeenId = parseInt(localStorage.getItem("lastSeenId") || "0", 10);
        if (pathname === "/notificaciones") {
          localStorage.setItem("lastSeenId", ultimoId);
          setNovedadesPendientes(0);
        } else {
          setNovedadesPendientes(data.noticias.filter(n => n.id > lastSeenId).length);
        }
      } catch {}
    }
    checkNovedades();
  }, [pathname]);

  // Filtrar items según permisos del usuario
  function filterItem(item) {
    if (item.requireTag === "vitahuber" && !isVitahuber) return false;
    if (item.requireBooking && !hasBookingAccess) return false;
    return true;
  }

  
  function NavLink({ item }) {
    const esNuevo = item.href === NAV_NUEVO && !nuevoVisto;
    const isActive    = pathname === item.href || (item.href !== "/" && item.href !== "/home" && pathname.startsWith(item.href));
    const isNovedades = item.href === "/notificaciones";
    return (
      <Link
        key={item.href}
        href={item.href}
        title={collapsed ? item.label : undefined}
        className={`
          relative flex items-center gap-3
          ${collapsed ? "justify-center" : "justify-start"}
          px-2.5 py-2.5 rounded-xl text-sm font-medium transition-all
          ${isActive
            ? "bg-[#1b3f7a] text-white shadow-sm"
            : "text-gray-500 hover:bg-gray-50 hover:text-[#1b3f7a]"
          }
        `}
      >
        <item.icon size={17} className="shrink-0" />
        {!collapsed && <span className="truncate">{item.label}</span>}
        {/* Punto rojo: hay ventas en efectivo por pagar. Es el recordatorio de que se deben pagar. */}
        {item.href === "/ventas-locales" && ventasLocales.ventas > 0 && (
          <span
            title={`${ventasLocales.ventas} ${ventasLocales.ventas === 1 ? "venta por pagar" : "ventas por pagar"}`}
            className={`w-2.5 h-2.5 rounded-full bg-red-500 border-2 ${isActive ? "border-[#1b3f7a]" : "border-white"}
              ${collapsed ? "absolute top-1.5 right-1.5" : "ml-auto shrink-0"}`}
          />
        )}
        {esNuevo && (
          <>
            {/* Sidebar colapsado: no hay lugar para el pin sin encimarlo sobre
                el ícono, así que va solo un punto. */}
            <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full
              ${isActive ? "bg-white" : "bg-[#2BB9B8]"} ${collapsed ? "" : "hidden"}`} />

            {/* Sidebar expandido: el pin girado 90°, apuntando al ítem */}
            {!collapsed && (
              <span className="flex ml-auto shrink-0 items-center pointer-events-none">
                {/* Relleno, con el círculo hueco: se pinta del color del fondo
                    del ítem, que cambia cuando está activo. */}
                <MapPin size={19} fill="currentColor"
                  className={`rotate-90 flecha-nuevo drop-shadow-sm ${
                    isActive
                      ? "text-white [&>circle]:fill-[#1b3f7a] [&>circle]:stroke-[#1b3f7a]"
                      : "text-[#1F8383] [&>circle]:fill-white [&>circle]:stroke-white"
                  }`} />
              </span>
            )}
          </>
        )}
      </Link>
    );
  }

  function Divider() {
    if (collapsed) return <div className="my-1.5 mx-auto w-6 h-px bg-gray-100" />;
    return (
      <div className="my-2 px-2.5 flex items-center gap-2">
        <div className="flex-1 h-px bg-gray-100" />
      </div>
    );
  }

  const adminItems = ADMIN_ITEMS.filter(() => isVitahuber);

  // Ventas locales va justo debajo de Protocolos Clínicos, solo si está habilitado
  const grupos = NAV_GROUPS.map((group, gi) => {
    if (gi !== 1) return group;
    let g = group;
    if (ventasLocales.habilitado) {
      const i = g.findIndex(it => it.href === "/armador-carritos");
      g = [...g.slice(0, i + 1), { href: "/ventas-locales", label: "Ventas locales", icon: Banknote }, ...g.slice(i + 1)];
    }
    if (peptidos.acceso) {
      const i = g.findIndex(it => it.href === "/armador-carritos");
      g = [...g.slice(0, i + 1), { href: "/peptidos", label: "Péptidos", icon: FlaskConical }, ...g.slice(i + 1)];
    }
    return g;
  });

  return (
    <>
    {/* Celular: velo que cierra el cajón al tocar fuera */}
    <div
      onClick={() => setMobileOpen(false)}
      aria-hidden="true"
      className={`sm:hidden fixed inset-0 z-30 bg-[#0D2133]/45 transition-opacity duration-200
        ${mobileOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`}
    />
    <aside
      aria-label="Menú"
      className={`
      bg-white border-r border-gray-100 flex flex-col justify-between
      fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] transition-transform duration-200
      ${mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}
      sm:static sm:z-auto sm:max-w-none sm:h-full sm:translate-x-0 sm:shadow-none sm:transition-all
      ${collapsed ? "sm:w-14" : "sm:w-52"}
    `}>

      {/* ── Nav principal ── */}
      <div className="flex-1 overflow-y-auto py-2 px-2 flex flex-col gap-0.5
        [&::-webkit-scrollbar]:w-1
        [&::-webkit-scrollbar-track]:bg-transparent
        [&::-webkit-scrollbar-thumb]:bg-gray-200
        [&::-webkit-scrollbar-thumb]:rounded-full
      ">
        {/* ── Vita ── */}
        {vita && (
          <button
            onClick={() => { vita.abrir(); if (isMobile) setMobileOpen(false); }}
            title={collapsed ? "Hablar con Vita" : undefined}
            className={`
              flex items-center gap-3 mb-1
              ${collapsed ? "justify-center" : "justify-start"}
              px-2.5 py-1.5 rounded-xl text-sm font-semibold transition-all
              bg-[#EAF8F8] text-[#1F8383] hover:bg-[#D5F1F1]
            `}
          >
            <span className="w-[17px] h-[17px] flex items-center justify-center shrink-0 overflow-visible">
              <VitaLuz lado={30} estado="calma" style={{ flex: "none" }} />
            </span>
            {!collapsed && <span className="truncate">Hablar con Vita</span>}
          </button>
        )}

        {/* ── Recorrido guiado ── */}
        {tour && (
          <button
            onClick={tour.start}
            title={collapsed ? "Descubre Vitahub PRO" : undefined}
            className={`
              flex items-center gap-3 mb-1
              ${collapsed ? "justify-center" : "justify-start"}
              px-2.5 py-2.5 rounded-xl text-sm font-semibold transition-all
              bg-[#E6F4F8] text-[#1F8383] hover:bg-[#C2DFE8]
            `}
          >
            <Compass size={17} className="shrink-0" />
            {!collapsed && <span className="truncate">Descubre Vitahub PRO</span>}
          </button>
        )}

        {grupos.map((group, gi) => (
          <div key={gi}>
            {/* Divisor entre grupos (no antes del primero) */}
            {gi > 0 && <Divider />}
            {group.filter(filterItem).map(item => (
              <NavLink key={item.href} item={item} />
            ))}
          </div>
        ))}

        {/* ── Sección Admin ── */}
        {adminItems.length > 0 && (
          <>
            {!collapsed && (
              <div className="my-2 px-2.5 flex items-center gap-2">
                <div className="flex-1 h-px bg-gray-100" />
                <span className="text-[0.6rem] font-semibold tracking-widest uppercase text-gray-300">
                  Admin
                </span>
                <div className="flex-1 h-px bg-gray-100" />
              </div>
            )}
            {adminItems.map(item => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`
                    flex items-center gap-3
                    ${collapsed ? "justify-center" : "justify-start"}
                    px-2.5 py-2 rounded-xl text-sm font-medium transition-all
                    ${isActive
                      ? "bg-[#1b3f7a] text-white shadow-sm"
                      : "text-gray-400 hover:bg-gray-50 hover:text-[#1b3f7a]"
                    }
                  `}
                >
                  <item.icon size={15} className="shrink-0" />
                  {!collapsed && <span className="truncate text-xs">{item.label}</span>}
                </Link>
              );
            })}
          </>
        )}
      </div>

      {/* ── Footer: colapsar + Mi Perfil + ayuda ── */}
      <div className="p-2 border-t border-gray-100 shrink-0 flex flex-col gap-1.5">
        {/* Toggle collapse — solo desktop */}
        <button
          onClick={toggle}
          title={collapsed ? "Expandir menú" : "Colapsar menú"}
          className="
            hidden sm:flex items-center justify-center gap-2
            px-2.5 py-2 rounded-xl text-gray-400 hover:bg-gray-50 hover:text-[#1b3f7a]
            transition-all text-xs font-medium
          "
        >
          {collapsed
            ? <PanelLeftOpen size={16} />
            : <><PanelLeftClose size={16} /><span>Colapsar</span></>
          }
        </button>

        {/* Volver a la tienda pública (antes era la flecha de la cabecera) */}
        <a
          href="https://www.vitahub.mx"
          title="Ir a Vitahub"
          className={`
            flex items-center gap-3 px-2.5 py-2.5 rounded-xl
            border border-gray-100 text-sm font-semibold text-gray-500
            hover:bg-gray-50 hover:border-gray-200 transition-all
            ${collapsed ? "justify-center" : "justify-start"}
          `}
        >
          <ExternalLink size={16} className="shrink-0" />
          {!collapsed && <span>Ir a Vitahub</span>}
        </a>

        {/* Mi Perfil */}
        <Link
          href="/mis-datos"
          title="Mi Perfil"
          className={`
            flex items-center gap-3 px-2.5 py-2.5 rounded-xl
            border border-gray-100 text-sm font-semibold
            hover:bg-gray-50 hover:border-gray-200 transition-all
            ${collapsed ? "justify-center" : "justify-start"}
            ${pathname === "/mis-datos" ? "bg-gray-50 text-[#1b3f7a]" : "text-gray-500"}
          `}
        >
          <User size={16} className="shrink-0" />
          {!collapsed && <span>Mi Perfil</span>}
        </Link>

        {/* Ayuda */}
        <Link
          href={WHATSAPP}
          target="_blank"
          rel="noopener noreferrer"
          title="Ayuda"
          className={`
            flex items-center gap-3 px-2.5 py-2.5 rounded-xl
            bg-emerald-500 text-white text-sm font-semibold
            hover:bg-emerald-600 transition
            ${collapsed ? "justify-center" : "justify-start"}
          `}
        >
          <HelpCircle size={17} className="shrink-0" />
          {!collapsed && <span>Ayuda</span>}
        </Link>

        {/* Cerrar sesión */}
        {customer && (
          <button
            onClick={handleLogout}
            title="Cerrar sesión"
            className={`
              flex items-center gap-3 px-2.5 py-2 rounded-xl
              text-red-400 hover:bg-red-50 hover:text-red-500 transition-all text-sm font-medium
              ${collapsed ? "justify-center" : "justify-start"}
            `}
          >
            <LogOut size={15} className="shrink-0" />
            {!collapsed && <span>Cerrar sesión</span>}
          </button>
        )}
      </div>

    </aside>
    </>
  );
}
