import { api, fecha, Prestamo } from "../api";
import { Pantalla } from "../App";
import { puede, useAuth } from "../store/auth";
import { Cabecera, useDatos, Vacio } from "../ui";

const dias = (vence: string) => Math.round((Date.now() - new Date(`${vence}T00:00:00`).getTime()) / 86400000 - 0.5);

export default function Inicio({ ir }: { ir: (p: Pantalla) => void }) {
  const sesion = useAuth();
  const [r] = useDatos(api.resumen, []);
  const ver = puede("prestamos.ver");
  const [venc] = useDatos<{ filas: Prestamo[]; total: number }>(() => (ver ? api.prestamos("vencidos") : Promise.resolve({ filas: [], total: 0 })), []);

  const datos: [string, number | undefined, Pantalla, string][] = [
    ["Libros", r?.libros, "libros", "libros.ver"], ["Ejemplares", r?.ejemplares, "libros", "libros.ver"],
    ["Lectores activos", r?.lectores, "lectores", "lectores.ver"], ["Prestados", r?.prestados, "prestamos", "prestamos.ver"],
  ];
  return (
    <>
      <Cabecera titulo={`Hola, ${sesion?.nombre.split(" ")[0]}`}>
        {puede("prestamos.gestionar") && <button className="btn-p" onClick={() => ir("prestamos")}>Prestar o devolver</button>}
      </Cabecera>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {datos.map(([t, n, p, permiso]) => (
          <button key={t} onClick={() => ir(p)} disabled={!puede(permiso)} className="panel p-4 text-left enabled:hover:bg-gray-50">
            <span className="block text-sm text-gray-500">{t}</span>
            <span className="block text-3xl font-bold tabular-nums">{n ?? "–"}</span>
          </button>))}
      </div>
      {ver && venc && (
        <section className="panel overflow-hidden">
          <h2 className="font-bold px-4 py-3">Préstamos vencidos{venc.total > 0 && ` (${venc.total})`}</h2>
          {venc.total === 0 ? <Vacio>Ningún préstamo fuera de plazo.</Vacio> : (
            <table className="tabla">
              <thead><tr><th>Libro</th><th>Lector</th><th>Vencía</th><th className="!text-right">Retraso</th></tr></thead>
              <tbody>{venc.filas.slice(0, 15).map((p) => (
                <tr key={p.id}><td>{p.titulo}</td><td>{p.lector} <span className="text-gray-500">{p.numero}</span></td><td>{fecha(p.vence)}</td>
                  <td className="text-right font-semibold text-red-700 tabular-nums">{dias(p.vence)} {dias(p.vence) === 1 ? "día" : "días"}</td></tr>))}</tbody>
            </table>)}
          {venc.total > 15 && <button className="text-sm text-blue-700 underline px-4 py-3" onClick={() => ir("prestamos")}>Ver todos en Préstamos</button>}
        </section>)}
    </>
  );
}
