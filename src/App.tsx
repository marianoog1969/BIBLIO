import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, CircleUser, FileText, Heart, HelpCircle, Info, KeyRound, LogOut, LucideIcon, Moon, Repeat, ScanBarcode, Settings, Sun, Users } from "lucide-react";
import LoginDialog from "./LoginDialog";
import AboutDialog from "./AboutDialog";
import { PAYPAL_URL } from "./credits";
import Manual from "./Manual";
import MatrizPermisos from "./MatrizPermisos";
import { api } from "./api";
import Mostrador from "./pantallas/Mostrador";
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

export type Pantalla = "mostrador" | "prestamos" | "libros" | "lectores" | "informes" | "ajustes" | "manual";

const MENU: { id: Pantalla; label: string; icono: LucideIcon; permiso?: string }[] = [
  { id: "mostrador", label: "Mostrador", icono: ScanBarcode, permiso: "prestamos.ver" },
  { id: "libros", label: "Libros", icono: BookOpen, permiso: "libros.ver" },
  { id: "lectores", label: "Lectores", icono: Users, permiso: "lectores.ver" },
  { id: "prestamos", label: "Préstamos", icono: Repeat, permiso: "prestamos.ver" },
  { id: "informes", label: "Informes", icono: FileText, permiso: "informes.exportar" },
];
const AJUSTES = [
  { id: "ubicaciones", label: "Ubicaciones", permiso: "libros.editar", ver: () => <Ubicaciones /> },
  { id: "usuarios", label: "Usuarios", permiso: "usuarios.gestionar", ver: () => <Usuarios /> },
  { id: "roles", label: "Roles y permisos", permiso: "gestionar_roles", ver: () => <div className="flex-1 min-h-0 flex flex-col"><Cabecera titulo="Roles y permisos" /><MatrizPermisos /></div> },
  { id: "auditoria", label: "Auditoría", permiso: "ver_auditoria", ver: () => <Auditoria /> },
  { id: "config", label: "Configuración", permiso: "config.gestionar", ver: () => <Configuracion /> },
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
  const [pantalla, setPantalla] = useState<Pantalla>(() => MENU.find((m) => puede(m.permiso!))?.id ?? "manual");
  const [acerca, setAcerca] = useState(false);
  const [clave, setClave] = useState(false);
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [tamano, setTamano] = useTamanoLetra(sesion.usuario);
  useAtajosTamano(sesion.usuario);

  // En el mostrador, el código sirve para prestar o devolver; en el resto, abre el lector o el libro.
  useLectorCodigos(async (codigo) => {
    const carne = pantalla !== "mostrador" && puede("lectores.ver") && await api.lectorPorNumero(codigo).catch(() => null);
    if (carne) setPantalla("lectores");
    else if (pantalla !== "mostrador") {
      if (!puede("libros.ver")) { avisar("No tienes permiso para ver libros.", "aviso"); return; }
      setPantalla("libros");
    }
    setLectura((l) => ({ codigo, n: (l?.n ?? 0) + 1 }));
  });

  const ir = (p: Pantalla) => { setLectura(null); setPantalla(p); };
  const cerrarSesion = async () => { await invoke("cerrar_sesion"); document.documentElement.style.fontSize = ""; salir(); };

  const ajustes = AJUSTES.filter((x) => puede(x.permiso));
  return (
    <div className="h-full flex">
      <aside className="w-[5.5rem] shrink-0 flex flex-col px-2.5 py-4 bg-tinta text-gray-300">
        <nav aria-label="Menú" className="flex-1 min-h-0 overflow-y-auto space-y-1 [scrollbar-width:none]">
          {MENU.filter((m) => puede(m.permiso!)).map((m) => <BotonMenu key={m.id} label={m.label} icono={m.icono} activo={pantalla === m.id} onClick={() => ir(m.id)} />)}
          {ajustes.length > 0 && <BotonMenu label="Ajustes" icono={Settings} activo={pantalla === "ajustes"} onClick={() => ir("ajustes")} />}
        </nav>
        <div className="pt-2 space-y-1">
          <BotonMenu label="Manual" icono={HelpCircle} activo={pantalla === "manual"} onClick={() => ir("manual")} />
          <BotonMenu label="Donar" icono={Heart} onClick={() => { invoke("open_url", { url: PAYPAL_URL }).catch((e) => avisar(String(e), "error")); }} />
          <MenuUsuario oscuro={oscuro} setOscuro={setOscuro} tamano={tamano} setTamano={setTamano} onClave={() => setClave(true)} onAcerca={() => setAcerca(true)} onSalir={cerrarSesion} />
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto px-9 py-7">
        {pantalla === "mostrador" && <Mostrador lectura={lectura} ir={ir} />}
        {pantalla === "libros" && <Libros lectura={lectura} />}
        {pantalla === "lectores" && <Lectores lectura={lectura} />}
        {pantalla === "prestamos" && <Prestamos />}
        {pantalla === "informes" && <Informes />}
        {pantalla === "ajustes" && <Ajustes opciones={ajustes} />}
        {pantalla === "manual" && <Manual />}
      </main>

      <AboutDialog abierto={acerca} onCerrar={() => setAcerca(false)} onManual={() => { setAcerca(false); ir("manual"); }} />
      {clave && <CambiarContrasena modal onHecho={() => setClave(false)} />}
    </div>
  );
}

function Ajustes({ opciones }: { opciones: typeof AJUSTES }) {
  const [id, setId] = useState(opciones[0].id);
  return (
    <div className="h-full flex flex-col">
      <nav aria-label="Ajustes" className="flex flex-wrap gap-2 mb-7">
        {opciones.map((o) => <button key={o.id} className="chip" aria-current={id === o.id ? "page" : undefined} onClick={() => setId(o.id)}>{o.label}</button>)}
      </nav>
      {opciones.find((o) => o.id === id)?.ver()}
    </div>);
}

function BotonMenu({ label, icono: Icono, activo = false, ...props }: { label: string; icono: LucideIcon; activo?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} aria-current={activo ? "page" : undefined}
      className={`w-full h-[3.625rem] flex flex-col items-center justify-center gap-1 rounded-xl text-xs transition-colors ${activo ? "bg-white text-tinta font-semibold dark:!bg-white" : "hover:bg-white/10 hover:text-white"}`}>
      <Icono className="w-[1.3rem] h-[1.3rem] shrink-0" /><span className="max-w-full truncate">{label}</span>
    </button>);
}

/** Tu nombre, con lo que solo te afecta a ti: tema, letra, contraseña y salir. */
function MenuUsuario({ oscuro, setOscuro, tamano, setTamano, onClave, onAcerca, onSalir }: {
  oscuro: boolean; setOscuro: (v: boolean) => void; tamano: string; setTamano: (t: (typeof TAMANOS)[number]["key"]) => void; onClave: () => void; onAcerca: () => void; onSalir: () => void;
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
  const opcion = "w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm text-left text-gray-700 hover:bg-gray-100";
  return (
    <div ref={caja} className="relative">
      {abierto && (
        <div className="absolute bottom-0 left-full ml-4 w-72 z-[210] bg-white border border-gray-200 rounded-2xl shadow-xl p-2 text-gray-800">
          <p className="px-3 pt-1.5 pb-2 border-b border-gray-200 mb-1.5"><b className="block truncate">{sesion.nombre}</b><span className="text-sm text-gray-500">{sesion.rol}</span></p>
          <div className="flex items-center justify-between pl-3 pr-1.5 h-10 text-sm text-gray-700">
            Tamaño de letra
            <div className="flex items-baseline gap-0.5" role="group" aria-label="Tamaño de letra">
              {TAMANOS.map((t, i) => (
                <button key={t.key} title={`Letra ${t.label.toLowerCase()}`} aria-label={`Letra ${t.label.toLowerCase()}`} aria-pressed={tamano === t.key} onClick={() => setTamano(t.key)}
                  className={`px-2 py-0.5 rounded-md font-medium ${tamano === t.key ? "bg-marca-50 text-marca-700" : "hover:bg-gray-100"}`} style={{ fontSize: `${0.8 + i * 0.15}rem` }}>A</button>))}
            </div>
          </div>
          <button className={opcion} onClick={() => setOscuro(!oscuro)}>{oscuro ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}{oscuro ? "Tema claro" : "Tema oscuro"}</button>
          <button className={opcion} onClick={() => { setAbierto(false); onClave(); }}><KeyRound className="w-4 h-4" />Cambiar mi contraseña</button>
          <button className={opcion} onClick={() => { setAbierto(false); onAcerca(); }}><Info className="w-4 h-4" />Acerca de</button>
          <button className={opcion} onClick={onSalir}><LogOut className="w-4 h-4" />Cerrar sesión</button>
        </div>)}
      <BotonMenu label={sesion.nombre.split(" ")[0]} icono={CircleUser} aria-expanded={abierto} aria-label={`Opciones de ${sesion.nombre}`} onClick={() => setAbierto(!abierto)} />
    </div>);
}
