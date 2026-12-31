import { ReactNode } from "react";
import { api, fecha, Pagina, Prestamo } from "../api";
import { Pantalla } from "../App";
import { puede, useAuth } from "../store/auth";
import { Cabecera, useDatos, Vacio } from "../ui";

const MAX = 10; // préstamos que se enseñan en cada lista
/** Días desde hoy hasta la fecha; negativo si ya ha pasado. */
const faltan = (vence: string) => Math.round((new Date(`${vence}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
const plazo = (n: number) => (n === 0 ? "Hoy" : n === 1 ? "Mañana" : `En ${dias(n)}`);

export default function Inicio({ ir }: { ir: (p: Pantalla) => void }) {
  const sesion = useAuth();
  const [r] = useDatos(api.resumen, []);
  const ver = puede("prestamos.ver");
  const cargar = (filtro: string) => () => (ver ? api.prestamos(filtro) : Promise.resolve({ filas: [], total: 0 }));
  const [vencidos] = useDatos<Pagina<Prestamo>>(cargar("vencidos"), []);
  const [proximos] = useDatos<Pagina<Prestamo>>(cargar("proximos"), []);

  const cifras: [string, number | undefined, Pantalla, string][] = [
    ["Libros", r?.libros, "libros", "libros.ver"], ["Ejemplares", r?.ejemplares, "libros", "libros.ver"],
    ["Prestados", r?.prestados, "prestamos", "prestamos.ver"], ["Lectores activos", r?.lectores, "lectores", "lectores.ver"],
  ];
  return (
    <>
      <Cabecera titulo={`Hola, ${sesion?.nombre.split(" ")[0]}`}>
        {puede("prestamos.gestionar") && <button className="btn-p" onClick={() => ir("prestamos")}>Prestar o devolver</button>}
      </Cabecera>
      <section aria-label="Tu biblioteca" className="panel flex divide-x divide-gray-200 overflow-hidden mb-6">
        {cifras.filter(([, , , permiso]) => puede(permiso)).map(([t, n, p]) => (
          <button key={t} onClick={() => ir(p)} className="flex-1 px-5 py-4 text-left hover:bg-gray-50">
            <span className="block text-sm text-gray-500">{t}</span>
            <span className="block text-2xl font-semibold tabular-nums">{n?.toLocaleString("es-ES") ?? "–"}</span>
          </button>))}
      </section>
      {r?.libros === 0 && puede("libros.editar") && (
        <section className="panel p-5 mb-6 flex items-center gap-4">
          <p className="flex-1 text-sm text-gray-600">Todavía no hay libros. Añade el primero leyendo su código de barras.</p>
          <button className="btn-s" onClick={() => ir("libros")}>Ir a Libros</button>
        </section>)}
      {ver && vencidos && proximos && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <Lista titulo="Vencidos" datos={vencidos} vacio="Ningún préstamo fuera de plazo." ir={ir}
            plazo={(p) => <span className="font-semibold text-red-700">{dias(-faltan(p.vence))} de retraso</span>} />
          <Lista titulo="Vencen en los próximos 7 días" datos={proximos} vacio="Ninguna devolución prevista esta semana." ir={ir}
            plazo={(p) => <span className="font-semibold">{plazo(faltan(p.vence))}</span>} />
        </div>)}
    </>
  );
}

function Lista({ titulo, datos, vacio, plazo, ir }: { titulo: string; datos: Pagina<Prestamo>; vacio: string; plazo: (p: Prestamo) => ReactNode; ir: (p: Pantalla) => void }) {
  return (
    <section aria-label={titulo} className="panel overflow-hidden">
      <h2 className="flex items-baseline gap-2 px-5 py-4 text-lg font-semibold">{titulo}{datos.total > 0 && <span className="text-sm font-medium text-gray-500 tabular-nums">{datos.total}</span>}</h2>
      {datos.total === 0 ? <div className="border-t border-gray-200"><Vacio>{vacio}</Vacio></div> : (
        <ul className="divide-y divide-gray-200 border-t border-gray-200">
          {datos.filas.slice(0, MAX).map((p) => (
            <li key={p.id} className="flex items-baseline gap-4 px-5 py-3 text-sm">
              <span className="flex-1 min-w-0"><span className="block font-medium truncate" title={p.titulo}>{p.titulo}</span><span className="block text-gray-500">{p.lector}, {p.numero}</span></span>
              <span className="shrink-0 text-right tabular-nums">{plazo(p)}<span className="block text-gray-500">{fecha(p.vence)}</span></span>
            </li>))}
        </ul>)}
      {datos.total > MAX && <button className="w-full text-left text-sm font-medium text-blue-700 px-5 py-3 border-t border-gray-200 hover:bg-gray-50" onClick={() => ir("prestamos")}>Ver todos en Préstamos</button>}
    </section>);
}
