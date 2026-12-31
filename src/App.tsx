import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, ChevronsUpDown, FileText, Heart, HelpCircle, History, Home, Info, KeyRound, LogOut, MapPin, Moon, PanelLeftClose, PanelLeftOpen, Repeat, Settings, ShieldCheck, Sun, UserCog, Users } from "lucide-react";
import LoginDialog from "./LoginDialog";
import AboutDialog from "./AboutDialog";
import { PAYPAL_URL } from "./credits";
import Manual from "./Manual";
import MatrizPermisos from "./MatrizPermisos";
import { api } from "./api";
import Inicio from "./pantallas/Inicio";
import Libros from "./pantallas/Libros";
import Prestamos from "./pantallas/Prestamos";
import Ubicaciones from "./pantallas/Ubicaciones";
import Lectores from "./pantallas/Lectores";
import Informes from "./pantallas/Informes";
import Usuarios, { CambiarContrasena } from "./pantallas/Usuarios";
import Auditoria from "./pantallas/Auditoria";
import Configuracion from "./pantallas/Configuracion";
import { Cabecera } from "./ui";
import { entrar, puede, salir, useAuth } from "./store/auth";
import { TAMANOS, useAtajosTamano, useTamanoLetra } from "./accesibilidad";
import { useLectorCodigos } from "./lectorCodigos";
import { useToast } from "./store/toast";
import logo from "./assets/logo.png";

export type Pantalla = "inicio" | "prestamos" | "libros" | "ubicaciones" | "lectores" | "informes" | "usuarios" | "roles" | "auditoria" | "config" | "manual";

type Opcion = { id: Pantalla; label: string; icono: typeof Home; permiso?: string };
const MENU: { grupo: string; opciones: Opcion[] }[] = [
  { grupo: "Uso diario", opciones: [
    { id: "inicio", label: "Inicio", icono: Home },
    { id: "prestamos", label: "Préstamos", icono: Repeat, permiso: "prestamos.ver" },
    { id: "libros", label: "Libros", icono: BookOpen, permiso: "libros.ver" },
    { id: "lectores", label: "Lectores", icono: Users, permiso: "lectores.ver" },
    { id: "informes", label: "Informes", icono: FileText, permiso: "informes.exportar" },
  ] },
  { grupo: "Administración", opciones: [
    { id: "ubicaciones", label: "Ubicaciones", icono: MapPin, permiso: "libros.editar" },
    { id: "usuarios", label: "Usuarios", icono: UserCog, permiso: "usuarios.gestionar" },
    { id: "roles", label: "Roles y permisos", icono: ShieldCheck, permiso: "gestionar_roles" },
    { id: "auditoria", label: "Auditoría", icono: History, permiso: "ver_auditoria" },
    { id: "config", label: "Configuración", icono: Settings, permiso: "config.gestionar" },
  ] },
];

/** Código leído fuera de cualquier campo; `n` cambia en cada lectura para poder repetir el mismo. */
export interface Lectura { codigo: string; n: number }

export default function App() {
  const sesion = useAuth();
  const [oscuro, setOscuro] = useState(() => localStorage.getItem("tema") === "oscuro");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", oscuro);
    localStorage.setItem("tema", oscuro ? "oscuro" : "claro");
  }, [oscuro]);

  if (!sesion) return <LoginDialog onAutenticado={entrar} />;
  if (sesion.debeCambiar) return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="panel p-6 w-full max-w-sm">
        <h1 className="text-xl font-semibold mb-1">Cambia tu contraseña</h1>
        <p className="text-sm text-gray-500 mb-5">La que tienes es provisional. Elige una nueva para continuar.</p>
        <CambiarContrasena onHecho={() => entrar({ ...sesion, debeCambiar: false })} />
      </div>
    </div>
  );
  return <Principal key={sesion.usuario} oscuro={oscuro} setOscuro={setOscuro} />;
}

function Principal({ oscuro, setOscuro }: { oscuro: boolean; setOscuro: (v: boolean) => void }) {
  const sesion = useAuth()!;
  const { avisar } = useToast();
  const [pantalla, setPantalla] = useState<Pantalla>("inicio");
  const [acerca, setAcerca] = useState(false);
  const [clave, setClave] = useState(false);
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [tamano, setTamano] = useTamanoLetra(sesion.usuario);
  useAtajosTamano(sesion.usuario);
  const [corto, setCorto] = useState(() => localStorage.getItem("menu") === "corto");
  useEffect(() => localStorage.setItem("menu", corto ? "corto" : "largo"), [corto]);

  // En Préstamos, el código sirve para prestar o devolver; en el resto, abre el lector o el libro.
  useLectorCodigos(async (codigo) => {
    const carne = pantalla !== "prestamos" && puede("lectores.ver") && await api.lectorPorNumero(codigo).catch(() => null);
    if (carne) setPantalla("lectores");
    else if (pantalla !== "prestamos") {
      if (!puede("libros.ver")) { avisar("No tienes permiso para ver libros.", "aviso"); return; }
      setPantalla("libros");
    }
    setLectura((l) => ({ codigo, n: (l?.n ?? 0) + 1 }));
  });

  const ir = (p: Pantalla) => { setLectura(null); setPantalla(p); };
  const cerrarSesion = async () => { await invoke("cerrar_sesion"); document.documentElement.style.fontSize = ""; salir(); };

  return (
    <div className="h-full flex">
      <aside className={`${corto ? "w-[4.25rem]" : "w-60"} shrink-0 flex flex-col px-3 py-4 text-gray-600`}>
        <div className={`flex items-center mb-4 ${corto ? "flex-col gap-3" : "gap-2.5 pl-1.5"}`}>
          <img src={logo} alt="" className="w-8 h-8" />
          {!corto && <span className="text-lg font-semibold text-gray-900 flex-1">Biblioteca</span>}
          <button onClick={() => setCorto(!corto)} title={corto ? "Ampliar el menú" : "Encoger el menú"} aria-label={corto ? "Ampliar el menú" : "Encoger el menú"} aria-expanded={!corto}
            className="p-2 rounded-lg hover:bg-cis-azul/10">{corto ? <PanelLeftOpen className="w-[1.125rem] h-[1.125rem]" /> : <PanelLeftClose className="w-[1.125rem] h-[1.125rem]" />}</button>
        </div>
        <nav aria-label="Menú" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden -mx-1 px-1 py-0.5">
          {MENU.map(({ grupo, opciones }, i) => {
            const visibles = opciones.filter((m) => !m.permiso || puede(m.permiso));
            return visibles.length > 0 && (
              <div key={grupo} role="group" aria-label={grupo} className={`space-y-0.5 ${i ? (corto ? "mt-3 pt-3 border-t border-cis-azul/15" : "mt-5") : ""}`}>
                {!corto && <p className="px-3 pb-1 text-xs text-gray-500">{grupo}</p>}
                {visibles.map((m) => <BotonMenu key={m.id} label={m.label} icono={m.icono} corto={corto} activo={pantalla === m.id} onClick={() => ir(m.id)} />)}
              </div>);
          })}
        </nav>
        <div className="pt-3 space-y-0.5">
          <BotonMenu label="Manual" icono={HelpCircle} corto={corto} activo={pantalla === "manual"} onClick={() => ir("manual")} />
          <BotonMenu label="Acerca de" icono={Info} corto={corto} onClick={() => setAcerca(true)} />
          <BotonMenu label="Donar" icono={Heart} corto={corto} className="text-rose-600" onClick={() => { invoke("open_url", { url: PAYPAL_URL }).catch((e) => avisar(String(e), "error")); }} />
          <MenuUsuario corto={corto} oscuro={oscuro} setOscuro={setOscuro} tamano={tamano} setTamano={setTamano} onClave={() => setClave(true)} onSalir={cerrarSesion} />
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto my-2 mr-2 rounded-2xl bg-white dark:!bg-[#131d30] px-8 py-7">
        {pantalla === "inicio" && <Inicio ir={ir} />}
        {pantalla === "prestamos" && <Prestamos lectura={lectura} />}
        {pantalla === "libros" && <Libros lectura={lectura} />}
        {pantalla === "ubicaciones" && <Ubicaciones />}
        {pantalla === "lectores" && <Lectores lectura={lectura} />}
        {pantalla === "informes" && <Informes />}
        {pantalla === "usuarios" && <Usuarios />}
        {pantalla === "roles" && <div className="h-full flex flex-col"><Cabecera titulo="Roles y permisos" /><MatrizPermisos /></div>}
        {pantalla === "auditoria" && <Auditoria />}
        {pantalla === "config" && <Configuracion />}
        {pantalla === "manual" && <Manual />}
      </main>

      <AboutDialog abierto={acerca} onCerrar={() => setAcerca(false)} onManual={() => { setAcerca(false); ir("manual"); }} />
      {clave && <CambiarContrasena modal onHecho={() => setClave(false)} />}
    </div>
  );
}

function BotonMenu({ label, icono: Icono, corto, activo = false, onClick, className = "" }: { label: string; icono: typeof Home; corto: boolean; activo?: boolean; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} aria-current={activo ? "page" : undefined} aria-label={label} title={corto ? label : undefined}
      className={`w-full flex items-center gap-3 h-9 rounded-lg text-sm text-left whitespace-nowrap transition-colors ${corto ? "justify-center" : "px-3"} ${
        activo ? "bg-cis-azul text-white font-semibold" : `font-medium hover:bg-cis-azul/10 dark:hover:bg-white/10 ${className}`}`}>
      <Icono className="w-[1.125rem] h-[1.125rem] shrink-0" />{!corto && label}
    </button>);
}

/** Tu nombre, con lo que solo te afecta a ti: tema, letra, contraseña y salir. */
function MenuUsuario({ corto, oscuro, setOscuro, tamano, setTamano, onClave, onSalir }: {
  corto: boolean; oscuro: boolean; setOscuro: (v: boolean) => void; tamano: string; setTamano: (t: (typeof TAMANOS)[number]["key"]) => void; onClave: () => void; onSalir: () => void;
}) {
  const sesion = useAuth();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    window.addEventListener("pointerdown", fuera); window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("pointerdown", fuera); window.removeEventListener("keydown", tecla); };
  }, [abierto]);
  if (!sesion) return null;
  const iniciales = sesion.nombre.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const opcion = "w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm text-left text-gray-700 hover:bg-gray-100";
  return (
    <div ref={caja} className="relative !mt-3 pt-3 border-t border-cis-azul/15 dark:border-white/15">
      {abierto && (
        <div className="absolute bottom-full left-0 mb-1 w-64 z-50 bg-white border border-gray-200 rounded-xl shadow-xl p-1.5">
          <div className="flex items-center justify-between pl-3 pr-1.5 h-10 text-sm text-gray-700">
            Tamaño de letra
            <div className="flex items-baseline gap-0.5" role="group" aria-label="Tamaño de letra">
              {TAMANOS.map((t, i) => (
                <button key={t.key} title={`Letra ${t.label.toLowerCase()}`} aria-label={`Letra ${t.label.toLowerCase()}`} aria-pressed={tamano === t.key} onClick={() => setTamano(t.key)}
                  className={`px-2 py-0.5 rounded-md font-medium ${tamano === t.key ? "bg-blue-50 text-blue-700" : "hover:bg-gray-100"}`} style={{ fontSize: `${0.8 + i * 0.15}rem` }}>A</button>))}
            </div>
          </div>
          <button className={opcion} onClick={() => setOscuro(!oscuro)}>{oscuro ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}{oscuro ? "Tema claro" : "Tema oscuro"}</button>
          <button className={opcion} onClick={() => { setAbierto(false); onClave(); }}><KeyRound className="w-4 h-4" />Cambiar mi contraseña</button>
          <button className={opcion} onClick={onSalir}><LogOut className="w-4 h-4" />Cerrar sesión</button>
        </div>)}
      <button onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-label={`Opciones de ${sesion.nombre}`} title={corto ? sesion.nombre : undefined}
        className={`w-full flex items-center gap-2.5 py-1.5 rounded-lg text-left hover:bg-cis-azul/10 dark:hover:bg-white/10 ${corto ? "justify-center" : "px-1.5"}`}>
        <span className="w-8 h-8 shrink-0 rounded-lg bg-[#C24A0E] text-white text-xs font-bold flex items-center justify-center">{iniciales}</span>
        {!corto && <><span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-gray-900 truncate">{sesion.nombre}</span><span className="block text-xs text-gray-500 truncate">{sesion.rol}</span></span>
          <ChevronsUpDown className="w-4 h-4 shrink-0" /></>}
      </button>
    </div>);
}
