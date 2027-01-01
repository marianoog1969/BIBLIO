// Impresión de etiquetas de libro y carnés de lector.
import { useState } from "react";
import { api, Ejemplar, Pendientes, Rollo } from "../api";
import { useToast } from "../store/toast";
import { Campo, Modal, useAccion, useDatos } from "../ui";

type Tipo = "etiquetas" | "carnes";
interface Papel extends Rollo { rollo: boolean }
const INICIAL: Record<Tipo, Papel> = { etiquetas: { rollo: false, ancho: 57, alto: 32 }, carnes: { rollo: false, ancho: 85.6, alto: 54 } };

/** Papel usado la última vez en este ordenador. */
function leerPapel(tipo: Tipo): Papel {
  try { return { ...INICIAL[tipo], ...JSON.parse(localStorage.getItem(`papel.${tipo}`) ?? "{}") }; } catch { return INICIAL[tipo]; }
}
/** Medida del rollo, o null si se imprime en hojas A4. */
export const rolloDe = (tipo: Tipo, p = leerPapel(tipo)): Rollo | null => (p.rollo ? { ancho: p.ancho, alto: p.alto } : null);

function usePapel(tipo: Tipo) {
  const [papel, setPapel] = useState(() => leerPapel(tipo));
  return [papel, (p: Papel) => { setPapel(p); localStorage.setItem(`papel.${tipo}`, JSON.stringify(p)); }] as const;
}

function ElegirPapel({ papel, poner, a4, rollo, children }: { papel: Papel; poner: (p: Papel) => void; a4: string; rollo?: string; children?: React.ReactNode }) {
  const medida = (k: "ancho" | "alto", label: string, min: number, max: number) => (
    <Campo label={label} className="w-32"><input type="number" required min={min} max={max} step="0.1" className="campo" value={papel[k] || ""} onChange={(e) => poner({ ...papel, [k]: Number(e.target.value) })} /></Campo>);
  return (
    <>
      <div className="flex gap-2" role="group" aria-label="Papel">
        <button type="button" className="chip" aria-pressed={!papel.rollo} onClick={() => poner({ ...papel, rollo: false })}>Hoja A4</button>
        <button type="button" className="chip" aria-pressed={papel.rollo} onClick={() => poner({ ...papel, rollo: true })}>Rollo de etiquetas</button>
      </div>
      {papel.rollo
        ? <>
            <p>Sale una por página, para impresora de etiquetas. Pon la medida de tu rollo y configúrala igual en la impresora.{rollo} Al imprimir, elige <b>tamaño real</b> o 100 %.</p>
            <div className="flex gap-3">{medida("ancho", "Ancho (mm)", 1, 110)}{medida("alto", "Alto (mm)", 1, 200)}</div>
          </>
        : <><p>{a4} Al imprimir, elige <b>tamaño real</b> o 100 %.</p>{children}</>}
    </>);
}

/** Con `ejemplar`, solo el suyo; con `libro`, los de ese libro; sin ninguno, todos los pendientes de la biblioteca. */
export function ImprimirEtiquetas({ libro = null, ejemplar, onCerrar }: { libro?: number | null; ejemplar?: Ejemplar; onCerrar: () => void }) {
  const [desde, setDesde] = useState(1);
  const [papel, setPapel] = usePapel("etiquetas");
  return (
    <Imprimir titulo={ejemplar ? `Etiqueta de ${ejemplar.codigo}` : "Imprimir etiquetas"} contar={libro === null && !ejemplar ? api.pendientesEtiquetas : null} uno="etiqueta" varios="etiquetas"
      imprimir={(todos) => api.imprimirEtiquetas(libro, ejemplar?.id ?? null, todos, desde, rolloDe("etiquetas", papel))} onCerrar={onCerrar}>
      <ElegirPapel papel={papel} poner={setPapel} a4="Usa hojas de 24 etiquetas adhesivas de 70 × 37 mm.">
        <Campo label="Primera etiqueta libre de la hoja (1 a 24), contando por filas" className="w-96">
          <input type="number" min={1} max={24} className="campo" value={desde} onChange={(e) => setDesde(Number(e.target.value))} />
        </Campo>
      </ElegirPapel>
    </Imprimir>);
}

export function ImprimirCarnes({ onCerrar }: { onCerrar: () => void }) {
  const [papel, setPapel] = usePapel("carnes");
  return (
    <Imprimir titulo="Imprimir carnés" contar={api.pendientesCarnes} uno="carné" varios="carnés" imprimir={(todos) => api.imprimirCarnes(null, todos, rolloDe("carnes", papel))} onCerrar={onCerrar}>
      <ElegirPapel papel={papel} poner={setPapel} a4="Salen diez por hoja, en tamaño tarjeta y con líneas de corte."
        rollo=" Si el rollo es estrecho, pon por ejemplo 62 × 90 y el carné sale girado." />
    </Imprimir>);
}

function Imprimir({ titulo, contar, uno, varios, imprimir, onCerrar, children }: {
  titulo: string; contar: (() => Promise<Pendientes>) | null; uno: string; varios: string;
  imprimir: (todos: boolean) => Promise<string>; onCerrar: () => void; children: React.ReactNode;
}) {
  const [n] = useDatos<Pendientes | null>(() => (contar ? contar() : Promise.resolve(null)), []);
  const [todos, setTodos] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const { avisar } = useToast();
  const accion = useAccion();
  const cuantas = n ? (todos ? n.total : n.pendientes) : null;
  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-lg">
      <form className="space-y-4 text-sm" onSubmit={async (e) => {
        e.preventDefault(); setOcupado(true);
        const bien = await accion(async () => avisar(`Guardado en ${await imprimir(todos)}`));
        setOcupado(false); if (bien) onCerrar();
      }}>
        {children}
        {n && (
          <fieldset className="space-y-2">
            <label className="flex items-center gap-2"><input type="radio" name="alcance" checked={!todos} onChange={() => setTodos(false)} />Solo lo que falta por imprimir ({n.pendientes})</label>
            <label className="flex items-center gap-2"><input type="radio" name="alcance" checked={todos} onChange={() => setTodos(true)} />Todo ({n.total})</label>
          </fieldset>)}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-s" onClick={onCerrar}>Cancelar</button>
          <button className="btn-p" disabled={ocupado || cuantas === 0}>{cuantas ? `Crear PDF con ${cuantas} ${cuantas === 1 ? uno : varios}` : "Crear PDF"}</button>
        </div>
      </form>
    </Modal>);
}
