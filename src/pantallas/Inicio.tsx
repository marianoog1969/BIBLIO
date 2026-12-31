import { api, fecha, Prestamo } from "../api";
import { Pantalla } from "../App";
import { puede, useAuth } from "../store/auth";
import { Cabecera, useDatos, Vacio } from "../ui";
import { Estanteria, porLomo } from "../Estanteria";

const dias = (vence: string) => Math.round((Date.now() - new Date(`${vence}T00:00:00`).getTime()) / 86400000 - 0.5);

export default function Inicio({ ir }: { ir: (p: Pantalla) => void }) {
  const sesion = useAuth();
  const [r] = useDatos(api.resumen, []);
  const ver = puede("prestamos.ver");
  const [venc] = useDatos<{ filas: Prestamo[]; total: number }>(() => (ver ? api.prestamos("vencidos") : Promise.resolve({ filas: [], total: 0 })), []);

  const datos: [string, string, number | undefined, Pantalla, string][] = [
    ["libro", "libros", r?.libros, "libros", "libros.ver"], ["ejemplar", "ejemplares", r?.ejemplares, "libros", "libros.ver"],
    ["prestado", "prestados", r?.prestados, "prestamos", "prestamos.ver"], ["lector activo", "lectores activos", r?.lectores, "lectores", "lectores.ver"],
  ];
  const vacia = r?.ejemplares === 0;
  return (
    <>
      <Cabecera titulo={`Hola, ${sesion?.nombre.split(" ")[0]}`}>
        {puede("prestamos.gestionar") && <button className="btn-p" onClick={() => ir("prestamos")}>Prestar o devolver</button>}
      </Cabecera>
      <section aria-label="Tu biblioteca" className="rounded-2xl bg-cis-noche text-white pt-8 mb-8 overflow-hidden">
        {r && <Estanteria ejemplares={r.ejemplares} prestados={r.prestados} className="px-8" />}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-5 py-4 min-h-[4.75rem]">
          {vacia ? <>
            <p className="px-3 flex-1 text-blue-100">La estantería está vacía. Añade el primer libro leyendo su código de barras.</p>
            {puede("libros.editar") && <button className="btn bg-white text-cis-azul hover:bg-blue-100 dark:!bg-white" onClick={() => ir("libros")}>Ir a Libros</button>}
          </> : r && <>
            {datos.map(([uno, varios, n, p, permiso]) => (
              <button key={varios} onClick={() => ir(p)} disabled={!puede(permiso)} className="flex items-baseline gap-2 px-3 py-1 rounded-lg enabled:hover:bg-white/10">
                <span className="text-2xl font-semibold tabular-nums">{n?.toLocaleString("es-ES")}</span><span className="text-sm text-blue-200">{n === 1 ? uno : varios}</span>
              </button>))}
            <p className="ml-auto px-3 text-sm text-blue-200">{porLomo(r.ejemplares) > 1 ? `Cada lomo son unos ${porLomo(r.ejemplares)} ejemplares; los huecos están prestados` : "Los huecos son ejemplares prestados"}</p>
          </>}
        </div>
      </section>
      {ver && venc && (
        <section>
          <h2 className="text-lg font-semibold mb-3">Préstamos vencidos{venc.total > 0 && ` (${venc.total})`}</h2>
          <div className="panel overflow-hidden">
          {venc.total === 0 ? <Vacio>Ningún préstamo fuera de plazo.</Vacio> : (
            <table className="tabla">
              <thead><tr><th>Libro</th><th>Lector</th><th>Vencía</th><th className="!text-right">Retraso</th></tr></thead>
              <tbody>{venc.filas.slice(0, 15).map((p) => (
                <tr key={p.id}><td>{p.titulo}</td><td>{p.lector} <span className="text-gray-500">{p.numero}</span></td><td>{fecha(p.vence)}</td>
                  <td className="text-right font-semibold text-red-700 tabular-nums">{dias(p.vence)} {dias(p.vence) === 1 ? "día" : "días"}</td></tr>))}</tbody>
            </table>)}
          {venc.total > 15 && <button className="text-sm text-blue-700 underline px-4 py-3" onClick={() => ir("prestamos")}>Ver todos en Préstamos</button>}
          </div>
        </section>)}
    </>
  );
}
