import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { api, Config, fecha } from "../api";
import { useToast } from "../store/toast";
import { Cabecera, Campo, useAccion, useDatos } from "../ui";

/** Página de la BNE con el catálogo en formato MARC. Está también en la lista de `open_url`. */
const URL_CATALOGO = "https://www.bne.es/media/datosgob/catalogo-bibliografico/monografias-modernas/monomodernas-MARC.mrc";

function Catalogo() {
  const [info, recargar] = useDatos(api.infoCatalogo, []);
  const [pct, setPct] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const accion = useAccion();
  const { avisar } = useToast();
  // El progreso llega por avisos, así se sigue viendo al salir de esta pantalla y volver.
  useEffect(() => {
    const quitar = listen<number | null>("catalogo-progreso", (e) => { setPct(e.payload); if (e.payload === null) recargar(); });
    return () => { quitar.then((f) => f()); };
  }, [recargar]);
  const cargar = async () => {
    setOcupado(true);
    await accion(async () => { const i = await api.cargarCatalogo(); if (i) avisar(`Catálogo cargado: ${i.libros.toLocaleString("es-ES")} libros.`); });
    setOcupado(false);
  };
  return (
    <section className="panel p-5 mb-6" aria-label="Catálogo sin internet">
      <h2 className="text-lg font-semibold mb-2">Catálogo sin internet</h2>
      <p className="text-sm text-gray-600 mb-2">{info
        ? <>Catálogo de la Biblioteca Nacional de España con <b>{info.libros.toLocaleString("es-ES")} libros</b>, cargado el {fecha(info.cargado)}. Los que no estén en él se buscan por internet.</>
        : <>Carga el catálogo de la Biblioteca Nacional de España para obtener los datos de los libros sin conexión. Descárgalo y después elige el archivo <b>monomodernas-MARC.mrc</b>.</>}</p>
      <p className="text-xs text-gray-500 mb-4">Fuente: Biblioteca Nacional de España, licencia CC BY 4.0.</p>
      {pct !== null
        ? <div><div role="progressbar" aria-label="Cargando el catálogo" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-gray-200 overflow-hidden"><div className="h-full bg-marca-600" style={{ width: `${pct}%` }} /></div>
            <p className="text-sm mt-2">Cargando: {pct} %. Puedes seguir trabajando, pero no cierres la aplicación.</p></div>
        : <div className="flex gap-2">
            <button className="btn-s" onClick={() => accion(() => invoke("open_url", { url: URL_CATALOGO }))}>Descargar de la BNE</button>
            <button className="btn-s" disabled={ocupado} onClick={cargar}>Elegir archivo</button>
          </div>}
    </section>
  );
}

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
      <Catalogo />
      <section className="panel p-5">
        <h2 className="text-lg font-semibold mb-2">Copia de seguridad</h2>
        <p className="text-sm text-gray-600 mb-4">Guarda una copia completa en Descargas. Para restaurarla, cierra la aplicación y sustituye este fichero por la copia:<br /><span className="tabular-nums text-xs select-text break-all">{inicio?.ruta}</span></p>
        <button className="btn-s" onClick={() => accion(async () => avisar(`Copia guardada en ${await api.copia()}`))}>Hacer copia ahora</button>
      </section>
    </div>
  );
}
