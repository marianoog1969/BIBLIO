import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { api, Config } from "../api";
import { useToast } from "../store/toast";
import { Cabecera, Campo, useAccion, useDatos } from "../ui";

export default function Configuracion() {
  const [cargada] = useDatos(api.config, []);
  const [inicio] = useDatos(() => invoke<{ ruta: string }>("estado_inicial"), []);
  const [c, setC] = useState<Config | null>(null);
  useEffect(() => setC(cargada), [cargada]);
  const accion = useAccion();
  const { avisar } = useToast();
  const num = (k: "diasPrestamo" | "maxPrestamos" | "maxRenovaciones", label: string, min: number, max: number) => (
    <Campo label={label}><input type="number" required min={min} max={max} className="campo" value={c![k]} onChange={(e) => setC({ ...c!, [k]: Number(e.target.value) })} /></Campo>);
  return (
    <div className="max-w-2xl">
      <Cabecera titulo="Configuración" />
      {c && (
        <form className="panel p-5 mb-6" onSubmit={(e) => { e.preventDefault(); accion(() => api.guardarConfig(c), "Normas guardadas."); }}>
          <h2 className="text-lg font-semibold mb-4">Normas de préstamo</h2>
          <div className="grid grid-cols-3 gap-4 mb-4">
            {num("diasPrestamo", "Días de préstamo", 1, 365)}{num("maxPrestamos", "Libros por lector", 1, 100)}{num("maxRenovaciones", "Renovaciones", 0, 50)}
          </div>
          <label className="text-sm flex items-center gap-2 mb-5"><input type="checkbox" checked={c.bloquearVencidos} onChange={(e) => setC({ ...c, bloquearVencidos: e.target.checked })} />No prestar a quien tenga libros vencidos</label>
          <button className="btn-p">Guardar normas</button>
        </form>)}
      <section className="panel p-5">
        <h2 className="text-lg font-semibold mb-2">Copia de seguridad</h2>
        <p className="text-sm text-gray-600 mb-4">Guarda una copia completa en Descargas. Para restaurarla, cierra la aplicación y sustituye este fichero por la copia:<br /><span className="tabular-nums text-xs select-text break-all">{inicio?.ruta}</span></p>
        <button className="btn-s" onClick={() => accion(async () => avisar(`Copia guardada en ${await api.copia()}`))}>Hacer copia ahora</button>
      </section>
    </div>
  );
}
