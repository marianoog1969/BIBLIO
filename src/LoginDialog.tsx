// LoginDialog.tsx — acceso con usuarios propios de la app (estilo Permisos, dos columnas).
// La primera vez, sin usuarios en la base, pide crear el superadmin.

import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { Lock, User } from "lucide-react";
import { CREDITS } from "./credits";
import { Sesion } from "./store/auth";
import logo from "./assets/logo.png";

interface LoginDialogProps {
  onAutenticado: (s: Sesion) => void;
}

export default function LoginDialog({ onAutenticado }: LoginDialogProps) {
  const [usuario, setUsuario]   = useState("");
  const [nombre, setNombre]     = useState("");
  const [password, setPassword] = useState("");
  const [repite, setRepite]     = useState("");
  const [primero, setPrimero]   = useState(false);
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);
  const [dbOk, setDbOk]         = useState<boolean | null>(null);
  const [version, setVersion]   = useState("");
  const [build, setBuild]       = useState("");
  const [clock, setClock]       = useState("");

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("es-ES"));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => {});
    invoke<string>("get_build_number").then(setBuild).catch(() => {});
    invoke<{ error: string | null; sinUsuarios: boolean }>("estado_inicial").then((r) => {
      setDbOk(!r.error); setPrimero(r.sinUsuarios); if (r.error) setError(r.error);
    }).catch((e) => { setDbOk(false); setError(String(e)); });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (primero && password !== repite) { setError("Las contraseñas no coinciden."); return; }
    setLoading(true);
    try {
      onAutenticado(primero
        ? await invoke<Sesion>("crear_primer_usuario", { usuario, nombre, password })
        : await invoke<Sesion>("iniciar_sesion", { usuario, password }));
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Panel izquierdo */}
      <div className="hidden md:flex w-[520px] flex-shrink-0 bg-blue-700 flex-col justify-between p-10 text-white">
        <div>
          <img src={logo} alt="Logo" className="w-16 h-16 object-contain mb-6" />
          <p className="text-xs font-semibold tracking-widest uppercase text-blue-200 mb-1">Ministerio del Interior</p>
          <p className="text-xs tracking-wider uppercase text-blue-300">Secretaría General de Instituciones Penitenciarias</p>
          <div className="w-10 h-px bg-blue-300 mt-4 mb-10" />
          <p className="text-xs font-semibold tracking-widest uppercase text-blue-200 mb-2">Centro de Inserción Social</p>
          <h1 className="text-4xl font-bold leading-tight mb-1">Guillermo Miranda</h1>
          <p className="text-blue-300 text-sm">Murcia</p>
          <div className="w-10 h-px bg-blue-300 mt-8 mb-8" />
          <p className="text-xs font-semibold tracking-widest uppercase text-blue-200 mb-2">Aplicación</p>
          <h2 className="text-2xl font-bold leading-snug">{CREDITS.appName}</h2>
        </div>
        <div className="font-mono text-xs text-blue-300 space-y-1">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full inline-block ${dbOk === null ? "bg-yellow-400" : dbOk ? "bg-green-400" : "bg-red-500"}`} />
            <span className="text-white text-xs">
              {dbOk === null ? "Abriendo…" : dbOk ? "Base de datos lista" : "Base de datos no disponible"}
            </span>
          </div>
          <p>{CREDITS.appName} · SQLite</p>
          {version && build && <p>v{version} · Build {build}</p>}
          <p className="text-white text-xl font-bold pt-1">{clock}</p>
        </div>
      </div>

      {/* Panel derecho */}
      <div className="flex-1 flex items-center justify-center bg-gray-50 p-8">
        <div className="w-full max-w-sm">
          <h2 className="text-3xl font-bold text-gray-800 mb-1">{primero ? "Primer acceso" : "Acceder"}</h2>
          <p className="text-gray-500 text-sm mb-8">{primero ? "Crea el usuario administrador principal. Tendrá acceso total." : "Introduce tus credenciales para continuar"}</p>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5" htmlFor="usuario">Usuario</label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input id="usuario" type="text" value={usuario} onChange={e => setUsuario(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none"
                  placeholder="nombre.usuario" required autoFocus disabled={loading} />
              </div>
            </div>
            {primero && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5" htmlFor="nombre">Nombre y apellidos</label>
                <div className="relative">
                  <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input id="nombre" type="text" value={nombre} onChange={e => setNombre(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none"
                    placeholder="Nombre completo" required disabled={loading} />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5" htmlFor="password">Contraseña</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none"
                  placeholder="••••••••" required disabled={loading} />
              </div>
              {primero && <p className="text-xs text-gray-500 mt-1">Al menos 8 caracteres.</p>}
            </div>
            {primero && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5" htmlFor="repite">Repite la contraseña</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input id="repite" type="password" value={repite} onChange={e => setRepite(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none"
                    placeholder="••••••••" required disabled={loading} />
                </div>
              </div>
            )}
            {error && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>
            )}
            <button type="submit" disabled={loading || !dbOk}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm">
              {loading ? "Verificando…" : primero ? "Crear usuario y entrar" : "Entrar"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
