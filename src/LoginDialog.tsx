// LoginDialog.tsx — acceso con usuarios propios de la app (estilo Permisos, dos columnas).
// La primera vez, sin usuarios en la base, pide crear el superadmin.

import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { Lock, User } from "lucide-react";
import { CREDITS } from "./credits";
import { Sesion } from "./store/auth";
import { Estanteria } from "./Estanteria";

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
      <div className="hidden md:flex w-[44%] max-w-[600px] shrink-0 bg-cis-noche flex-col text-white">
        <div className="p-10 pb-0 text-sm text-blue-200 leading-relaxed">
          <p>Ministerio del Interior</p>
          <p>Secretaría General de Instituciones Penitenciarias</p>
          <p className="text-white font-semibold mt-3">Centro de Inserción Social Guillermo Miranda, Murcia</p>
        </div>
        <div className="flex-1 min-h-0 flex flex-col justify-center py-8">
          <h1 className="px-10 text-5xl font-semibold mb-10">{CREDITS.appName}</h1>
          <Estanteria ejemplares={26} prestados={3} className="px-10" />
        </div>
        <div className="px-10 pb-8 flex items-center gap-2 text-xs text-blue-200 tabular-nums">
          <span className={`w-2 h-2 rounded-full ${dbOk === null ? "bg-yellow-400" : dbOk ? "bg-green-400" : "bg-red-500"}`} />
          <span className="text-white">{dbOk === null ? "Abriendo…" : dbOk ? "Base de datos lista" : "Base de datos no disponible"}</span>
          {version && build && <span className="ml-3">Versión {version} (build {build}), SQLite</span>}
          <span className="ml-auto text-base font-semibold text-white">{clock}</span>
        </div>
      </div>

      {/* Panel derecho */}
      <div className="flex-1 flex items-center justify-center bg-white p-8">
        <div className="w-full max-w-sm">
          <h2 className="text-3xl font-semibold text-gray-800 mb-1">{primero ? "Primer acceso" : "Acceder"}</h2>
          <p className="text-gray-500 text-sm mb-8">{primero ? "Crea el usuario administrador principal. Tendrá acceso total." : "Introduce tus credenciales para continuar"}</p>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[0.8125rem] font-medium text-gray-600 mb-1.5" htmlFor="usuario">Usuario</label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input id="usuario" type="text" value={usuario} onChange={e => setUsuario(e.target.value)}
                  className="campo !pl-9 !py-2.5"
                  placeholder="nombre.usuario" required autoFocus disabled={loading} />
              </div>
            </div>
            {primero && (
              <div>
                <label className="block text-[0.8125rem] font-medium text-gray-600 mb-1.5" htmlFor="nombre">Nombre y apellidos</label>
                <div className="relative">
                  <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input id="nombre" type="text" value={nombre} onChange={e => setNombre(e.target.value)}
                    className="campo !pl-9 !py-2.5"
                    placeholder="Nombre completo" required disabled={loading} />
                </div>
              </div>
            )}
            <div>
              <label className="block text-[0.8125rem] font-medium text-gray-600 mb-1.5" htmlFor="password">Contraseña</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)}
                  className="campo !pl-9 !py-2.5"
                  placeholder="••••••••" required disabled={loading} />
              </div>
              {primero && <p className="text-xs text-gray-500 mt-1">Al menos 8 caracteres.</p>}
            </div>
            {primero && (
              <div>
                <label className="block text-[0.8125rem] font-medium text-gray-600 mb-1.5" htmlFor="repite">Repite la contraseña</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input id="repite" type="password" value={repite} onChange={e => setRepite(e.target.value)}
                    className="campo !pl-9 !py-2.5"
                    placeholder="••••••••" required disabled={loading} />
                </div>
              </div>
            )}
            {error && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>
            )}
            <button type="submit" disabled={loading || !dbOk}
              className="btn-p w-full !py-2.5">
              {loading ? "Verificando…" : primero ? "Crear usuario y entrar" : "Entrar"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
