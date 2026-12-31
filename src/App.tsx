import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, FileText, HelpCircle, History, Home, Info, KeyRound, LogOut, MapPin, Moon, Repeat, Settings, ShieldCheck, Sun, UserCog, Users } from "lucide-react";
import LoginDialog from "./LoginDialog";
import AboutDialog from "./AboutDialog";
import DonateButton from "./DonateButton";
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

const MENU: { id: Pantalla; label: string; icono: typeof Home; permiso?: string }[] = [
  { id: "inicio", label: "Inicio", icono: Home },
  { id: "prestamos", label: "Préstamos", icono: Repeat, permiso: "prestamos.ver" },
  { id: "libros", label: "Libros", icono: BookOpen, permiso: "libros.ver" },
  { id: "ubicaciones", label: "Ubicaciones", icono: MapPin, permiso: "libros.editar" },
  { id: "lectores", label: "Lectores", icono: Users, permiso: "lectores.ver" },
  { id: "informes", label: "Informes", icono: FileText, permiso: "informes.exportar" },
  { id: "usuarios", label: "Usuarios", icono: UserCog, permiso: "usuarios.gestionar" },
  { id: "roles", label: "Roles y permisos", icono: ShieldCheck, permiso: "gestionar_roles" },
  { id: "auditoria", label: "Auditoría", icono: History, permiso: "ver_auditoria" },
  { id: "config", label: "Configuración", icono: Settings, permiso: "config.gestionar" },
  { id: "manual", label: "Manual", icono: HelpCircle },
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
        <h1 className="text-xl font-bold mb-1">Cambia tu contraseña</h1>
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
      <aside className="w-56 shrink-0 bg-cis-azul text-white flex flex-col">
        <div className="flex items-center gap-3 px-4 py-5">
          <img src={logo} alt="" className="w-9 h-9" />
          <span className="text-lg font-bold">Biblioteca</span>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 space-y-0.5">
          {MENU.filter((m) => !m.permiso || puede(m.permiso)).map((m) => (
            <button key={m.id} onClick={() => ir(m.id)} aria-current={pantalla === m.id ? "page" : undefined}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left ${pantalla === m.id ? "bg-white/20 font-semibold" : "text-blue-100 hover:bg-white/10"}`}>
              <m.icono className="w-4 h-4 shrink-0" />{m.label}
            </button>))}
        </nav>
        <div className="px-4 py-3 border-t border-white/15 text-sm">
          <p className="font-semibold truncate" title={sesion.nombre}>{sesion.nombre}</p>
          <p className="text-xs text-blue-200 mb-2">{sesion.rol}</p>
          <div className="flex gap-1 -ml-1.5">
            {[
              { t: oscuro ? "Tema claro" : "Tema oscuro", i: oscuro ? Sun : Moon, f: () => setOscuro(!oscuro) },
              { t: "Cambiar mi contraseña", i: KeyRound, f: () => setClave(true) },
              { t: "Acerca de", i: Info, f: () => setAcerca(true) },
              { t: "Cerrar sesión", i: LogOut, f: cerrarSesion },
            ].map((b) => <button key={b.t} title={b.t} aria-label={b.t} onClick={b.f} className="p-1.5 rounded hover:bg-white/10"><b.i className="w-4 h-4" /></button>)}
          </div>
          <div className="flex items-center justify-between mt-2">
            <DonateButton className="!text-white bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-md" />
            <div className="flex items-baseline" role="group" aria-label="Tamaño de letra">
              {TAMANOS.map((t, i) => (
                <button key={t.key} title={`Letra ${t.label.toLowerCase()}`} aria-label={`Letra ${t.label.toLowerCase()}`} aria-pressed={tamano === t.key} onClick={() => setTamano(t.key)}
                  className={`px-1.5 rounded ${tamano === t.key ? "bg-white/20" : "hover:bg-white/10"}`} style={{ fontSize: `${0.75 + i * 0.15}rem` }}>A</button>))}
            </div>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto p-6">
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
